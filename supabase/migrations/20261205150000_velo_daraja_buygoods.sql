alter table private.payment_intents
  add column if not exists checkout_request_id text unique,
  add column if not exists merchant_request_id text,
  add column if not exists customer_phone text;

create index if not exists payment_intents_checkout_request_idx
  on private.payment_intents(checkout_request_id)
  where checkout_request_id is not null;

create or replace function public.create_velo_daraja_payment_intent(
  p_user_id uuid,
  p_reference text,
  p_tier text,
  p_amount_minor bigint,
  p_duration_days integer,
  p_customer_phone text
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if p_user_id is null
    or p_reference !~ '^VELO_MPESA_[a-f0-9]{32}$'
    or p_tier not in ('plus', 'gold', 'platinum')
    or p_amount_minor <= 0
    or p_duration_days not in (7, 30, 180)
    or p_customer_phone !~ '^254[17][0-9]{8}$' then
    raise exception 'Invalid VELO Daraja payment intent';
  end if;

  insert into private.payment_intents(
    user_id, provider, provider_reference, tier, amount_minor, currency,
    duration_days, customer_phone
  ) values (
    p_user_id, 'mpesa_daraja', p_reference, p_tier, p_amount_minor,
    'KES', p_duration_days, p_customer_phone
  );
end;
$function$;

create or replace function public.set_velo_daraja_checkout(
  p_reference text,
  p_checkout_request_id text,
  p_merchant_request_id text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
begin
  update private.payment_intents
  set checkout_request_id = p_checkout_request_id,
      merchant_request_id = p_merchant_request_id
  where provider = 'mpesa_daraja'
    and provider_reference = p_reference
    and status = 'pending'
    and checkout_request_id is null;
  return found;
end;
$function$;

create or replace function public.get_velo_daraja_payment_intent(p_checkout_request_id text)
returns table (
  id uuid,
  user_id uuid,
  tier text,
  amount_minor bigint,
  currency text,
  duration_days integer,
  status text,
  customer_phone text,
  provider_reference text
)
language sql
stable
security definer
set search_path = ''
as $function$
  select p.id, p.user_id, p.tier, p.amount_minor, p.currency,
         p.duration_days, p.status, p.customer_phone, p.provider_reference
  from private.payment_intents p
  where p.provider = 'mpesa_daraja'
    and p.checkout_request_id = p_checkout_request_id
  limit 1;
$function$;

create or replace function public.mark_velo_daraja_payment_failed(p_checkout_request_id text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
begin
  update private.payment_intents
  set status = 'failed'
  where provider = 'mpesa_daraja'
    and checkout_request_id = p_checkout_request_id
    and status = 'pending';
  return found;
end;
$function$;

create or replace function public.settle_velo_daraja_payment(
  p_checkout_request_id text,
  p_receipt_number text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_intent private.payment_intents%rowtype;
  v_now timestamptz := now();
begin
  select * into v_intent
  from private.payment_intents
  where provider = 'mpesa_daraja'
    and checkout_request_id = p_checkout_request_id
  for update;

  if not found then
    return false;
  end if;

  if v_intent.status = 'succeeded' then
    return true;
  end if;
  if v_intent.status <> 'pending' or coalesce(p_receipt_number, '') = '' then
    return false;
  end if;

  insert into private.member_entitlements(
    user_id, tier, status, provider, provider_reference, starts_at, expires_at
  ) values (
    v_intent.user_id, v_intent.tier, 'active', 'mpesa_daraja',
    p_receipt_number, v_now, v_now + make_interval(days => v_intent.duration_days)
  )
  on conflict (provider, provider_reference) do nothing;

  update private.payment_intents
  set status = 'succeeded',
      provider_transaction_id = p_receipt_number,
      paid_at = coalesce(paid_at, v_now)
  where id = v_intent.id;

  return true;
end;
$function$;

revoke all on function public.create_velo_daraja_payment_intent(uuid, text, text, bigint, integer, text) from public, anon, authenticated;
revoke all on function public.set_velo_daraja_checkout(text, text, text) from public, anon, authenticated;
revoke all on function public.get_velo_daraja_payment_intent(text) from public, anon, authenticated;
revoke all on function public.mark_velo_daraja_payment_failed(text) from public, anon, authenticated;
revoke all on function public.settle_velo_daraja_payment(text, text) from public, anon, authenticated;
grant execute on function public.create_velo_daraja_payment_intent(uuid, text, text, bigint, integer, text) to service_role;
grant execute on function public.set_velo_daraja_checkout(text, text, text) to service_role;
grant execute on function public.get_velo_daraja_payment_intent(text) to service_role;
grant execute on function public.mark_velo_daraja_payment_failed(text) to service_role;
grant execute on function public.settle_velo_daraja_payment(text, text) to service_role;
