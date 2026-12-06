-- VELO V2.1:
-- 1. One-off Boost packs (1 / 5 / 10 credits) via verified M-Pesa or Paystack
-- 2. Backend-backed Double Date Crews, Invite Links, and 4-person Crew Chat
-- 3. Privacy-safe call session logging for Audio/Video Vibe Checks

-- =============================================================================
-- 1. ONE-OFF BOOST PACKS CHECKOUT & WALLET SETTLEMENT
-- =============================================================================
alter table private.payment_intents drop constraint if exists payment_intents_tier_check;
alter table private.payment_intents add constraint payment_intents_tier_check
  check (tier in ('plus', 'gold', 'platinum', 'super_likes', 'boosts'));

alter table private.payment_intents add column if not exists boost_count integer;

create or replace function public.create_velo_boost_payment_intent(
  p_user_id uuid,
  p_reference text,
  p_provider text,
  p_customer_phone text default null,
  p_boost_count integer default 1
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_amount bigint;
begin
  v_amount := case p_boost_count
    when 1 then 60000
    when 5 then 260000
    when 10 then 520000
    else null
  end;

  if p_user_id is null
    or p_reference !~ '^VELO_(BOOST|MPESA_BOOST)_[a-f0-9]{32}$'
    or p_provider not in ('paystack', 'mpesa_daraja')
    or v_amount is null
    or (p_provider = 'mpesa_daraja' and coalesce(p_customer_phone, '') !~ '^254[17][0-9]{8}$')
  then
    raise exception 'Invalid VELO Boost payment intent';
  end if;

  insert into private.payment_intents(
    user_id,
    provider,
    provider_reference,
    tier,
    amount_minor,
    currency,
    duration_days,
    customer_phone,
    boost_count
  ) values (
    p_user_id,
    p_provider,
    p_reference,
    'boosts',
    v_amount,
    'KES',
    30,
    p_customer_phone,
    p_boost_count
  );
end;
$function$;

create or replace function public.get_velo_boost_wallet()
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_me uuid := auth.uid();
  v_credits integer := 0;
  v_monthly_bonus integer := 0;
begin
  if v_me is null then
    raise exception 'Authentication required';
  end if;

  select coalesce(w.credits, 0) into v_credits
  from private.boost_wallets w
  where w.user_id = v_me;

  select case
    when exists (
      select 1
      from private.member_entitlements e
      where e.user_id = v_me
        and e.tier in ('gold', 'platinum')
        and e.status = 'active'
        and e.starts_at <= now()
        and e.expires_at > now()
        and (e.expires_at - e.starts_at) >= interval '27 days'
    ) and not exists (
      select 1
      from private.boost_wallets w
      where w.user_id = v_me
        and w.last_monthly_grant_at > now() - interval '30 days'
    )
    then 1 else 0
  end into v_monthly_bonus;

  return coalesce(v_credits, 0) + coalesce(v_monthly_bonus, 0);
end;
$function$;

create or replace function public.settle_velo_paystack_payment(p_reference text, p_transaction_id text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_intent private.payment_intents%rowtype;
  v_now timestamptz := now();
begin
  select * into v_intent from private.payment_intents
  where provider = 'paystack' and provider_reference = p_reference for update;
  if not found then return false; end if;
  if v_intent.status = 'succeeded' then return true; end if;
  if v_intent.status <> 'pending' then return false; end if;

  if v_intent.tier = 'super_likes' then
    if v_intent.super_likes_count not in (3, 15, 30) then return false; end if;
    insert into private.super_like_wallets(user_id, balance, updated_at)
    values (v_intent.user_id, v_intent.super_likes_count, v_now)
    on conflict (user_id) do update
      set balance = private.super_like_wallets.balance + excluded.balance, updated_at = v_now;
  elsif v_intent.tier = 'boosts' then
    if v_intent.boost_count not in (1, 5, 10) then return false; end if;
    insert into private.boost_wallets(user_id, credits, updated_at)
    values (v_intent.user_id, v_intent.boost_count, v_now)
    on conflict (user_id) do update
      set credits = private.boost_wallets.credits + excluded.credits, updated_at = v_now;
  else
    insert into private.member_entitlements(user_id, tier, status, provider, provider_reference, starts_at, expires_at)
    values (v_intent.user_id, v_intent.tier, 'active', 'paystack', p_reference, v_now,
      v_now + make_interval(days => v_intent.duration_days))
    on conflict (provider, provider_reference) do nothing;
  end if;

  update private.payment_intents set status = 'succeeded',
    provider_transaction_id = coalesce(nullif(p_transaction_id, ''), provider_transaction_id),
    paid_at = coalesce(paid_at, v_now) where id = v_intent.id;
  return true;
end;
$function$;

create or replace function public.settle_velo_daraja_payment(p_checkout_request_id text, p_receipt_number text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_intent private.payment_intents%rowtype;
  v_now timestamptz := now();
begin
  select * into v_intent from private.payment_intents
  where provider = 'mpesa_daraja' and checkout_request_id = p_checkout_request_id for update;
  if not found then return false; end if;
  if v_intent.status = 'succeeded' then return true; end if;
  if v_intent.status <> 'pending' or coalesce(p_receipt_number, '') = '' then return false; end if;

  if v_intent.tier = 'super_likes' then
    if v_intent.super_likes_count not in (3, 15, 30) then return false; end if;
    insert into private.super_like_wallets(user_id, balance, updated_at)
    values (v_intent.user_id, v_intent.super_likes_count, v_now)
    on conflict (user_id) do update
      set balance = private.super_like_wallets.balance + excluded.balance, updated_at = v_now;
  elsif v_intent.tier = 'boosts' then
    if v_intent.boost_count not in (1, 5, 10) then return false; end if;
    insert into private.boost_wallets(user_id, credits, updated_at)
    values (v_intent.user_id, v_intent.boost_count, v_now)
    on conflict (user_id) do update
      set credits = private.boost_wallets.credits + excluded.credits, updated_at = v_now;
  else
    insert into private.member_entitlements(user_id, tier, status, provider, provider_reference, starts_at, expires_at)
    values (v_intent.user_id, v_intent.tier, 'active', 'mpesa_daraja', p_receipt_number,
      v_now, v_now + make_interval(days => v_intent.duration_days))
    on conflict (provider, provider_reference) do nothing;
  end if;

  update private.payment_intents set status = 'succeeded',
    provider_transaction_id = p_receipt_number, paid_at = coalesce(paid_at, v_now)
  where id = v_intent.id;
  return true;
end;
$function$;

revoke all on function public.create_velo_boost_payment_intent(uuid, text, text, text, integer) from public, anon, authenticated;
grant execute on function public.create_velo_boost_payment_intent(uuid, text, text, text, integer) to service_role;
revoke all on function public.get_velo_boost_wallet() from public, anon;
grant execute on function public.get_velo_boost_wallet() to authenticated;
revoke all on function public.settle_velo_paystack_payment(text, text) from public, anon, authenticated;
grant execute on function public.settle_velo_paystack_payment(text, text) to service_role;
revoke all on function public.settle_velo_daraja_payment(text, text) from public, anon, authenticated;
grant execute on function public.settle_velo_daraja_payment(text, text) to service_role;

-- =============================================================================
-- 2. BACKEND-BACKED DOUBLE DATE CREWS, INVITE TOKENS & CREW GROUP CHAT
-- =============================================================================
create table if not exists public.double_date_crews (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  vibe text not null default 'Rooftop drinks & trivia',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.double_date_members (
  id uuid primary key default gen_random_uuid(),
  crew_id uuid not null references public.double_date_crews(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  unique (crew_id, user_id)
);

create index if not exists idx_double_date_members_user on public.double_date_members (user_id);

create table if not exists public.double_date_invites (
  id uuid primary key default gen_random_uuid(),
  crew_id uuid not null references public.double_date_crews(id) on delete cascade,
  inviter_id uuid not null references public.profiles(id) on delete cascade,
  token text not null unique,
  expires_at timestamptz not null default (now() + interval '7 days'),
  created_at timestamptz not null default now()
);

create index if not exists idx_double_date_invites_crew on public.double_date_invites (crew_id, expires_at desc);

create table if not exists public.double_date_messages (
  id uuid primary key default gen_random_uuid(),
  crew_id uuid not null references public.double_date_crews(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(trim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);

create index if not exists idx_double_date_messages_crew_created
  on public.double_date_messages (crew_id, created_at asc);

create or replace function private.is_double_date_member(p_crew_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.double_date_members dm
    where dm.crew_id = p_crew_id
      and dm.user_id = p_user_id
  );
$$;

alter table public.double_date_crews enable row level security;
alter table public.double_date_members enable row level security;
alter table public.double_date_invites enable row level security;
alter table public.double_date_messages enable row level security;
alter table public.double_date_messages replica identity full;

drop policy if exists "Crew members read their crew" on public.double_date_crews;
create policy "Crew members read their crew"
on public.double_date_crews
for select
to authenticated
using (private.is_double_date_member(id, (select auth.uid())));

drop policy if exists "Crew members read member roster" on public.double_date_members;
create policy "Crew members read member roster"
on public.double_date_members
for select
to authenticated
using (private.is_double_date_member(crew_id, (select auth.uid())));

drop policy if exists "Crew members read messages" on public.double_date_messages;
create policy "Crew members read messages"
on public.double_date_messages
for select
to authenticated
using (private.is_double_date_member(crew_id, (select auth.uid())));

drop policy if exists "Crew members send messages" on public.double_date_messages;
create policy "Crew members send messages"
on public.double_date_messages
for insert
to authenticated
with check (
  sender_id = (select auth.uid())
  and private.is_double_date_member(crew_id, (select auth.uid()))
);

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'double_date_messages'
  ) then
    alter publication supabase_realtime add table public.double_date_messages;
  end if;
end $$;

create or replace function public.get_my_double_date_crew()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_crew public.double_date_crews%rowtype;
  v_token text;
begin
  if v_me is null then
    raise exception 'Authentication required';
  end if;

  select c.* into v_crew
  from public.double_date_crews c
  join public.double_date_members m on m.crew_id = c.id
  where m.user_id = v_me
  order by m.joined_at desc
  limit 1;

  if v_crew.id is null then
    return null;
  end if;

  select i.token into v_token
  from public.double_date_invites i
  where i.crew_id = v_crew.id
    and i.expires_at > now()
  order by i.created_at desc
  limit 1;

  return jsonb_build_object(
    'crew_id', v_crew.id,
    'owner_id', v_crew.owner_id,
    'vibe', v_crew.vibe,
    'invite_token', v_token,
    'members', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'user_id', p.id,
          'display_name', p.display_name,
          'first_name', split_part(coalesce(p.display_name, 'Member'), ' ', 1),
          'avatar_url', p.avatar_url,
          'city', p.city,
          'is_owner', (p.id = v_crew.owner_id),
          'joined_at', dm.joined_at
        )
        order by (p.id = v_crew.owner_id) desc, dm.joined_at asc
      )
      from public.double_date_members dm
      join public.profiles p on p.id = dm.user_id
      where dm.crew_id = v_crew.id
    ), '[]'::jsonb),
    'messages', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', msg.id,
          'crew_id', msg.crew_id,
          'sender_id', msg.sender_id,
          'sender_name', split_part(coalesce(p.display_name, 'Member'), ' ', 1),
          'body', msg.body,
          'created_at', msg.created_at
        )
        order by msg.created_at asc
      )
      from public.double_date_messages msg
      left join public.profiles p on p.id = msg.sender_id
      where msg.crew_id = v_crew.id
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.create_double_date_invite(p_vibe text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_crew public.double_date_crews%rowtype;
  v_vibe text := nullif(left(trim(coalesce(p_vibe, '')), 60), '');
  v_token text;
begin
  if v_me is null then
    raise exception 'Authentication required';
  end if;

  if not exists (
    select 1 from public.profiles p
    where p.id = v_me and coalesce(p.moderation_status, 'active') <> 'suspended'
  ) then
    raise exception 'Account unavailable';
  end if;

  select c.* into v_crew
  from public.double_date_crews c
  join public.double_date_members m on m.crew_id = c.id
  where m.user_id = v_me
  order by m.joined_at desc
  limit 1;

  if v_crew.id is null then
    insert into public.double_date_crews(owner_id, vibe)
    values (v_me, coalesce(v_vibe, 'Rooftop drinks & trivia'))
    returning * into v_crew;

    insert into public.double_date_members(crew_id, user_id)
    values (v_crew.id, v_me)
    on conflict do nothing;
  elsif v_vibe is not null and v_crew.owner_id = v_me then
    update public.double_date_crews
    set vibe = v_vibe, updated_at = now()
    where id = v_crew.id
    returning * into v_crew;
  end if;

  v_token := left(replace(pg_catalog.gen_random_uuid()::text, '-', ''), 24);
  insert into public.double_date_invites(crew_id, inviter_id, token)
  values (v_crew.id, v_me, v_token);

  return jsonb_build_object(
    'ok', true,
    'crew_id', v_crew.id,
    'vibe', v_crew.vibe,
    'token', v_token
  );
end;
$$;

create or replace function public.accept_double_date_invite(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_clean text := trim(coalesce(p_token, ''));
  v_invite public.double_date_invites%rowtype;
  v_crew public.double_date_crews%rowtype;
  v_member_count integer := 0;
  v_owner_name text := 'Your friend';
begin
  if v_me is null then
    raise exception 'Sign in to join this Double Date crew';
  end if;
  if v_clean = '' then
    raise exception 'Invalid Double Date invite link';
  end if;

  select * into v_invite
  from public.double_date_invites i
  where i.token = v_clean
    and i.expires_at > now()
  limit 1;

  if v_invite.id is null then
    raise exception 'This Double Date invite link has expired or does not exist';
  end if;

  select * into v_crew
  from public.double_date_crews c
  where c.id = v_invite.crew_id
  for update;

  if v_crew.id is null then
    raise exception 'This Double Date crew no longer exists';
  end if;

  if exists (
    select 1 from public.double_date_members dm
    where dm.crew_id = v_crew.id and dm.user_id = v_me
  ) then
    return jsonb_build_object('ok', true, 'crew_id', v_crew.id, 'already_member', true, 'vibe', v_crew.vibe);
  end if;

  select count(*)::integer into v_member_count
  from public.double_date_members dm
  where dm.crew_id = v_crew.id;

  if v_member_count >= 4 then
    raise exception 'This Double Date crew already has all 4 members';
  end if;

  insert into public.double_date_members(crew_id, user_id)
  values (v_crew.id, v_me)
  on conflict (crew_id, user_id) do nothing;

  select split_part(coalesce(p.display_name, 'Your friend'), ' ', 1)
  into v_owner_name
  from public.profiles p
  where p.id = v_crew.owner_id;

  return jsonb_build_object(
    'ok', true,
    'crew_id', v_crew.id,
    'already_member', false,
    'vibe', v_crew.vibe,
    'owner_name', v_owner_name
  );
end;
$$;

create or replace function public.leave_double_date_crew(p_target_user_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_crew public.double_date_crews%rowtype;
  v_remove_id uuid;
begin
  if v_me is null then
    raise exception 'Authentication required';
  end if;

  select c.* into v_crew
  from public.double_date_crews c
  join public.double_date_members m on m.crew_id = c.id
  where m.user_id = v_me
  order by m.joined_at desc
  limit 1;

  if v_crew.id is null then
    return jsonb_build_object('ok', true);
  end if;

  v_remove_id := coalesce(p_target_user_id, v_me);
  if v_remove_id <> v_me and v_crew.owner_id <> v_me then
    raise exception 'Only the crew host can remove another friend';
  end if;

  if v_remove_id = v_crew.owner_id then
    delete from public.double_date_crews where id = v_crew.id;
  else
    delete from public.double_date_members
    where crew_id = v_crew.id and user_id = v_remove_id;
  end if;

  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.get_my_double_date_crew() from public;
grant execute on function public.get_my_double_date_crew() to authenticated;
revoke all on function public.create_double_date_invite(text) from public;
grant execute on function public.create_double_date_invite(text) to authenticated;
revoke all on function public.accept_double_date_invite(text) from public;
grant execute on function public.accept_double_date_invite(text) to authenticated;
revoke all on function public.leave_double_date_crew(uuid) from public;
grant execute on function public.leave_double_date_crew(uuid) to authenticated;

-- =============================================================================
-- 3. AUDIO / VIDEO VIBE CHECK CALL LOGS
-- =============================================================================
create table if not exists public.call_sessions (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  caller_id uuid not null references public.profiles(id) on delete cascade,
  call_type text not null check (call_type in ('audio', 'video')),
  status text not null default 'ringing' check (status in ('ringing', 'connected', 'ended', 'declined', 'missed')),
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  duration_seconds integer not null default 0
);

alter table public.call_sessions enable row level security;

drop policy if exists "Match participants view calls" on public.call_sessions;
create policy "Match participants view calls"
on public.call_sessions
for select
to authenticated
using (
  exists (
    select 1 from public.matches m
    where m.id = call_sessions.match_id
      and (select auth.uid()) in (m.user_one, m.user_two)
      and not private.is_blocked_in_match(m.id)
  )
);

drop policy if exists "Match participants insert own call" on public.call_sessions;
create policy "Match participants insert own call"
on public.call_sessions
for insert
to authenticated
with check (
  caller_id = (select auth.uid())
  and exists (
    select 1 from public.matches m
    where m.id = call_sessions.match_id
      and (select auth.uid()) in (m.user_one, m.user_two)
      and not private.is_blocked_in_match(m.id)
  )
);

drop policy if exists "Match participants update call status" on public.call_sessions;
create policy "Match participants update call status"
on public.call_sessions
for update
to authenticated
using (
  exists (
    select 1 from public.matches m
    where m.id = call_sessions.match_id
      and (select auth.uid()) in (m.user_one, m.user_two)
      and not private.is_blocked_in_match(m.id)
  )
);
