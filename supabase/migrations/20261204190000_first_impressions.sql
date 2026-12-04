create table if not exists public.first_impressions (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references auth.users(id) on delete cascade,
  recipient_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(trim(body)) between 1 and 500),
  created_at timestamptz not null default now(),
  constraint first_impressions_not_self check (sender_id <> recipient_id)
);
create index if not exists first_impressions_recipient_created_idx on public.first_impressions (recipient_id, created_at desc);
alter table public.first_impressions enable row level security;
drop policy if exists "Participants can read their first impressions" on public.first_impressions;
create policy "Participants can read their first impressions" on public.first_impressions
  for select to authenticated using (sender_id = (select auth.uid()) or recipient_id = (select auth.uid()));
grant select on public.first_impressions to authenticated;
revoke insert, update, delete on public.first_impressions from anon, authenticated;
create or replace function public.send_first_impression(p_recipient_id uuid, p_body text)
returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare v_sender uuid := auth.uid(); v_used integer; v_id uuid;
begin
  if v_sender is null then raise exception 'Authentication required'; end if;
  if p_recipient_id is null or p_recipient_id = v_sender then raise exception 'Choose another member'; end if;
  if p_body is null or char_length(trim(p_body)) < 1 or char_length(trim(p_body)) > 500 then raise exception 'Message must be between 1 and 500 characters'; end if;
  if not exists (select 1 from public.profiles p where p.id = v_sender and p.is_complete is true) then raise exception 'Complete your profile before sending a First Impression'; end if;
  if not exists (
    select 1 from public.profiles p left join public.member_settings ms on ms.user_id = p.id
    where p.id = p_recipient_id and p.is_complete is true and p.birth_date is not null
      and p.birth_date <= current_date - interval '18 years'
      and p.birth_date >= current_date - interval '120 years'
      and coalesce(ms.settings->>'enableDiscovery', 'true') <> 'false'
      and (coalesce(ms.settings->>'visibility', 'standard') <> 'incognito'
        or exists (select 1 from public.likes prior_like where prior_like.from_user = p.id and prior_like.to_user = v_sender))
  ) then raise exception 'This member is not available'; end if;
  if exists (select 1 from public.user_blocks b where
    (b.blocker_id = v_sender and b.blocked_id = p_recipient_id) or
    (b.blocker_id = p_recipient_id and b.blocked_id = v_sender)) then raise exception 'This member is not available'; end if;
  select count(*) into v_used from public.first_impressions
    where sender_id = v_sender and created_at >= date_trunc('day', now());
  if v_used >= 5 then raise exception 'You have used all 5 First Impressions for today'; end if;
  insert into public.first_impressions(sender_id, recipient_id, body)
    values (v_sender, p_recipient_id, trim(p_body)) returning id into v_id;
  insert into public.likes(from_user, to_user) values (v_sender, p_recipient_id) on conflict do nothing;
  return jsonb_build_object('id', v_id, 'remaining', 4 - v_used);
end;
$function$;
revoke all on function public.send_first_impression(uuid, text) from public, anon;
grant execute on function public.send_first_impression(uuid, text) to authenticated;

create or replace function public.get_first_impressions_remaining()
returns integer language sql stable security invoker set search_path = ''
as $function$
  select case when auth.uid() is null then 0 else greatest(0, 5 - (
    select count(*)::integer from public.first_impressions
    where sender_id = auth.uid() and created_at >= date_trunc('day', now())
  )) end;
$function$;
revoke all on function public.get_first_impressions_remaining() from public, anon;
grant execute on function public.get_first_impressions_remaining() to authenticated;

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
    'avatar_url', p.avatar_url,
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
