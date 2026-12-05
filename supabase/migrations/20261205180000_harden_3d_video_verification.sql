-- Harden automated 3D video verification (v2):
-- - Requires 478-point MediaPipe FaceLandmarker mesh with verified human irises in eye sockets
-- - Requires 3D cheekbone parallax swing across opposing left/right head turns
-- - Safely parses JSON numbers and recomputes motion + liveness score inside PostgreSQL
-- - Prevents direct client tampering of profile_extras.verificationEngine
-- - Revokes any prior verified ticks that did not pass the hardened v2 3D human face check

create or replace function public.protect_member_settings_verification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_verified boolean := false;
  v_verified_at timestamptz := null;
  v_prev_engine text := '';
begin
  if coalesce(current_setting('velo.verification_rpc', true), '') <> '1'
     and coalesce(auth.role(), '') <> 'service_role'
     and current_user not in ('postgres', 'supabase_admin')
     and new.profile_extras is not null then
    select coalesce(p.is_verified, false), p.verified_at
      into v_verified, v_verified_at
    from public.profiles p
    where p.id = new.user_id;

    if tg_op = 'UPDATE' and old.profile_extras is not null then
      v_prev_engine := coalesce(old.profile_extras->>'verificationEngine', '');
    end if;

    new.profile_extras := jsonb_set(
      jsonb_set(
        jsonb_set(
          coalesce(new.profile_extras, '{}'::jsonb),
          '{isVerified}',
          to_jsonb(coalesce(v_verified, false)),
          true
        ),
        '{verifiedAt}',
        to_jsonb(coalesce(to_char(v_verified_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'), '')),
        true
      ),
      '{verificationEngine}',
      to_jsonb(case when coalesce(v_verified, false) then v_prev_engine else '' end),
      true
    );
  end if;
  return new;
end;
$function$;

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
  v_summary jsonb := case when jsonb_typeof(p_challenge_summary) = 'object' then p_challenge_summary else '{}'::jsonb end;
  v_duration integer := coalesce(p_duration_ms, 0);
  v_centered boolean := lower(coalesce(v_summary->>'centered', 'false')) = 'true';
  v_turn_left boolean := lower(coalesce(v_summary->>'turnLeft', 'false')) = 'true';
  v_turn_right boolean := lower(coalesce(v_summary->>'turnRight', 'false')) = 'true';
  v_smile boolean := lower(coalesce(v_summary->>'smileHold', 'false')) = 'true';
  v_used_detector boolean := lower(coalesce(v_summary->>'usedFaceDetector', 'false')) = 'true';
  v_engine text := coalesce(trim(v_summary->>'detectorEngine'), '');
  v_version integer := case when coalesce(v_summary->>'verifierVersion', '') ~ '^[0-9]{1,3}$' then (v_summary->>'verifierVersion')::integer else 0 end;
  v_landmarks integer := case when coalesce(v_summary->>'landmarkCount', '') ~ '^[0-9]{1,4}$' then (v_summary->>'landmarkCount')::integer else 0 end;
  v_frames integer := case when coalesce(v_summary->>'framesSampled', '') ~ '^[0-9]{1,5}$' then (v_summary->>'framesSampled')::integer else 0 end;
  v_valid_face_frames integer := case when coalesce(v_summary->>'validFaceFrames', '') ~ '^[0-9]{1,5}$' then (v_summary->>'validFaceFrames')::integer else 0 end;
  v_accepted_frames integer := case when coalesce(v_summary->>'acceptedStepFrames', '') ~ '^[0-9]{1,5}$' then (v_summary->>'acceptedStepFrames')::integer else 0 end;
  v_face_ratio numeric := case when coalesce(v_summary->>'faceFramesRatio', '') ~ '^[0-9]+([.][0-9]+)?$' then least(1, greatest(0, (v_summary->>'faceFramesRatio')::numeric)) else 0 end;
  v_iris_ratio numeric := case when coalesce(v_summary->>'irisFramesRatio', '') ~ '^[0-9]+([.][0-9]+)?$' then least(1, greatest(0, (v_summary->>'irisFramesRatio')::numeric)) else 0 end;
  v_face_presence numeric := case when coalesce(v_summary->>'facePresenceScore', '') ~ '^[0-9]+([.][0-9]+)?$' then least(1, greatest(0, (v_summary->>'facePresenceScore')::numeric)) else 0 end;
  v_left_yaw numeric := case when coalesce(v_summary->>'leftYawDeg', '') ~ '^-?[0-9]+([.][0-9]+)?$' then greatest(-90, least(90, (v_summary->>'leftYawDeg')::numeric)) else 0 end;
  v_right_yaw numeric := case when coalesce(v_summary->>'rightYawDeg', '') ~ '^-?[0-9]+([.][0-9]+)?$' then greatest(-90, least(90, (v_summary->>'rightYawDeg')::numeric)) else 0 end;
  v_center_yaw numeric := case when coalesce(v_summary->>'centeredYawDeg', '') ~ '^-?[0-9]+([.][0-9]+)?$' then greatest(-90, least(90, (v_summary->>'centeredYawDeg')::numeric)) else 90 end;
  v_smile_score numeric := case when coalesce(v_summary->>'smileScore', '') ~ '^[0-9]+([.][0-9]+)?$' then least(1, greatest(0, (v_summary->>'smileScore')::numeric)) else 0 end;
  v_baseline_smile numeric := case when coalesce(v_summary->>'baselineSmile', '') ~ '^[0-9]+([.][0-9]+)?$' then least(1, greatest(0, (v_summary->>'baselineSmile')::numeric)) else 1 end;
  v_nose_depth numeric := case when coalesce(v_summary->>'noseDepthScore', '') ~ '^[0-9]+([.][0-9]+)?$' then least(1, greatest(0, (v_summary->>'noseDepthScore')::numeric)) else 0 end;
  v_cheek_swing numeric := case when coalesce(v_summary->>'cheekDepthSwing', '') ~ '^[0-9]+([.][0-9]+)?$' then least(1, greatest(0, (v_summary->>'cheekDepthSwing')::numeric)) else 0 end;
  v_continuity numeric := case when coalesce(v_summary->>'geometryContinuity', '') ~ '^[0-9]+([.][0-9]+)?$' then least(1, greatest(0, (v_summary->>'geometryContinuity')::numeric)) else 0 end;
  v_lighting numeric := case when coalesce(v_summary->>'lightingScore', '') ~ '^[0-9]+([.][0-9]+)?$' then least(1, greatest(0, (v_summary->>'lightingScore')::numeric)) else 0 end;
  v_sharpness numeric := case when coalesce(v_summary->>'sharpnessScore', '') ~ '^[0-9]+([.][0-9]+)?$' then least(1, greatest(0, (v_summary->>'sharpnessScore')::numeric)) else 0 end;
  v_frame_var numeric := case when coalesce(v_summary->>'frameVariance', '') ~ '^[0-9]+([.][0-9]+)?$' then least(1, greatest(0, (v_summary->>'frameVariance')::numeric)) else 0 end;
  v_yaw_sweep numeric;
  v_smile_delta numeric;
  v_yaw_score numeric;
  v_expr_score numeric;
  v_depth_score numeric;
  v_motion numeric;
  v_score numeric(4, 3);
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

  -- Recompute deltas, motion, and final liveness score strictly inside the database
  v_yaw_sweep := v_right_yaw - v_left_yaw;
  v_smile_delta := greatest(0, v_smile_score - v_baseline_smile);
  v_yaw_score := least(1, greatest(0, v_yaw_sweep / 44.0));
  v_expr_score := least(1, v_smile_score * 0.55 + least(1, v_smile_delta / 0.35) * 0.45);
  v_depth_score := least(1, least(1, v_nose_depth / 0.08) * 0.65 + least(1, v_cheek_swing / 0.12) * 0.35);
  v_motion := least(1, v_yaw_score * 0.48 + v_expr_score * 0.34 + v_frame_var * 0.18);
  v_score := least(
    1.000,
    greatest(
      0.000,
      v_lighting * 0.12
      + v_sharpness * 0.10
      + v_face_presence * 0.20
      + v_continuity * 0.16
      + v_depth_score * 0.12
      + v_motion * 0.30
    )
  )::numeric(4, 3);

  -- Also cap by caller-supplied score when provided and lower
  if p_liveness_score is not null and p_liveness_score >= 0 and p_liveness_score < v_score then
    v_score := p_liveness_score::numeric(4, 3);
  end if;

  if not v_used_detector or v_engine <> 'mediapipe_face_landmarker' or v_version < 2 or v_landmarks < 478 then
    v_reason := 'A full 478-point 3D human face and eye landmark scan is required for verification.';
  elsif v_duration < 2500 or v_duration > 120000 then
    v_reason := 'Verification recording duration was out of range. Please try again naturally.';
  elsif v_frames < 20
     or v_valid_face_frames < 20
     or v_accepted_frames < 20
     or v_valid_face_frames > v_frames
     or v_accepted_frames > v_valid_face_frames
     or v_face_ratio < 0.48 then
    v_reason := 'Keep a single human face clearly inside the oval across every step.';
  elsif v_iris_ratio < 0.65 then
    v_reason := 'Both human eyes must remain clearly visible throughout the check.';
  elsif not (v_centered and v_turn_left and v_turn_right and v_smile) then
    v_reason := 'All guided poses (center, turn left, turn right, and smile) must be completed.';
  elsif abs(v_center_yaw) > 13 or v_left_yaw > -13 or v_right_yaw < 13 or v_yaw_sweep < 28 then
    v_reason := 'Complete opposing left and right head turns are required.';
  elsif v_baseline_smile > 0.38 or v_smile_score < 0.38 or v_smile_delta < 0.18 then
    v_reason := 'A clear natural smile transition from a relaxed face is required.';
  elsif v_nose_depth < 0.018 or v_cheek_swing < 0.035 then
    v_reason := 'Could not confirm a 3D human head turning. Flat images, screens, or objects cannot be verified.';
  elsif v_continuity < 0.70 then
    v_reason := 'Face consistency changed during the check. Please retry with one person in frame.';
  elsif v_lighting < 0.42 then
    v_reason := 'Lighting was too dim or uneven. Move toward softer light and try again.';
  elsif v_sharpness < 0.25 then
    v_reason := 'Camera focus was too blurry or covered. Clean your lens and try again.';
  elsif v_frame_var < 0.04 or v_motion < 0.42 then
    v_reason := 'Natural live movement was not detected. Make sure you are live in front of the camera.';
  elsif v_score < 0.70 then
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

-- Revoke any earlier verified ticks that did not pass the hardened v2 478-point 3D human face check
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
        and coalesce(va.challenge_summary->>'verifierVersion', '') ~ '^[0-9]{1,3}$'
        and (va.challenge_summary->>'verifierVersion')::integer >= 2
        and coalesce(va.challenge_summary->>'landmarkCount', '') ~ '^[0-9]{1,4}$'
        and (va.challenge_summary->>'landmarkCount')::integer >= 478
    );

  update public.member_settings ms
  set profile_extras = jsonb_set(
    jsonb_set(
      jsonb_set(
        coalesce(ms.profile_extras, '{}'::jsonb),
        '{isVerified}',
        'false'::jsonb,
        true
      ),
      '{verifiedAt}',
      '""'::jsonb,
      true
    ),
    '{verificationEngine}',
    '""'::jsonb,
    true
  )
  where coalesce((ms.profile_extras->>'isVerified')::boolean, false) is true
    and not exists (
      select 1
      from public.profiles p
      where p.id = ms.user_id
        and p.is_verified is true
    );
end $$;

notify pgrst, 'reload schema';
