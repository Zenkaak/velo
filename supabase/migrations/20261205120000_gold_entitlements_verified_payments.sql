create table if not exists private.member_entitlements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  tier text not null check (tier in ('gold', 'platinum')),
  status text not null default 'active' check (status in ('active', 'cancelled', 'expired', 'refunded')),
  provider text not null,
  provider_reference text not null,
  starts_at timestamptz not null default now(),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  constraint member_entitlements_provider_reference_key unique (provider, provider_reference),
  constraint member_entitlements_valid_period check (expires_at > starts_at)
);

alter table private.member_entitlements enable row level security;
revoke all on table private.member_entitlements from public, anon, authenticated;
grant usage on schema private to service_role;
grant select, insert, update, delete on table private.member_entitlements to service_role;

create or replace function public.has_gold_access()
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from private.member_entitlements e
    where e.user_id = (select auth.uid())
      and e.tier in ('gold', 'platinum')
      and e.status = 'active'
      and e.starts_at <= now()
      and e.expires_at > now()
  );
$function$;

revoke all on function public.has_gold_access() from public, anon;
grant execute on function public.has_gold_access() to authenticated;

create or replace function public.swipe_decision(
  p_target_id uuid,
  p_action text,
  p_opener text default null,
  p_is_priority boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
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
begin
  if v_me is null then
    raise exception 'Authentication required';
  end if;
  if p_target_id is null or p_target_id = v_me then
    raise exception 'Invalid target member';
  end if;
  if v_action not in ('like', 'pass', 'rewind') then
    raise exception 'Unsupported swipe action';
  end if;

  select exists (
    select 1
    from private.member_entitlements e
    where e.user_id = v_me
      and e.tier in ('gold', 'platinum')
      and e.status = 'active'
      and e.starts_at <= now()
      and e.expires_at > now()
  ) into v_has_gold;

  if v_action = 'pass' then
    insert into public.user_passes (user_id, passed_user_id)
    values (v_me, p_target_id)
    on conflict (user_id, passed_user_id) do nothing;
    return jsonb_build_object('ok', true, 'action', 'pass', 'matched', false, 'match_id', null);
  end if;

  if v_action = 'rewind' then
    if not v_has_gold then
      raise exception 'VELO Gold is required to rewind passes';
    end if;
    delete from public.user_passes
    where user_id = v_me and passed_user_id = p_target_id;
    return jsonb_build_object('ok', true, 'action', 'rewind', 'matched', false, 'match_id', null);
  end if;

  if v_is_priority and not v_has_gold then
    raise exception 'VELO Gold is required to send Super Likes';
  end if;

  if exists (
    select 1 from public.user_blocks b
    where (b.blocker_id = v_me and b.blocked_id = p_target_id)
       or (b.blocker_id = p_target_id and b.blocked_id = v_me)
  ) then
    raise exception 'This member is not available';
  end if;

  if not exists (
    select 1 from public.profiles p
    where p.id = p_target_id and p.is_complete is true and p.birth_date is not null
  ) then
    raise exception 'This member profile is unavailable';
  end if;

  insert into public.likes (from_user, to_user, is_priority)
  values (v_me, p_target_id, v_is_priority)
  on conflict (from_user, to_user) do update
    set is_priority = public.likes.is_priority or excluded.is_priority;

  select exists (
    select 1 from public.likes l
    where l.from_user = p_target_id and l.to_user = v_me
  ) into v_reciprocal;

  if v_reciprocal then
    if v_me < p_target_id then
      v_first := v_me;
      v_second := p_target_id;
    else
      v_first := p_target_id;
      v_second := v_me;
    end if;

    insert into public.matches (user_one, user_two)
    values (v_first, v_second)
    on conflict (user_one, user_two) do nothing;

    select m.id into v_match_id
    from public.matches m
    where m.user_one = v_first and m.user_two = v_second
    limit 1;

    if v_match_id is not null and v_opener is not null then
      insert into public.messages (match_id, sender_id, body)
      values (v_match_id, v_me, v_opener);
    end if;
  end if;

  return jsonb_build_object(
    'ok', true,
    'action', 'like',
    'is_priority', v_is_priority,
    'matched', v_reciprocal,
    'match_id', v_match_id
  );
end;
$function$;

revoke all on function public.swipe_decision(uuid, text, text, boolean) from public, anon;
grant execute on function public.swipe_decision(uuid, text, text, boolean) to authenticated;