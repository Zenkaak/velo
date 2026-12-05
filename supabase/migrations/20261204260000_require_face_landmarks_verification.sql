-- Tighten complete_video_verification RPC to require real 478-point MediaPipe 3D human face
-- landmarks, opposing left/right head yaw turns, neutral-to-smile expression delta, and 3D nose
-- depth, and revoke any earlier heuristic-only verification passes that lacked face landmarks.

create or replace function public.complete_video_verification(
  p_liveness_score numeric,
  p_challenge_summary jsonb,
  p_frame_hash text,
  p_duration_ms integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_me uuid := auth.uid();
  v_hash text := lower(trim(coalesce(p_frame_hash, '')));
  v_recent_count integer := 0;
  v_summary jsonb := coalesce(p_challenge_summary, '{}'::jsonb);
  v_score numeric(4, 3);
  v_duration integer := coalesce(p_duration_ms, 0);
  v_centered boolean := coalesce((v_summary->>'centered')::boolean, false);
  v_turn_left boolean := coalesce((v_summary->>'turnLeft')::boolean, false);
  v_turn_right boolean := coalesce((v_summary->>'turnRight')::boolean, false);
  v_smile boolean := coalesce((v_summary->>'smileHold')::boolean, false);
  v_used_detector boolean := coalesce((v_summary->>'usedFaceDetector')::boolean, false);
  v_engine text := coalesce(trim(v_summary->>'detectorEngine'), '');
  v_landmarks integer := coalesce(nullif(v_summary->>'landmarkCount', '')::integer, 0);
  v_valid_face_frames integer := coalesce(nullif(v_summary->>'validFaceFrames', '')::integer, 0);
  v_accepted_frames integer := coalesce(nullif(v_summary->>'acceptedStepFrames', '')::integer, 0);
  v_face_ratio numeric := coalesce(nullif(v_summary->>'faceFramesRatio', '')::numeric, 0);
  v_left_yaw numeric := coalesce(nullif(v_summary->>'leftYawDeg', '')::numeric, 0);
  v_right_yaw numeric := coalesce(nullif(v_summary->>'rightYawDeg', '')::numeric, 0);
  v_center_yaw numeric := coalesce(nullif(v_summary->>'centeredYawDeg', '')::numeric, 0);
  v_smile_score numeric := coalesce(nullif(v_summary->>'smileScore', '')::numeric, 0);
  v_baseline_smile numeric := coalesce(nullif(v_summary->>'baselineSmile', '')::numeric, 0);
  v_nose_depth numeric := coalesce(nullif(v_summary->>'noseDepthScore', '')::numeric, 0);
  v_continuity numeric := coalesce(nullif(v_summary->>'geometryContinuity', '')::numeric, 0);
  v_lighting numeric := coalesce(nullif(v_summary->>'lightingScore', '')::numeric, 0);
  v_sharpness numeric := coalesce(nullif(v_summary->>'sharpnessScore', '')::numeric, 0);
  v_motion numeric := coalesce(nullif(v_summary->>'motionScore', '')::numeric, 0);
  v_frames integer := coalesce(nullif(v_summary->>'framesSampled', '')::integer, 0);
  v_reason text := null;
  v_now timestamptz := now();
begin
  if v_me is null then
    raise exception 'Authentication required';
  end if;

  if v_hash !~ '^[a-f0-9]{64}$' then
    raise exception 'Invalid verification proof digest';
  end if;

  select count(*)::integer
    into v_recent_count
  from public.verification_attempts va
  where va.user_id = v_me
    and va.created_at >= v_now - interval '15 minutes';

  if v_recent_count >= 6 then
    raise exception 'Too many verification attempts. Please wait 15 minutes and try again.';
  end if;

  if exists (
    select 1
    from public.verification_attempts va
    where va.user_id = v_me
      and va.frame_hash = v_hash
  ) then
    raise exception 'Duplicate verification check detected. Please run a fresh live video check.';
  end if;

  v_score := least(1.000, greatest(0.000, coalesce(p_liveness_score, 0)))::numeric(4, 3);

  if not v_used_detector or v_engine <> 'mediapipe_face_landmarker' or v_landmarks < 468 then
    v_reason := 'A real 3D human face landmark scan is required for verification.';
  elsif v_duration < 2500 or v_duration > 120000 then
    v_reason := 'Verification recording duration was out of range. Please try again naturally.';
  elsif v_frames < 16 or v_valid_face_frames < 18 or v_accepted_frames < 20 or v_face_ratio < 0.45 then
    v_reason := 'Keep a single human face clearly inside the oval across every step.';
  elsif not (v_centered and v_turn_left and v_turn_right and v_smile) then
    v_reason := 'All guided poses (center, turn left, turn right, and smile) must be completed.';
  elsif abs(v_center_yaw) > 13 or v_left_yaw > -13 or v_right_yaw < 13 or (v_right_yaw - v_left_yaw) < 28 then
    v_reason := 'Complete opposing left and right head turns are required.';
  elsif v_baseline_smile > 0.40 or v_smile_score < 0.36 or (v_smile_score - v_baseline_smile) < 0.16 then
    v_reason := 'A clear natural smile transition from a relaxed face is required.';
  elsif v_nose_depth < 0.015 then
    v_reason := 'Could not confirm a 3D human face. Flat images or objects cannot be verified.';
  elsif v_continuity < 0.68 then
    v_reason := 'Face consistency changed during the check. Please retry with one person in frame.';
  elsif v_lighting < 0.42 then
    v_reason := 'Lighting was too dim or uneven. Move toward softer light and try again.';
  elsif v_sharpness < 0.25 then
    v_reason := 'Camera focus was too blurry or covered. Clean your lens and try again.';
  elsif v_motion < 0.42 then
    v_reason := 'Natural live movement was not detected. Make sure you are live in front of the camera.';
  elsif v_score < 0.68 then
    v_reason := 'Liveness confidence threshold was not met. Please complete each prompt slowly.';
  end if;

  if v_reason is not null then
    insert into public.verification_attempts (
      user_id, status, liveness_score, duration_ms, frame_hash, challenge_summary, failure_reason
    ) values (
      v_me, 'rejected', v_score, greatest(0, least(600000, v_duration)), v_hash, v_summary, v_reason
    );

    return jsonb_build_object(
      'verified', false,
      'status', 'rejected',
      'liveness_score', v_score,
      'reason', v_reason
    );
  end if;

  insert into public.verification_attempts (
    user_id, status, liveness_score, duration_ms, frame_hash, challenge_summary, failure_reason
  ) values (
    v_me, 'verified', v_score, v_duration, v_hash, v_summary, null
  );

  perform set_config('velo.verification_rpc', '1', true);

  update public.profiles
  set is_verified = true,
      verified_at = v_now,
      updated_at = v_now
  where id = v_me;

  insert into public.member_settings (user_id, profile_extras)
  values (
    v_me,
    jsonb_build_object(
      'isVerified', true,
      'verifiedAt', to_char(v_now at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
      'verificationEngine', 'mediapipe_face_landmarker'
    )
  )
  on conflict (user_id) do update
  set profile_extras = jsonb_set(
    jsonb_set(
      jsonb_set(
        coalesce(public.member_settings.profile_extras, '{}'::jsonb),
        '{isVerified}',
        'true'::jsonb,
        true
      ),
      '{verifiedAt}',
      to_jsonb(to_char(v_now at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')),
      true
    ),
    '{verificationEngine}',
    to_jsonb('mediapipe_face_landmarker'::text),
    true
  );

  return jsonb_build_object(
    'verified', true,
    'status', 'verified',
    'verified_at', to_char(v_now at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    'liveness_score', v_score
  );
end;
$function$;

revoke all on function public.complete_video_verification(numeric, jsonb, text, integer) from public, anon;
grant execute on function public.complete_video_verification(numeric, jsonb, text, integer) to authenticated;

-- Revoke any legacy heuristic-only verifications that did not pass the 478-point 3D face model
do $$
begin
  perform set_config('velo.verification_rpc', '1', true);

  update public.profiles p
  set is_verified = false,
      verified_at = null
  where p.is_verified is true
    and not exists (
      select 1
      from public.verification_attempts va
      where va.user_id = p.id
        and va.status = 'verified'
        and va.challenge_summary->>'detectorEngine' = 'mediapipe_face_landmarker'
        and coalesce((va.challenge_summary->>'landmarkCount')::integer, 0) >= 468
    );

  update public.member_settings ms
  set profile_extras = jsonb_set(
    jsonb_set(
      coalesce(ms.profile_extras, '{}'::jsonb),
      '{isVerified}',
      'false'::jsonb,
      true
    ),
    '{verifiedAt}',
    '""'::jsonb,
    true
  )
  where coalesce((ms.profile_extras->>'isVerified')::boolean, false) is true
    and coalesce(ms.profile_extras->>'verificationEngine', '') <> 'mediapipe_face_landmarker';
end $$;

notify pgrst, 'reload schema';
