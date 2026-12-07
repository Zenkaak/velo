-- Secure lookup for push notifications tied to an authenticated outgoing call.
create or replace function public.get_match_call_push_subscriptions(
  target_match_id uuid,
  target_call_id uuid
)
returns table(endpoint text, p256dh text, auth text)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_sender uuid := (select auth.uid());
  v_recipient uuid;
  v_call public.call_sessions%rowtype;
begin
  if v_sender is null then raise exception 'Authentication required'; end if;
  select * into v_call from public.call_sessions cs
  where cs.id = target_call_id and cs.match_id = target_match_id
    and cs.caller_id = v_sender and cs.status in ('ringing', 'missed') limit 1;
  if v_call.id is null then raise exception 'Call notification is not authorized'; end if;
  select case when mt.user_one = v_sender then mt.user_two else mt.user_one end
    into v_recipient
  from public.matches mt
  where mt.id = target_match_id and v_sender in (mt.user_one, mt.user_two)
    and not exists (
      select 1 from public.user_blocks b
      where (b.blocker_id = mt.user_one and b.blocked_id = mt.user_two)
         or (b.blocker_id = mt.user_two and b.blocked_id = mt.user_one)
    );
  if v_recipient is null then raise exception 'Match not found'; end if;
  if exists (select 1 from public.member_settings ms where ms.user_id = v_recipient
    and coalesce(ms.settings->>'pushAlerts', 'true') = 'false') then return; end if;
  return query select ps.endpoint, ps.p256dh, ps.auth
    from public.push_subscriptions ps where ps.user_id = v_recipient;
end;
$function$;
revoke all on function public.get_match_call_push_subscriptions(uuid, uuid) from public, anon;
grant execute on function public.get_match_call_push_subscriptions(uuid, uuid) to authenticated;
