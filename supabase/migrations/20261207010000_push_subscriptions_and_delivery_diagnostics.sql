-- Push subscriptions table safety, ownership transfer RPC, and extended push lookups (date invites & Vibe Check calls)

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.push_subscriptions
  add column if not exists updated_at timestamptz not null default now();

create index if not exists idx_push_subscriptions_user_id
  on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;

drop policy if exists "Users manage own push subscriptions" on public.push_subscriptions;
create policy "Users manage own push subscriptions"
  on public.push_subscriptions
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Safely bind a device browser push endpoint to the currently signed-in account.
-- Handles account switches on the same Android phone/browser without hitting RLS collisions on conflict(endpoint).
create or replace function public.upsert_push_subscription(
  p_endpoint text,
  p_p256dh text,
  p_auth text
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_me uuid := (select auth.uid());
begin
  if v_me is null then
    raise exception 'Authentication required';
  end if;
  if p_endpoint is null or p_endpoint !~ '^https://' or length(p_endpoint) > 2048 then
    raise exception 'Invalid push endpoint URL';
  end if;
  if p_p256dh is null or length(trim(p_p256dh)) < 16 or p_auth is null or length(trim(p_auth)) < 8 then
    raise exception 'Invalid push encryption keys';
  end if;

  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, updated_at)
  values (v_me, trim(p_endpoint), trim(p_p256dh), trim(p_auth), now())
  on conflict (endpoint) do update
    set user_id = excluded.user_id,
        p256dh = excluded.p256dh,
        auth = excluded.auth,
        updated_at = now();

  return jsonb_build_object('ok', true, 'user_id', v_me);
end;
$function$;

revoke all on function public.upsert_push_subscription(text, text, text) from public, anon;
grant execute on function public.upsert_push_subscription(text, text, text) to authenticated;

create or replace function public.get_date_invite_push_subscriptions(target_match_id uuid, target_invite_id uuid)
returns table(endpoint text, p256dh text, auth text, actor_name text)
language plpgsql
security definer
set search_path to ''
as $function$
declare
  sender uuid := (select auth.uid());
  recipient uuid;
  sender_first text;
begin
  if sender is null then
    raise exception 'Authentication required';
  end if;
  if not exists (
    select 1 from public.date_invites di
    where di.id = target_invite_id
      and di.match_id = target_match_id
      and di.sender_id = sender
  ) then
    raise exception 'Date invite not authorized for push delivery';
  end if;

  select case when mt.user_one = sender then mt.user_two else mt.user_one end
    into recipient
  from public.matches mt
  where mt.id = target_match_id
    and sender in (mt.user_one, mt.user_two)
    and not exists (
      select 1 from public.user_blocks b
      where (b.blocker_id = mt.user_one and b.blocked_id = mt.user_two)
         or (b.blocker_id = mt.user_two and b.blocked_id = mt.user_one)
    );

  if recipient is null then
    raise exception 'Match not found';
  end if;

  if exists (
    select 1 from public.member_settings ms
    where ms.user_id = recipient
      and (
        coalesce(ms.settings->>'pushAlerts', 'true') = 'false'
        or coalesce(ms.settings->'mutedMatchIds', '[]'::jsonb) @> jsonb_build_array(target_match_id::text)
        or coalesce(ms.settings->'mutedMatchIds', '[]'::jsonb) @> jsonb_build_array(sender::text)
      )
  ) then
    return;
  end if;

  select coalesce(nullif(split_part(trim(p.display_name), ' ', 1), ''), 'Someone')
    into sender_first
  from public.profiles p
  where p.id = sender;

  return query
    select ps.endpoint, ps.p256dh, ps.auth, sender_first
    from public.push_subscriptions ps
    where ps.user_id = recipient;
end;
$function$;

revoke all on function public.get_date_invite_push_subscriptions(uuid, uuid) from public, anon;
grant execute on function public.get_date_invite_push_subscriptions(uuid, uuid) to authenticated;

create or replace function public.get_call_push_subscriptions(target_match_id uuid, target_call_id uuid)
returns table(endpoint text, p256dh text, auth text, actor_name text)
language plpgsql
security definer
set search_path to ''
as $function$
declare
  sender uuid := (select auth.uid());
  recipient uuid;
  sender_first text;
begin
  if sender is null then
    raise exception 'Authentication required';
  end if;
  if not exists (
    select 1 from public.call_sessions cs
    where cs.id = target_call_id
      and cs.match_id = target_match_id
      and cs.caller_id = sender
  ) then
    raise exception 'Call session not authorized for push delivery';
  end if;

  select case when mt.user_one = sender then mt.user_two else mt.user_one end
    into recipient
  from public.matches mt
  where mt.id = target_match_id
    and sender in (mt.user_one, mt.user_two)
    and not exists (
      select 1 from public.user_blocks b
      where (b.blocker_id = mt.user_one and b.blocked_id = mt.user_two)
         or (b.blocker_id = mt.user_two and b.blocked_id = mt.user_one)
    );

  if recipient is null then
    raise exception 'Match not found';
  end if;

  if exists (
    select 1 from public.member_settings ms
    where ms.user_id = recipient
      and (
        coalesce(ms.settings->>'pushAlerts', 'true') = 'false'
        or coalesce(ms.settings->'mutedMatchIds', '[]'::jsonb) @> jsonb_build_array(target_match_id::text)
        or coalesce(ms.settings->'mutedMatchIds', '[]'::jsonb) @> jsonb_build_array(sender::text)
      )
  ) then
    return;
  end if;

  select coalesce(nullif(split_part(trim(p.display_name), ' ', 1), ''), 'Someone')
    into sender_first
  from public.profiles p
  where p.id = sender;

  return query
    select ps.endpoint, ps.p256dh, ps.auth, sender_first
    from public.push_subscriptions ps
    where ps.user_id = recipient;
end;
$function$;

revoke all on function public.get_call_push_subscriptions(uuid, uuid) from public, anon;
grant execute on function public.get_call_push_subscriptions(uuid, uuid) to authenticated;
