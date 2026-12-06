-- VELO V2 Differentiators Migration:
-- 1. Voice intro storage bucket (voice-intros)
-- 2. Message reply_to_id, unsend DELETE policy/RPC & burst anti-spam trigger
-- 3. Interactive Date Invites (public.date_invites + RLS + Realtime + RPC)
-- 4. Conversation read receipt sharing for "Seen" indicator + updated get_conversation_bundle
-- 5. Real Boost wallets + monthly Gold boost claim + server-side boost_expires_at protection
-- 6. Free Tonight 4-hour status RPC
-- 7. Moderation status on profiles + admin_moderate_member RPC
-- 8. Smart Discovery ranking + verifiedOnly filter + Free Tonight + reply_badge in get_discovery_feed
-- 9. Group Hangouts attendee discovery bundle + leave policy

-- =============================================================================
-- 1. VOICE INTROS STORAGE BUCKET
-- =============================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'voice-intros',
  'voice-intros',
  true,
  5242880,
  array[
    'audio/webm',
    'audio/mp4',
    'audio/ogg',
    'audio/mpeg',
    'audio/wav',
    'audio/aac'
  ]
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Voice intros are public" on storage.objects;
create policy "Voice intros are public"
on storage.objects
for select
to public
using (bucket_id = 'voice-intros');

drop policy if exists "Users upload own voice intros" on storage.objects;
create policy "Users upload own voice intros"
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'voice-intros'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

drop policy if exists "Users update own voice intros" on storage.objects;
create policy "Users update own voice intros"
on storage.objects
for update
to authenticated
using (
  bucket_id = 'voice-intros'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

drop policy if exists "Users delete own voice intros" on storage.objects;
create policy "Users delete own voice intros"
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'voice-intros'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

-- =============================================================================
-- 2. MODERATION COLUMNS & ANTI-TAMPER PROTECTION
-- =============================================================================
alter table public.profiles
  add column if not exists moderation_status text not null default 'active',
  add column if not exists moderated_at timestamptz,
  add column if not exists moderation_reason text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.profiles'::regclass
      and conname = 'profiles_moderation_status_check'
  ) then
    alter table public.profiles
      add constraint profiles_moderation_status_check
      check (moderation_status in ('active', 'warned', 'suspended'));
  end if;
end $$;

create or replace function public.protect_profile_verification_fields()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
begin
  if (new.is_verified is distinct from old.is_verified)
     or (new.verified_at is distinct from old.verified_at) then
    if coalesce(current_setting('velo.verification_rpc', true), '') <> '1'
       and coalesce(auth.role(), '') <> 'service_role'
       and current_user not in ('postgres', 'supabase_admin') then
      new.is_verified := old.is_verified;
      new.verified_at := old.verified_at;
    end if;
  end if;

  if (new.moderation_status is distinct from old.moderation_status)
     or (new.moderated_at is distinct from old.moderated_at)
     or (new.moderation_reason is distinct from old.moderation_reason) then
    if coalesce(current_setting('velo.moderation_rpc', true), '') <> '1'
       and coalesce(auth.role(), '') <> 'service_role'
       and current_user not in ('postgres', 'supabase_admin') then
      new.moderation_status := old.moderation_status;
      new.moderated_at := old.moderated_at;
      new.moderation_reason := old.moderation_reason;
    end if;
  end if;

  return new;
end;
$$;

create or replace function public.admin_moderate_member(
  p_report_id uuid,
  p_action text,
  p_report_status text default 'resolved',
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_role text := coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '');
  v_action text := lower(trim(coalesce(p_action, 'none')));
  v_status text := lower(trim(coalesce(p_report_status, 'resolved')));
  v_reported_id uuid;
  v_note text := nullif(left(trim(coalesce(p_note, '')), 400), '');
begin
  if auth.uid() is null or v_role <> 'admin' then
    raise exception 'Admin permission required';
  end if;
  if v_action not in ('none', 'warn', 'suspend', 'unsuspend') then
    raise exception 'Invalid moderation action';
  end if;
  if v_status not in ('open', 'reviewing', 'resolved', 'dismissed') then
    raise exception 'Invalid report status';
  end if;

  select r.reported_id into v_reported_id
  from public.user_reports r
  where r.id = p_report_id
  for update;

  if v_reported_id is null then
    raise exception 'Report not found';
  end if;

  update public.user_reports
  set status = v_status
  where id = p_report_id;

  if v_action <> 'none' then
    perform set_config('velo.moderation_rpc', '1', true);
    update public.profiles
    set
      moderation_status = case
        when v_action = 'warn' then 'warned'
        when v_action = 'suspend' then 'suspended'
        else 'active'
      end,
      moderated_at = now(),
      moderation_reason = coalesce(v_note, moderation_reason)
    where id = v_reported_id;
  end if;

  return jsonb_build_object(
    'ok', true,
    'report_id', p_report_id,
    'reported_id', v_reported_id,
    'action', v_action,
    'status', v_status
  );
end;
$$;

revoke all on function public.admin_moderate_member(uuid, text, text, text) from public;
grant execute on function public.admin_moderate_member(uuid, text, text, text) to authenticated;

-- =============================================================================
-- 3. MESSAGES REPLY_TO_ID, UNSEND, AND ANTI-SPAM RATE LIMITS
-- =============================================================================
alter table public.messages
  add column if not exists reply_to_id uuid references public.messages(id) on delete set null;

create index if not exists idx_messages_match_sender_created
  on public.messages (sender_id, created_at desc);

create index if not exists idx_messages_match_created
  on public.messages (match_id, created_at desc);

alter table public.messages replica identity full;

drop policy if exists "Senders can unsend own messages" on public.messages;
create policy "Senders can unsend own messages"
on public.messages
for delete
to authenticated
using (
  sender_id = (select auth.uid())
  and exists (
    select 1
    from public.matches m
    where m.id = messages.match_id
      and (m.user_one = (select auth.uid()) or m.user_two = (select auth.uid()))
  )
);

create or replace function public.delete_chat_message(p_message_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_me uuid := auth.uid();
  v_deleted uuid;
begin
  if v_me is null then
    raise exception 'Authentication required';
  end if;

  delete from public.messages m
  where m.id = p_message_id
    and m.sender_id = v_me
    and exists (
      select 1 from public.matches mt
      where mt.id = m.match_id
        and v_me in (mt.user_one, mt.user_two)
    )
  returning m.id into v_deleted;

  if v_deleted is null then
    raise exception 'Message could not be removed';
  end if;

  return jsonb_build_object('ok', true, 'id', v_deleted);
end;
$$;

revoke all on function public.delete_chat_message(uuid) from public;
grant execute on function public.delete_chat_message(uuid) to authenticated;

create or replace function private.guard_message_burst()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_recent integer;
begin
  if new.sender_id is null then
    raise exception 'Sender required';
  end if;

  select count(*)::integer into v_recent
  from public.messages m
  where m.sender_id = new.sender_id
    and m.created_at >= now() - interval '60 seconds';

  if v_recent >= 30 then
    raise exception 'You are sending messages too quickly. Please wait a moment.';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_guard_message_burst on public.messages;
create trigger trg_guard_message_burst
before insert on public.messages
for each row execute function private.guard_message_burst();

-- =============================================================================
-- 4. CONVERSATION READ CURSOR VISIBILITY FOR "SEEN" RECEIPTS
-- =============================================================================
drop policy if exists "Match participants can view partner read cursor" on public.conversation_reads;
create policy "Match participants can view partner read cursor"
on public.conversation_reads
for select
to authenticated
using (
  exists (
    select 1
    from public.matches m
    where m.id = conversation_reads.match_id
      and (m.user_one = (select auth.uid()) or m.user_two = (select auth.uid()))
      and not private.is_blocked_in_match(m.id)
  )
);

alter table public.conversation_reads replica identity full;
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'conversation_reads'
  ) then
    alter publication supabase_realtime add table public.conversation_reads;
  end if;
end $$;

-- =============================================================================
-- 5. INTERACTIVE DATE INVITES TABLE + RLS + REALTIME + RPC
-- =============================================================================
create table if not exists public.date_invites (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  activity text not null check (char_length(trim(activity)) between 2 and 60),
  place text not null check (char_length(trim(place)) between 2 and 120),
  proposed_at timestamptz not null,
  note text,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'rescheduled', 'cancelled')),
  responder_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_date_invites_match_created
  on public.date_invites (match_id, created_at desc);

alter table public.date_invites enable row level security;
alter table public.date_invites replica identity full;

drop policy if exists "Match participants can view date invites" on public.date_invites;
create policy "Match participants can view date invites"
on public.date_invites
for select
to authenticated
using (
  exists (
    select 1 from public.matches m
    where m.id = date_invites.match_id
      and (m.user_one = (select auth.uid()) or m.user_two = (select auth.uid()))
      and not private.is_blocked_in_match(m.id)
  )
);

drop policy if exists "Match participants can propose date invites" on public.date_invites;
create policy "Match participants can propose date invites"
on public.date_invites
for insert
to authenticated
with check (
  sender_id = (select auth.uid())
  and exists (
    select 1 from public.matches m
    where m.id = date_invites.match_id
      and (m.user_one = (select auth.uid()) or m.user_two = (select auth.uid()))
      and not private.is_blocked_in_match(m.id)
  )
);

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'date_invites'
  ) then
    alter publication supabase_realtime add table public.date_invites;
  end if;
end $$;

create or replace function public.respond_date_invite(
  p_invite_id uuid,
  p_status text,
  p_proposed_at timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_me uuid := auth.uid();
  v_status text := lower(trim(coalesce(p_status, '')));
  v_invite public.date_invites%rowtype;
begin
  if v_me is null then
    raise exception 'Authentication required';
  end if;
  if v_status not in ('accepted', 'declined', 'rescheduled', 'cancelled') then
    raise exception 'Invalid date invite response';
  end if;

  select di.* into v_invite
  from public.date_invites di
  join public.matches m on m.id = di.match_id
  where di.id = p_invite_id
    and v_me in (m.user_one, m.user_two)
    and not private.is_blocked_in_match(m.id)
  for update;

  if v_invite.id is null then
    raise exception 'Date invite not found';
  end if;

  if v_status = 'cancelled' and v_invite.sender_id <> v_me then
    raise exception 'Only the sender can cancel an invite';
  end if;

  if v_status in ('accepted', 'declined', 'rescheduled') and v_invite.sender_id = v_me and v_invite.status = 'pending' then
    raise exception 'Wait for your match to respond';
  end if;

  update public.date_invites
  set
    status = v_status,
    proposed_at = coalesce(p_proposed_at, proposed_at),
    responder_id = v_me,
    updated_at = now()
  where id = p_invite_id
  returning * into v_invite;

  return to_jsonb(v_invite);
end;
$$;

revoke all on function public.respond_date_invite(uuid, text, timestamptz) from public;
grant execute on function public.respond_date_invite(uuid, text, timestamptz) to authenticated;

-- =============================================================================
-- 6. REAL BOOST WALLETS, GOLD MONTHLY FREE BOOST, & FREE TONIGHT RPC
-- =============================================================================
create table if not exists private.boost_wallets (
  user_id uuid primary key references auth.users(id) on delete cascade,
  credits integer not null default 0 check (credits >= 0),
  last_monthly_grant_at timestamptz,
  updated_at timestamptz not null default now()
);

create or replace function public.strip_unverified_paid_settings()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_role text := coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), current_user);
  v_boost_rpc text := coalesce(current_setting('velo.boost_rpc', true), '');
  v_has_gold boolean := false;
  v_has_paid boolean := false;
  v_existing_boost jsonb := null;
begin
  if tg_op = 'UPDATE' and old.settings is not null then
    v_existing_boost := old.settings -> 'boostExpiresAt';
  end if;

  new.settings := coalesce(new.settings, '{}'::jsonb) - 'membershipTier';
  if v_boost_rpc <> '1' and v_role not in ('service_role', 'postgres', 'supabase_admin') then
    new.settings := new.settings - 'boostExpiresAt';
    if v_existing_boost is not null then
      new.settings := jsonb_set(new.settings, '{boostExpiresAt}', v_existing_boost, true);
    end if;
  end if;

  new.preferences := coalesce(new.preferences, '{}'::jsonb);

  if v_role not in ('service_role', 'postgres', 'supabase_admin') then
    if lower(trim(coalesce(new.settings->>'visibility', ''))) = 'incognito' then
      select exists (
        select 1
        from private.member_entitlements e
        where e.user_id = new.user_id
          and e.tier in ('plus', 'gold', 'platinum')
          and e.status = 'active'
          and e.starts_at <= now()
          and e.expires_at > now()
      ) into v_has_gold;
      if not v_has_gold then
        new.settings := jsonb_set(new.settings, '{visibility}', '"standard"'::jsonb, true);
      end if;
    end if;
    if nullif(trim(coalesce(new.preferences->>'cityFilter', '')), '') is not null then
      select exists (
        select 1
        from private.member_entitlements e
        where e.user_id = new.user_id
          and e.tier in ('plus', 'gold', 'platinum')
          and e.status = 'active'
          and e.starts_at <= now()
          and e.expires_at > now()
      ) into v_has_paid;
      if not v_has_paid then
        new.preferences := jsonb_set(new.preferences, '{cityFilter}', '""'::jsonb, true);
      end if;
    end if;
  end if;
  return new;
end;
$$;

create or replace function public.activate_profile_boost()
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_me uuid := auth.uid();
  v_existing_boost text;
  v_boost_until timestamptz;
  v_wallet private.boost_wallets%rowtype;
  v_has_monthly_gold boolean := false;
begin
  if v_me is null then
    raise exception 'Authentication required';
  end if;

  if not exists (
    select 1 from public.profiles p
    where p.id = v_me and p.is_complete is true and coalesce(p.moderation_status, 'active') <> 'suspended'
  ) then
    raise exception 'Complete your profile before activating a Boost';
  end if;

  select ms.settings->>'boostExpiresAt' into v_existing_boost
  from public.member_settings ms
  where ms.user_id = v_me;

  if coalesce(v_existing_boost, '') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T' then
    if (v_existing_boost)::timestamptz > now() then
      return jsonb_build_object(
        'ok', true,
        'already_active', true,
        'boost_expires_at', (v_existing_boost)::timestamptz
      );
    end if;
  end if;

  insert into private.boost_wallets(user_id, credits)
  values (v_me, 0)
  on conflict (user_id) do nothing;

  select * into v_wallet
  from private.boost_wallets w
  where w.user_id = v_me
  for update;

  select exists (
    select 1
    from private.member_entitlements e
    where e.user_id = v_me
      and e.tier in ('gold', 'platinum')
      and e.status = 'active'
      and e.starts_at <= now()
      and e.expires_at > now()
      and (e.expires_at - e.starts_at) >= interval '27 days'
  ) into v_has_monthly_gold;

  if v_wallet.credits > 0 then
    update private.boost_wallets
    set credits = credits - 1, updated_at = now()
    where user_id = v_me
    returning * into v_wallet;
  elsif v_has_monthly_gold and (
    v_wallet.last_monthly_grant_at is null
    or v_wallet.last_monthly_grant_at <= now() - interval '30 days'
  ) then
    update private.boost_wallets
    set last_monthly_grant_at = now(), updated_at = now()
    where user_id = v_me
    returning * into v_wallet;
  else
    raise exception 'No Boost credits available right now. Get VELO Gold (1+ month plan) for 1 free Boost each month.';
  end if;

  v_boost_until := now() + interval '30 minutes';

  perform set_config('velo.boost_rpc', '1', true);
  insert into public.member_settings (user_id, settings)
  values (v_me, jsonb_build_object('boostExpiresAt', to_char(v_boost_until at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')))
  on conflict (user_id) do update
    set settings = jsonb_set(
      coalesce(public.member_settings.settings, '{}'::jsonb),
      '{boostExpiresAt}',
      to_jsonb(to_char(v_boost_until at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')),
      true
    );

  return jsonb_build_object(
    'ok', true,
    'already_active', false,
    'boost_expires_at', v_boost_until,
    'credits_remaining', v_wallet.credits
  );
end;
$$;

revoke all on function public.activate_profile_boost() from public;
grant execute on function public.activate_profile_boost() to authenticated;

create or replace function public.set_free_tonight_status(p_active boolean, p_vibe text default null)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_me uuid := auth.uid();
  v_until timestamptz := case when coalesce(p_active, false) then now() + interval '4 hours' else null end;
  v_vibe text := nullif(left(trim(coalesce(p_vibe, '')), 60), '');
  v_until_str text := case when v_until is not null then to_char(v_until at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') else '' end;
begin
  if v_me is null then
    raise exception 'Authentication required';
  end if;

  insert into public.member_settings (user_id, settings)
  values (
    v_me,
    jsonb_build_object(
      'freeTonightUntil', v_until_str,
      'freeTonightVibe', coalesce(v_vibe, '')
    )
  )
  on conflict (user_id) do update
    set settings = coalesce(public.member_settings.settings, '{}'::jsonb)
      || jsonb_build_object(
        'freeTonightUntil', v_until_str,
        'freeTonightVibe', coalesce(v_vibe, '')
      );

  return jsonb_build_object(
    'ok', true,
    'active', coalesce(p_active, false),
    'free_tonight_until', v_until,
    'free_tonight_vibe', coalesce(v_vibe, '')
  );
end;
$$;

revoke all on function public.set_free_tonight_status(boolean, text) from public;
grant execute on function public.set_free_tonight_status(boolean, text) to authenticated;

-- =============================================================================
-- 7. SWIPE DECISION WITH ANTI-SPAM BURST CHECK & MODERATION GUARD
-- =============================================================================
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
  v_wallet_balance integer := 0;
  v_already_priority boolean := false;
  v_credit_spent boolean := false;
  v_eat_day_start timestamptz := pg_catalog.date_trunc('day', now() at time zone 'Africa/Nairobi') at time zone 'Africa/Nairobi';
  v_regular_likes_today integer := 0;
  v_burst_count integer := 0;
begin
  if v_me is null then raise exception 'Authentication required'; end if;
  if p_target_id is null or p_target_id = v_me then raise exception 'Invalid target member'; end if;
  if v_action not in ('like', 'pass', 'rewind') then raise exception 'Unsupported swipe action'; end if;

  -- Light anti-bot burst protection (allows fast human swiping up to 60 actions / 30s)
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
$$;

-- =============================================================================
-- 8. UPDATED CONVERSATION BUNDLE (READ RECEIPTS, REPLY_TO_ID, DATE INVITES, VOICE PROMPT)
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
    ), '[]'::jsonb)
  )
) end;
$$;

-- =============================================================================
-- 9. SMART RANKING, VERIFIED FILTER, FREE TONIGHT & VOICE IN GET_DISCOVERY_FEED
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
    end as reply_badge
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
    ) as smart_score,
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
        'free_tonight_vibe', c.free_tonight_vibe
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
-- 10. FILTER SUSPENDED ACCOUNTS OUT OF LIKES & MATCHES INBOX TOO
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
        'first_impression', null
      ) order by item->>'liked_at' desc)
      from jsonb_array_elements((select value from pending)) item
    ), '[]'::jsonb)
  end,
  'notifications', (select value from alerts)
) end;
$$;

create or replace function public.get_matches_inbox()
returns jsonb
language sql
stable
security definer
set search_path to ''
as $$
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
    and coalesce(p.moderation_status, 'active') <> 'suspended'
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
    and coalesce(p.moderation_status, 'active') <> 'suspended'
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
$$;

-- =============================================================================
-- 11. GROUP HANGOUTS REAL ATTENDEE BUNDLE & LEAVE POLICY
-- =============================================================================
drop policy if exists "Members can leave hangouts" on public.hangout_event_members;
create policy "Members can leave hangouts"
on public.hangout_event_members
for delete
to authenticated
using (user_id = (select auth.uid()));

create or replace function public.get_hangout_events_bundle()
returns jsonb
language sql
stable
security definer
set search_path to ''
as $$
with me as (select auth.uid() as id),
open_events as (
  select e.*
  from public.hangout_events e
  where e.status = 'open'
    and e.starts_at >= now() - interval '2 hours'
  order by e.starts_at asc
  limit 40
)
select coalesce((
  select jsonb_agg(
    jsonb_build_object(
      'id', e.id,
      'title', e.title,
      'topic', e.topic,
      'city', e.city,
      'starts_at', e.starts_at,
      'details', coalesce(e.details, ''),
      'host_user_id', e.host_user_id,
      'joined', exists(
        select 1 from public.hangout_event_members m
        where m.event_id = e.id and m.user_id = (select id from me)
      ),
      'attendee_count', (
        select count(*)::integer
        from public.hangout_event_members m
        join public.profiles p on p.id = m.user_id
        where m.event_id = e.id
          and coalesce(p.moderation_status, 'active') <> 'suspended'
      ),
      'attendees', coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'id', sub.id,
            'first_name', split_part(sub.display_name, ' ', 1),
            'avatar_url', sub.avatar_url
          )
        )
        from (
          select p.id, p.display_name, p.avatar_url
          from public.hangout_event_members m
          join public.profiles p on p.id = m.user_id
          where m.event_id = e.id
            and coalesce(p.moderation_status, 'active') <> 'suspended'
            and not exists (
              select 1 from public.user_blocks b
              where (b.blocker_id = (select id from me) and b.blocked_id = p.id)
                 or (b.blocker_id = p.id and b.blocked_id = (select id from me))
            )
          order by m.joined_at asc
          limit 5
        ) sub
      ), '[]'::jsonb)
    )
    order by e.starts_at asc
  )
  from open_events e
), '[]'::jsonb)
where (select auth.uid()) is not null;
$$;

revoke all on function public.get_hangout_events_bundle() from public;
grant execute on function public.get_hangout_events_bundle() to authenticated;
