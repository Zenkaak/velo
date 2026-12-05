create or replace function public.create_velo_payment_intent(
  p_user_id uuid,
  p_reference text,
  p_tier text,
  p_amount_minor bigint,
  p_duration_days integer
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if p_user_id is null
    or p_reference !~ '^VELO_[a-f0-9]{32}$'
    or p_tier not in ('plus', 'gold', 'platinum')
    or p_amount_minor <= 0
    or p_duration_days not in (7, 30, 180) then
    raise exception 'Invalid VELO payment intent';
  end if;

  insert into private.payment_intents(
    user_id, provider, provider_reference, tier, amount_minor, currency, duration_days
  ) values (
    p_user_id, 'paystack', p_reference, p_tier, p_amount_minor, 'KES', p_duration_days
  );
end;
$function$;

create or replace function public.get_velo_payment_intent(p_reference text)
returns table (
  id uuid,
  user_id uuid,
  tier text,
  amount_minor bigint,
  currency text,
  duration_days integer,
  status text
)
language sql
stable
security definer
set search_path = ''
as $function$
  select p.id, p.user_id, p.tier, p.amount_minor, p.currency, p.duration_days, p.status
  from private.payment_intents p
  where p.provider = 'paystack' and p.provider_reference = p_reference
  limit 1;
$function$;

create or replace function public.settle_velo_paystack_payment(
  p_reference text,
  p_transaction_id text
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
  where provider = 'paystack' and provider_reference = p_reference
  for update;

  if not found then
    return false;
  end if;

  if v_intent.status not in ('pending', 'succeeded') then
    return false;
  end if;

  insert into private.member_entitlements as current_entitlement(
    user_id, tier, status, provider, provider_reference, starts_at, expires_at
  ) values (
    v_intent.user_id,
    v_intent.tier,
    'active',
    'paystack',
    p_reference,
    v_now,
    v_now + make_interval(days => v_intent.duration_days)
  )
  on conflict (provider, provider_reference) do update
    set user_id = excluded.user_id,
        tier = excluded.tier,
        status = 'active',
        starts_at = least(current_entitlement.starts_at, excluded.starts_at),
        expires_at = greatest(current_entitlement.expires_at, excluded.expires_at);

  update private.payment_intents
  set status = 'succeeded',
      provider_transaction_id = coalesce(nullif(p_transaction_id, ''), provider_transaction_id),
      paid_at = coalesce(paid_at, v_now)
  where id = v_intent.id;

  return true;
end;
$function$;

revoke all on function public.create_velo_payment_intent(uuid, text, text, bigint, integer) from public, anon, authenticated;
revoke all on function public.get_velo_payment_intent(text) from public, anon, authenticated;
revoke all on function public.settle_velo_paystack_payment(text, text) from public, anon, authenticated;
grant execute on function public.create_velo_payment_intent(uuid, text, text, bigint, integer) to service_role;
grant execute on function public.get_velo_payment_intent(text) to service_role;
grant execute on function public.settle_velo_paystack_payment(text, text) to service_role;

create or replace function public.set_velo_payment_authorization_url(p_reference text, p_authorization_url text)
returns void
language sql
security definer
set search_path = ''
as $function$
  update private.payment_intents
  set authorization_url = p_authorization_url
  where provider_reference = p_reference and status = 'pending';
$function$;

create or replace function public.mark_velo_payment_initialization_failed(p_reference text)
returns void
language sql
security definer
set search_path = ''
as $function$
  update private.payment_intents
  set status = 'failed'
  where provider_reference = p_reference and status = 'pending';
$function$;

create or replace function public.mark_velo_payment_failed(p_reference text)
returns void
language sql
security definer
set search_path = ''
as $function$
  update private.payment_intents
  set status = 'failed'
  where provider_reference = p_reference and status = 'pending';
$function$;

revoke all on function public.set_velo_payment_authorization_url(text, text) from public, anon, authenticated;
revoke all on function public.mark_velo_payment_initialization_failed(text) from public, anon, authenticated;
revoke all on function public.mark_velo_payment_failed(text) from public, anon, authenticated;
grant execute on function public.set_velo_payment_authorization_url(text, text) to service_role;
grant execute on function public.mark_velo_payment_initialization_failed(text) to service_role;
grant execute on function public.mark_velo_payment_failed(text) to service_role;
