create or replace function public.get_message_reaction_push_subscriptions(target_message_id uuid)
returns table(endpoint text, p256dh text, auth text, actor_name text)
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  recipient uuid;
  thread uuid;
  sender_name text;
begin
  if actor is null then raise exception 'Authentication required'; end if;
  select msg.sender_id, msg.match_id into recipient, thread
  from public.messages msg
  join public.message_reactions r on r.message_id = msg.id and r.user_id = actor and r.reaction = 'heart'
  join public.matches mt on mt.id = msg.match_id
  where msg.id = target_message_id
    and msg.sender_id <> actor
    and actor in (mt.user_one, mt.user_two)
    and not private.is_blocked_in_match(mt.id);
  if recipient is null then raise exception 'Message reaction not authorized'; end if;
  select p.display_name into sender_name from public.profiles p where p.id = actor;
  if exists (
    select 1 from public.member_settings ms
    where ms.user_id = recipient
      and coalesce(ms.settings->>'pushAlerts','true') = 'false'
  ) then return; end if;
  return query
    select ps.endpoint, ps.p256dh, ps.auth, coalesce(sender_name,'Your match')
    from public.push_subscriptions ps where ps.user_id = recipient;
end;
$$;
revoke all on function public.get_message_reaction_push_subscriptions(uuid) from public, anon;
grant execute on function public.get_message_reaction_push_subscriptions(uuid) to authenticated;
