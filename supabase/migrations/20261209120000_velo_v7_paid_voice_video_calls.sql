-- VELO v7: Affordable Pay-Per-Call Voice & Video Credits + Unlimited Calls on Paid Tiers

-- ============================================================================
-- 1. Extend private.payment_intents & private.call_credit_wallets
-- ============================================================================
do $$
declare
  v_con record;
begin
  for v_con in
    select conname
    from pg_constraint
    where conrelid = 'private.payment_intents'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%tier%'
  loop
    execute format('alter table private.payment_intents drop constraint if exists %I', v_con.conname);
  end loop;

  alter table private.payment_intents
    add constraint payment_intents_tier_check
    check (tier in ('plus', 'gold', 'platinum', 'super_likes', 'boosts', 'first_impressions', 'weekend_bundle', 'call_credits'));
end;
$$;

alter table private.payment_intents add column if not exists call_credits_count integer;

create table if not exists private.call_credit_wallets (
  user_id uuid primary key references auth.users(id) on delete cascade,
  balance integer not null default 0 check (balance >= 0),
  updated_at timestamptz not null default now()
);

alter table private.call_credit_wallets enable row level security;
revoke all on table private.call_credit_wallets from public, anon, authenticated;
grant select, insert, update on table private.call_credit_wallets to service_role;

-- Track connected timestamp & paid credit consumption fairly on call_sessions
alter table public.call_sessions add column if not exists connected_at timestamptz;
alter table public.call_sessions add column if not exists paid_credit_consumed boolean not null default false;
alter table public.call_sessions add column if not exists credit_refunded boolean not null default false;

create or replace function private.protect_call_session_billing()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.role() = 'service_role' then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.paid_credit_consumed := false;
    new.credit_refunded := false;
    new.connected_at := null;
    return new;
  end if;

  -- Preserve billing audit fields on client updates & lock connected_at once set
  new.paid_credit_consumed := old.paid_credit_consumed;
  new.credit_refunded := old.credit_refunded;
  if old.connected_at is not null then
    new.connected_at := old.connected_at;
  elsif new.status = 'connected' then
    new.connected_at := now();
  end if;

  return new;
end;
$$;

drop trigger if exists trg_protect_call_session_billing on public.call_sessions;
create trigger trg_protect_call_session_billing
before insert or update on public.call_sessions
for each row
execute function private.protect_call_session_billing();

-- ============================================================================
-- 2. Call Access, Atomic Credit Consumption & Fair Unconnected Refund RPCs
-- ============================================================================
create or replace function public.get_my_call_access()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_now timestamptz := now();
  v_tier text := 'free';
  v_credits integer := 0;
begin
  if v_me is null then
    raise exception 'Authentication required';
  end if;

  select e.tier into v_tier
  from private.member_entitlements e
  where e.user_id = v_me
    and e.status = 'active'
    and e.starts_at <= v_now
    and e.expires_at > v_now
  order by
    case e.tier when 'platinum' then 3 when 'gold' then 2 when 'plus' then 1 else 0 end desc,
    e.expires_at desc
  limit 1;

  v_tier := coalesce(v_tier, 'free');

  select coalesce(w.balance, 0) into v_credits
  from private.call_credit_wallets w
  where w.user_id = v_me;

  return jsonb_build_object(
    'tier', v_tier,
    'has_unlimited_calls', v_tier in ('plus', 'gold', 'platinum'),
    'call_credits', coalesce(v_credits, 0),
    'single_call_kes', 20
  );
end;
$$;

revoke all on function public.get_my_call_access() from public, anon;
grant execute on function public.get_my_call_access() to authenticated;

create or replace function public.consume_velo_call_credit(
  p_match_id uuid,
  p_call_type text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_now timestamptz := now();
  v_tier text := 'free';
  v_balance integer := 0;
  v_call_id uuid;
begin
  if v_me is null then
    raise exception 'Authentication required';
  end if;
  if p_match_id is null or p_call_type not in ('audio', 'video') then
    raise exception 'Choose a valid voice or video call';
  end if;

  if not exists (
    select 1
    from public.matches m
    where m.id = p_match_id
      and v_me in (m.user_one, m.user_two)
      and not private.is_blocked_in_match(m.id)
  ) then
    raise exception 'This match conversation is unavailable';
  end if;

  select e.tier into v_tier
  from private.member_entitlements e
  where e.user_id = v_me
    and e.status = 'active'
    and e.starts_at <= v_now
    and e.expires_at > v_now
  order by
    case e.tier when 'platinum' then 3 when 'gold' then 2 when 'plus' then 1 else 0 end desc,
    e.expires_at desc
  limit 1;

  v_tier := coalesce(v_tier, 'free');

  if v_tier in ('plus', 'gold', 'platinum') then
    insert into public.call_sessions(match_id, caller_id, call_type, status, paid_credit_consumed)
    values (p_match_id, v_me, p_call_type, 'ringing', false)
    returning id into v_call_id;

    select coalesce(w.balance, 0) into v_balance
    from private.call_credit_wallets w
    where w.user_id = v_me;

    return jsonb_build_object(
      'allowed', true,
      'mode', 'membership',
      'tier', v_tier,
      'remaining_credits', coalesce(v_balance, 0),
      'call_id', v_call_id
    );
  end if;

  insert into private.call_credit_wallets(user_id, balance)
  values (v_me, 0)
  on conflict (user_id) do nothing;

  select w.balance into v_balance
  from private.call_credit_wallets w
  where w.user_id = v_me
  for update;

  if coalesce(v_balance, 0) < 1 then
    return jsonb_build_object(
      'allowed', false,
      'reason', 'insufficient_call_credits',
      'tier', 'free',
      'remaining_credits', 0
    );
  end if;

  update private.call_credit_wallets
  set balance = balance - 1, updated_at = v_now
  where user_id = v_me;

  v_balance := v_balance - 1;

  insert into public.call_sessions(match_id, caller_id, call_type, status, paid_credit_consumed)
  values (p_match_id, v_me, p_call_type, 'ringing', true)
  returning id into v_call_id;

  return jsonb_build_object(
    'allowed', true,
    'mode', 'credit',
    'tier', 'free',
    'remaining_credits', v_balance,
    'call_id', v_call_id
  );
end;
$$;

revoke all on function public.consume_velo_call_credit(uuid, text) from public, anon;
grant execute on function public.consume_velo_call_credit(uuid, text) to authenticated;

create or replace function public.refund_unconnected_velo_call(p_call_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_now timestamptz := now();
  v_row public.call_sessions%rowtype;
  v_balance integer := 0;
begin
  if v_me is null then
    raise exception 'Authentication required';
  end if;

  select * into v_row
  from public.call_sessions cs
  where cs.id = p_call_id
    and cs.caller_id = v_me
  for update;

  if not found then
    return jsonb_build_object('refunded', false);
  end if;

  if v_row.paid_credit_consumed is not true
    or v_row.credit_refunded is true
    or v_row.connected_at is not null
    or coalesce(v_row.duration_seconds, 0) > 0
  then
    select coalesce(w.balance, 0) into v_balance
    from private.call_credit_wallets w
    where w.user_id = v_me;
    return jsonb_build_object('refunded', false, 'remaining_credits', coalesce(v_balance, 0));
  end if;

  update public.call_sessions
  set credit_refunded = true,
      status = case when status = 'ringing' then 'missed' else status end,
      ended_at = coalesce(ended_at, v_now)
  where id = v_row.id;

  insert into private.call_credit_wallets(user_id, balance, updated_at)
  values (v_me, 1, v_now)
  on conflict (user_id) do update
    set balance = private.call_credit_wallets.balance + 1, updated_at = v_now
  returning balance into v_balance;

  return jsonb_build_object('refunded', true, 'remaining_credits', v_balance);
end;
$$;

revoke all on function public.refund_unconnected_velo_call(uuid) from public, anon;
grant execute on function public.refund_unconnected_velo_call(uuid) to authenticated;

-- Tighten call_sessions direct insert RLS so free users cannot bypass consume_velo_call_credit
drop policy if exists "Match participants insert own call" on public.call_sessions;
create policy "Paid match participants insert own call"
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
  and exists (
    select 1 from private.member_entitlements e
    where e.user_id = (select auth.uid())
      and e.status = 'active'
      and e.starts_at <= now()
      and e.expires_at > now()
      and e.tier in ('plus', 'gold', 'platinum')
  )
);

-- ============================================================================
-- 3. Extend Add-on Intents & Unified Settlement + Membership Status
-- ============================================================================
create or replace function public.create_velo_addon_payment_intent(
  p_user_id uuid,
  p_reference text,
  p_provider text,
  p_tier text,
  p_count integer default 1,
  p_customer_phone text default null,
  p_amount_minor bigint default null,
  p_ppp_tier text default 'standard'
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_base_amount bigint;
  v_amount bigint;
  v_ppp text := lower(trim(coalesce(p_ppp_tier, 'standard')));
begin
  if v_ppp not in ('standard', 'growth', 'global') then
    v_ppp := 'standard';
  end if;

  if p_tier = 'first_impressions' then
    v_base_amount := case p_count
      when 1 then 4900
      when 5 then 19900
      else null
    end;
  elsif p_tier = 'weekend_bundle' and p_count = 1 then
    v_base_amount := 12900;
  elsif p_tier = 'call_credits' then
    v_base_amount := case p_count
      when 1 then 2000
      when 5 then 6500
      when 15 then 14900
      else null
    end;
  else
    v_base_amount := null;
  end if;

  v_amount := case
    when p_provider = 'mpesa_daraja' then v_base_amount
    else coalesce(p_amount_minor, v_base_amount)
  end;

  if p_user_id is null
    or p_reference !~ '^VELO_(?:MPESA_)?(?:IMPRESSION|BUNDLE|CALL)_[a-f0-9]{32}$'
    or p_provider not in ('paystack', 'mpesa_daraja')
    or v_base_amount is null
    or v_amount < v_base_amount
    or v_amount > v_base_amount * 5
    or (p_provider = 'mpesa_daraja' and coalesce(p_customer_phone, '') !~ '^254[17][0-9]{8}$')
  then
    raise exception 'Invalid VELO add-on payment intent';
  end if;

  insert into private.payment_intents(
    user_id, provider, provider_reference, tier, amount_minor, currency,
    duration_days, customer_phone, first_impressions_count, call_credits_count, boost_count, super_likes_count, ppp_tier
  ) values (
    p_user_id,
    p_provider,
    p_reference,
    p_tier,
    v_amount,
    'KES',
    case when p_tier = 'weekend_bundle' then 3 when p_tier = 'call_credits' then 30 else 7 end,
    p_customer_phone,
    case when p_tier = 'first_impressions' then p_count else null end,
    case when p_tier = 'call_credits' then p_count else null end,
    case when p_tier = 'weekend_bundle' then 1 else null end,
    case when p_tier = 'weekend_bundle' then 3 else null end,
    v_ppp
  );
end;
$function$;

revoke all on function public.create_velo_addon_payment_intent(uuid, text, text, text, integer, text, bigint, text) from public, anon, authenticated;
grant execute on function public.create_velo_addon_payment_intent(uuid, text, text, text, integer, text, bigint, text) to service_role;

create or replace function public.settle_velo_paystack_payment(p_reference text, p_transaction_id text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_intent private.payment_intents%rowtype;
  v_now timestamptz := now();
  v_existing_expires timestamptz;
  v_new_expires timestamptz;
begin
  select * into v_intent from private.payment_intents
  where provider = 'paystack' and provider_reference = p_reference for update;
  if not found then return false; end if;
  if v_intent.status = 'succeeded' then return true; end if;
  if v_intent.status <> 'pending' then return false; end if;

  if v_intent.tier = 'super_likes' then
    if v_intent.super_likes_count not in (1, 3, 15, 30) then return false; end if;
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
  elsif v_intent.tier = 'first_impressions' then
    if v_intent.first_impressions_count not in (1, 5) then return false; end if;
    insert into private.first_impression_wallets(user_id, balance, updated_at)
    values (v_intent.user_id, v_intent.first_impressions_count, v_now)
    on conflict (user_id) do update
      set balance = private.first_impression_wallets.balance + excluded.balance, updated_at = v_now;
  elsif v_intent.tier = 'call_credits' then
    if v_intent.call_credits_count not in (1, 5, 15) then return false; end if;
    insert into private.call_credit_wallets(user_id, balance, updated_at)
    values (v_intent.user_id, v_intent.call_credits_count, v_now)
    on conflict (user_id) do update
      set balance = private.call_credit_wallets.balance + excluded.balance, updated_at = v_now;
  elsif v_intent.tier = 'weekend_bundle' then
    insert into private.boost_wallets(user_id, credits, updated_at)
    values (v_intent.user_id, 1, v_now)
    on conflict (user_id) do update
      set credits = private.boost_wallets.credits + 1, updated_at = v_now;

    insert into private.super_like_wallets(user_id, balance, updated_at)
    values (v_intent.user_id, 3, v_now)
    on conflict (user_id) do update
      set balance = private.super_like_wallets.balance + 3, updated_at = v_now;

    insert into public.member_settings(user_id, settings)
    values (
      v_intent.user_id,
      jsonb_build_object(
        'freeTonightUntil', (v_now + interval '24 hours')::text,
        'freeTonightWindow', 'tonight',
        'freeTonightVibe', 'Free for coffee or drinks'
      )
    )
    on conflict (user_id) do update
      set settings = coalesce(public.member_settings.settings, '{}'::jsonb) || jsonb_build_object(
        'freeTonightUntil', (v_now + interval '24 hours')::text,
        'freeTonightWindow', 'tonight',
        'freeTonightVibe', coalesce(nullif(public.member_settings.settings->>'freeTonightVibe', ''), 'Free for coffee or drinks')
      );
  else
    select max(e.expires_at) into v_existing_expires
    from private.member_entitlements e
    where e.user_id = v_intent.user_id
      and e.tier = v_intent.tier
      and e.status = 'active'
      and e.expires_at > v_now;

    v_new_expires := greatest(v_now, coalesce(v_existing_expires, v_now)) + make_interval(days => v_intent.duration_days);

    insert into private.member_entitlements(
      user_id, tier, status, provider, provider_reference, starts_at, expires_at, auto_renew
    )
    values (
      v_intent.user_id, v_intent.tier, 'active', 'paystack', p_reference, v_now, v_new_expires,
      coalesce(v_intent.auto_renew, false)
    )
    on conflict (provider, provider_reference) do nothing;
  end if;

  update private.payment_intents
  set status = 'succeeded',
      provider_transaction_id = coalesce(nullif(p_transaction_id, ''), provider_transaction_id),
      paid_at = coalesce(paid_at, v_now)
  where id = v_intent.id;

  return true;
end;
$function$;

revoke all on function public.settle_velo_paystack_payment(text, text) from public, anon, authenticated;
grant execute on function public.settle_velo_paystack_payment(text, text) to service_role;

create or replace function public.settle_velo_daraja_payment(p_checkout_request_id text, p_receipt_number text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_intent private.payment_intents%rowtype;
  v_now timestamptz := now();
  v_existing_expires timestamptz;
  v_new_expires timestamptz;
begin
  select * into v_intent from private.payment_intents
  where provider = 'mpesa_daraja' and checkout_request_id = p_checkout_request_id for update;
  if not found then return false; end if;
  if v_intent.status = 'succeeded' then return true; end if;
  if v_intent.status <> 'pending' or coalesce(p_receipt_number, '') = '' then return false; end if;

  if v_intent.tier = 'super_likes' then
    if v_intent.super_likes_count not in (1, 3, 15, 30) then return false; end if;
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
  elsif v_intent.tier = 'first_impressions' then
    if v_intent.first_impressions_count not in (1, 5) then return false; end if;
    insert into private.first_impression_wallets(user_id, balance, updated_at)
    values (v_intent.user_id, v_intent.first_impressions_count, v_now)
    on conflict (user_id) do update
      set balance = private.first_impression_wallets.balance + excluded.balance, updated_at = v_now;
  elsif v_intent.tier = 'call_credits' then
    if v_intent.call_credits_count not in (1, 5, 15) then return false; end if;
    insert into private.call_credit_wallets(user_id, balance, updated_at)
    values (v_intent.user_id, v_intent.call_credits_count, v_now)
    on conflict (user_id) do update
      set balance = private.call_credit_wallets.balance + excluded.balance, updated_at = v_now;
  elsif v_intent.tier = 'weekend_bundle' then
    insert into private.boost_wallets(user_id, credits, updated_at)
    values (v_intent.user_id, 1, v_now)
    on conflict (user_id) do update
      set credits = private.boost_wallets.credits + 1, updated_at = v_now;

    insert into private.super_like_wallets(user_id, balance, updated_at)
    values (v_intent.user_id, 3, v_now)
    on conflict (user_id) do update
      set balance = private.super_like_wallets.balance + 3, updated_at = v_now;

    insert into public.member_settings(user_id, settings)
    values (
      v_intent.user_id,
      jsonb_build_object(
        'freeTonightUntil', (v_now + interval '24 hours')::text,
        'freeTonightWindow', 'tonight',
        'freeTonightVibe', 'Free for coffee or drinks'
      )
    )
    on conflict (user_id) do update
      set settings = coalesce(public.member_settings.settings, '{}'::jsonb) || jsonb_build_object(
        'freeTonightUntil', (v_now + interval '24 hours')::text,
        'freeTonightWindow', 'tonight',
        'freeTonightVibe', coalesce(nullif(public.member_settings.settings->>'freeTonightVibe', ''), 'Free for coffee or drinks')
      );
  else
    select max(e.expires_at) into v_existing_expires
    from private.member_entitlements e
    where e.user_id = v_intent.user_id
      and e.tier = v_intent.tier
      and e.status = 'active'
      and e.expires_at > v_now;

    v_new_expires := greatest(v_now, coalesce(v_existing_expires, v_now)) + make_interval(days => v_intent.duration_days);

    insert into private.member_entitlements(
      user_id, tier, status, provider, provider_reference, starts_at, expires_at, auto_renew
    )
    values (
      v_intent.user_id, v_intent.tier, 'active', 'mpesa_daraja', p_receipt_number, v_now, v_new_expires, false
    )
    on conflict (provider, provider_reference) do nothing;
  end if;

  update private.payment_intents
  set status = 'succeeded',
      provider_transaction_id = p_receipt_number,
      paid_at = coalesce(paid_at, v_now)
  where id = v_intent.id;

  return true;
end;
$function$;

revoke all on function public.settle_velo_daraja_payment(text, text) from public, anon, authenticated;
grant execute on function public.settle_velo_daraja_payment(text, text) to service_role;

create or replace function public.get_my_membership_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_now timestamptz := now();
  v_active record;
  v_last record;
  v_hours_remaining integer := null;
  v_boost_credits integer := 0;
  v_super_credits integer := 0;
  v_impression_credits integer := 0;
  v_call_credits integer := 0;
begin
  if v_me is null then
    raise exception 'Authentication required';
  end if;

  select e.tier, e.expires_at, e.auto_renew
  into v_active
  from private.member_entitlements e
  where e.user_id = v_me
    and e.status = 'active'
    and e.starts_at <= v_now
    and e.expires_at > v_now
  order by
    case e.tier when 'platinum' then 3 when 'gold' then 2 when 'plus' then 1 else 0 end desc,
    e.expires_at desc
  limit 1;

  if found and v_active.expires_at is not null then
    v_hours_remaining := greatest(1, ceil(extract(epoch from (v_active.expires_at - v_now)) / 3600.0)::integer);
  end if;

  select e.tier, e.expires_at
  into v_last
  from private.member_entitlements e
  where e.user_id = v_me
    and e.status = 'active'
    and e.expires_at <= v_now
    and e.expires_at >= v_now - interval '7 days'
  order by e.expires_at desc
  limit 1;

  select coalesce(w.credits, 0) into v_boost_credits
  from private.boost_wallets w where w.user_id = v_me;

  select coalesce(w.balance, 0) into v_super_credits
  from private.super_like_wallets w where w.user_id = v_me;

  select coalesce(w.balance, 0) into v_impression_credits
  from private.first_impression_wallets w where w.user_id = v_me;

  select coalesce(w.balance, 0) into v_call_credits
  from private.call_credit_wallets w where w.user_id = v_me;

  return jsonb_build_object(
    'tier', coalesce(v_active.tier, 'free'),
    'expires_at', v_active.expires_at,
    'hours_remaining', v_hours_remaining,
    'is_expiring_soon', coalesce(v_hours_remaining is not null and v_hours_remaining <= 24, false),
    'auto_renew', coalesce(v_active.auto_renew, false),
    'recently_expired', coalesce(v_active.tier is null and v_last.tier is not null, false),
    'last_tier', v_last.tier,
    'last_expired_at', v_last.expires_at,
    'boost_credits', coalesce(v_boost_credits, 0),
    'super_likes_credits', coalesce(v_super_credits, 0),
    'first_impression_credits', coalesce(v_impression_credits, 0),
    'call_credits', coalesce(v_call_credits, 0)
  );
end;
$$;

revoke all on function public.get_my_membership_status() from public, anon;
grant execute on function public.get_my_membership_status() to authenticated;

create or replace function public.log_funnel_event(
  p_event_type text,
  p_target_id uuid default null,
  p_meta jsonb default '{}'::jsonb
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_evt text := lower(trim(coalesce(p_event_type, '')));
  v_safe_meta jsonb := case
    when p_meta is not null and jsonb_typeof(p_meta) = 'object' and length(p_meta::text) <= 512
    then p_meta
    else '{}'::jsonb
  end;
begin
  if v_me is null then
    return false;
  end if;

  if v_evt not in (
    'speed_date_joined',
    'speed_date_reminder_toggled',
    'micro_date_chip_used',
    'prompt_reaction_sent',
    'vouch_link_shared',
    'checkin_link_shared',
    'range_banner_adjusted',
    'micro_pass_selected',
    'checkout_retry_clicked',
    'checkout_method_switched',
    'expiry_winback_clicked',
    'weekend_bundle_selected',
    'first_impression_pack_selected',
    'call_pack_selected',
    'chat_quick_date_sent'
  ) then
    return false;
  end if;

  insert into private.funnel_events (user_id, event_type, target_id, meta)
  values (v_me, v_evt, p_target_id, v_safe_meta);
  return true;
end;
$$;

revoke all on function public.log_funnel_event(text, uuid, jsonb) from public, anon;
grant execute on function public.log_funnel_event(text, uuid, jsonb) to authenticated;
