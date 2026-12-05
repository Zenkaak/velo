CREATE OR REPLACE FUNCTION public.get_likes_alerts_feed()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    'id', n.id, 'actor_id', case when not public.has_gold_access() and lower(n.notification_type) like '%like%' then null else n.actor_id end, 'match_id', n.match_id,
    'notification_type', n.notification_type, 'created_at', n.created_at, 'read_at', n.read_at,
    'actor', case when p.id is null or (not public.has_gold_access() and lower(n.notification_type) like '%like%') then null else jsonb_build_object(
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
  'pending_likes', case
    when public.has_gold_access() then (select value from pending)
    else coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', gen_random_uuid(),
        'display_name', 'Someone',
        'age', null,
        'liked_at', item->>'liked_at',
        'is_priority', false,
        'gender', null,
        'interested_in', '[]'::jsonb,
        'city', '',
        'bio', null,
        'avatar_url', null,
        'distance_km', null,
        'last_active_at', null,
        'extra_photos', '[]'::jsonb,
        'interests', '[]'::jsonb,
        'profile_extras', '{}'::jsonb,
        'first_impression', null
      ) order by item->>'liked_at' desc)
      from jsonb_array_elements((select value from pending)) item
    ), '[]'::jsonb)
  end,
  'notifications', (select value from alerts)
) end;
$function$
;
revoke all on function public.get_likes_alerts_feed() from public, anon;
grant execute on function public.get_likes_alerts_feed() to authenticated;

-- Allow standalone like alerts and emit one when a new, non-mutual like arrives.
alter table public.notifications
  alter column match_id drop not null,
  alter column message_id drop not null;

alter table public.notifications
  drop constraint if exists notifications_notification_type_check;
alter table public.notifications
  add constraint notifications_notification_type_check
  check (notification_type = any (array['new_message'::text, 'new_match'::text, 'new_like'::text]));

create index if not exists notifications_recipient_created_at_idx
  on public.notifications (recipient_id, created_at desc);

create or replace function private.notify_on_like_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if new.from_user = new.to_user then
    return new;
  end if;

  if exists (
    select 1 from public.user_blocks b
    where (b.blocker_id = new.from_user and b.blocked_id = new.to_user)
       or (b.blocker_id = new.to_user and b.blocked_id = new.from_user)
  ) then
    return new;
  end if;

  if not exists (
    select 1 from public.likes reciprocal
    where reciprocal.from_user = new.to_user
      and reciprocal.to_user = new.from_user
  ) then
    insert into public.notifications (recipient_id, actor_id, notification_type)
    values (new.to_user, new.from_user, 'new_like');
  end if;

  return new;
end;
$function$;

revoke all on function private.notify_on_like_insert() from public, anon, authenticated;

drop trigger if exists notify_on_like_insert on public.likes;
create trigger notify_on_like_insert
  after insert on public.likes
  for each row execute function private.notify_on_like_insert();

-- Backfill pending incoming likes that were recorded before the trigger existed.
insert into public.notifications (recipient_id, actor_id, notification_type, created_at)
select l.to_user, l.from_user, 'new_like', l.created_at
from public.likes l
where l.from_user <> l.to_user
  and not exists (
    select 1 from public.likes reciprocal
    where reciprocal.from_user = l.to_user
      and reciprocal.to_user = l.from_user
  )
  and not exists (
    select 1 from public.user_blocks b
    where (b.blocker_id = l.from_user and b.blocked_id = l.to_user)
       or (b.blocker_id = l.to_user and b.blocked_id = l.from_user)
  )
  and not exists (
    select 1 from public.notifications n
    where n.recipient_id = l.to_user
      and n.actor_id = l.from_user
      and n.notification_type = 'new_like'
  );

-- Keep paid-like identities hidden from members without Gold/Platinum access.
