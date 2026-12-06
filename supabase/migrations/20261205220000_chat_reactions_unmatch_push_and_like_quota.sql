-- 1. Persistent real-time message heart reactions
create table if not exists public.message_reactions (
  message_id uuid not null references public.messages(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  reaction text not null default 'heart' check (reaction in ('heart')),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id)
);

create index if not exists message_reactions_message_created_idx
  on public.message_reactions (message_id, created_at desc);

create index if not exists message_reactions_user_idx
  on public.message_reactions (user_id);

alter table public.message_reactions replica identity full;
alter table public.message_reactions enable row level security;

drop policy if exists "Matched members can view message reactions" on public.message_reactions;
create policy "Matched members can view message reactions"
  on public.message_reactions
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.messages msg
      join public.matches mt on mt.id = msg.match_id
      where msg.id = message_reactions.message_id
        and ((select auth.uid()) = mt.user_one or (select auth.uid()) = mt.user_two)
        and not private.is_blocked_in_match(mt.id)
    )
  );

drop policy if exists "Matched members can react to received messages" on public.message_reactions;
create policy "Matched members can react to received messages"
  on public.message_reactions
  for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1
      from public.messages msg
      join public.matches mt on mt.id = msg.match_id
      where msg.id = message_reactions.message_id
        and msg.sender_id <> (select auth.uid())
        and ((select auth.uid()) = mt.user_one or (select auth.uid()) = mt.user_two)
        and not private.is_blocked_in_match(mt.id)
    )
  );

drop policy if exists "Members can remove their own message reactions" on public.message_reactions;
create policy "Members can remove their own message reactions"
  on public.message_reactions
  for delete
  to authenticated
  using (
    user_id = (select auth.uid())
    and exists (
      select 1
      from public.messages msg
      join public.matches mt on mt.id = msg.match_id
      where msg.id = message_reactions.message_id
        and ((select auth.uid()) = mt.user_one or (select auth.uid()) = mt.user_two)
    )
  );

do $$
begin
  alter publication supabase_realtime add table public.message_reactions;
exception
  when duplicate_object then null;
end
$$;

-- 2. Include persisted reactions in get_conversation_bundle
create or replace function public.get_conversation_bundle(p_match_id uuid)
returns jsonb
language sql
stable
security definer
set search_path to ''
as $function$
with me as (select auth.uid() as id),
m as (
  select
    mt.id,
    mt.created_at as matched_at,
    case when mt.user_one = (select id from me) then mt.user_two else mt.user_one end as other_id
  from public.matches mt
  where mt.id = p_match_id
    and (select id from me) is not null
    and (mt.user_one = (select id from me) or mt.user_two = (select id from me))
    and not exists (
      select 1 from public.user_blocks b
      where (b.blocker_id = mt.user_one and b.blocked_id = mt.user_two)
         or (b.blocker_id = mt.user_two and b.blocked_id = mt.user_one)
    )
  limit 1
)
select case when not exists (select 1 from m) then null else (
  select jsonb_build_object(
    'matched_at', (select matched_at from m),
    'person', (
      select jsonb_build_object(
        'id', p.id,
        'display_name', p.display_name,
        'age', extract(year from age(current_date::timestamp, p.birth_date::timestamp))::integer,
        'gender', p.gender,
        'city', p.city,
        'bio', p.bio,
        'avatar_url', p.avatar_url,
        'is_verified', coalesce(p.is_verified, false),
        'last_active_at', case when coalesce(ms.settings->>'activeStatus', 'true') <> 'false' then p.last_active_at else null end,
        'extra_photos', case when jsonb_typeof(ms.profile_extras->'extraPhotos') = 'array' then ms.profile_extras->'extraPhotos' else '[]'::jsonb end,
        'interests', case when jsonb_typeof(ms.profile_extras->'interests') = 'array' then ms.profile_extras->'interests' else '[]'::jsonb end,
        'profile_extras', coalesce(ms.profile_extras, '{}'::jsonb)
      )
      from public.profiles p
      left join public.member_settings ms on ms.user_id = p.id
      where p.id = (select other_id from m)
    ),
    'messages', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', msg.id,
          'match_id', msg.match_id,
          'sender_id', msg.sender_id,
          'body', msg.body,
          'created_at', msg.created_at,
          'liked_by_me', exists(
            select 1 from public.message_reactions r
            where r.message_id = msg.id and r.user_id = (select id from me)
          ),
          'liked_by_them', exists(
            select 1 from public.message_reactions r
            where r.message_id = msg.id and r.user_id = (select other_id from m)
          )
        )
        order by msg.created_at asc
      )
      from public.messages msg
      where msg.match_id = (select id from m)
    ), '[]'::jsonb),
    'reactions', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'message_id', r.message_id,
          'user_id', r.user_id,
          'reaction', r.reaction,
          'created_at', r.created_at
        )
        order by r.created_at asc
      )
      from public.message_reactions r
      join public.messages msg on msg.id = r.message_id
      where msg.match_id = (select id from m)
    ), '[]'::jsonb)
  )
) end;
$function$;

revoke all on function public.get_conversation_bundle(uuid) from public, anon;
grant execute on function public.get_conversation_bundle(uuid) to authenticated;

-- 3. Surface latestReaction in get_matches_inbox
create or replace function public.get_matches_inbox()
returns jsonb
language sql
stable
security definer
set search_path to ''
as $function$
with me as (select auth.uid() as id),
my_settings as (
  select coalesce(ms.double_date_friends, '[]'::jsonb) as friends
  from public.member_settings ms where ms.user_id = (select id from me)
),
pending_count as (
  select count(*)::integer as cnt
  from public.likes l
  join public.profiles p on p.id = l.from_user
  where l.to_user = (select id from me)
    and p.is_complete is true
    and not exists (select 1 from public.likes sent where sent.from_user = (select id from me) and sent.to_user = l.from_user)
    and not exists (select 1 from public.user_passes pass where pass.user_id = (select id from me) and pass.passed_user_id = l.from_user)
    and not exists (
      select 1 from public.user_blocks b
      where (b.blocker_id = (select id from me) and b.blocked_id = l.from_user)
         or (b.blocker_id = l.from_user and b.blocked_id = (select id from me))
    )
),
my_matches as (
  select
    m.id,
    m.user_one,
    m.user_two,
    m.created_at,
    case when m.user_one = (select id from me) then m.user_two else m.user_one end as other_id
  from public.matches m
  where (select id from me) is not null
    and (m.user_one = (select id from me) or m.user_two = (select id from me))
    and not exists (
      select 1 from public.user_blocks b
      where (b.blocker_id = m.user_one and b.blocked_id = m.user_two)
         or (b.blocker_id = m.user_two and b.blocked_id = m.user_one)
    )
),
enriched as (
  select
    mm.id,
    mm.user_one,
    mm.user_two,
    mm.created_at,
    jsonb_build_object(
      'id', p.id,
      'display_name', p.display_name,
      'age', extract(year from age(current_date::timestamp, p.birth_date::timestamp))::integer,
      'gender', p.gender,
      'city', p.city,
      'avatar_url', p.avatar_url,
      'bio', p.bio,
      'is_verified', coalesce(p.is_verified, false),
      'last_active_at', case when coalesce(ms.settings->>'activeStatus', 'true') <> 'false' then p.last_active_at else null end,
      'extra_photos', case when jsonb_typeof(ms.profile_extras->'extraPhotos') = 'array' then ms.profile_extras->'extraPhotos' else '[]'::jsonb end,
      'interests', case when jsonb_typeof(ms.profile_extras->'interests') = 'array' then ms.profile_extras->'interests' else '[]'::jsonb end,
      'profile_extras', coalesce(ms.profile_extras, '{}'::jsonb)
    ) as person,
    (
      select jsonb_build_object(
        'match_id', msg.match_id,
        'sender_id', msg.sender_id,
        'body', msg.body,
        'created_at', msg.created_at
      )
      from public.messages msg
      where msg.match_id = mm.id
      order by msg.created_at desc
      limit 1
    ) as latest_message,
    (
      select jsonb_build_object(
        'message_id', r.message_id,
        'user_id', r.user_id,
        'reaction', r.reaction,
        'created_at', r.created_at
      )
      from public.message_reactions r
      join public.messages msg on msg.id = r.message_id
      where msg.match_id = mm.id
      order by r.created_at desc
      limit 1
    ) as latest_reaction,
    coalesce((
      select count(*)::integer
      from public.messages msg
      left join public.conversation_reads cr on cr.match_id = mm.id and cr.user_id = (select id from me)
      where msg.match_id = mm.id
        and msg.sender_id <> (select id from me)
        and (cr.last_read_at is null or msg.created_at > cr.last_read_at)
    ), 0) as unread_count
  from my_matches mm
  join public.profiles p on p.id = mm.other_id
  left join public.member_settings ms on ms.user_id = p.id
  where p.is_complete is true
)
select case when (select id from me) is null then null else jsonb_build_object(
  'friends', coalesce((select friends from my_settings), '[]'::jsonb),
  'pending_likes_count', coalesce((select cnt from pending_count), 0),
  'matches', coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'id', e.id,
        'user_one', e.user_one,
        'user_two', e.user_two,
        'created_at', e.created_at,
        'person', e.person,
        'latestMessage', e.latest_message,
        'latestReaction', e.latest_reaction,
        'unreadCount', e.unread_count
      )
      order by greatest(
        coalesce((e.latest_message->>'created_at')::timestamptz, e.created_at),
        coalesce((e.latest_reaction->>'created_at')::timestamptz, e.created_at)
      ) desc
    )
    from enriched e
  ), '[]'::jsonb)
) end;
$function$;

revoke all on function public.get_matches_inbox() from public, anon;
grant execute on function public.get_matches_inbox() to authenticated;

-- 4. Secure Unmatch RPC (clears match & likes cleanly without blocking)
create or replace function public.unmatch_member(p_match_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_me uuid := auth.uid();
  v_user_one uuid;
  v_user_two uuid;
  v_other uuid;
begin
  if v_me is null then
    raise exception 'Authentication required';
  end if;
  if p_match_id is null then
    raise exception 'Match not specified';
  end if;

  select mt.user_one, mt.user_two
    into v_user_one, v_user_two
  from public.matches mt
  where mt.id = p_match_id
    and v_me in (mt.user_one, mt.user_two)
  for update;

  if v_user_one is null then
    raise exception 'Match not found';
  end if;

  v_other := case when v_user_one = v_me then v_user_two else v_user_one end;

  delete from public.notifications n
  where n.match_id = p_match_id
     or (
       n.notification_type in ('new_like', 'new_match')
       and (
         (n.recipient_id = v_me and n.actor_id = v_other)
         or (n.recipient_id = v_other and n.actor_id = v_me)
       )
     );

  delete from public.matches mt
  where mt.id = p_match_id;

  delete from public.likes l
  where (l.from_user = v_me and l.to_user = v_other)
     or (l.from_user = v_other and l.to_user = v_me);

  insert into public.user_passes (user_id, passed_user_id)
  values (v_me, v_other)
  on conflict (user_id, passed_user_id) do nothing;

  return jsonb_build_object(
    'ok', true,
    'match_id', p_match_id,
    'unmatched_user_id', v_other
  );
end;
$function$;

revoke all on function public.unmatch_member(uuid) from public, anon;
grant execute on function public.unmatch_member(uuid) to authenticated;

-- 5. Web Push lookup RPCs for messages, new matches, and new likes
create or replace function public.get_match_push_subscriptions(target_match_id uuid, target_message_id uuid)
returns table(endpoint text, p256dh text, auth text)
language plpgsql
security definer
set search_path to ''
as $function$
declare
  sender uuid := (select auth.uid());
  recipient uuid;
begin
  if sender is null then
    raise exception 'Authentication required';
  end if;
  if not exists (
    select 1 from public.messages m
    where m.id = target_message_id
      and m.match_id = target_match_id
      and m.sender_id = sender
  ) then
    raise exception 'Message not authorized for push delivery';
  end if;
  select case when mt.user_one = sender then mt.user_two else mt.user_one end
    into recipient
  from public.matches mt
  where mt.id = target_match_id
    and sender in (mt.user_one, mt.user_two)
    and not exists (
      select 1 from public.user_blocks b
      where (b.blocker_id = mt.user_one and b.blocked_id = mt.user_two)
         or (b.blocker_id = mt.user_two and b.blocked_id = mt.user_one)
    );
  if recipient is null then
    raise exception 'Match not found';
  end if;
  if exists (
    select 1 from public.member_settings ms
    where ms.user_id = recipient
      and (
        coalesce(ms.settings->>'pushAlerts', 'true') = 'false'
        or coalesce(ms.settings->'mutedMatchIds', '[]'::jsonb) @> jsonb_build_array(target_match_id::text)
        or coalesce(ms.settings->'mutedMatchIds', '[]'::jsonb) @> jsonb_build_array(sender::text)
      )
  ) then
    return;
  end if;

  return query
    select ps.endpoint, ps.p256dh, ps.auth
    from public.push_subscriptions ps
    where ps.user_id = recipient;
end;
$function$;

revoke all on function public.get_match_push_subscriptions(uuid, uuid) from public, anon;
grant execute on function public.get_match_push_subscriptions(uuid, uuid) to authenticated;

create or replace function public.get_match_event_push_subscriptions(target_match_id uuid)
returns table(endpoint text, p256dh text, auth text, actor_name text)
language plpgsql
security definer
set search_path to ''
as $function$
declare
  sender uuid := (select auth.uid());
  recipient uuid;
  sender_first text;
begin
  if sender is null then
    raise exception 'Authentication required';
  end if;

  select case when mt.user_one = sender then mt.user_two else mt.user_one end
    into recipient
  from public.matches mt
  where mt.id = target_match_id
    and sender in (mt.user_one, mt.user_two)
    and not exists (
      select 1 from public.user_blocks b
      where (b.blocker_id = mt.user_one and b.blocked_id = mt.user_two)
         or (b.blocker_id = mt.user_two and b.blocked_id = mt.user_one)
    );

  if recipient is null then
    raise exception 'Match not authorized for push delivery';
  end if;

  if exists (
    select 1 from public.member_settings ms
    where ms.user_id = recipient
      and coalesce(ms.settings->>'pushAlerts', 'true') = 'false'
  ) then
    return;
  end if;

  select coalesce(nullif(split_part(trim(p.display_name), ' ', 1), ''), 'Someone')
    into sender_first
  from public.profiles p
  where p.id = sender;

  return query
    select ps.endpoint, ps.p256dh, ps.auth, sender_first
    from public.push_subscriptions ps
    where ps.user_id = recipient;
end;
$function$;

revoke all on function public.get_match_event_push_subscriptions(uuid) from public, anon;
grant execute on function public.get_match_event_push_subscriptions(uuid) to authenticated;

create or replace function public.get_like_event_push_subscriptions(target_user_id uuid)
returns table(endpoint text, p256dh text, auth text, recipient_has_gold boolean, actor_name text)
language plpgsql
security definer
set search_path to ''
as $function$
declare
  sender uuid := (select auth.uid());
  recipient_gold boolean := false;
  sender_first text := 'Someone';
begin
  if sender is null then
    raise exception 'Authentication required';
  end if;
  if target_user_id is null or target_user_id = sender then
    raise exception 'Invalid like recipient';
  end if;

  if not exists (
    select 1 from public.likes l
    where l.from_user = sender
      and l.to_user = target_user_id
  ) then
    raise exception 'Like not authorized for push delivery';
  end if;

  if exists (
    select 1 from public.user_blocks b
    where (b.blocker_id = sender and b.blocked_id = target_user_id)
       or (b.blocker_id = target_user_id and b.blocked_id = sender)
  ) then
    return;
  end if;

  if exists (
    select 1 from public.member_settings ms
    where ms.user_id = target_user_id
      and coalesce(ms.settings->>'pushAlerts', 'true') = 'false'
  ) then
    return;
  end if;

  select exists (
    select 1 from private.member_entitlements e
    where e.user_id = target_user_id
      and e.tier in ('gold', 'platinum')
      and e.status = 'active'
      and e.starts_at <= now()
      and e.expires_at > now()
  ) into recipient_gold;

  if recipient_gold then
    select coalesce(nullif(split_part(trim(p.display_name), ' ', 1), ''), 'Someone')
      into sender_first
    from public.profiles p
    where p.id = sender;
  end if;

  return query
    select ps.endpoint, ps.p256dh, ps.auth, recipient_gold, sender_first
    from public.push_subscriptions ps
    where ps.user_id = target_user_id;
end;
$function$;

revoke all on function public.get_like_event_push_subscriptions(uuid) from public, anon;
grant execute on function public.get_like_event_push_subscriptions(uuid) to authenticated;

-- 6. Expose daily regular like usage & remaining count in swipe_decision and get_discovery_feed
create or replace function public.swipe_decision(
  p_target_id uuid,
  p_action text,
  p_opener text default null::text,
  p_is_priority boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_me uuid := auth.uid();
  v_action text := lower(trim(coalesce(p_action, '')));
  v_has_gold boolean := false;
  v_is_priority boolean := coalesce(p_is_priority, false);
  v_first uuid;
  v_second uuid;
  v_reciprocal boolean := false;
  v_match_id uuid := null;
  v_opener text := nullif(left(trim(coalesce(p_opener, '')), 2000), '');
  v_wallet_balance integer := 0;
  v_already_priority boolean := false;
  v_credit_spent boolean := false;
  v_eat_day_start timestamptz := pg_catalog.date_trunc('day', now() at time zone 'Africa/Nairobi') at time zone 'Africa/Nairobi';
  v_regular_likes_today integer := 0;
begin
  if v_me is null then raise exception 'Authentication required'; end if;
  if p_target_id is null or p_target_id = v_me then raise exception 'Invalid target member'; end if;
  if v_action not in ('like', 'pass', 'rewind') then raise exception 'Unsupported swipe action'; end if;

  select exists (
    select 1 from private.member_entitlements e
    where e.user_id = v_me and e.tier in ('gold', 'platinum') and e.status = 'active'
      and e.starts_at <= now() and e.expires_at > now()
  ) into v_has_gold;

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

  if not exists (
    select 1 from public.profiles p
    where p.id = v_me and p.is_complete is true and p.birth_date is not null
  ) then
    raise exception 'Complete your profile to send likes';
  end if;

  if exists (
    select 1 from public.user_blocks b
    where (b.blocker_id = v_me and b.blocked_id = p_target_id)
       or (b.blocker_id = p_target_id and b.blocked_id = v_me)
  ) then raise exception 'This member is not available'; end if;

  if not exists (
    select 1 from public.profiles p
    where p.id = p_target_id and p.is_complete is true and p.birth_date is not null
  ) then raise exception 'This member profile is unavailable'; end if;

  if v_is_priority and not v_has_gold then
    select coalesce(l.is_priority, false) into v_already_priority
    from public.likes l where l.from_user = v_me and l.to_user = p_target_id;
    if not coalesce(v_already_priority, false) then
      insert into private.super_like_wallets(user_id, balance)
      values (v_me, 0) on conflict (user_id) do nothing;
      select w.balance into v_wallet_balance
      from private.super_like_wallets w where w.user_id = v_me for update;
      if coalesce(v_wallet_balance, 0) < 1 then
        raise exception 'A Super Like credit or VELO Gold is required';
      end if;
      update private.super_like_wallets set balance = balance - 1, updated_at = now()
      where user_id = v_me;
      v_credit_spent := true;
      v_wallet_balance := v_wallet_balance - 1;
    end if;
  end if;

  if not v_has_gold and not v_is_priority then
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_me::text, 0));
    if not exists (
      select 1 from public.likes l
      where l.from_user = v_me and l.to_user = p_target_id
    ) then
      select count(*)::integer into v_regular_likes_today
      from public.likes l
      where l.from_user = v_me
        and l.is_priority is false
        and l.created_at >= v_eat_day_start;

      if v_regular_likes_today >= 35 then
        raise exception 'Daily like limit reached. Free members can send 35 regular likes per day. Upgrade to VELO Gold for unlimited likes.';
      end if;
    end if;
  end if;

  insert into public.likes(from_user, to_user, is_priority)
  values (v_me, p_target_id, v_is_priority)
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
    select count(*)::integer into v_regular_likes_today
    from public.likes l
    where l.from_user = v_me
      and l.is_priority is false
      and l.created_at >= v_eat_day_start;
  end if;

  return jsonb_build_object(
    'ok', true, 'action', 'like', 'is_priority', v_is_priority,
    'matched', v_reciprocal, 'match_id', v_match_id,
    'super_likes_remaining', case when v_has_gold then null else coalesce(v_wallet_balance, 0) end,
    'super_like_credit_spent', v_credit_spent,
    'daily_likes_used', case when v_has_gold then 0 else v_regular_likes_today end,
    'daily_likes_limit', case when v_has_gold then null else 35 end,
    'daily_likes_remaining', case when v_has_gold then null else greatest(0, 35 - v_regular_likes_today) end
  );
end;
$function$;

revoke all on function public.swipe_decision(uuid, text, text, boolean) from public, anon;
grant execute on function public.swipe_decision(uuid, text, text, boolean) to authenticated;

create or replace function public.get_discovery_feed(
  p_limit integer default 60,
  p_offset integer default 0,
  p_feed_tag text default null::text,
  p_explore_id text default null::text
)
returns jsonb
language sql
stable
security definer
set search_path to ''
as $function$
with params as (
  select
    least(greatest(coalesce(p_limit, 60), 1), 120) as lim,
    greatest(coalesce(p_offset, 0), 0) as off,
    lower(coalesce(nullif(trim(p_feed_tag), ''), 'foryou')) as feed_tag,
    lower(coalesce(trim(p_explore_id), '')) as explore_id,
    pg_catalog.date_trunc('day', now() at time zone 'Africa/Nairobi') at time zone 'Africa/Nairobi' as eat_day_start
),
viewer_raw as (
  select
    p.id,
    p.gender,
    p.interested_in,
    p.city,
    p.avatar_url,
    p.latitude,
    p.longitude,
    p.is_complete,
    coalesce(p.is_verified, false) as is_verified,
    coalesce(ms.preferences, '{}'::jsonb) as preferences,
    coalesce(ms.settings, '{}'::jsonb) as settings,
    exists (
      select 1
      from private.member_entitlements e
      where e.user_id = p.id
        and e.tier in ('plus', 'gold', 'platinum')
        and e.status = 'active'
        and e.starts_at <= now()
        and e.expires_at > now()
    ) as has_passport_access,
    exists (
      select 1
      from private.member_entitlements e
      where e.user_id = p.id
        and e.tier in ('gold', 'platinum')
        and e.status = 'active'
        and e.starts_at <= now()
        and e.expires_at > now()
    ) as has_gold_access
  from public.profiles p
  left join public.member_settings ms on ms.user_id = p.id
  where p.id = (select auth.uid())
),
daily_likes as (
  select count(*)::integer as used
  from public.likes l
  cross join params pr
  where l.from_user = (select id from viewer_raw)
    and l.is_priority is false
    and l.created_at >= pr.eat_day_start
),
viewer as (
  select
    vr.*,
    case lower(trim(coalesce(vr.preferences->>'lookingForAudience', '')))
      when 'women' then array['women']::text[]
      when 'men' then array['men']::text[]
      when 'non-binary' then array['non-binary']::text[]
      when 'everyone' then array['everyone']::text[]
      else coalesce(vr.interested_in, '{}'::text[])
    end as effective_interested_in,
    case
      when coalesce(vr.preferences->>'maxDistance', '') ~ '^[0-9]+([.][0-9]+)?$' then
        greatest(1.0, least(800.0, (vr.preferences->>'maxDistance')::double precision))
        * case when lower(coalesce(vr.settings->>'distanceUnit', 'mi')) = 'km' then 1.0 else 1.60934 end
      else
        50.0 * case when lower(coalesce(vr.settings->>'distanceUnit', 'mi')) = 'km' then 1.0 else 1.60934 end
    end as max_distance_km,
    coalesce(vr.preferences->>'distanceOnlyInRange', 'true') = 'true' as strict_distance,
    case
      when coalesce(vr.preferences->>'ageMin', '') ~ '^[0-9]+$'
      then greatest(18, least(99, (vr.preferences->>'ageMin')::integer))
      else 18
    end as pref_age_min,
    case
      when coalesce(vr.preferences->>'ageMax', '') ~ '^[0-9]+$'
      then greatest(18, least(100, (vr.preferences->>'ageMax')::integer))
      else 65
    end as pref_age_max,
    coalesce(vr.preferences->>'ageOnlyInRange', 'true') = 'true' as strict_age,
    case
      when vr.has_passport_access then lower(trim(coalesce(vr.preferences->>'cityFilter', '')))
      else ''
    end as pref_city,
    case
      when coalesce(vr.preferences->>'minPhotos', '') ~ '^[0-9]+$'
      then greatest(1, least(6, (vr.preferences->>'minPhotos')::integer))
      else 1
    end as pref_min_photos,
    coalesce(vr.preferences->>'hasBioOnly', 'false') = 'true' as pref_has_bio,
    lower(trim(coalesce(vr.preferences->>'sortOrder', 'recommended'))) as pref_sort,
    lower(trim(coalesce(vr.preferences->>'lookingForGoal', ''))) as pref_goal,
    lower(trim(coalesce(vr.preferences->>'zodiac', ''))) as pref_zodiac,
    lower(trim(coalesce(vr.preferences->>'education', ''))) as pref_education,
    lower(trim(coalesce(vr.preferences->>'familyPlans', ''))) as pref_family_plans,
    lower(trim(coalesce(vr.preferences->>'communicationStyle', ''))) as pref_comm,
    lower(trim(coalesce(vr.preferences->>'loveStyle', ''))) as pref_love,
    lower(trim(coalesce(vr.preferences->>'pets', ''))) as pref_pets,
    lower(trim(coalesce(vr.preferences->>'drinking', ''))) as pref_drinking,
    lower(trim(coalesce(vr.preferences->>'smoking', ''))) as pref_smoking,
    lower(trim(coalesce(vr.preferences->>'workout', ''))) as pref_workout,
    lower(trim(coalesce(vr.preferences->>'socialMedia', ''))) as pref_social,
    case
      when jsonb_typeof(vr.preferences->'selectedLanguages') = 'array'
      then vr.preferences->'selectedLanguages'
      else '[]'::jsonb
    end as pref_languages,
    case
      when jsonb_typeof(vr.preferences->'selectedInterests') = 'array'
      then vr.preferences->'selectedInterests'
      else '[]'::jsonb
    end as pref_interests
  from viewer_raw vr
),
base_candidates as (
  select
    p.id,
    p.display_name,
    extract(year from age(current_date::timestamp, p.birth_date::timestamp))::integer as age,
    p.gender,
    p.interested_in,
    p.city,
    p.bio,
    p.avatar_url,
    coalesce(p.is_verified, false) as is_verified,
    p.created_at,
    p.last_active_at,
    coalesce(ms.profile_extras, '{}'::jsonb) as profile_extras,
    coalesce(ms.settings, '{}'::jsonb) as settings,
    (case when nullif(trim(coalesce(p.avatar_url, '')), '') is not null then 1 else 0 end)
      + coalesce(jsonb_array_length(
          case when jsonb_typeof(ms.profile_extras->'extraPhotos') = 'array'
          then ms.profile_extras->'extraPhotos'
          else '[]'::jsonb end
        ), 0) as photo_count,
    case
      when v.latitude is not null and v.longitude is not null
        and p.latitude is not null and p.longitude is not null
      then
        6371.0 * 2 * asin(least(1.0, sqrt(
          power(sin(radians(p.latitude - v.latitude) / 2), 2) +
          cos(radians(v.latitude)) * cos(radians(p.latitude)) *
          power(sin(radians(p.longitude - v.longitude) / 2), 2)
        )))
      else null
    end as distance_km,
    case
      when coalesce(ms.settings->>'boostExpiresAt', '') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T'
      then (ms.settings->>'boostExpiresAt')::timestamptz > now()
      else false
    end as boosted
  from public.profiles p
  cross join viewer v
  left join public.member_settings ms on ms.user_id = p.id
  where v.id is not null
    and p.id <> v.id
    and p.is_complete is true
    and p.birth_date is not null
    and p.birth_date <= current_date - interval '18 years'
    and p.birth_date >= current_date - interval '120 years'
    and coalesce(ms.settings->>'enableDiscovery', 'true') <> 'false'
    and (
      'everyone' = any(v.effective_interested_in)
      or (p.gender = 'man' and 'men' = any(v.effective_interested_in))
      or (p.gender = 'woman' and 'women' = any(v.effective_interested_in))
      or (p.gender = 'non-binary' and 'non-binary' = any(v.effective_interested_in))
      or coalesce(array_length(v.effective_interested_in, 1), 0) = 0
    )
    and (
      'everyone' = any(coalesce(p.interested_in, '{}'::text[]))
      or (v.gender = 'man' and 'men' = any(coalesce(p.interested_in, '{}'::text[])))
      or (v.gender = 'woman' and 'women' = any(coalesce(p.interested_in, '{}'::text[])))
      or (v.gender = 'non-binary' and 'non-binary' = any(coalesce(p.interested_in, '{}'::text[])))
      or v.gender is null
    )
    and (
      coalesce(ms.settings->>'visibility', 'standard') <> 'incognito'
      or not exists (
        select 1
        from private.member_entitlements e
        where e.user_id = p.id
          and e.tier in ('plus', 'gold', 'platinum')
          and e.status = 'active'
          and e.starts_at <= now()
          and e.expires_at > now()
      )
      or exists (
        select 1 from public.likes l
        where l.from_user = p.id and l.to_user = v.id
      )
    )
    and not exists (
      select 1 from public.user_blocks b
      where (b.blocker_id = v.id and b.blocked_id = p.id)
         or (b.blocker_id = p.id and b.blocked_id = v.id)
    )
    and not exists (
      select 1 from public.likes l
      where l.from_user = v.id and l.to_user = p.id
    )
    and not exists (
      select 1 from public.user_passes up
      where up.user_id = v.id and up.passed_user_id = p.id
    )
),
pref_filtered as (
  select
    c.*,
    case
      when c.distance_km is null then 0
      when c.distance_km <= v.max_distance_km then 0
      else 1
    end as out_of_distance_rank,
    case
      when c.age between v.pref_age_min and greatest(v.pref_age_min, v.pref_age_max) then 0
      else 1
    end as out_of_age_rank,
    lower(
      coalesce(c.profile_extras->>'relationshipGoal', '') || ' ' ||
      coalesce(c.profile_extras->>'currentlyInto', '') || ' ' ||
      coalesce(c.profile_extras->>'familyPlans', '') || ' ' ||
      coalesce(c.profile_extras->>'pets', '') || ' ' ||
      coalesce(c.profile_extras->>'workout', '') || ' ' ||
      coalesce(c.profile_extras->>'movieNight', '') || ' ' ||
      coalesce(c.profile_extras->>'watching', '') || ' ' ||
      coalesce(c.profile_extras->>'playing', '') || ' ' ||
      coalesce(c.profile_extras->>'listening', '') || ' ' ||
      coalesce(c.profile_extras->'interests', '[]'::jsonb)::text || ' ' ||
      coalesce(c.bio, '')
    ) as search_blob
  from base_candidates c
  cross join viewer v
  where
    (not v.strict_distance or c.distance_km is null or c.distance_km <= v.max_distance_km)
    and (not v.strict_age or c.age between v.pref_age_min and greatest(v.pref_age_min, v.pref_age_max))
    and (v.pref_city = '' or strpos(lower(coalesce(c.city, '')), v.pref_city) > 0)
    and (v.pref_min_photos <= 1 or c.photo_count >= v.pref_min_photos)
    and (not v.pref_has_bio or length(trim(coalesce(c.bio, ''))) >= 35)
    and (v.pref_goal = '' or strpos(lower(coalesce(c.profile_extras->>'relationshipGoal', '')), v.pref_goal) > 0)
    and (v.pref_zodiac = '' or strpos(lower(coalesce(c.profile_extras->>'zodiac', '')), v.pref_zodiac) > 0)
    and (v.pref_education = '' or lower(trim(coalesce(c.profile_extras->>'education', ''))) = v.pref_education)
    and (v.pref_family_plans = '' or lower(trim(coalesce(c.profile_extras->>'familyPlans', ''))) = v.pref_family_plans)
    and (v.pref_comm = '' or lower(trim(coalesce(c.profile_extras->>'communicationStyle', ''))) = v.pref_comm)
    and (v.pref_love = '' or lower(trim(coalesce(c.profile_extras->>'loveStyle', ''))) = v.pref_love)
    and (v.pref_pets = '' or lower(trim(coalesce(c.profile_extras->>'pets', ''))) = v.pref_pets)
    and (v.pref_drinking = '' or lower(trim(coalesce(c.profile_extras->>'drinking', ''))) = v.pref_drinking)
    and (v.pref_smoking = '' or lower(trim(coalesce(c.profile_extras->>'smoking', ''))) = v.pref_smoking)
    and (v.pref_workout = '' or lower(trim(coalesce(c.profile_extras->>'workout', ''))) = v.pref_workout)
    and (v.pref_social = '' or lower(trim(coalesce(c.profile_extras->>'socialMedia', ''))) = v.pref_social)
    and (
      jsonb_array_length(v.pref_languages) = 0
      or exists (
        select 1
        from jsonb_array_elements_text(v.pref_languages) as want_lang(val)
        join jsonb_array_elements_text(
          case when jsonb_typeof(c.profile_extras->'languages') = 'array'
          then c.profile_extras->'languages'
          else '[]'::jsonb end
        ) as has_lang(val)
          on lower(trim(has_lang.val)) = lower(trim(want_lang.val))
      )
    )
    and (
      jsonb_array_length(v.pref_interests) = 0
      or exists (
        select 1
        from jsonb_array_elements_text(v.pref_interests) as want_int(val)
        join jsonb_array_elements_text(
          case when jsonb_typeof(c.profile_extras->'interests') = 'array'
          then c.profile_extras->'interests'
          else '[]'::jsonb end
        ) as has_int(val)
          on strpos(lower(trim(has_int.val)), lower(trim(want_int.val))) > 0
      )
    )
),
explore_summary as (
  select
    count(*)::integer as total_all,
    count(*) filter (where search_blob ~ '(coffee|café|cafe|espresso|brunch)')::integer as coffee_count,
    count(*) filter (where search_blob ~ '(date night|dinner|wine|cocktail|rooftop|short-term|jazz)')::integer as datenight_count,
    count(*) filter (where search_blob ~ '(long-term|life partner)')::integer as longterm_count,
    count(*) filter (where search_blob ~ '(serious|commitment|marriage|long-term)')::integer as commitment_count,
    count(*) filter (where search_blob ~ '(thrill|adventure|safari|hiking|road trip|skydiv|climb)')::integer as thrill_count,
    count(*) filter (where search_blob ~ '(nature|outdoor|hike|hiking|beach|garden|park|camp)')::integer as nature_count,
    count(*) filter (where last_active_at >= now() - interval '6 hours' or search_blob ~ '(free tonight|tonight|spontaneous)')::integer as freetonight_count,
    count(*) filter (where search_blob ~ '(short-term|spontaneous|casual|fun)')::integer as shortterm_count,
    count(*) filter (where search_blob ~ '(new friends|friends|community|hangout)')::integer as newfriends_count,
    count(*) filter (where is_verified is true)::integer as verified_count,
    count(*) filter (where lower(coalesce(profile_extras->>'familyPlans', '')) ~ '(want|open)')::integer as wantskids_count,
    count(*) filter (where search_blob ~ '(travel|flight|coast|safari|explore|passport|road)')::integer as travel_count,
    count(*) filter (where search_blob ~ '(movie|cinema|series|netflix|watch|film|documentary|show)')::integer as binge_count,
    count(*) filter (where lower(coalesce(profile_extras->>'workout', '')) in ('everyday', 'often') or search_blob ~ '(fitness|gym|run|yoga|pilates|swim|sport|tennis|cycling)')::integer as sporty_count,
    count(*) filter (where search_blob ~ '(art|design|music|photo|paint|write|creative|fashion|gallery|pottery|architect|curator)')::integer as creatives_count,
    count(*) filter (where search_blob ~ '(food|cook|bake|culinary|restaurant|chef|brunch|sushi|dining)')::integer as foodies_count,
    count(*) filter (where search_blob ~ '(wellness|yoga|pilates|spa|meditat|journal|read|self care|tea)')::integer as selfcare_count,
    count(*) filter (where search_blob ~ '(game|gaming|playstation|xbox|nintendo|chess|board game|fifa|valorant|mario)')::integer as gamers_count,
    count(*) filter (where lower(coalesce(profile_extras->>'pets', '')) ~ '(dog|cat|pet|bird)' and lower(coalesce(profile_extras->>'pets', '')) !~ 'pet-free')::integer as animalparents_count
  from pref_filtered
),
top_city as (
  select trim(city) as city_name, count(*)::integer as city_count
  from pref_filtered
  where nullif(trim(city), '') is not null
  group by trim(city)
  order by count(*) desc, trim(city) asc
  limit 1
),
tag_filtered as (
  select c.*
  from pref_filtered c
  cross join params pr
  cross join viewer v
  where (
    pr.feed_tag not in ('music', 'astrology', 'recent')
    or (
      pr.feed_tag = 'music' and (
        nullif(trim(c.profile_extras->>'listening'), '') is not null
        or nullif(trim(c.profile_extras->>'topArtists'), '') is not null
        or c.search_blob ~ '(music|jazz|soul|afro|concert|vinyl|r&b)'
      )
    )
    or (
      pr.feed_tag = 'astrology' and nullif(trim(c.profile_extras->>'zodiac'), '') is not null
    )
    or (
      pr.feed_tag = 'recent'
      and coalesce(c.settings->>'activeStatus', 'true') <> 'false'
      and c.last_active_at >= now() - interval '24 hours'
    )
  )
  and (
    pr.explore_id = ''
    or (pr.explore_id = 'coffee' and c.search_blob ~ '(coffee|café|cafe|espresso|brunch)')
    or (pr.explore_id = 'datenight' and c.search_blob ~ '(date night|dinner|wine|cocktail|rooftop|short-term|jazz)')
    or (pr.explore_id = 'longterm' and c.search_blob ~ '(long-term|life partner)')
    or (pr.explore_id = 'commitment' and c.search_blob ~ '(serious|commitment|marriage|long-term)')
    or (pr.explore_id = 'thrill' and c.search_blob ~ '(thrill|adventure|safari|hiking|road trip|skydiv|climb)')
    or (pr.explore_id = 'nature' and c.search_blob ~ '(nature|outdoor|hike|hiking|beach|garden|park|camp)')
    or (pr.explore_id = 'freetonight' and (c.last_active_at >= now() - interval '6 hours' or c.search_blob ~ '(free tonight|tonight|spontaneous)'))
    or (pr.explore_id in ('shortterm', 'spontaneous') and c.search_blob ~ '(short-term|spontaneous|casual|fun)')
    or (pr.explore_id = 'newfriends' and c.search_blob ~ '(new friends|friends|community|hangout)')
    or (pr.explore_id = 'verified' and c.is_verified is true)
    or (pr.explore_id = 'wantskids' and lower(coalesce(c.profile_extras->>'familyPlans', '')) ~ '(want|open)')
    or (pr.explore_id = 'travel' and c.search_blob ~ '(travel|flight|coast|safari|explore|passport|road)')
    or (pr.explore_id = 'binge' and c.search_blob ~ '(movie|cinema|series|netflix|watch|film|documentary|show)')
    or (pr.explore_id = 'sporty' and (lower(coalesce(c.profile_extras->>'workout', '')) in ('everyday', 'often') or c.search_blob ~ '(fitness|gym|run|yoga|pilates|swim|sport|tennis|cycling)'))
    or (pr.explore_id = 'creatives' and c.search_blob ~ '(art|design|music|photo|paint|write|creative|fashion|gallery|pottery|architect|curator)')
    or (pr.explore_id = 'foodies' and c.search_blob ~ '(food|cook|bake|culinary|restaurant|chef|brunch|sushi|dining)')
    or (pr.explore_id = 'selfcare' and c.search_blob ~ '(wellness|yoga|pilates|spa|meditat|journal|read|self care|tea)')
    or (pr.explore_id = 'gamers' and c.search_blob ~ '(game|gaming|playstation|xbox|nintendo|chess|board game|fifa|valorant|mario)')
    or (pr.explore_id = 'animalparents' and lower(coalesce(c.profile_extras->>'pets', '')) ~ '(dog|cat|pet|bird)' and lower(coalesce(c.profile_extras->>'pets', '')) !~ 'pet-free')
    or (
      pr.explore_id like 'city:%'
      and lower(trim(c.city)) = substring(pr.explore_id from 6)
      and (
        v.has_passport_access
        or substring(pr.explore_id from 6) = lower(trim(coalesce((select city_name from top_city), '')))
      )
    )
  )
),
paged as (
  select
    c.*,
    count(*) over()::integer as total_matching
  from tag_filtered c
  cross join params pr
  cross join viewer v
  order by
    c.out_of_distance_rank asc,
    c.out_of_age_rank asc,
    case when v.pref_sort = 'age-youngest' then c.age end asc nulls last,
    case when v.pref_sort = 'age-oldest' then c.age end desc nulls last,
    case when v.pref_sort = 'name' then lower(coalesce(c.display_name, '')) end asc nulls last,
    case when c.boosted then 0 else 1 end,
    case when pr.feed_tag = 'recent' then c.last_active_at end desc nulls last,
    c.distance_km asc nulls last,
    c.last_active_at desc nulls last,
    c.created_at desc
  limit (select lim from params)
  offset (select off from params)
)
select jsonb_build_object(
  'profile', (
    select jsonb_build_object(
      'gender', gender,
      'interested_in', effective_interested_in,
      'is_complete', is_complete,
      'is_verified', is_verified,
      'city', city,
      'avatar_url', avatar_url,
      'has_location', (latitude is not null and longitude is not null)
    )
    from viewer
  ),
  'has_gold', coalesce((select has_gold_access from viewer), false),
  'daily_likes_used', case when coalesce((select has_gold_access from viewer), false) then 0 else coalesce((select used from daily_likes), 0) end,
  'daily_likes_limit', case when coalesce((select has_gold_access from viewer), false) then null else 35 end,
  'daily_likes_remaining', case when coalesce((select has_gold_access from viewer), false) then null else greatest(0, 35 - coalesce((select used from daily_likes), 0)) end,
  'total_available', coalesce((select max(total_matching) from paged), 0),
  'explore_counts', (
    select jsonb_build_object(
      'all', es.total_all,
      'coffee', es.coffee_count,
      'datenight', es.datenight_count,
      'longterm', es.longterm_count,
      'commitment', es.commitment_count,
      'thrill', es.thrill_count,
      'nature', es.nature_count,
      'freetonight', es.freetonight_count,
      'shortterm', es.shortterm_count,
      'spontaneous', es.shortterm_count,
      'newfriends', es.newfriends_count,
      'verified', es.verified_count,
      'wantskids', es.wantskids_count,
      'travel', es.travel_count,
      'binge', es.binge_count,
      'sporty', es.sporty_count,
      'creatives', es.creatives_count,
      'foodies', es.foodies_count,
      'selfcare', es.selfcare_count,
      'gamers', es.gamers_count,
      'animalparents', es.animalparents_count,
      'top_city', (select city_name from top_city),
      'top_city_count', coalesce((select city_count from top_city), 0)
    )
    from explore_summary es
  ),
  'people', coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'id', c.id,
        'display_name', c.display_name,
        'age', c.age,
        'gender', c.gender,
        'interested_in', c.interested_in,
        'city', c.city,
        'bio', c.bio,
        'avatar_url', c.avatar_url,
        'is_verified', c.is_verified,
        'extra_photos', case
          when jsonb_typeof(c.profile_extras->'extraPhotos') = 'array'
          then c.profile_extras->'extraPhotos'
          else '[]'::jsonb
        end,
        'interests', case
          when jsonb_typeof(c.profile_extras->'interests') = 'array'
          then c.profile_extras->'interests'
          else '[]'::jsonb
        end,
        'profile_extras', jsonb_build_object(
          'height', nullif(c.profile_extras->>'height', ''),
          'jobTitle', nullif(c.profile_extras->>'jobTitle', ''),
          'relationshipGoal', nullif(c.profile_extras->>'relationshipGoal', ''),
          'languages', case when jsonb_typeof(c.profile_extras->'languages') = 'array' then c.profile_extras->'languages' else null end,
          'photoPromptTitle', nullif(c.profile_extras->>'photoPromptTitle', ''),
          'photoPromptCaption', nullif(c.profile_extras->>'photoPromptCaption', ''),
          'prompt3Title', nullif(c.profile_extras->>'prompt3Title', ''),
          'prompt3Answer', nullif(c.profile_extras->>'prompt3Answer', ''),
          'zodiac', nullif(c.profile_extras->>'zodiac', ''),
          'education', nullif(c.profile_extras->>'education', ''),
          'familyPlans', nullif(c.profile_extras->>'familyPlans', ''),
          'communicationStyle', nullif(c.profile_extras->>'communicationStyle', ''),
          'loveStyle', nullif(c.profile_extras->>'loveStyle', ''),
          'pets', nullif(c.profile_extras->>'pets', ''),
          'drinking', nullif(c.profile_extras->>'drinking', ''),
          'smoking', nullif(c.profile_extras->>'smoking', ''),
          'workout', nullif(c.profile_extras->>'workout', ''),
          'socialMedia', nullif(c.profile_extras->>'socialMedia', ''),
          'listening', nullif(c.profile_extras->>'listening', ''),
          'topArtists', nullif(c.profile_extras->>'topArtists', ''),
          'currentlyInto', nullif(c.profile_extras->>'currentlyInto', ''),
          'movieNight', nullif(c.profile_extras->>'movieNight', ''),
          'watching', nullif(c.profile_extras->>'watching', ''),
          'rootingFor', nullif(c.profile_extras->>'rootingFor', ''),
          'playing', nullif(c.profile_extras->>'playing', ''),
          'isVerified', c.is_verified
        ),
        'last_active_at', case
          when coalesce(c.settings->>'activeStatus', 'true') <> 'false'
          then c.last_active_at
          else null
        end,
        'distance_km', c.distance_km,
        'boosted', c.boosted
      )
    )
    from paged c
  ), '[]'::jsonb),
  'liked_ids', coalesce((
    select jsonb_agg(l.to_user)
    from public.likes l
    where l.from_user = (select id from viewer)
  ), '[]'::jsonb),
  'blocked_ids', coalesce((
    select jsonb_agg(b.blocked_id)
    from public.user_blocks b
    where b.blocker_id = (select id from viewer)
  ), '[]'::jsonb),
  'passed_ids', coalesce((
    select jsonb_agg(up.passed_user_id)
    from public.user_passes up
    where up.user_id = (select id from viewer)
  ), '[]'::jsonb)
)
where (select auth.uid()) is not null;
$function$;

revoke all on function public.get_discovery_feed(integer, integer, text, text) from public, anon;
grant execute on function public.get_discovery_feed(integer, integer, text, text) to authenticated;

-- 7. Include profile.is_complete in get_likes_alerts_feed
create or replace function public.get_likes_alerts_feed()
returns jsonb
language sql
stable
security definer
set search_path to ''
as $function$
with me as (
  select p.id, p.gender, p.interested_in, p.latitude, p.longitude, p.is_complete
  from public.profiles p
  where p.id = auth.uid()
),
pending as (
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', p.id,
    'display_name', p.display_name,
    'age', extract(year from age(current_date::timestamp, p.birth_date::timestamp))::integer,
    'liked_at', l.created_at,
    'is_priority', coalesce(l.is_priority, false),
    'is_verified', coalesce(p.is_verified, false),
    'gender', p.gender,
    'interested_in', p.interested_in,
    'city', p.city,
    'bio', p.bio,
    'avatar_url', p.avatar_url,
    'distance_km', case
      when m.latitude is not null and m.longitude is not null
        and p.latitude is not null and p.longitude is not null
      then
        6371.0 * 2 * asin(least(1.0, sqrt(
          power(sin(radians(p.latitude - m.latitude) / 2), 2) +
          cos(radians(m.latitude)) * cos(radians(p.latitude)) *
          power(sin(radians(p.longitude - m.longitude) / 2), 2)
        )))
      else null
    end,
    'last_active_at', case when coalesce(ms.settings->>'activeStatus', 'true') <> 'false' then p.last_active_at else null end,
    'extra_photos', case when jsonb_typeof(ms.profile_extras->'extraPhotos') = 'array' then ms.profile_extras->'extraPhotos' else '[]'::jsonb end,
    'interests', case when jsonb_typeof(ms.profile_extras->'interests') = 'array' then ms.profile_extras->'interests' else '[]'::jsonb end,
    'profile_extras', coalesce(ms.profile_extras, '{}'::jsonb),
    'first_impression', (
      select fi.body from public.first_impressions fi
      where fi.sender_id = l.from_user and fi.recipient_id = l.to_user
      order by fi.created_at desc limit 1
    )
  ) order by coalesce(l.is_priority, false) desc, l.created_at desc), '[]'::jsonb) as value
  from public.likes l
  cross join me m
  join public.profiles p on p.id = l.from_user
  left join public.member_settings ms on ms.user_id = p.id
  where l.to_user = m.id
    and p.is_complete is true
    and p.birth_date is not null
    and not exists (select 1 from public.likes sent where sent.from_user = m.id and sent.to_user = l.from_user)
    and not exists (select 1 from public.user_passes pass where pass.user_id = m.id and pass.passed_user_id = l.from_user)
    and not exists (
      select 1 from public.user_blocks b
      where (b.blocker_id = m.id and b.blocked_id = l.from_user)
         or (b.blocker_id = l.from_user and b.blocked_id = m.id)
    )
),
alerts as (
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', n.id,
    'actor_id', case when not public.has_gold_access() and lower(n.notification_type) like '%like%' then null else n.actor_id end,
    'match_id', n.match_id,
    'notification_type', n.notification_type,
    'created_at', n.created_at,
    'read_at', n.read_at,
    'actor', case when p.id is null or (not public.has_gold_access() and lower(n.notification_type) like '%like%') then null else jsonb_build_object(
      'id', p.id, 'display_name', p.display_name, 'avatar_url', p.avatar_url
    ) end
  ) order by n.created_at desc), '[]'::jsonb) as value
  from (
    select * from public.notifications
    where recipient_id = (select id from me)
    order by created_at desc limit 50
  ) n
  left join public.profiles p on p.id = n.actor_id
)
select case when not exists (select 1 from me) then null else jsonb_build_object(
  'profile', coalesce(
    (select jsonb_build_object('gender', gender, 'interested_in', interested_in, 'is_complete', is_complete) from me),
    jsonb_build_object('gender', null, 'interested_in', '[]'::jsonb, 'is_complete', false)
  ),
  'pending_likes', case
    when public.has_gold_access() then (select value from pending)
    else coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', gen_random_uuid(),
        'display_name', 'Someone',
        'age', null,
        'liked_at', item->>'liked_at',
        'is_priority', false,
        'gender', null,
        'interested_in', '[]'::jsonb,
        'city', '',
        'bio', null,
        'avatar_url', null,
        'distance_km', null,
        'last_active_at', null,
        'extra_photos', '[]'::jsonb,
        'interests', '[]'::jsonb,
        'profile_extras', '{}'::jsonb,
        'first_impression', null
      ) order by item->>'liked_at' desc)
      from jsonb_array_elements((select value from pending)) item
    ), '[]'::jsonb)
  end,
  'notifications', (select value from alerts)
) end;
$function$;

revoke all on function public.get_likes_alerts_feed() from public, anon;
grant execute on function public.get_likes_alerts_feed() to authenticated;
