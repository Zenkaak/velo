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

  -- The unique provider/reference pair makes replayed callbacks a no-op.
  -- Do not recompute or extend the entitlement expiry on duplicate delivery.
  insert into private.member_entitlements(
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
  on conflict (provider, provider_reference) do nothing;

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
