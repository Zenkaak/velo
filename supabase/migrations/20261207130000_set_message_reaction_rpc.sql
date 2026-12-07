create or replace function public.set_message_reaction(
  p_message_id uuid, p_reaction text, p_enabled boolean
)
returns void language plpgsql security definer set search_path = ''
as $function$
declare v_user uuid := (select auth.uid()); v_match uuid; v_sender uuid;
begin
  if v_user is null then raise exception 'Authentication required'; end if;
  if p_reaction is null or p_reaction not in ('heart') then raise exception 'Unsupported reaction'; end if;
  select msg.match_id, msg.sender_id into v_match, v_sender
  from public.messages msg join public.matches mt on mt.id = msg.match_id
  where msg.id = p_message_id and v_user in (mt.user_one, mt.user_two)
    and not private.is_blocked_in_match(mt.id);
  if v_match is null then raise exception 'Message not found in this conversation'; end if;
  if v_sender = v_user then raise exception 'You can only react to messages you received'; end if;
  if p_enabled then
    insert into public.message_reactions(message_id,user_id,reaction)
    values (p_message_id,v_user,p_reaction)
    on conflict (message_id,user_id) do update set reaction = excluded.reaction;
  else
    delete from public.message_reactions where message_id=p_message_id and user_id=v_user;
  end if;
end;
$function$;
revoke all on function public.set_message_reaction(uuid,text,boolean) from public, anon;
grant execute on function public.set_message_reaction(uuid,text,boolean) to authenticated;
