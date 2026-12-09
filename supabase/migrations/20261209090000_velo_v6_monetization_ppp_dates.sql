-- VELO v6: Rebalanced Micro-Pricing, Priority First Impression & Weekend Date Bundles,
-- Regional PPP Server Verification, Auto-Renew/Win-Back Status, and Curated Date Venue Perks.

-- ============================================================================
-- 1. Extend private.payment_intents & private.member_entitlements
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
    check (tier in ('plus', 'gold', 'platinum', 'super_likes', 'boosts', 'first_impressions', 'weekend_bundle'));
end;
$$;

alter table private.payment_intents add column if not exists first_impressions_count integer;
alter table private.payment_intents add column if not exists ppp_tier text not null default 'standard';
alter table private.payment_intents add column if not exists auto_renew boolean not null default false;
alter table private.member_entitlements add column if not exists auto_renew boolean not null default false;

-- ============================================================================
-- 2. Purchased First Impression Credits Wallet + Quota Upgrade
-- ============================================================================
create table if not exists private.first_impression_wallets (
  user_id uuid primary key references auth.users(id) on delete cascade,
  balance integer not null default 0 check (balance >= 0),
  updated_at timestamptz not null default now()
);

alter table private.first_impression_wallets enable row level security;
revoke all on table private.first_impression_wallets from public, anon, authenticated;
grant select, insert, update on table private.first_impression_wallets to service_role;

create or replace function public.get_velo_first_impression_wallet()
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_balance integer := 0;
begin
  if v_me is null then
    raise exception 'Authentication required';
  end if;
  select coalesce(w.balance, 0) into v_balance
  from private.first_impression_wallets w
  where w.user_id = v_me;
  return coalesce(v_balance, 0);
end;
$$;

revoke all on function public.get_velo_first_impression_wallet() from public, anon;
grant execute on function public.get_velo_first_impression_wallet() to authenticated;

create or replace function public.get_first_impressions_remaining()
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_daily_used integer := 0;
  v_wallet integer := 0;
begin
  if v_me is null then
    return 0;
  end if;

  select count(*)::integer into v_daily_used
  from public.first_impressions
  where sender_id = v_me
    and created_at >= date_trunc('day', now());

  select coalesce(w.balance, 0) into v_wallet
  from private.first_impression_wallets w
  where w.user_id = v_me;

  return greatest(0, 5 - coalesce(v_daily_used, 0)) + coalesce(v_wallet, 0);
end;
$$;

revoke all on function public.get_first_impressions_remaining() from public, anon;
grant execute on function public.get_first_impressions_remaining() to authenticated;

create or replace function public.send_first_impression(
  p_recipient_id uuid,
  p_body text,
  p_target_context text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sender uuid := auth.uid();
  v_used integer := 0;
  v_wallet_balance integer := 0;
  v_used_credit boolean := false;
  v_id uuid;
  v_context text := nullif(left(trim(coalesce(p_target_context, '')), 120), '');
  v_sender_verified boolean := false;
  v_recipient_verified_only boolean := false;
begin
  if v_sender is null then
    raise exception 'Authentication required';
  end if;
  if p_recipient_id is null or p_recipient_id = v_sender then
    raise exception 'Choose another member';
  end if;
  if p_body is null or char_length(trim(p_body)) < 1 or char_length(trim(p_body)) > 500 then
    raise exception 'Message must be between 1 and 500 characters';
  end if;

  select coalesce(p.is_verified, false) into v_sender_verified
  from public.profiles p
  where p.id = v_sender
    and p.is_complete is true
    and coalesce(p.moderation_status, 'active') <> 'suspended';

  if not found then
    raise exception 'Complete your profile before sending a First Impression';
  end if;

  if not exists (
    select 1
    from public.profiles p
    left join public.member_settings ms on ms.user_id = p.id
    where p.id = p_recipient_id
      and p.is_complete is true
      and coalesce(p.moderation_status, 'active') <> 'suspended'
      and p.birth_date is not null
      and p.birth_date <= current_date - interval '18 years'
      and p.birth_date >= current_date - interval '120 years'
      and coalesce(ms.settings->>'enableDiscovery', 'true') <> 'false'
      and (
        coalesce(ms.settings->>'visibility', 'standard') <> 'incognito'
        or exists (
          select 1 from public.likes prior_like
          where prior_like.from_user = p.id and prior_like.to_user = v_sender
        )
      )
  ) then
    raise exception 'This member is not available';
  end if;

  select coalesce(ms.settings->>'photoVerifiedChat', 'false') = 'true'
  into v_recipient_verified_only
  from public.member_settings ms
  where ms.user_id = p_recipient_id;

  if coalesce(v_recipient_verified_only, false) and not v_sender_verified then
    raise exception 'This member only accepts openers from video-verified profiles.';
  end if;

  if exists (
    select 1 from public.user_blocks b
    where (b.blocker_id = v_sender and b.blocked_id = p_recipient_id)
       or (b.blocker_id = p_recipient_id and b.blocked_id = v_sender)
  ) then
    raise exception 'This member is not available';
  end if;

  select count(*)::integer into v_used
  from public.first_impressions
  where sender_id = v_sender
    and created_at >= date_trunc('day', now());

  select coalesce(w.balance, 0) into v_wallet_balance
  from private.first_impression_wallets w
  where w.user_id = v_sender;

  if v_used >= 5 then
    insert into private.first_impression_wallets(user_id, balance)
    values (v_sender, 0)
    on conflict (user_id) do nothing;

    select w.balance into v_wallet_balance
    from private.first_impression_wallets w
    where w.user_id = v_sender
    for update;

    if coalesce(v_wallet_balance, 0) < 1 then
      raise exception 'You have used all 5 free First Impressions for today. Unlock a Priority First Impression or wait until tomorrow.';
    end if;

    update private.first_impression_wallets
    set balance = balance - 1, updated_at = now()
    where user_id = v_sender;

    v_wallet_balance := v_wallet_balance - 1;
    v_used_credit := true;
  end if;

  insert into public.first_impressions(sender_id, recipient_id, body, target_context)
  values (v_sender, p_recipient_id, trim(p_body), v_context)
  returning id into v_id;

  insert into public.likes(from_user, to_user, is_priority)
  values (v_sender, p_recipient_id, true)
  on conflict (from_user, to_user) do update
    set is_priority = true;

  return jsonb_build_object(
    'id', v_id,
    'target_context', v_context,
    'used_purchased_credit', v_used_credit,
    'remaining', greatest(0, 5 - (v_used + case when v_used_credit then 0 else 1 end)) + coalesce(v_wallet_balance, 0)
  );
end;
$$;

revoke all on function public.send_first_impression(uuid, text, text) from public, anon;
grant execute on function public.send_first_impression(uuid, text, text) to authenticated;

-- ============================================================================
-- 3. Rebalanced Micro-Pricing, Regional PPP, Weekend Bundle & Addon RPCs
-- ============================================================================
drop function if exists public.create_velo_payment_intent(uuid, text, text, bigint, integer);
create or replace function public.create_velo_payment_intent(
  p_user_id uuid,
  p_reference text,
  p_tier text,
  p_amount_minor bigint,
  p_duration_days integer,
  p_ppp_tier text default 'standard',
  p_auto_renew boolean default false
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_ppp text := lower(trim(coalesce(p_ppp_tier, 'standard')));
begin
  if v_ppp not in ('standard', 'growth', 'global') then
    v_ppp := 'standard';
  end if;

  if p_user_id is null
    or p_reference !~ '^VELO_[a-f0-9]{32}$'
    or p_tier not in ('plus', 'gold', 'platinum')
    or p_amount_minor <= 0
    or p_duration_days not in (1, 3, 7, 30, 180) then
    raise exception 'Invalid VELO payment intent';
  end if;

  insert into private.payment_intents(
    user_id, provider, provider_reference, tier, amount_minor, currency, duration_days, ppp_tier, auto_renew
  ) values (
    p_user_id, 'paystack', p_reference, p_tier, p_amount_minor, 'KES', p_duration_days, v_ppp, coalesce(p_auto_renew, false)
  );
end;
$function$;

revoke all on function public.create_velo_payment_intent(uuid, text, text, bigint, integer, text, boolean) from public, anon, authenticated;
grant execute on function public.create_velo_payment_intent(uuid, text, text, bigint, integer, text, boolean) to service_role;

drop function if exists public.create_velo_boost_payment_intent(uuid, text, text, text, integer);
create or replace function public.create_velo_boost_payment_intent(
  p_user_id uuid,
  p_reference text,
  p_provider text,
  p_customer_phone text default null,
  p_boost_count integer default 1,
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

  v_base_amount := case p_boost_count
    when 1 then 8900
    when 5 then 34900
    when 10 then 59900
    else null
  end;

  v_amount := case
    when p_provider = 'mpesa_daraja' then v_base_amount
    else coalesce(p_amount_minor, v_base_amount)
  end;

  if p_user_id is null
    or p_reference !~ '^VELO_(BOOST|MPESA_BOOST)_[a-f0-9]{32}$'
    or p_provider not in ('paystack', 'mpesa_daraja')
    or v_base_amount is null
    or v_amount < v_base_amount
    or v_amount > v_base_amount * 5
    or (p_provider = 'mpesa_daraja' and coalesce(p_customer_phone, '') !~ '^254[17][0-9]{8}$')
  then
    raise exception 'Invalid VELO Boost payment intent';
  end if;

  insert into private.payment_intents(
    user_id, provider, provider_reference, tier, amount_minor, currency,
    duration_days, customer_phone, boost_count, ppp_tier
  ) values (
    p_user_id, p_provider, p_reference, 'boosts', v_amount, 'KES',
    30, p_customer_phone, p_boost_count, v_ppp
  );
end;
$function$;

revoke all on function public.create_velo_boost_payment_intent(uuid, text, text, text, integer, bigint, text) from public, anon, authenticated;
grant execute on function public.create_velo_boost_payment_intent(uuid, text, text, text, integer, bigint, text) to service_role;

drop function if exists public.create_velo_super_like_payment_intent(uuid, text, text, text, integer);
create or replace function public.create_velo_super_like_payment_intent(
  p_user_id uuid,
  p_reference text,
  p_provider text,
  p_customer_phone text default null,
  p_super_likes_count integer default 3,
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

  v_base_amount := case p_super_likes_count
    when 1 then 6900
    when 3 then 14900
    when 15 then 59000
    when 30 then 99000
    else null
  end;

  v_amount := case
    when p_provider = 'mpesa_daraja' then v_base_amount
    else coalesce(p_amount_minor, v_base_amount)
  end;

  if p_user_id is null
    or p_reference !~ '^VELO_(SUPER|MPESA_SUPER)_[a-f0-9]{32}$'
    or p_provider not in ('paystack', 'mpesa_daraja')
    or v_base_amount is null
    or v_amount < v_base_amount
    or v_amount > v_base_amount * 5
    or (p_provider = 'mpesa_daraja' and coalesce(p_customer_phone, '') !~ '^254[17][0-9]{8}$')
  then
    raise exception 'Invalid VELO Super Likes payment intent';
  end if;

  insert into private.payment_intents(
    user_id, provider, provider_reference, tier, amount_minor, currency,
    duration_days, customer_phone, super_likes_count, ppp_tier
  ) values (
    p_user_id, p_provider, p_reference, 'super_likes', v_amount, 'KES',
    7, p_customer_phone, p_super_likes_count, v_ppp
  );
end;
$function$;

revoke all on function public.create_velo_super_like_payment_intent(uuid, text, text, text, integer, bigint, text) from public, anon, authenticated;
grant execute on function public.create_velo_super_like_payment_intent(uuid, text, text, text, integer, bigint, text) to service_role;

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
  else
    v_base_amount := null;
  end if;

  v_amount := case
    when p_provider = 'mpesa_daraja' then v_base_amount
    else coalesce(p_amount_minor, v_base_amount)
  end;

  if p_user_id is null
    or p_reference !~ '^VELO_(?:MPESA_)?(?:IMPRESSION|BUNDLE)_[a-f0-9]{32}$'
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
    duration_days, customer_phone, first_impressions_count, boost_count, super_likes_count, ppp_tier
  ) values (
    p_user_id,
    p_provider,
    p_reference,
    p_tier,
    v_amount,
    'KES',
    case when p_tier = 'weekend_bundle' then 3 else 7 end,
    p_customer_phone,
    case when p_tier = 'first_impressions' then p_count else null end,
    case when p_tier = 'weekend_bundle' then 1 else null end,
    case when p_tier = 'weekend_bundle' then 3 else null end,
    v_ppp
  );
end;
$function$;

revoke all on function public.create_velo_addon_payment_intent(uuid, text, text, text, integer, text, bigint, text) from public, anon, authenticated;
grant execute on function public.create_velo_addon_payment_intent(uuid, text, text, text, integer, text, bigint, text) to service_role;

-- Update unified Paystack settlement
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

-- Update unified Daraja settlement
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

-- ============================================================================
-- 4. Membership Status & Expiry Win-Back RPC + Wallet Summary
-- ============================================================================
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
    'first_impression_credits', coalesce(v_impression_credits, 0)
  );
end;
$$;

revoke all on function public.get_my_membership_status() from public, anon;
grant execute on function public.get_my_membership_status() to authenticated;

-- ============================================================================
-- 5. Curated Date Venue Perks & Funnel Event Additions
-- ============================================================================
alter table public.date_invites
  add column if not exists venue_perk text
  check (venue_perk is null or char_length(venue_perk) <= 120);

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
