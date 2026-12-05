-- One-off VELO Super Likes packs: 3 / 15 / 30 credits via verified M-Pesa or Paystack.
alter table private.payment_intents drop constraint if exists payment_intents_tier_check;
alter table private.payment_intents add constraint payment_intents_tier_check
  check (tier in ('plus', 'gold', 'platinum', 'super_likes'));
alter table private.payment_intents add column if not exists super_likes_count integer;

create table if not exists private.super_like_wallets (
  user_id uuid primary key references auth.users(id) on delete cascade,
  balance integer not null default 0 check (balance >= 0),
  updated_at timestamptz not null default now()
);
alter table private.super_like_wallets enable row level security;
revoke all on table private.super_like_wallets from public, anon, authenticated;
grant select, insert, update on table private.super_like_wallets to service_role;

create or replace function public.create_velo_super_like_payment_intent(
  p_user_id uuid, p_reference text, p_provider text, p_customer_phone text default null,
  p_super_likes_count integer default 3
) returns void language plpgsql security definer set search_path = '' as $function$
declare v_amount bigint;
begin
  v_amount := case p_super_likes_count when 3 then 130000 when 15 then 510000 when 30 then 780000 else null end;
  if p_user_id is null
    or p_reference !~ '^VELO_(SUPER|MPESA_SUPER)_[a-f0-9]{32}$'
    or p_provider not in ('paystack', 'mpesa_daraja')
    or v_amount is null
    or (p_provider = 'mpesa_daraja' and coalesce(p_customer_phone, '') !~ '^254[17][0-9]{8}$')
  then raise exception 'Invalid VELO Super Likes payment intent'; end if;
  insert into private.payment_intents(
    user_id, provider, provider_reference, tier, amount_minor, currency, duration_days,
    customer_phone, super_likes_count
  ) values (p_user_id, p_provider, p_reference, 'super_likes', v_amount, 'KES', 7,
    p_customer_phone, p_super_likes_count);
end;
$function$;

create or replace function public.get_velo_super_like_wallet()
returns integer language plpgsql stable security definer set search_path = '' as $function$
declare v_balance integer;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  select coalesce(w.balance, 0) into v_balance from private.super_like_wallets w where w.user_id = auth.uid();
  return coalesce(v_balance, 0);
end;
$function$;

create or replace function public.settle_velo_paystack_payment(p_reference text, p_transaction_id text)
returns boolean language plpgsql security definer set search_path = '' as $function$
declare v_intent private.payment_intents%rowtype; v_now timestamptz := now();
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
returns boolean language plpgsql security definer set search_path = '' as $function$
declare v_intent private.payment_intents%rowtype; v_now timestamptz := now();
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

-- A purchased credit is consumed atomically when a free member sends a Super Like.
create or replace function public.swipe_decision(
  p_target_id uuid, p_action text, p_opener text default null, p_is_priority boolean default false
) returns jsonb language plpgsql security definer set search_path = '' as $function$
declare
  v_me uuid := auth.uid(); v_action text := lower(trim(coalesce(p_action, '')));
  v_has_gold boolean := false; v_is_priority boolean := coalesce(p_is_priority, false);
  v_first uuid; v_second uuid; v_reciprocal boolean := false; v_match_id uuid := null;
  v_opener text := nullif(left(trim(coalesce(p_opener, '')), 2000), '');
  v_wallet_balance integer := 0; v_already_priority boolean := false; v_credit_spent boolean := false;
begin
  if v_me is null then raise exception 'Authentication required'; end if;
  if p_target_id is null or p_target_id = v_me then raise exception 'Invalid target member'; end if;
  if v_action not in ('like', 'pass', 'rewind') then raise exception 'Unsupported swipe action'; end if;
  select exists(select 1 from private.member_entitlements e
    where e.user_id = v_me and e.tier in ('gold', 'platinum') and e.status = 'active'
      and e.starts_at <= now() and e.expires_at > now()) into v_has_gold;
  if v_action = 'pass' then
    insert into public.user_passes(user_id, passed_user_id) values (v_me, p_target_id)
    on conflict (user_id, passed_user_id) do nothing;
    return jsonb_build_object('ok', true, 'action', 'pass', 'matched', false, 'match_id', null);
  end if;
  if v_action = 'rewind' then
    if not v_has_gold then raise exception 'VELO Gold is required to rewind passes'; end if;
    delete from public.user_passes where user_id = v_me and passed_user_id = p_target_id;
    return jsonb_build_object('ok', true, 'action', 'rewind', 'matched', false, 'match_id', null);
  end if;
  if exists(select 1 from public.user_blocks b
    where (b.blocker_id = v_me and b.blocked_id = p_target_id)
       or (b.blocker_id = p_target_id and b.blocked_id = v_me)) then
    raise exception 'This member is not available';
  end if;
  if not exists(select 1 from public.profiles p
    where p.id = p_target_id and p.is_complete is true and p.birth_date is not null) then
    raise exception 'This member profile is unavailable';
  end if;
  if v_is_priority and not v_has_gold then
    select coalesce(l.is_priority, false) into v_already_priority
    from public.likes l where l.from_user = v_me and l.to_user = p_target_id;
    if not coalesce(v_already_priority, false) then
      insert into private.super_like_wallets(user_id, balance) values (v_me, 0)
      on conflict (user_id) do nothing;
      select w.balance into v_wallet_balance from private.super_like_wallets w
      where w.user_id = v_me for update;
      if coalesce(v_wallet_balance, 0) < 1 then raise exception 'A Super Like credit or VELO Gold is required'; end if;
      update private.super_like_wallets set balance = balance - 1, updated_at = now() where user_id = v_me;
      v_credit_spent := true; v_wallet_balance := v_wallet_balance - 1;
    end if;
  end if;
  insert into public.likes(from_user, to_user, is_priority) values (v_me, p_target_id, v_is_priority)
  on conflict (from_user, to_user) do update
    set is_priority = public.likes.is_priority or excluded.is_priority;
  select exists(select 1 from public.likes l where l.from_user = p_target_id and l.to_user = v_me)
  into v_reciprocal;
  if v_reciprocal then
    if v_me < p_target_id then v_first := v_me; v_second := p_target_id;
    else v_first := p_target_id; v_second := v_me; end if;
    insert into public.matches(user_one, user_two) values (v_first, v_second)
    on conflict (user_one, user_two) do nothing;
    select m.id into v_match_id from public.matches m
    where m.user_one = v_first and m.user_two = v_second limit 1;
    if v_match_id is not null and v_opener is not null then
      insert into public.messages(match_id, sender_id, body) values (v_match_id, v_me, v_opener);
    end if;
  end if;
  if not v_has_gold then
    select coalesce(w.balance, 0) into v_wallet_balance from private.super_like_wallets w where w.user_id = v_me;
  end if;
  return jsonb_build_object('ok', true, 'action', 'like', 'is_priority', v_is_priority,
    'matched', v_reciprocal, 'match_id', v_match_id,
    'super_likes_remaining', case when v_has_gold then null else coalesce(v_wallet_balance, 0) end,
    'super_like_credit_spent', v_credit_spent);
end;
$function$;

revoke all on function public.create_velo_super_like_payment_intent(uuid,text,text,text,integer) from public, anon, authenticated;
grant execute on function public.create_velo_super_like_payment_intent(uuid,text,text,text,integer) to service_role;
revoke all on function public.get_velo_super_like_wallet() from public, anon;
grant execute on function public.get_velo_super_like_wallet() to authenticated;
revoke all on function public.settle_velo_paystack_payment(text,text) from public, anon, authenticated;
grant execute on function public.settle_velo_paystack_payment(text,text) to service_role;
revoke all on function public.settle_velo_daraja_payment(text,text) from public, anon, authenticated;
grant execute on function public.settle_velo_daraja_payment(text,text) to service_role;
revoke all on function public.swipe_decision(uuid,text,text,boolean) from public, anon;
grant execute on function public.swipe_decision(uuid,text,text,boolean) to authenticated;
