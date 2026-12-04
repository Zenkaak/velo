-- Performance indexes and enriched RPCs for fast discovery, likes, matches, and profile details.

create index if not exists profiles_discovery_active_idx
  on public.profiles (last_active_at desc nulls last, created_at desc)
  where is_complete is true and birth_date is not null;

create index if not exists likes_from_to_idx
  on public.likes (from_user, to_user);

create index if not exists user_blocks_pair_idx
  on public.user_blocks (blocker_id, blocked_id);

create index if not exists first_impressions_sender_recipient_idx
  on public.first_impressions (sender_id, recipient_id, created_at desc);

drop function if exists public.get_discovery_feed();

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
viewer as (
  select
    p.id,
    p.gender,
    p.interested_in,
    p.city,
    p.latitude,
    p.longitude,
    p.is_complete,
    coalesce(ms.preferences, '{}'::jsonb) as preferences
  from public.profiles p
  left join public.member_settings ms on ms.user_id = p.id
  where p.id = (select auth.uid())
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
    p.created_at,
    p.last_active_at,
    coalesce(ms.profile_extras, '{}'::jsonb) as profile_extras,
    coalesce(ms.settings, '{}'::jsonb) as settings,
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
      'everyone' = any(coalesce(v.interested_in, '{}'::text[]))
      or (p.gender = 'man' and 'men' = any(coalesce(v.interested_in, '{}'::text[])))
      or (p.gender = 'woman' and 'women' = any(coalesce(v.interested_in, '{}'::text[])))
      or (p.gender = 'non-binary' and 'non-binary' = any(coalesce(v.interested_in, '{}'::text[])))
      or coalesce(array_length(v.interested_in, 1), 0) = 0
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
distance_filtered as (
  select c.*
  from base_candidates c
  cross join viewer v
  where coalesce(v.preferences->>'distanceOnlyInRange', 'true') <> 'true'
    or c.distance_km is null
    or c.distance_km <= case
      when coalesce(v.preferences->>'maxDistance', '') ~ '^[0-9]+([.][0-9]+)?$'
      then (v.preferences->>'maxDistance')::double precision
      else 50
    end
),
explore_summary as (
  select
    count(*)::integer as total_all,
    count(*) filter (
      where lower(coalesce(profile_extras->>'relationshipGoal', '')) like '%coffee%'
         or exists (
           select 1 from jsonb_array_elements_text(
             case when jsonb_typeof(profile_extras->'interests') = 'array' then profile_extras->'interests' else '[]'::jsonb end
           ) i where lower(i) like '%coffee%' or lower(i) like '%brunch%'
         )
    )::integer as coffee_count,
    count(*) filter (
      where lower(coalesce(profile_extras->>'relationshipGoal', '')) like '%date night%'
         or lower(coalesce(profile_extras->>'relationshipGoal', '')) like '%short%'
         or char_length(trim(coalesce(bio, ''))) >= 60
    )::integer as datenight_count,
    count(*) filter (
      where lower(coalesce(profile_extras->>'relationshipGoal', '')) like '%long-term%'
         or lower(coalesce(profile_extras->>'relationshipGoal', '')) like '%life%'
    )::integer as longterm_count,
    count(*) filter (
      where lower(coalesce(profile_extras->>'relationshipGoal', '')) like '%serious%'
         or lower(coalesce(profile_extras->>'relationshipGoal', '')) like '%marriage%'
         or lower(coalesce(profile_extras->>'relationshipGoal', '')) like '%commitment%'
    )::integer as commitment_count,
    count(*) filter (
      where lower(coalesce(profile_extras->>'relationshipGoal', '')) like '%spontaneous%'
         or lower(coalesce(profile_extras->>'relationshipGoal', '')) like '%fun%'
         or exists (
           select 1 from jsonb_array_elements_text(
             case when jsonb_typeof(profile_extras->'interests') = 'array' then profile_extras->'interests' else '[]'::jsonb end
           ) i where lower(i) ~ '(travel|festival|rooftop|adventure|road)'
         )
    )::integer as spontaneous_count
  from distance_filtered
),
top_city as (
  select trim(city) as city_name, count(*)::integer as city_count
  from distance_filtered
  where nullif(trim(city), '') is not null
  group by trim(city)
  order by count(*) desc, trim(city) asc
  limit 1
),
tag_filtered as (
  select c.*
  from distance_filtered c
  cross join params pr
  where (
    pr.feed_tag not in ('music', 'astrology', 'recent')
    or (
      pr.feed_tag = 'music' and (
        nullif(trim(c.profile_extras->>'listening'), '') is not null
        or nullif(trim(c.profile_extras->>'topArtists'), '') is not null
        or exists (
          select 1 from jsonb_array_elements_text(
            case when jsonb_typeof(c.profile_extras->'interests') = 'array' then c.profile_extras->'interests' else '[]'::jsonb end
          ) i where lower(i) ~ '(music|jazz|soul|afro|concert|vinyl|r&b)'
        )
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
    or (pr.explore_id = 'coffee' and (
      lower(coalesce(c.profile_extras->>'relationshipGoal', '')) like '%coffee%'
      or exists (
        select 1 from jsonb_array_elements_text(
          case when jsonb_typeof(c.profile_extras->'interests') = 'array' then c.profile_extras->'interests' else '[]'::jsonb end
        ) i where lower(i) like '%coffee%' or lower(i) like '%brunch%'
      )
    ))
    or (pr.explore_id = 'datenight' and (
      lower(coalesce(c.profile_extras->>'relationshipGoal', '')) like '%date night%'
      or lower(coalesce(c.profile_extras->>'relationshipGoal', '')) like '%short%'
      or char_length(trim(coalesce(c.bio, ''))) >= 60
    ))
    or (pr.explore_id = 'longterm' and (
      lower(coalesce(c.profile_extras->>'relationshipGoal', '')) like '%long-term%'
      or lower(coalesce(c.profile_extras->>'relationshipGoal', '')) like '%life%'
    ))
    or (pr.explore_id = 'commitment' and (
      lower(coalesce(c.profile_extras->>'relationshipGoal', '')) like '%serious%'
      or lower(coalesce(c.profile_extras->>'relationshipGoal', '')) like '%marriage%'
      or lower(coalesce(c.profile_extras->>'relationshipGoal', '')) like '%commitment%'
    ))
    or (pr.explore_id = 'spontaneous' and (
      lower(coalesce(c.profile_extras->>'relationshipGoal', '')) like '%spontaneous%'
      or lower(coalesce(c.profile_extras->>'relationshipGoal', '')) like '%fun%'
      or exists (
        select 1 from jsonb_array_elements_text(
          case when jsonb_typeof(c.profile_extras->'interests') = 'array' then c.profile_extras->'interests' else '[]'::jsonb end
        ) i where lower(i) ~ '(travel|festival|rooftop|adventure|road)'
      )
    ))
    or (pr.explore_id like 'city:%' and lower(trim(c.city)) = substring(pr.explore_id from 6))
  )
),
paged as (
  select
    c.*,
    count(*) over()::integer as total_matching
  from tag_filtered c
  cross join params pr
  order by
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
      'interested_in', interested_in,
      'is_complete', is_complete,
      'city', city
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
      'spontaneous', es.spontaneous_count,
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
          'playing', nullif(c.profile_extras->>'playing', '')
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

-- Enrich likes alerts feed with extra_photos, profile_extras, and last_active_at for profile modal inspection.
create or replace function public.get_likes_alerts_feed()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $function$
with me as (select auth.uid() as id),
my_profile as (
  select jsonb_build_object('gender', p.gender, 'interested_in', p.interested_in) as value
  from public.profiles p where p.id = (select id from me)
),
pending as (
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', p.id,
    'display_name', p.display_name,
    'age', extract(year from age(current_date::timestamp, p.birth_date::timestamp))::integer,
    'liked_at', l.created_at,
    'gender', p.gender,
    'interested_in', p.interested_in,
    'city', p.city,
    'bio', p.bio,
    'avatar_url', p.avatar_url,
    'last_active_at', case when coalesce(ms.settings->>'activeStatus', 'true') <> 'false' then p.last_active_at else null end,
    'extra_photos', case when jsonb_typeof(ms.profile_extras->'extraPhotos') = 'array' then ms.profile_extras->'extraPhotos' else '[]'::jsonb end,
    'interests', case when jsonb_typeof(ms.profile_extras->'interests') = 'array' then ms.profile_extras->'interests' else '[]'::jsonb end,
    'profile_extras', coalesce(ms.profile_extras, '{}'::jsonb),
    'first_impression', (
      select fi.body from public.first_impressions fi
      where fi.sender_id = l.from_user and fi.recipient_id = l.to_user
      order by fi.created_at desc limit 1
    )
  ) order by l.created_at desc), '[]'::jsonb) as value
  from public.likes l
  join public.profiles p on p.id = l.from_user
  left join public.member_settings ms on ms.user_id = p.id
  where l.to_user = (select id from me)
    and p.is_complete is true
    and p.birth_date is not null
    and not exists (select 1 from public.likes sent where sent.from_user = (select id from me) and sent.to_user = l.from_user)
    and not exists (select 1 from public.user_passes pass where pass.user_id = (select id from me) and pass.passed_user_id = l.from_user)
    and not exists (
      select 1 from public.user_blocks b
      where (b.blocker_id = (select id from me) and b.blocked_id = l.from_user)
         or (b.blocker_id = l.from_user and b.blocked_id = (select id from me))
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
select case when (select id from me) is null then null else jsonb_build_object(
  'profile', coalesce((select value from my_profile), jsonb_build_object('gender', null, 'interested_in', '[]'::jsonb)),
  'pending_likes', (select value from pending),
  'notifications', (select value from alerts)
) end;
$function$;

revoke all on function public.get_likes_alerts_feed() from public, anon;
grant execute on function public.get_likes_alerts_feed() to authenticated;

-- Single-round-trip RPC for /matches inbox.
create or replace function public.get_matches_inbox()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $function$
with me as (select auth.uid() as id),
my_settings as (
  select coalesce(ms.double_date_friends, '[]'::jsonb) as friends
  from public.member_settings ms where ms.user_id = (select id from me)
),
pending_count as (
  select count(*)::integer as cnt
  from public.likes l
  join public.profiles p on p.id = l.from_user
  where l.to_user = (select id from me)
    and p.is_complete is true
    and not exists (select 1 from public.likes sent where sent.from_user = (select id from me) and sent.to_user = l.from_user)
    and not exists (select 1 from public.user_passes pass where pass.user_id = (select id from me) and pass.passed_user_id = l.from_user)
    and not exists (
      select 1 from public.user_blocks b
      where (b.blocker_id = (select id from me) and b.blocked_id = l.from_user)
         or (b.blocker_id = l.from_user and b.blocked_id = (select id from me))
    )
),
my_matches as (
  select
    m.id,
    m.user_one,
    m.user_two,
    m.created_at,
    case when m.user_one = (select id from me) then m.user_two else m.user_one end as other_id
  from public.matches m
  where (select id from me) is not null
    and (m.user_one = (select id from me) or m.user_two = (select id from me))
    and not exists (
      select 1 from public.user_blocks b
      where (b.blocker_id = m.user_one and b.blocked_id = m.user_two)
         or (b.blocker_id = m.user_two and b.blocked_id = m.user_one)
    )
),
enriched as (
  select
    mm.id,
    mm.user_one,
    mm.user_two,
    mm.created_at,
    jsonb_build_object(
      'id', p.id,
      'display_name', p.display_name,
      'age', extract(year from age(current_date::timestamp, p.birth_date::timestamp))::integer,
      'gender', p.gender,
      'city', p.city,
      'avatar_url', p.avatar_url,
      'bio', p.bio,
      'last_active_at', case when coalesce(ms.settings->>'activeStatus', 'true') <> 'false' then p.last_active_at else null end,
      'extra_photos', case when jsonb_typeof(ms.profile_extras->'extraPhotos') = 'array' then ms.profile_extras->'extraPhotos' else '[]'::jsonb end,
      'interests', case when jsonb_typeof(ms.profile_extras->'interests') = 'array' then ms.profile_extras->'interests' else '[]'::jsonb end,
      'profile_extras', coalesce(ms.profile_extras, '{}'::jsonb)
    ) as person,
    (
      select jsonb_build_object(
        'match_id', msg.match_id,
        'sender_id', msg.sender_id,
        'body', msg.body,
        'created_at', msg.created_at
      )
      from public.messages msg
      where msg.match_id = mm.id
      order by msg.created_at desc
      limit 1
    ) as latest_message,
    coalesce((
      select count(*)::integer
      from public.messages msg
      left join public.conversation_reads cr on cr.match_id = mm.id and cr.user_id = (select id from me)
      where msg.match_id = mm.id
        and msg.sender_id <> (select id from me)
        and (cr.last_read_at is null or msg.created_at > cr.last_read_at)
    ), 0) as unread_count
  from my_matches mm
  join public.profiles p on p.id = mm.other_id
  left join public.member_settings ms on ms.user_id = p.id
  where p.is_complete is true
)
select case when (select id from me) is null then null else jsonb_build_object(
  'friends', coalesce((select friends from my_settings), '[]'::jsonb),
  'pending_likes_count', coalesce((select cnt from pending_count), 0),
  'matches', coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'id', e.id,
        'user_one', e.user_one,
        'user_two', e.user_two,
        'created_at', e.created_at,
        'person', e.person,
        'latestMessage', e.latest_message,
        'unreadCount', e.unread_count
      )
      order by coalesce((e.latest_message->>'created_at')::timestamptz, e.created_at) desc
    )
    from enriched e
  ), '[]'::jsonb)
) end;
$function$;

revoke all on function public.get_matches_inbox() from public, anon;
grant execute on function public.get_matches_inbox() to authenticated;

-- Single-round-trip RPC for /messages/[matchId] including full partner details.
create or replace function public.get_conversation_bundle(p_match_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $function$
with me as (select auth.uid() as id),
m as (
  select
    mt.id,
    case when mt.user_one = (select id from me) then mt.user_two else mt.user_one end as other_id
  from public.matches mt
  where mt.id = p_match_id
    and (select id from me) is not null
    and (mt.user_one = (select id from me) or mt.user_two = (select id from me))
    and not exists (
      select 1 from public.user_blocks b
      where (b.blocker_id = mt.user_one and b.blocked_id = mt.user_two)
         or (b.blocker_id = mt.user_two and b.blocked_id = mt.user_one)
    )
  limit 1
)
select case when not exists (select 1 from m) then null else (
  select jsonb_build_object(
    'person', (
      select jsonb_build_object(
        'id', p.id,
        'display_name', p.display_name,
        'age', extract(year from age(current_date::timestamp, p.birth_date::timestamp))::integer,
        'gender', p.gender,
        'city', p.city,
        'bio', p.bio,
        'avatar_url', p.avatar_url,
        'last_active_at', case when coalesce(ms.settings->>'activeStatus', 'true') <> 'false' then p.last_active_at else null end,
        'extra_photos', case when jsonb_typeof(ms.profile_extras->'extraPhotos') = 'array' then ms.profile_extras->'extraPhotos' else '[]'::jsonb end,
        'interests', case when jsonb_typeof(ms.profile_extras->'interests') = 'array' then ms.profile_extras->'interests' else '[]'::jsonb end,
        'profile_extras', coalesce(ms.profile_extras, '{}'::jsonb)
      )
      from public.profiles p
      left join public.member_settings ms on ms.user_id = p.id
      where p.id = (select other_id from m)
    ),
    'messages', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', msg.id,
          'match_id', msg.match_id,
          'sender_id', msg.sender_id,
          'body', msg.body,
          'created_at', msg.created_at
        )
        order by msg.created_at asc
      )
      from public.messages msg
      where msg.match_id = (select id from m)
    ), '[]'::jsonb)
  )
) end;
$function$;

revoke all on function public.get_conversation_bundle(uuid) from public, anon;
grant execute on function public.get_conversation_bundle(uuid) to authenticated;
