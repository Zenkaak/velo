-- Automated Live Video Verification schema, tamper-protection triggers,
-- server-validated RPC, and real is_verified propagation in discovery & likes feeds.

-- 1. Add verification status columns to public.profiles
alter table public.profiles
  add column if not exists is_verified boolean not null default false;

alter table public.profiles
  add column if not exists verified_at timestamptz;

create index if not exists profiles_verified_idx
  on public.profiles (id)
  where is_verified = true;

-- 2. Audit log table for automated video liveness checks (stores no raw video)
create table if not exists public.verification_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  status text not null check (status in ('verified', 'rejected')),
  liveness_score numeric(4, 3) not null check (liveness_score >= 0 and liveness_score <= 1),
  duration_ms integer not null check (duration_ms >= 0 and duration_ms <= 600000),
  frame_hash text not null check (frame_hash ~ '^[a-f0-9]{64}$'),
  challenge_summary jsonb not null default '{}'::jsonb,
  failure_reason text,
  created_at timestamptz not null default now()
);

create index if not exists verification_attempts_user_recent_idx
  on public.verification_attempts (user_id, created_at desc);

create unique index if not exists verification_attempts_user_hash_uidx
  on public.verification_attempts (user_id, frame_hash);

alter table public.verification_attempts enable row level security;

do $$
declare
  r record;
begin
  for r in
    select policyname
    from pg_policies
    where schemaname = 'public'
      and tablename = 'verification_attempts'
  loop
    execute format('drop policy if exists %I on public.verification_attempts', r.policyname);
  end loop;
end $$;

create policy verification_attempts_select_own
  on public.verification_attempts
  for select
  to authenticated
  using (user_id = (select auth.uid()));

revoke insert, update, delete on public.verification_attempts from public, anon, authenticated;
grant select on public.verification_attempts to authenticated;

-- 3. Prevent direct client tampering of is_verified / verified_at on public.profiles
create or replace function public.protect_profile_verification_fields()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if (new.is_verified is distinct from old.is_verified)
     or (new.verified_at is distinct from old.verified_at) then
    if coalesce(current_setting('velo.verification_rpc', true), '') <> '1'
       and coalesce(auth.role(), '') <> 'service_role'
       and current_user not in ('postgres', 'supabase_admin') then
      new.is_verified := old.is_verified;
      new.verified_at := old.verified_at;
    end if;
  end if;
  return new;
end;
$function$;

drop trigger if exists trg_protect_profile_verification on public.profiles;
create trigger trg_protect_profile_verification
  before update on public.profiles
  for each row
  execute function public.protect_profile_verification_fields();

-- Keep profile_extras.isVerified synced to profiles.is_verified on direct member_settings writes
create or replace function public.protect_member_settings_verification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_verified boolean := false;
  v_verified_at timestamptz := null;
begin
  if coalesce(current_setting('velo.verification_rpc', true), '') <> '1'
     and coalesce(auth.role(), '') <> 'service_role'
     and current_user not in ('postgres', 'supabase_admin')
     and new.profile_extras is not null then
    select coalesce(p.is_verified, false), p.verified_at
      into v_verified, v_verified_at
    from public.profiles p
    where p.id = new.user_id;

    new.profile_extras := jsonb_set(
      jsonb_set(
        coalesce(new.profile_extras, '{}'::jsonb),
        '{isVerified}',
        to_jsonb(coalesce(v_verified, false)),
        true
      ),
      '{verifiedAt}',
      to_jsonb(coalesce(to_char(v_verified_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'), '')),
      true
    );
  end if;
  return new;
end;
$function$;

drop trigger if exists trg_protect_member_settings_verification on public.member_settings;
create trigger trg_protect_member_settings_verification
  before insert or update on public.member_settings
  for each row
  execute function public.protect_member_settings_verification();

-- 4. Automated verification RPC with rate limiting, replay protection, and threshold checks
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

  if v_duration < 2500 or v_duration > 120000 then
    v_reason := 'Verification recording duration was out of range. Please try again naturally.';
  elsif v_frames < 12 then
    v_reason := 'Not enough live camera frames were captured. Keep your camera steady and retry.';
  elsif not (v_centered and v_turn_left and v_turn_right and v_smile) then
    v_reason := 'All guided poses (center, turn left, turn right, and smile) must be completed.';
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
      'verifiedAt', to_char(v_now at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
    )
  )
  on conflict (user_id) do update
  set profile_extras = jsonb_set(
    jsonb_set(
      coalesce(public.member_settings.profile_extras, '{}'::jsonb),
      '{isVerified}',
      'true'::jsonb,
      true
    ),
    '{verifiedAt}',
    to_jsonb(to_char(v_now at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')),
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

-- 5. Update get_discovery_feed to expose real is_verified & filter verified Explore strictly by video verification
create or replace function public.get_discovery_feed(
  p_limit integer default 60,
  p_offset integer default 0,
  p_feed_tag text default null,
  p_explore_id text default null
)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $function$
with params as (
  select
    least(greatest(coalesce(p_limit, 60), 1), 120) as lim,
    greatest(coalesce(p_offset, 0), 0) as off,
    lower(coalesce(nullif(trim(p_feed_tag), ''), 'foryou')) as feed_tag,
    lower(coalesce(trim(p_explore_id), '')) as explore_id
),
viewer_raw as (
  select
    p.id,
    p.gender,
    p.interested_in,
    p.city,
    p.avatar_url,
    p.latitude,
    p.longitude,
    p.is_complete,
    coalesce(p.is_verified, false) as is_verified,
    coalesce(ms.preferences, '{}'::jsonb) as preferences,
    coalesce(ms.settings, '{}'::jsonb) as settings
  from public.profiles p
  left join public.member_settings ms on ms.user_id = p.id
  where p.id = (select auth.uid())
),
viewer as (
  select
    vr.*,
    case lower(trim(coalesce(vr.preferences->>'lookingForAudience', '')))
      when 'women' then array['women']::text[]
      when 'men' then array['men']::text[]
      when 'non-binary' then array['non-binary']::text[]
      when 'everyone' then array['everyone']::text[]
      else coalesce(vr.interested_in, '{}'::text[])
    end as effective_interested_in,
    case
      when coalesce(vr.preferences->>'maxDistance', '') ~ '^[0-9]+([.][0-9]+)?$' then
        greatest(1.0, least(800.0, (vr.preferences->>'maxDistance')::double precision))
        * case when lower(coalesce(vr.settings->>'distanceUnit', 'mi')) = 'km' then 1.0 else 1.60934 end
      else
        50.0 * case when lower(coalesce(vr.settings->>'distanceUnit', 'mi')) = 'km' then 1.0 else 1.60934 end
    end as max_distance_km,
    coalesce(vr.preferences->>'distanceOnlyInRange', 'true') = 'true' as strict_distance,
    case
      when coalesce(vr.preferences->>'ageMin', '') ~ '^[0-9]+$'
      then greatest(18, least(99, (vr.preferences->>'ageMin')::integer))
      else 18
    end as pref_age_min,
    case
      when coalesce(vr.preferences->>'ageMax', '') ~ '^[0-9]+$'
      then greatest(18, least(100, (vr.preferences->>'ageMax')::integer))
      else 65
    end as pref_age_max,
    coalesce(vr.preferences->>'ageOnlyInRange', 'true') = 'true' as strict_age,
    lower(trim(coalesce(vr.preferences->>'cityFilter', ''))) as pref_city,
    case
      when coalesce(vr.preferences->>'minPhotos', '') ~ '^[0-9]+$'
      then greatest(1, least(6, (vr.preferences->>'minPhotos')::integer))
      else 1
    end as pref_min_photos,
    coalesce(vr.preferences->>'hasBioOnly', 'false') = 'true' as pref_has_bio,
    lower(trim(coalesce(vr.preferences->>'sortOrder', 'recommended'))) as pref_sort,
    lower(trim(coalesce(vr.preferences->>'lookingForGoal', ''))) as pref_goal,
    lower(trim(coalesce(vr.preferences->>'zodiac', ''))) as pref_zodiac,
    lower(trim(coalesce(vr.preferences->>'education', ''))) as pref_education,
    lower(trim(coalesce(vr.preferences->>'familyPlans', ''))) as pref_family_plans,
    lower(trim(coalesce(vr.preferences->>'communicationStyle', ''))) as pref_comm,
    lower(trim(coalesce(vr.preferences->>'loveStyle', ''))) as pref_love,
    lower(trim(coalesce(vr.preferences->>'pets', ''))) as pref_pets,
    lower(trim(coalesce(vr.preferences->>'drinking', ''))) as pref_drinking,
    lower(trim(coalesce(vr.preferences->>'smoking', ''))) as pref_smoking,
    lower(trim(coalesce(vr.preferences->>'workout', ''))) as pref_workout,
    lower(trim(coalesce(vr.preferences->>'socialMedia', ''))) as pref_social,
    case
      when jsonb_typeof(vr.preferences->'selectedLanguages') = 'array'
      then vr.preferences->'selectedLanguages'
      else '[]'::jsonb
    end as pref_languages,
    case
      when jsonb_typeof(vr.preferences->'selectedInterests') = 'array'
      then vr.preferences->'selectedInterests'
      else '[]'::jsonb
    end as pref_interests
  from viewer_raw vr
),
base_candidates as (
  select
    p.id,
    p.display_name,
    extract(year from age(current_date::timestamp, p.birth_date::timestamp))::integer as age,
    p.gender,
    p.interested_in,
    p.city,
    p.bio,
    p.avatar_url,
    coalesce(p.is_verified, false) as is_verified,
    p.created_at,
    p.last_active_at,
    coalesce(ms.profile_extras, '{}'::jsonb) as profile_extras,
    coalesce(ms.settings, '{}'::jsonb) as settings,
    (case when nullif(trim(coalesce(p.avatar_url, '')), '') is not null then 1 else 0 end)
      + coalesce(jsonb_array_length(
          case when jsonb_typeof(ms.profile_extras->'extraPhotos') = 'array'
          then ms.profile_extras->'extraPhotos'
          else '[]'::jsonb end
        ), 0) as photo_count,
    case
      when v.latitude is not null and v.longitude is not null
        and p.latitude is not null and p.longitude is not null
      then
        6371.0 * 2 * asin(least(1.0, sqrt(
          power(sin(radians(p.latitude - v.latitude) / 2), 2) +
          cos(radians(v.latitude)) * cos(radians(p.latitude)) *
          power(sin(radians(p.longitude - v.longitude) / 2), 2)
        )))
      else null
    end as distance_km,
    case
      when coalesce(ms.settings->>'boostExpiresAt', '') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T'
      then (ms.settings->>'boostExpiresAt')::timestamptz > now()
      else false
    end as boosted
  from public.profiles p
  cross join viewer v
  left join public.member_settings ms on ms.user_id = p.id
  where v.id is not null
    and p.id <> v.id
    and p.is_complete is true
    and p.birth_date is not null
    and p.birth_date <= current_date - interval '18 years'
    and p.birth_date >= current_date - interval '120 years'
    and coalesce(ms.settings->>'enableDiscovery', 'true') <> 'false'
    and (
      'everyone' = any(v.effective_interested_in)
      or (p.gender = 'man' and 'men' = any(v.effective_interested_in))
      or (p.gender = 'woman' and 'women' = any(v.effective_interested_in))
      or (p.gender = 'non-binary' and 'non-binary' = any(v.effective_interested_in))
      or coalesce(array_length(v.effective_interested_in, 1), 0) = 0
    )
    and (
      'everyone' = any(coalesce(p.interested_in, '{}'::text[]))
      or (v.gender = 'man' and 'men' = any(coalesce(p.interested_in, '{}'::text[])))
      or (v.gender = 'woman' and 'women' = any(coalesce(p.interested_in, '{}'::text[])))
      or (v.gender = 'non-binary' and 'non-binary' = any(coalesce(p.interested_in, '{}'::text[])))
      or v.gender is null
    )
    and (
      coalesce(ms.settings->>'visibility', 'standard') <> 'incognito'
      or exists (
        select 1 from public.likes l
        where l.from_user = p.id and l.to_user = v.id
      )
    )
    and not exists (
      select 1 from public.user_blocks b
      where (b.blocker_id = v.id and b.blocked_id = p.id)
         or (b.blocker_id = p.id and b.blocked_id = v.id)
    )
    and not exists (
      select 1 from public.likes l
      where l.from_user = v.id and l.to_user = p.id
    )
    and not exists (
      select 1 from public.user_passes up
      where up.user_id = v.id and up.passed_user_id = p.id
    )
),
pref_filtered as (
  select
    c.*,
    case
      when c.distance_km is null then 0
      when c.distance_km <= v.max_distance_km then 0
      else 1
    end as out_of_distance_rank,
    case
      when c.age between v.pref_age_min and greatest(v.pref_age_min, v.pref_age_max) then 0
      else 1
    end as out_of_age_rank,
    lower(
      coalesce(c.profile_extras->>'relationshipGoal', '') || ' ' ||
      coalesce(c.profile_extras->>'currentlyInto', '') || ' ' ||
      coalesce(c.profile_extras->>'familyPlans', '') || ' ' ||
      coalesce(c.profile_extras->>'pets', '') || ' ' ||
      coalesce(c.profile_extras->>'workout', '') || ' ' ||
      coalesce(c.profile_extras->>'movieNight', '') || ' ' ||
      coalesce(c.profile_extras->>'watching', '') || ' ' ||
      coalesce(c.profile_extras->>'playing', '') || ' ' ||
      coalesce(c.profile_extras->>'listening', '') || ' ' ||
      coalesce(c.profile_extras->'interests', '[]'::jsonb)::text || ' ' ||
      coalesce(c.bio, '')
    ) as search_blob
  from base_candidates c
  cross join viewer v
  where
    (not v.strict_distance or c.distance_km is null or c.distance_km <= v.max_distance_km)
    and (not v.strict_age or c.age between v.pref_age_min and greatest(v.pref_age_min, v.pref_age_max))
    and (v.pref_city = '' or strpos(lower(coalesce(c.city, '')), v.pref_city) > 0)
    and (v.pref_min_photos <= 1 or c.photo_count >= v.pref_min_photos)
    and (not v.pref_has_bio or length(trim(coalesce(c.bio, ''))) >= 35)
    and (v.pref_goal = '' or strpos(lower(coalesce(c.profile_extras->>'relationshipGoal', '')), v.pref_goal) > 0)
    and (v.pref_zodiac = '' or strpos(lower(coalesce(c.profile_extras->>'zodiac', '')), v.pref_zodiac) > 0)
    and (v.pref_education = '' or lower(trim(coalesce(c.profile_extras->>'education', ''))) = v.pref_education)
    and (v.pref_family_plans = '' or lower(trim(coalesce(c.profile_extras->>'familyPlans', ''))) = v.pref_family_plans)
    and (v.pref_comm = '' or lower(trim(coalesce(c.profile_extras->>'communicationStyle', ''))) = v.pref_comm)
    and (v.pref_love = '' or lower(trim(coalesce(c.profile_extras->>'loveStyle', ''))) = v.pref_love)
    and (v.pref_pets = '' or lower(trim(coalesce(c.profile_extras->>'pets', ''))) = v.pref_pets)
    and (v.pref_drinking = '' or lower(trim(coalesce(c.profile_extras->>'drinking', ''))) = v.pref_drinking)
    and (v.pref_smoking = '' or lower(trim(coalesce(c.profile_extras->>'smoking', ''))) = v.pref_smoking)
    and (v.pref_workout = '' or lower(trim(coalesce(c.profile_extras->>'workout', ''))) = v.pref_workout)
    and (v.pref_social = '' or lower(trim(coalesce(c.profile_extras->>'socialMedia', ''))) = v.pref_social)
    and (
      jsonb_array_length(v.pref_languages) = 0
      or exists (
        select 1
        from jsonb_array_elements_text(v.pref_languages) as want_lang(val)
        join jsonb_array_elements_text(
          case when jsonb_typeof(c.profile_extras->'languages') = 'array'
          then c.profile_extras->'languages'
          else '[]'::jsonb end
        ) as has_lang(val)
          on lower(trim(has_lang.val)) = lower(trim(want_lang.val))
      )
    )
    and (
      jsonb_array_length(v.pref_interests) = 0
      or exists (
        select 1
        from jsonb_array_elements_text(v.pref_interests) as want_int(val)
        join jsonb_array_elements_text(
          case when jsonb_typeof(c.profile_extras->'interests') = 'array'
          then c.profile_extras->'interests'
          else '[]'::jsonb end
        ) as has_int(val)
          on strpos(lower(trim(has_int.val)), lower(trim(want_int.val))) > 0
      )
    )
),
explore_summary as (
  select
    count(*)::integer as total_all,
    count(*) filter (where search_blob ~ '(coffee|café|cafe|espresso|brunch)')::integer as coffee_count,
    count(*) filter (where search_blob ~ '(date night|dinner|wine|cocktail|rooftop|short-term|jazz)')::integer as datenight_count,
    count(*) filter (where search_blob ~ '(long-term|life partner)')::integer as longterm_count,
    count(*) filter (where search_blob ~ '(serious|commitment|marriage|long-term)')::integer as commitment_count,
    count(*) filter (where search_blob ~ '(thrill|adventure|safari|hiking|road trip|skydiv|climb)')::integer as thrill_count,
    count(*) filter (where search_blob ~ '(nature|outdoor|hike|hiking|beach|garden|park|camp)')::integer as nature_count,
    count(*) filter (where last_active_at >= now() - interval '6 hours' or search_blob ~ '(free tonight|tonight|spontaneous)')::integer as freetonight_count,
    count(*) filter (where search_blob ~ '(short-term|spontaneous|casual|fun)')::integer as shortterm_count,
    count(*) filter (where search_blob ~ '(new friends|friends|community|hangout)')::integer as newfriends_count,
    count(*) filter (where is_verified is true)::integer as verified_count,
    count(*) filter (where lower(coalesce(profile_extras->>'familyPlans', '')) ~ '(want|open)')::integer as wantskids_count,
    count(*) filter (where search_blob ~ '(travel|flight|coast|safari|explore|passport|road)')::integer as travel_count,
    count(*) filter (where search_blob ~ '(movie|cinema|series|netflix|watch|film|documentary|show)')::integer as binge_count,
    count(*) filter (where lower(coalesce(profile_extras->>'workout', '')) in ('everyday', 'often') or search_blob ~ '(fitness|gym|run|yoga|pilates|swim|sport|tennis|cycling)')::integer as sporty_count,
    count(*) filter (where search_blob ~ '(art|design|music|photo|paint|write|creative|fashion|gallery|pottery|architect|curator)')::integer as creatives_count,
    count(*) filter (where search_blob ~ '(food|cook|bake|culinary|restaurant|chef|brunch|sushi|dining)')::integer as foodies_count,
    count(*) filter (where search_blob ~ '(wellness|yoga|pilates|spa|meditat|journal|read|self care|tea)')::integer as selfcare_count,
    count(*) filter (where search_blob ~ '(game|gaming|playstation|xbox|nintendo|chess|board game|fifa|valorant|mario)')::integer as gamers_count,
    count(*) filter (where lower(coalesce(profile_extras->>'pets', '')) ~ '(dog|cat|pet|bird)' and lower(coalesce(profile_extras->>'pets', '')) !~ 'pet-free')::integer as animalparents_count
  from pref_filtered
),
top_city as (
  select trim(city) as city_name, count(*)::integer as city_count
  from pref_filtered
  where nullif(trim(city), '') is not null
  group by trim(city)
  order by count(*) desc, trim(city) asc
  limit 1
),
tag_filtered as (
  select c.*
  from pref_filtered c
  cross join params pr
  where (
    pr.feed_tag not in ('music', 'astrology', 'recent')
    or (
      pr.feed_tag = 'music' and (
        nullif(trim(c.profile_extras->>'listening'), '') is not null
        or nullif(trim(c.profile_extras->>'topArtists'), '') is not null
        or c.search_blob ~ '(music|jazz|soul|afro|concert|vinyl|r&b)'
      )
    )
    or (
      pr.feed_tag = 'astrology' and nullif(trim(c.profile_extras->>'zodiac'), '') is not null
    )
    or (
      pr.feed_tag = 'recent'
      and coalesce(c.settings->>'activeStatus', 'true') <> 'false'
      and c.last_active_at >= now() - interval '24 hours'
    )
  )
  and (
    pr.explore_id = ''
    or (pr.explore_id = 'coffee' and c.search_blob ~ '(coffee|café|cafe|espresso|brunch)')
    or (pr.explore_id = 'datenight' and c.search_blob ~ '(date night|dinner|wine|cocktail|rooftop|short-term|jazz)')
    or (pr.explore_id = 'longterm' and c.search_blob ~ '(long-term|life partner)')
    or (pr.explore_id = 'commitment' and c.search_blob ~ '(serious|commitment|marriage|long-term)')
    or (pr.explore_id = 'thrill' and c.search_blob ~ '(thrill|adventure|safari|hiking|road trip|skydiv|climb)')
    or (pr.explore_id = 'nature' and c.search_blob ~ '(nature|outdoor|hike|hiking|beach|garden|park|camp)')
    or (pr.explore_id = 'freetonight' and (c.last_active_at >= now() - interval '6 hours' or c.search_blob ~ '(free tonight|tonight|spontaneous)'))
    or (pr.explore_id in ('shortterm', 'spontaneous') and c.search_blob ~ '(short-term|spontaneous|casual|fun)')
    or (pr.explore_id = 'newfriends' and c.search_blob ~ '(new friends|friends|community|hangout)')
    or (pr.explore_id = 'verified' and c.is_verified is true)
    or (pr.explore_id = 'wantskids' and lower(coalesce(c.profile_extras->>'familyPlans', '')) ~ '(want|open)')
    or (pr.explore_id = 'travel' and c.search_blob ~ '(travel|flight|coast|safari|explore|passport|road)')
    or (pr.explore_id = 'binge' and c.search_blob ~ '(movie|cinema|series|netflix|watch|film|documentary|show)')
    or (pr.explore_id = 'sporty' and (lower(coalesce(c.profile_extras->>'workout', '')) in ('everyday', 'often') or c.search_blob ~ '(fitness|gym|run|yoga|pilates|swim|sport|tennis|cycling)'))
    or (pr.explore_id = 'creatives' and c.search_blob ~ '(art|design|music|photo|paint|write|creative|fashion|gallery|pottery|architect|curator)')
    or (pr.explore_id = 'foodies' and c.search_blob ~ '(food|cook|bake|culinary|restaurant|chef|brunch|sushi|dining)')
    or (pr.explore_id = 'selfcare' and c.search_blob ~ '(wellness|yoga|pilates|spa|meditat|journal|read|self care|tea)')
    or (pr.explore_id = 'gamers' and c.search_blob ~ '(game|gaming|playstation|xbox|nintendo|chess|board game|fifa|valorant|mario)')
    or (pr.explore_id = 'animalparents' and lower(coalesce(c.profile_extras->>'pets', '')) ~ '(dog|cat|pet|bird)' and lower(coalesce(c.profile_extras->>'pets', '')) !~ 'pet-free')
    or (pr.explore_id like 'city:%' and lower(trim(c.city)) = substring(pr.explore_id from 6))
  )
),
paged as (
  select
    c.*,
    count(*) over()::integer as total_matching
  from tag_filtered c
  cross join params pr
  cross join viewer v
  order by
    c.out_of_distance_rank asc,
    c.out_of_age_rank asc,
    case when v.pref_sort = 'age-youngest' then c.age end asc nulls last,
    case when v.pref_sort = 'age-oldest' then c.age end desc nulls last,
    case when v.pref_sort = 'name' then lower(coalesce(c.display_name, '')) end asc nulls last,
    case when c.boosted then 0 else 1 end,
    case when pr.feed_tag = 'recent' then c.last_active_at end desc nulls last,
    c.distance_km asc nulls last,
    c.last_active_at desc nulls last,
    c.created_at desc
  limit (select lim from params)
  offset (select off from params)
)
select jsonb_build_object(
  'profile', (
    select jsonb_build_object(
      'gender', gender,
      'interested_in', effective_interested_in,
      'is_complete', is_complete,
      'is_verified', is_verified,
      'city', city,
      'avatar_url', avatar_url,
      'has_location', (latitude is not null and longitude is not null)
    )
    from viewer
  ),
  'total_available', coalesce((select max(total_matching) from paged), 0),
  'explore_counts', (
    select jsonb_build_object(
      'all', es.total_all,
      'coffee', es.coffee_count,
      'datenight', es.datenight_count,
      'longterm', es.longterm_count,
      'commitment', es.commitment_count,
      'thrill', es.thrill_count,
      'nature', es.nature_count,
      'freetonight', es.freetonight_count,
      'shortterm', es.shortterm_count,
      'spontaneous', es.shortterm_count,
      'newfriends', es.newfriends_count,
      'verified', es.verified_count,
      'wantskids', es.wantskids_count,
      'travel', es.travel_count,
      'binge', es.binge_count,
      'sporty', es.sporty_count,
      'creatives', es.creatives_count,
      'foodies', es.foodies_count,
      'selfcare', es.selfcare_count,
      'gamers', es.gamers_count,
      'animalparents', es.animalparents_count,
      'top_city', (select city_name from top_city),
      'top_city_count', coalesce((select city_count from top_city), 0)
    )
    from explore_summary es
  ),
  'people', coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'id', c.id,
        'display_name', c.display_name,
        'age', c.age,
        'gender', c.gender,
        'interested_in', c.interested_in,
        'city', c.city,
        'bio', c.bio,
        'avatar_url', c.avatar_url,
        'is_verified', c.is_verified,
        'extra_photos', case
          when jsonb_typeof(c.profile_extras->'extraPhotos') = 'array'
          then c.profile_extras->'extraPhotos'
          else '[]'::jsonb
        end,
        'interests', case
          when jsonb_typeof(c.profile_extras->'interests') = 'array'
          then c.profile_extras->'interests'
          else '[]'::jsonb
        end,
        'profile_extras', jsonb_build_object(
          'height', nullif(c.profile_extras->>'height', ''),
          'jobTitle', nullif(c.profile_extras->>'jobTitle', ''),
          'relationshipGoal', nullif(c.profile_extras->>'relationshipGoal', ''),
          'languages', case when jsonb_typeof(c.profile_extras->'languages') = 'array' then c.profile_extras->'languages' else null end,
          'photoPromptTitle', nullif(c.profile_extras->>'photoPromptTitle', ''),
          'photoPromptCaption', nullif(c.profile_extras->>'photoPromptCaption', ''),
          'prompt3Title', nullif(c.profile_extras->>'prompt3Title', ''),
          'prompt3Answer', nullif(c.profile_extras->>'prompt3Answer', ''),
          'zodiac', nullif(c.profile_extras->>'zodiac', ''),
          'education', nullif(c.profile_extras->>'education', ''),
          'familyPlans', nullif(c.profile_extras->>'familyPlans', ''),
          'communicationStyle', nullif(c.profile_extras->>'communicationStyle', ''),
          'loveStyle', nullif(c.profile_extras->>'loveStyle', ''),
          'pets', nullif(c.profile_extras->>'pets', ''),
          'drinking', nullif(c.profile_extras->>'drinking', ''),
          'smoking', nullif(c.profile_extras->>'smoking', ''),
          'workout', nullif(c.profile_extras->>'workout', ''),
          'socialMedia', nullif(c.profile_extras->>'socialMedia', ''),
          'listening', nullif(c.profile_extras->>'listening', ''),
          'topArtists', nullif(c.profile_extras->>'topArtists', ''),
          'currentlyInto', nullif(c.profile_extras->>'currentlyInto', ''),
          'movieNight', nullif(c.profile_extras->>'movieNight', ''),
          'watching', nullif(c.profile_extras->>'watching', ''),
          'rootingFor', nullif(c.profile_extras->>'rootingFor', ''),
          'playing', nullif(c.profile_extras->>'playing', ''),
          'isVerified', c.is_verified
        ),
        'last_active_at', case
          when coalesce(c.settings->>'activeStatus', 'true') <> 'false'
          then c.last_active_at
          else null
        end,
        'distance_km', c.distance_km,
        'boosted', c.boosted
      )
    )
    from paged c
  ), '[]'::jsonb),
  'liked_ids', coalesce((
    select jsonb_agg(l.to_user)
    from public.likes l
    where l.from_user = (select id from viewer)
  ), '[]'::jsonb),
  'blocked_ids', coalesce((
    select jsonb_agg(b.blocked_id)
    from public.user_blocks b
    where b.blocker_id = (select id from viewer)
  ), '[]'::jsonb),
  'passed_ids', coalesce((
    select jsonb_agg(up.passed_user_id)
    from public.user_passes up
    where up.user_id = (select id from viewer)
  ), '[]'::jsonb)
)
where (select auth.uid()) is not null;
$function$;

revoke all on function public.get_discovery_feed(integer, integer, text, text) from public, anon;
grant execute on function public.get_discovery_feed(integer, integer, text, text) to authenticated;

-- 6. Include real is_verified in get_likes_alerts_feed
create or replace function public.get_likes_alerts_feed()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $function$
with me as (
  select p.id, p.gender, p.interested_in, p.latitude, p.longitude
  from public.profiles p
  where p.id = auth.uid()
),
pending as (
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', p.id,
    'display_name', p.display_name,
    'age', extract(year from age(current_date::timestamp, p.birth_date::timestamp))::integer,
    'liked_at', l.created_at,
    'is_priority', coalesce(l.is_priority, false),
    'is_verified', coalesce(p.is_verified, false),
    'gender', p.gender,
    'interested_in', p.interested_in,
    'city', p.city,
    'bio', p.bio,
    'avatar_url', p.avatar_url,
    'distance_km', case
      when m.latitude is not null and m.longitude is not null
        and p.latitude is not null and p.longitude is not null
      then
        6371.0 * 2 * asin(least(1.0, sqrt(
          power(sin(radians(p.latitude - m.latitude) / 2), 2) +
          cos(radians(m.latitude)) * cos(radians(p.latitude)) *
          power(sin(radians(p.longitude - m.longitude) / 2), 2)
        )))
      else null
    end,
    'last_active_at', case when coalesce(ms.settings->>'activeStatus', 'true') <> 'false' then p.last_active_at else null end,
    'extra_photos', case when jsonb_typeof(ms.profile_extras->'extraPhotos') = 'array' then ms.profile_extras->'extraPhotos' else '[]'::jsonb end,
    'interests', case when jsonb_typeof(ms.profile_extras->'interests') = 'array' then ms.profile_extras->'interests' else '[]'::jsonb end,
    'profile_extras', coalesce(ms.profile_extras, '{}'::jsonb),
    'first_impression', (
      select fi.body from public.first_impressions fi
      where fi.sender_id = l.from_user and fi.recipient_id = l.to_user
      order by fi.created_at desc limit 1
    )
  ) order by coalesce(l.is_priority, false) desc, l.created_at desc), '[]'::jsonb) as value
  from public.likes l
  cross join me m
  join public.profiles p on p.id = l.from_user
  left join public.member_settings ms on ms.user_id = p.id
  where l.to_user = m.id
    and p.is_complete is true
    and p.birth_date is not null
    and not exists (select 1 from public.likes sent where sent.from_user = m.id and sent.to_user = l.from_user)
    and not exists (select 1 from public.user_passes pass where pass.user_id = m.id and pass.passed_user_id = l.from_user)
    and not exists (
      select 1 from public.user_blocks b
      where (b.blocker_id = m.id and b.blocked_id = l.from_user)
         or (b.blocker_id = l.from_user and b.blocked_id = m.id)
    )
),
alerts as (
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', n.id, 'actor_id', n.actor_id, 'match_id', n.match_id,
    'notification_type', n.notification_type, 'created_at', n.created_at, 'read_at', n.read_at,
    'actor', case when p.id is null then null else jsonb_build_object(
      'id', p.id, 'display_name', p.display_name, 'avatar_url', p.avatar_url
    ) end
  ) order by n.created_at desc), '[]'::jsonb) as value
  from (
    select * from public.notifications
    where recipient_id = (select id from me)
    order by created_at desc limit 50
  ) n
  left join public.profiles p on p.id = n.actor_id
)
select case when not exists (select 1 from me) then null else jsonb_build_object(
  'profile', coalesce((select jsonb_build_object('gender', gender, 'interested_in', interested_in) from me), jsonb_build_object('gender', null, 'interested_in', '[]'::jsonb)),
  'pending_likes', (select value from pending),
  'notifications', (select value from alerts)
) end;
$function$;

revoke all on function public.get_likes_alerts_feed() from public, anon;
grant execute on function public.get_likes_alerts_feed() to authenticated;

notify pgrst, 'reload schema';
