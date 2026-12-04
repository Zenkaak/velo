alter table public.likes add column if not exists is_priority boolean not null default false;
create index if not exists likes_priority_recipient_idx on public.likes (to_user, created_at desc) where is_priority = true;

create or replace function public.get_likes_alerts_feed()
returns jsonb language sql stable security definer set search_path = ''
as $function$
with me as (select auth.uid() as id),
my_profile as (
  select jsonb_build_object('gender', p.gender, 'interested_in', p.interested_in) as value
  from public.profiles p where p.id = (select id from me)
),
pending as (
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', p.id, 'display_name', p.display_name, 'age', p.age, 'liked_at', l.created_at,
    'gender', p.gender, 'interested_in', p.interested_in, 'city', p.city, 'bio', p.bio,
    'avatar_url', p.avatar_url, 'is_priority', coalesce(l.is_priority, false),
    'first_impression', (select fi.body from public.first_impressions fi
      where fi.sender_id = l.from_user and fi.recipient_id = l.to_user
      order by fi.created_at desc limit 1)
  ) order by l.created_at desc), '[]'::jsonb) as value
  from public.likes l join public.discover_profiles p on p.id = l.from_user
  where l.to_user = (select id from me)
    and not exists (select 1 from public.likes sent where sent.from_user = (select id from me) and sent.to_user = l.from_user)
    and not exists (select 1 from public.user_passes pass where pass.user_id = (select id from me) and pass.passed_user_id = l.from_user)
    and not exists (select 1 from public.user_blocks b where
      (b.blocker_id = (select id from me) and b.blocked_id = l.from_user) or
      (b.blocker_id = l.from_user and b.blocked_id = (select id from me)))
),
alerts as (
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', n.id, 'actor_id', n.actor_id, 'match_id', n.match_id,
    'notification_type', n.notification_type, 'created_at', n.created_at, 'read_at', n.read_at,
    'actor', case when p.id is null then null else jsonb_build_object(
      'id', p.id, 'display_name', p.display_name, 'avatar_url', p.avatar_url) end
  ) order by n.created_at desc), '[]'::jsonb) as value
  from (select * from public.notifications where recipient_id = (select id from me)
    order by created_at desc limit 50) n
  left join public.discover_profiles p on p.id = n.actor_id
)
select case when (select id from me) is null then null else jsonb_build_object(
  'profile', coalesce((select value from my_profile), jsonb_build_object('gender', null, 'interested_in', '[]'::jsonb)),
  'pending_likes', (select value from pending), 'notifications', (select value from alerts)
) end;
$function$;
