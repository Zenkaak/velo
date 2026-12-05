alter table private.payment_intents
  add column if not exists provider_result_code integer,
  add column if not exists provider_result_description text;

create or replace function public.record_velo_daraja_payment_failure(
  p_checkout_request_id text,
  p_result_code integer,
  p_result_description text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
begin
  update private.payment_intents
  set status = case when p_result_code = 1032 then 'cancelled' else 'failed' end,
      provider_result_code = p_result_code,
      provider_result_description = left(coalesce(nullif(p_result_description, ''), 'Safaricom reported that the payment was not completed.'), 500)
  where provider = 'mpesa_daraja'
    and checkout_request_id = p_checkout_request_id
    and status = 'pending';
  return found;
end;
$function$;

create or replace function public.get_velo_daraja_payment_status(p_checkout_request_id text)
returns table (
  user_id uuid,
  status text,
  provider_result_code integer,
  provider_result_description text
)
language sql
stable
security definer
set search_path = ''
as $function$
  select p.user_id, p.status, p.provider_result_code, p.provider_result_description
  from private.payment_intents p
  where p.provider = 'mpesa_daraja'
    and p.checkout_request_id = p_checkout_request_id
  limit 1;
$function$;

revoke all on function public.record_velo_daraja_payment_failure(text, integer, text) from public, anon, authenticated;
revoke all on function public.get_velo_daraja_payment_status(text) from public, anon, authenticated;
grant execute on function public.record_velo_daraja_payment_failure(text, integer, text) to service_role;
grant execute on function public.get_velo_daraja_payment_status(text) to service_role;
