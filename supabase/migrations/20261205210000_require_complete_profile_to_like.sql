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
  v_eat_day_start timestamptz;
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

  -- Only members with a complete profile may send regular or Super Likes.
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

  -- Serialize regular likes per member so concurrent requests cannot exceed the daily allowance.
  if not v_has_gold and not v_is_priority then
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_me::text, 0));
    v_eat_day_start := pg_catalog.date_trunc('day', now() at time zone 'Africa/Nairobi')
      at time zone 'Africa/Nairobi';

    -- A repeat like for the same person is idempotent and does not use another daily slot.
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
  end if;

  return jsonb_build_object(
    'ok', true, 'action', 'like', 'is_priority', v_is_priority,
    'matched', v_reciprocal, 'match_id', v_match_id,
    'super_likes_remaining', case when v_has_gold then null else coalesce(v_wallet_balance, 0) end,
    'super_like_credit_spent', v_credit_spent
  );
end;
$function$;

revoke all on function public.swipe_decision(uuid, text, text, boolean) from public, anon;
grant execute on function public.swipe_decision(uuid, text, text, boolean) to authenticated;