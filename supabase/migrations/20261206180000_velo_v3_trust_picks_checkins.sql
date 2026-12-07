-- VELO V3: Contextual Openers, Post-Date Private Feedback & Anti-Ghosting Ranking,
-- Trusted Contact Safe Date Check-Ins, and Daily Top 5 Compatibility Picks + Match Reasons

-- =============================================================================
-- 1. CONTEXTUAL PHOTO/PROMPT OPENERS ON FIRST IMPRESSIONS & SWIPE_DECISION
-- =============================================================================
alter table public.first_impressions
  add column if not exists target_context text;

alter table public.first_impressions
  drop constraint if exists first_impressions_target_context_check;

alter table public.first_impressions
  add constraint first_impressions_target_context_check
  check (target_context is null or char_length(trim(target_context)) between 1 and 120);

drop function if exists public.send_first_impression(uuid, text);
drop function if exists public.send_first_impression(uuid, text, text);

create or replace function public.send_first_impression(
  p_recipient_id uuid,
  p_body text,
  p_target_context text default null::text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_sender uuid := auth.uid();
  v_used integer;
  v_id uuid;
  v_context text := nullif(left(trim(coalesce(p_target_context, '')), 120), '');
begin
  if v_sender is null then
    raise exception 'Authentication required';
  end if;
  if p_recipient_id is null or p_recipient_id = v_sender then
    raise exception 'Choose another member';
  end if;
  if p_body is null or char_length(trim(p_body)) < 1 or char_length(trim(p_body)) > 500 then
    raise exception 'Message must be between 1 and 500 characters';
  end if;
  if not exists (
    select 1 from public.profiles p
    where p.id = v_sender
      and p.is_complete is true
      and coalesce(p.moderation_status, 'active') <> 'suspended'
  ) then
    raise exception 'Complete your profile before sending a First Impression';
  end if;
  if not exists (
    select 1
    from public.profiles p
    left join public.member_settings ms on ms.user_id = p.id
    where p.id = p_recipient_id
      and p.is_complete is true
      and coalesce(p.moderation_status, 'active') <> 'suspended'
      and p.birth_date is not null
      and p.birth_date <= current_date - interval '18 years'
      and p.birth_date >= current_date - interval '120 years'
      and coalesce(ms.settings->>'enableDiscovery', 'true') <> 'false'
      and (
        coalesce(ms.settings->>'visibility', 'standard') <> 'incognito'
        or exists (
          select 1 from public.likes prior_like
          where prior_like.from_user = p.id and prior_like.to_user = v_sender
        )
      )
  ) then
    raise exception 'This member is not available';
  end if;
  if exists (
    select 1 from public.user_blocks b
    where (b.blocker_id = v_sender and b.blocked_id = p_recipient_id)
       or (b.blocker_id = p_recipient_id and b.blocked_id = v_sender)
  ) then
    raise exception 'This member is not available';
  end if;

  select count(*)::integer into v_used
  from public.first_impressions
  where sender_id = v_sender
    and created_at >= date_trunc('day', now());

  if v_used >= 5 then
    raise exception 'You have used all 5 First Impressions for today';
  end if;

  insert into public.first_impressions(sender_id, recipient_id, body, target_context)
  values (v_sender, p_recipient_id, trim(p_body), v_context)
  returning id into v_id;

  insert into public.likes(from_user, to_user)
  values (v_sender, p_recipient_id)
  on conflict do nothing;

  return jsonb_build_object(
    'id', v_id,
    'target_context', v_context,
    'remaining', greatest(0, 4 - v_used)
  );
end;
$function$;

revoke all on function public.send_first_impression(uuid, text, text) from public, anon;
grant execute on function public.send_first_impression(uuid, text, text) to authenticated;

drop function if exists public.swipe_decision(uuid, text, text, boolean);
drop function if exists public.swipe_decision(uuid, text, text, boolean, text);

create or replace function public.swipe_decision(
  p_target_id uuid,
  p_action text,
  p_opener text default null::text,
  p_is_priority boolean default false,
  p_target_context text default null::text
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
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
  v_context text := nullif(left(trim(coalesce(p_target_context, '')), 120), '');
  v_wallet_balance integer := 0;
  v_already_priority boolean := false;
  v_credit_spent boolean := false;
  v_eat_day_start timestamptz := pg_catalog.date_trunc('day', now() at time zone 'Africa/Nairobi') at time zone 'Africa/Nairobi';
  v_regular_likes_today integer := 0;
  v_burst_count integer := 0;
  v_prior_fi record;
  v_formatted_msg text;
begin
  if v_me is null then raise exception 'Authentication required'; end if;
  if p_target_id is null or p_target_id = v_me then raise exception 'Invalid target member'; end if;
  if v_action not in ('like', 'pass', 'rewind') then raise exception 'Unsupported swipe action'; end if;

  select count(*)::integer into v_burst_count
  from public.likes l
  where l.from_user = v_me and l.created_at >= now() - interval '30 seconds';
  if v_burst_count >= 60 then
    raise exception 'Slow down a moment before sending more likes.';
  end if;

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
      and coalesce(p.moderation_status, 'active') <> 'suspended'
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
      and coalesce(p.moderation_status, 'active') <> 'suspended'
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

    select m.id into v_match_id
    from public.matches m
    where m.user_one = v_first and m.user_two = v_second
    limit 1;

    if v_match_id is not null then
      -- Bring any prior contextual First Impressions into the empty match thread cleanly
      if not exists (select 1 from public.messages mm where mm.match_id = v_match_id) then
        for v_prior_fi in
          select fi.sender_id, fi.body, fi.target_context
          from public.first_impressions fi
          where (fi.sender_id = v_me and fi.recipient_id = p_target_id)
             or (fi.sender_id = p_target_id and fi.recipient_id = v_me)
          order by fi.created_at asc
          limit 2
        loop
          v_formatted_msg := case
            when v_prior_fi.target_context is not null and length(trim(v_prior_fi.target_context)) > 0
              then v_prior_fi.target_context || ': ' || v_prior_fi.body
            else v_prior_fi.body
          end;
          insert into public.messages(match_id, sender_id, body)
          values (v_match_id, v_prior_fi.sender_id, left(v_formatted_msg, 2000));
        end loop;
      end if;

      if v_opener is not null then
        v_formatted_msg := case
          when v_context is not null then v_context || ': ' || v_opener
          else v_opener
        end;
        if not exists (
          select 1 from public.messages mm
          where mm.match_id = v_match_id
            and mm.sender_id = v_me
            and mm.body = left(v_formatted_msg, 2000)
        ) then
          insert into public.messages(match_id, sender_id, body)
          values (v_match_id, v_me, left(v_formatted_msg, 2000));
        end if;
      end if;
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
    'ok', true,
    'action', 'like',
    'is_priority', v_is_priority,
    'matched', v_reciprocal,
    'match_id', v_match_id,
    'super_likes_remaining', case when v_has_gold then null else coalesce(v_wallet_balance, 0) end,
    'super_like_credit_spent', v_credit_spent,
    'daily_likes_used', case when v_has_gold then 0 else v_regular_likes_today end,
    'daily_likes_limit', case when v_has_gold then null else 35 end,
    'daily_likes_remaining', case when v_has_gold then null else greatest(0, 35 - v_regular_likes_today) end
  );
end;
$$;

revoke all on function public.swipe_decision(uuid, text, text, boolean, text) from public;
grant execute on function public.swipe_decision(uuid, text, text, boolean, text) to authenticated;

-- =============================================================================
-- 2. POST-DATE PRIVATE FEEDBACK & ANTI-GHOSTING RELIABILITY TRACKING
-- =============================================================================
create table if not exists public.date_feedback (
  id uuid primary key default gen_random_uuid(),
  invite_id uuid not null references public.date_invites(id) on delete cascade,
  match_id uuid not null references public.matches(id) on delete cascade,
  reviewer_id uuid not null references public.profiles(id) on delete cascade,
  reviewed_user_id uuid not null references public.profiles(id) on delete cascade,
  did_meet boolean not null,
  would_see_again boolean,
  no_show boolean not null default false,
  created_at timestamptz not null default now(),
  constraint date_feedback_unique_reviewer unique (invite_id, reviewer_id),
  constraint date_feedback_not_self check (reviewer_id <> reviewed_user_id)
);

create index if not exists idx_date_feedback_reviewed_user
  on public.date_feedback (reviewed_user_id, created_at desc);

alter table public.date_feedback enable row level security;

drop policy if exists "Reviewers read own date feedback" on public.date_feedback;
create policy "Reviewers read own date feedback"
on public.date_feedback
for select
to authenticated
using (reviewer_id = (select auth.uid()));

grant select on public.date_feedback to authenticated;
revoke insert, update, delete on public.date_feedback from anon, authenticated;

create or replace function public.submit_date_feedback(
  p_invite_id uuid,
  p_did_meet boolean,
  p_would_see_again boolean default null::boolean,
  p_no_show boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_invite public.date_invites%rowtype;
  v_match public.matches%rowtype;
  v_other uuid;
begin
  if v_me is null then
    raise exception 'Authentication required';
  end if;

  select * into v_invite
  from public.date_invites di
  where di.id = p_invite_id;

  if v_invite.id is null then
    raise exception 'Date invite not found';
  end if;

  if v_invite.status <> 'accepted' then
    raise exception 'Feedback is only available for accepted dates';
  end if;

  if v_invite.proposed_at > now() + interval '15 minutes' then
    raise exception 'Please submit feedback after your planned date time';
  end if;

  select * into v_match
  from public.matches m
  where m.id = v_invite.match_id
    and v_me in (m.user_one, m.user_two)
    and not private.is_blocked_in_match(m.id);

  if v_match.id is null then
    raise exception 'Not authorized for this conversation';
  end if;

  v_other := case when v_match.user_one = v_me then v_match.user_two else v_match.user_one end;

  insert into public.date_feedback (
    invite_id,
    match_id,
    reviewer_id,
    reviewed_user_id,
    did_meet,
    would_see_again,
    no_show
  )
  values (
    v_invite.id,
    v_match.id,
    v_me,
    v_other,
    coalesce(p_did_meet, false),
    case when coalesce(p_did_meet, false) then p_would_see_again else null end,
    case when coalesce(p_did_meet, false) then false else coalesce(p_no_show, false) end
  )
  on conflict (invite_id, reviewer_id) do update
    set did_meet = excluded.did_meet,
        would_see_again = excluded.would_see_again,
        no_show = excluded.no_show;

  return jsonb_build_object(
    'ok', true,
    'invite_id', v_invite.id,
    'did_meet', coalesce(p_did_meet, false),
    'would_see_again', case when coalesce(p_did_meet, false) then p_would_see_again else null end,
    'no_show', case when coalesce(p_did_meet, false) then false else coalesce(p_no_show, false) end
  );
end;
$$;

revoke all on function public.submit_date_feedback(uuid, boolean, boolean, boolean) from public, anon;
grant execute on function public.submit_date_feedback(uuid, boolean, boolean, boolean) to authenticated;

-- =============================================================================
-- 3. TRUSTED CONTACT SAFE DATE CHECK-IN & PUBLIC READ-ONLY TOKEN VIEW
-- =============================================================================
create table if not exists public.date_safety_checkins (
  id uuid primary key default gen_random_uuid(),
  invite_id uuid not null references public.date_invites(id) on delete cascade,
  match_id uuid not null references public.matches(id) on delete cascade,
  creator_id uuid not null references public.profiles(id) on delete cascade,
  contact_label text,
  token text not null unique,
  safe_confirmed_at timestamptz,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  constraint date_safety_checkins_unique_creator unique (invite_id, creator_id)
);

create index if not exists idx_date_safety_checkins_token
  on public.date_safety_checkins (token);

alter table public.date_safety_checkins enable row level security;

drop policy if exists "Creators manage own date checkins" on public.date_safety_checkins;
create policy "Creators manage own date checkins"
on public.date_safety_checkins
for select
to authenticated
using (creator_id = (select auth.uid()));

grant select on public.date_safety_checkins to authenticated;
revoke insert, update, delete on public.date_safety_checkins from anon, authenticated;

create or replace function public.create_date_safety_checkin(
  p_invite_id uuid,
  p_contact_label text default null::text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_invite public.date_invites%rowtype;
  v_match public.matches%rowtype;
  v_existing public.date_safety_checkins%rowtype;
  v_label text := nullif(left(trim(coalesce(p_contact_label, '')), 60), '');
  v_expires timestamptz;
  v_token text;
begin
  if v_me is null then
    raise exception 'Authentication required';
  end if;

  select * into v_invite
  from public.date_invites di
  where di.id = p_invite_id;

  if v_invite.id is null or v_invite.status <> 'accepted' then
    raise exception 'Safe Check-In is available after a date invite is accepted';
  end if;

  select * into v_match
  from public.matches m
  where m.id = v_invite.match_id
    and v_me in (m.user_one, m.user_two)
    and not private.is_blocked_in_match(m.id);

  if v_match.id is null then
    raise exception 'Not authorized for this conversation';
  end if;

  v_expires := greatest(v_invite.proposed_at, now()) + interval '24 hours';

  select * into v_existing
  from public.date_safety_checkins sc
  where sc.invite_id = v_invite.id
    and sc.creator_id = v_me;

  if v_existing.id is not null and v_existing.expires_at > now() then
    if v_label is not null then
      update public.date_safety_checkins
      set contact_label = v_label
      where id = v_existing.id
      returning * into v_existing;
    end if;
    return jsonb_build_object(
      'invite_id', v_existing.invite_id,
      'token', v_existing.token,
      'contact_label', v_existing.contact_label,
      'safe_confirmed_at', v_existing.safe_confirmed_at,
      'expires_at', v_existing.expires_at
    );
  end if;

  v_token := replace(pg_catalog.gen_random_uuid()::text || pg_catalog.gen_random_uuid()::text, '-', '');

  insert into public.date_safety_checkins (
    invite_id,
    match_id,
    creator_id,
    contact_label,
    token,
    expires_at
  )
  values (
    v_invite.id,
    v_match.id,
    v_me,
    v_label,
    v_token,
    v_expires
  )
  on conflict (invite_id, creator_id) do update
    set token = excluded.token,
        contact_label = coalesce(excluded.contact_label, public.date_safety_checkins.contact_label),
        expires_at = excluded.expires_at,
        safe_confirmed_at = null
  returning * into v_existing;

  return jsonb_build_object(
    'invite_id', v_existing.invite_id,
    'token', v_existing.token,
    'contact_label', v_existing.contact_label,
    'safe_confirmed_at', v_existing.safe_confirmed_at,
    'expires_at', v_existing.expires_at
  );
end;
$$;

create or replace function public.mark_date_safety_checkin_safe(p_invite_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_row public.date_safety_checkins%rowtype;
begin
  if v_me is null then
    raise exception 'Authentication required';
  end if;

  update public.date_safety_checkins
  set safe_confirmed_at = coalesce(safe_confirmed_at, now())
  where invite_id = p_invite_id
    and creator_id = v_me
  returning * into v_row;

  if v_row.id is null then
    raise exception 'No active Safe Check-In found for this date';
  end if;

  return jsonb_build_object(
    'ok', true,
    'invite_id', v_row.invite_id,
    'token', v_row.token,
    'safe_confirmed_at', v_row.safe_confirmed_at,
    'expires_at', v_row.expires_at
  );
end;
$$;

create or replace function public.get_public_date_checkin(p_token text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
with clean as (
  select trim(coalesce(p_token, '')) as tok
),
row_data as (
  select
    sc.safe_confirmed_at,
    sc.expires_at,
    di.activity,
    di.place,
    di.proposed_at,
    split_part(coalesce(creator_p.display_name, 'VELO Member'), ' ', 1) as creator_first_name,
    split_part(coalesce(partner_p.display_name, 'Match'), ' ', 1) as match_first_name
  from public.date_safety_checkins sc
  cross join clean c
  join public.date_invites di on di.id = sc.invite_id
  join public.matches m on m.id = sc.match_id
  join public.profiles creator_p on creator_p.id = sc.creator_id
  join public.profiles partner_p on partner_p.id = case
    when m.user_one = sc.creator_id then m.user_two
    else m.user_one
  end
  where c.tok ~ '^[a-f0-9]{32,64}$'
    and sc.token = c.tok
    and sc.expires_at >= now()
    and not private.is_blocked_in_match(m.id)
  limit 1
)
select coalesce(
  (
    select jsonb_build_object(
      'valid', true,
      'creator_first_name', r.creator_first_name,
      'match_first_name', r.match_first_name,
      'activity', r.activity,
      'place', r.place,
      'proposed_at', r.proposed_at,
      'safe_confirmed_at', r.safe_confirmed_at,
      'expires_at', r.expires_at
    )
    from row_data r
  ),
  jsonb_build_object('valid', false)
);
$$;

revoke all on function public.create_date_safety_checkin(uuid, text) from public, anon;
grant execute on function public.create_date_safety_checkin(uuid, text) to authenticated;

revoke all on function public.mark_date_safety_checkin_safe(uuid) from public, anon;
grant execute on function public.mark_date_safety_checkin_safe(uuid) to authenticated;

revoke all on function public.get_public_date_checkin(text) from public;
grant execute on function public.get_public_date_checkin(text) to anon, authenticated;

-- =============================================================================
-- 4. CONVERSATION BUNDLE WITH DATE FEEDBACK & SAFETY CHECK-INS
-- =============================================================================
create or replace function public.get_conversation_bundle(p_match_id uuid)
returns jsonb
language sql
stable
security definer
set search_path to ''
as $$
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
    'partner_last_read_at', (
      select cr.last_read_at
      from public.conversation_reads cr
      where cr.match_id = (select id from m)
        and cr.user_id = (select other_id from m)
      limit 1
    ),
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
        and coalesce(p.moderation_status, 'active') <> 'suspended'
    ),
    'messages', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', msg.id,
          'match_id', msg.match_id,
          'sender_id', msg.sender_id,
          'body', msg.body,
          'reply_to_id', msg.reply_to_id,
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
    ), '[]'::jsonb),
    'date_invites', coalesce((
      select jsonb_agg(to_jsonb(di) order by di.created_at asc)
      from public.date_invites di
      where di.match_id = (select id from m)
    ), '[]'::jsonb),
    'my_date_feedback', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'invite_id', df.invite_id,
          'did_meet', df.did_meet,
          'would_see_again', df.would_see_again,
          'no_show', df.no_show
        )
      )
      from public.date_feedback df
      where df.match_id = (select id from m)
        and df.reviewer_id = (select id from me)
    ), '[]'::jsonb),
    'my_date_checkins', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'invite_id', sc.invite_id,
          'token', sc.token,
          'contact_label', sc.contact_label,
          'safe_confirmed_at', sc.safe_confirmed_at,
          'expires_at', sc.expires_at
        )
      )
      from public.date_safety_checkins sc
      where sc.match_id = (select id from m)
        and sc.creator_id = (select id from me)
        and sc.expires_at > now()
    ), '[]'::jsonb)
  )
) end;
$$;

-- =============================================================================
-- 5. DISCOVERY FEED WITH MATCH REASONS, TOP 5 CURATED PICKS & RELIABILITY RANKING
-- =============================================================================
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
as $$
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
    coalesce(ms.profile_extras, '{}'::jsonb) as profile_extras,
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
    ) as has_gold_access,
    (
      coalesce(nullif((select w.credits from private.boost_wallets w where w.user_id = p.id), 0), 0)
      + case
          when exists (
            select 1 from private.member_entitlements e
            where e.user_id = p.id
              and e.tier in ('gold', 'platinum')
              and e.status = 'active'
              and e.starts_at <= now()
              and e.expires_at > now()
              and (e.expires_at - e.starts_at) >= interval '27 days'
          )
          and not exists (
            select 1 from private.boost_wallets w
            where w.user_id = p.id
              and w.last_monthly_grant_at > now() - interval '30 days'
          )
          then 1
          else 0
        end
    ) as boost_credits,
    case
      when coalesce(ms.settings->>'boostExpiresAt', '') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T'
        and (ms.settings->>'boostExpiresAt')::timestamptz > now()
      then ms.settings->>'boostExpiresAt'
      else null
    end as boost_expires_at,
    case
      when coalesce(ms.settings->>'freeTonightUntil', '') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T'
        and (ms.settings->>'freeTonightUntil')::timestamptz > now()
      then ms.settings->>'freeTonightUntil'
      else null
    end as free_tonight_until,
    nullif(trim(coalesce(ms.settings->>'freeTonightVibe', '')), '') as free_tonight_vibe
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
    coalesce(vr.preferences->>'verifiedOnly', 'false') = 'true' as pref_verified_only,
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
    end as pref_interests,
    nullif(trim(coalesce(vr.profile_extras->>'relationshipGoal', '')), '') as my_goal,
    nullif(trim(coalesce(vr.profile_extras->>'familyPlans', '')), '') as my_family_plans,
    nullif(trim(coalesce(vr.profile_extras->>'workout', '')), '') as my_workout,
    case
      when jsonb_typeof(vr.profile_extras->'interests') = 'array'
      then vr.profile_extras->'interests'
      else '[]'::jsonb
    end as my_interests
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
    end as boosted,
    case
      when coalesce(ms.settings->>'freeTonightUntil', '') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T'
        and (ms.settings->>'freeTonightUntil')::timestamptz > now()
      then ms.settings->>'freeTonightUntil'
      else null
    end as free_tonight_until,
    nullif(trim(coalesce(ms.settings->>'freeTonightVibe', '')), '') as free_tonight_vibe,
    exists(
      select 1 from public.likes inc
      where inc.from_user = p.id and inc.to_user = v.id
    ) as liked_viewer,
    case
      when exists (
        select 1 from public.messages rm
        where rm.sender_id = p.id
          and rm.created_at >= now() - interval '14 days'
      ) and p.last_active_at >= now() - interval '48 hours'
      then 'Replies fast'
      when coalesce(ms.settings->>'activeStatus', 'true') <> 'false'
        and p.last_active_at >= now() - interval '24 hours'
      then 'Active today'
      else null
    end as reply_badge,
    coalesce((
      select (
        count(*) filter (where df.did_meet is true and df.created_at >= now() - interval '90 days') * 12
        - count(*) filter (where df.no_show is true and df.created_at >= now() - interval '90 days') * 28
      )::integer
      from public.date_feedback df
      where df.reviewed_user_id = p.id
    ), 0) as reliability_delta,
    (
      select array_agg(distinct val order by val)
      from (
        select hi.val
        from jsonb_array_elements_text(v.my_interests) as mi(val)
        join jsonb_array_elements_text(
          case when jsonb_typeof(ms.profile_extras->'interests') = 'array'
          then ms.profile_extras->'interests'
          else '[]'::jsonb end
        ) as hi(val) on lower(trim(mi.val)) = lower(trim(hi.val))
        limit 2
      ) shared_rows
    ) as shared_interests
  from public.profiles p
  cross join viewer v
  left join public.member_settings ms on ms.user_id = p.id
  where v.id is not null
    and p.id <> v.id
    and p.is_complete is true
    and coalesce(p.moderation_status, 'active') <> 'suspended'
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
    (
      (case when c.is_verified then 25 else 0 end)
      + (case when c.last_active_at >= now() - interval '24 hours' then 25 else 0 end)
      + (case when c.last_active_at >= now() - interval '72 hours' then 10 else 0 end)
      + (case when c.liked_viewer then 20 else 0 end)
      + (case when c.free_tonight_until is not null then 18 else 0 end)
      + (case when nullif(trim(coalesce(c.profile_extras->>'voiceAudioUrl', '')), '') is not null then 10 else 0 end)
      + least(16, c.photo_count * 4)
      + (case when length(trim(coalesce(c.bio, ''))) >= 35 then 8 else 0 end)
      + (coalesce(array_length(c.shared_interests, 1), 0) * 14)
      + (case when v.my_goal is not null and lower(coalesce(c.profile_extras->>'relationshipGoal', '')) = lower(v.my_goal) then 22 else 0 end)
      + (case when v.my_family_plans is not null and lower(coalesce(c.profile_extras->>'familyPlans', '')) = lower(v.my_family_plans) then 10 else 0 end)
      + c.reliability_delta
    ) as smart_score,
    (
      select to_jsonb(
        array_remove(array[
          case when coalesce(array_length(c.shared_interests, 1), 0) > 0
            then 'Shared: ' || array_to_string(c.shared_interests, ', ')
            else null end,
          case when v.my_goal is not null
              and lower(trim(coalesce(c.profile_extras->>'relationshipGoal', ''))) = lower(v.my_goal)
            then 'Both want ' || coalesce(c.profile_extras->>'relationshipGoal', v.my_goal)
            else null end,
          case when c.free_tonight_until is not null
            then 'Free tonight' || case when c.free_tonight_vibe is not null then ' · ' || c.free_tonight_vibe else '' end
            else null end,
          case when c.is_verified
            then 'Video Verified'
            else null end,
          case when c.last_active_at >= now() - interval '24 hours'
            then 'Active today'
            else null end
        ], null)::text[]
      )
    ) as all_reasons,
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
    and (not v.pref_verified_only or c.is_verified is true)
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
    count(*) filter (where free_tonight_until is not null or last_active_at >= now() - interval '6 hours' or search_blob ~ '(free tonight|tonight|spontaneous)')::integer as freetonight_count,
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
  select
    initcap(lower(trim(pf.city))) as city_name,
    count(*)::integer as city_count
  from pref_filtered pf
  cross join viewer v
  where nullif(trim(pf.city), '') is not null
    and (
      not v.has_passport_access
      or nullif(trim(coalesce(v.city, '')), '') is null
      or lower(trim(pf.city)) = lower(trim(v.city))
    )
  group by lower(trim(pf.city))
  order by count(*) desc, initcap(lower(trim(pf.city))) asc
  limit 1
),
top_picks_candidates as (
  select pf.*
  from pref_filtered pf
  where pf.out_of_distance_rank = 0
    and pf.out_of_age_rank = 0
  order by pf.smart_score desc, pf.last_active_at desc nulls last, pf.created_at desc
  limit 5
),
tag_filtered as (
  select c.*
  from pref_filtered c
  cross join params pr
  cross join viewer v
  where (
    pr.feed_tag = 'foryou'
    or (pr.feed_tag = 'music' and (
      coalesce(nullif(c.profile_extras->>'listening', ''), nullif(c.profile_extras->>'topArtists', '')) is not null
      or lower(coalesce(c.profile_extras->'interests', '[]'::jsonb)::text) ~ '(music|jazz|soul|afro|concert|vinyl)'
    ))
    or (pr.feed_tag = 'astrology' and nullif(trim(coalesce(c.profile_extras->>'zodiac', '')), '') is not null)
    or (pr.feed_tag = 'recent' and c.last_active_at >= now() - interval '24 hours')
    or (pr.feed_tag = 'freetonight' and (c.free_tonight_until is not null or c.last_active_at >= now() - interval '6 hours'))
    or pr.feed_tag in ('doubledate', 'hangouts')
  )
  and (
    pr.explore_id = ''
    or (pr.explore_id = 'coffee' and c.search_blob ~ '(coffee|café|cafe|espresso|brunch)')
    or (pr.explore_id = 'datenight' and c.search_blob ~ '(date night|dinner|wine|cocktail|rooftop|short-term|jazz)')
    or (pr.explore_id = 'longterm' and c.search_blob ~ '(long-term|life partner)')
    or (pr.explore_id = 'commitment' and c.search_blob ~ '(serious|commitment|marriage|long-term)')
    or (pr.explore_id = 'thrill' and c.search_blob ~ '(thrill|adventure|safari|hiking|road trip|skydiv|climb)')
    or (pr.explore_id = 'nature' and c.search_blob ~ '(nature|outdoor|hike|hiking|beach|garden|park|camp)')
    or (pr.explore_id = 'freetonight' and (c.free_tonight_until is not null or c.last_active_at >= now() - interval '6 hours' or c.search_blob ~ '(free tonight|tonight|spontaneous)'))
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
    case when pr.feed_tag = 'freetonight' and c.free_tonight_until is not null then 0 else 1 end,
    case when pr.feed_tag = 'recent' then c.last_active_at end desc nulls last,
    case when v.pref_sort = 'recommended' then c.smart_score end desc nulls last,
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
      'has_location', (latitude is not null and longitude is not null),
      'boost_expires_at', boost_expires_at,
      'boost_credits', boost_credits,
      'free_tonight_until', free_tonight_until,
      'free_tonight_vibe', free_tonight_vibe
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
  'top_picks', coalesce((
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
          'voicePromptTitle', nullif(c.profile_extras->>'voicePromptTitle', ''),
          'voiceAudioUrl', nullif(c.profile_extras->>'voiceAudioUrl', ''),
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
        'boosted', c.boosted,
        'reply_badge', c.reply_badge,
        'free_tonight_until', c.free_tonight_until,
        'free_tonight_vibe', c.free_tonight_vibe,
        'match_reasons', coalesce((
          select jsonb_agg(r) from (
            select r from jsonb_array_elements_text(c.all_reasons) r limit 3
          ) sub
        ), '[]'::jsonb)
      )
      order by c.smart_score desc, c.last_active_at desc nulls last
    )
    from top_picks_candidates c
  ), '[]'::jsonb),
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
          'voicePromptTitle', nullif(c.profile_extras->>'voicePromptTitle', ''),
          'voiceAudioUrl', nullif(c.profile_extras->>'voiceAudioUrl', ''),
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
        'boosted', c.boosted,
        'reply_badge', c.reply_badge,
        'free_tonight_until', c.free_tonight_until,
        'free_tonight_vibe', c.free_tonight_vibe,
        'match_reasons', coalesce((
          select jsonb_agg(r) from (
            select r from jsonb_array_elements_text(c.all_reasons) r limit 3
          ) sub
        ), '[]'::jsonb)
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
$$;

-- =============================================================================
-- 6. INCLUDE FIRST_IMPRESSION_CONTEXT IN LIKES ALERTS FEED
-- =============================================================================
create or replace function public.get_likes_alerts_feed()
returns jsonb
language sql
stable
security definer
set search_path to ''
as $$
with me as (
  select id, gender, interested_in, is_complete, latitude, longitude
  from public.profiles
  where id = (select auth.uid())
),
pending as (
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', p.id,
    'display_name', p.display_name,
    'age', extract(year from age(current_date::timestamp, p.birth_date::timestamp))::integer,
    'liked_at', l.created_at,
    'is_priority', coalesce(l.is_priority, false),
    'gender', p.gender,
    'interested_in', coalesce(p.interested_in, '{}'::text[]),
    'city', coalesce(p.city, ''),
    'bio', p.bio,
    'avatar_url', p.avatar_url,
    'is_verified', coalesce(p.is_verified, false),
    'distance_km', case
      when m.latitude is not null and m.longitude is not null and p.latitude is not null and p.longitude is not null then
        round((6371 * acos(least(1.0, greatest(-1.0,
          cos(radians(m.latitude)) * cos(radians(p.latitude)) * cos(radians(p.longitude) - radians(m.longitude)) +
          sin(radians(m.latitude)) * sin(radians(p.latitude))
        ))))::numeric, 1)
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
    ),
    'first_impression_context', (
      select fi.target_context from public.first_impressions fi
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
    and coalesce(p.moderation_status, 'active') <> 'suspended'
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
        'first_impression', null,
        'first_impression_context', null
      ) order by item->>'liked_at' desc)
      from jsonb_array_elements((select value from pending)) item
    ), '[]'::jsonb)
  end,
  'notifications', (select value from alerts)
) end;
$$;
