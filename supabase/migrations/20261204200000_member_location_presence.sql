-- Private member presence and distance-aware discovery.
alter table public.profiles
  add column if not exists latitude double precision,
  add column if not exists longitude double precision,
  add column if not exists last_active_at timestamptz;

alter table public.profiles
  drop constraint if exists profiles_latitude_range_check,
  add constraint profiles_latitude_range_check check (latitude is null or latitude between -90 and 90),
  drop constraint if exists profiles_longitude_range_check,
  add constraint profiles_longitude_range_check check (longitude is null or longitude between -180 and 180);

create index if not exists profiles_last_active_at_idx on public.profiles (last_active_at desc);

create or replace function public.update_member_presence(p_latitude double precision default null, p_longitude double precision default null)
returns void language plpgsql security definer set search_path = ''
as $function$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'Authentication required'; end if;
  if (p_latitude is null) <> (p_longitude is null) then raise exception 'Latitude and longitude must be supplied together'; end if;
  if p_latitude is not null and (p_latitude not between -90 and 90 or p_longitude not between -180 and 180) then raise exception 'Invalid location coordinates'; end if;
  update public.profiles set last_active_at = now(),
    latitude = case when p_latitude is null then latitude else p_latitude end,
    longitude = case when p_longitude is null then longitude else p_longitude end
  where id = v_uid;
end;
$function$;
revoke all on function public.update_member_presence(double precision,double precision) from public, anon;
grant execute on function public.update_member_presence(double precision,double precision) to authenticated;

create or replace function public.get_discovery_feed()
returns jsonb language sql stable security definer set search_path = ''
as $function$
with viewer as (
  select p.id, p.gender, p.interested_in, p.latitude, p.longitude, coalesce(ms.preferences, '{}'::jsonb) as preferences
  from public.profiles p left join public.member_settings ms on ms.user_id = p.id
  where p.id = (select auth.uid())
),
people as (
  select p.*, coalesce(ms.profile_extras, '{}'::jsonb) as profile_extras,
    coalesce(ms.settings, '{}'::jsonb) as settings,
    case when (select latitude from viewer) is not null and (select longitude from viewer) is not null
      and p.latitude is not null and p.longitude is not null then
      6371.0 * 2 * asin(sqrt(
        power(sin(radians(p.latitude - (select latitude from viewer)) / 2), 2) +
        cos(radians((select latitude from viewer))) * cos(radians(p.latitude)) *
        power(sin(radians(p.longitude - (select longitude from viewer)) / 2), 2)
      )) else null end as distance_km
  from public.profiles p left join public.member_settings ms on ms.user_id = p.id
  where (select id from viewer) is not null and p.id <> (select id from viewer)
    and p.is_complete is true and p.birth_date is not null
    and p.birth_date <= current_date - interval '18 years'
    and p.birth_date >= current_date - interval '120 years'
    and coalesce(ms.settings->>'enableDiscovery', 'true') <> 'false'
    and (coalesce(ms.settings->>'visibility', 'standard') <> 'incognito'
      or exists (select 1 from public.likes l where l.from_user = p.id and l.to_user = (select id from viewer)))
    and not exists (select 1 from public.user_blocks b where
      (b.blocker_id = (select id from viewer) and b.blocked_id = p.id) or
      (b.blocker_id = p.id and b.blocked_id = (select id from viewer)))
)
select jsonb_build_object(
  'profile', (select jsonb_build_object('gender', gender, 'interested_in', interested_in, 'is_complete', true) from viewer),
  'people', coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', c.id, 'display_name', c.display_name,
      'age', extract(year from age(current_date::timestamp, c.birth_date::timestamp))::integer,
      'gender', c.gender, 'interested_in', c.interested_in, 'city', c.city, 'bio', c.bio, 'avatar_url', c.avatar_url,
      'interests', case when jsonb_typeof(c.profile_extras->'interests') = 'array' then c.profile_extras->'interests' else '[]'::jsonb end,
      'profile_extras', jsonb_build_object(
        'zodiac', nullif(c.profile_extras->>'zodiac',''), 'listening', nullif(c.profile_extras->>'listening',''),
        'topArtists', nullif(c.profile_extras->>'topArtists',''), 'currentlyInto', nullif(c.profile_extras->>'currentlyInto',''),
        'movieNight', nullif(c.profile_extras->>'movieNight',''), 'watching', nullif(c.profile_extras->>'watching',''),
        'rootingFor', nullif(c.profile_extras->>'rootingFor',''), 'playing', nullif(c.profile_extras->>'playing','')
      ),
      'last_active_at', case when coalesce(c.settings->>'activeStatus','true') <> 'false' then c.last_active_at else null end,
      'distance_km', c.distance_km,
      'boosted', case when coalesce(c.settings->>'boostExpiresAt','') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T'
        then (c.settings->>'boostExpiresAt')::timestamptz > now() else false end
    ) order by
      case when coalesce(c.settings->>'boostExpiresAt','') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T'
        and (c.settings->>'boostExpiresAt')::timestamptz > now() then 0 else 1 end,
      c.distance_km nulls last, c.created_at desc)
    from people c
    where coalesce((select preferences->>'distanceOnlyInRange' from viewer),'true') <> 'true'
      or c.distance_km is null
      or c.distance_km <= case when coalesce((select preferences->>'maxDistance' from viewer),'') ~ '^[0-9]+(\\.[0-9]+)?
        then ((select preferences->>'maxDistance' from viewer))::double precision else 50 end
  ), '[]'::jsonb),
  'liked_ids', coalesce((select jsonb_agg(l.to_user) from public.likes l where l.from_user = (select id from viewer)), '[]'::jsonb),
  'blocked_ids', coalesce((select jsonb_agg(b.blocked_id) from public.user_blocks b where b.blocker_id = (select id from viewer)), '[]'::jsonb),
  'passed_ids', coalesce((select jsonb_agg(p.passed_user_id) from public.user_passes p where p.user_id = (select id from viewer)), '[]'::jsonb)
)
where (select auth.uid()) is not null;
$function$;
revoke all on function public.get_discovery_feed() from public, anon;
grant execute on function public.get_discovery_feed() to authenticated;

        then ((select preferences->>'maxDistance' from viewer))::double precision else 50 end
  ), '[]'::jsonb),
  'liked_ids', coalesce((select jsonb_agg(l.to_user) from public.likes l where l.from_user = (select id from viewer)), '[]'::jsonb),
  'blocked_ids', coalesce((select jsonb_agg(b.blocked_id) from public.user_blocks b where b.blocker_id = (select id from viewer)), '[]'::jsonb),
  'passed_ids', coalesce((select jsonb_agg(p.passed_user_id) from public.user_passes p where p.user_id = (select id from viewer)), '[]'::jsonb)
)
where (select auth.uid()) is not null;
$function$;
revoke all on function public.get_discovery_feed() from public, anon;
grant execute on function public.get_discovery_feed() to authenticated;
