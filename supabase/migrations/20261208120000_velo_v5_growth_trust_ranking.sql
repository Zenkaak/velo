-- VELO v5: Mutual-Intent & Reply-Rate Ranking, 1 Free Weekly Like Reveal,
-- 24h & 3-Day Weekend Micro-Passes, Proactive Anti-Catfish & Anti-Scam Layer,
-- and Server-Side Match-to-Date Funnel Analytics.

-- ============================================================================
-- 1. Micro-Pass Durations (1-day 24h Pass & 3-day Weekend Pass)
-- ============================================================================
do $$
declare
  v_con record;
begin
  for v_con in
    select conname
    from pg_constraint
    where conrelid = 'private.payment_intents'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%duration_days%'
  loop
    execute format('alter table private.payment_intents drop constraint if exists %I', v_con.conname);
  end loop;

  alter table private.payment_intents
    add constraint payment_intents_duration_days_check
    check (duration_days in (1, 3, 7, 30, 180));
end;
$$;

create or replace function public.create_velo_payment_intent(
  p_user_id uuid,
  p_reference text,
  p_tier text,
  p_amount_minor bigint,
  p_duration_days integer
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if p_user_id is null
    or p_reference !~ '^VELO_[a-f0-9]{32}$'
    or p_tier not in ('plus', 'gold', 'platinum')
    or p_amount_minor <= 0
    or p_duration_days not in (1, 3, 7, 30, 180) then
    raise exception 'Invalid VELO payment intent';
  end if;

  insert into private.payment_intents(
    user_id, provider, provider_reference, tier, amount_minor, currency, duration_days
  ) values (
    p_user_id, 'paystack', p_reference, p_tier, p_amount_minor, 'KES', p_duration_days
  );
end;
$function$;

revoke all on function public.create_velo_payment_intent(uuid, text, text, bigint, integer) from public, anon, authenticated;
grant execute on function public.create_velo_payment_intent(uuid, text, text, bigint, integer) to service_role;

create or replace function public.create_velo_daraja_payment_intent(
  p_user_id uuid,
  p_reference text,
  p_tier text,
  p_amount_minor bigint,
  p_duration_days integer,
  p_customer_phone text
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if p_user_id is null
    or p_reference !~ '^VELO_MPESA_[a-f0-9]{32}$'
    or p_tier not in ('plus', 'gold', 'platinum')
    or p_amount_minor <= 0
    or p_duration_days not in (1, 3, 7, 30, 180)
    or p_customer_phone !~ '^254[17][0-9]{8}$' then
    raise exception 'Invalid VELO Daraja payment intent';
  end if;

  insert into private.payment_intents(
    user_id, provider, provider_reference, tier, amount_minor, currency,
    duration_days, customer_phone
  ) values (
    p_user_id, 'mpesa_daraja', p_reference, p_tier, p_amount_minor,
    'KES', p_duration_days, p_customer_phone
  );
end;
$function$;

revoke all on function public.create_velo_daraja_payment_intent(uuid, text, text, bigint, integer, text) from public, anon, authenticated;
grant execute on function public.create_velo_daraja_payment_intent(uuid, text, text, bigint, integer, text) to service_role;

-- ============================================================================
-- 2. Proactive Anti-Catfish (Photo SHA-256 Fingerprints) & Anti-Scam Signals
-- ============================================================================
create table if not exists private.photo_fingerprints (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  sha256_hash text not null check (sha256_hash ~ '^[a-f0-9]{64}$'),
  photo_url text,
  created_at timestamptz not null default now(),
  unique (user_id, sha256_hash)
);

create index if not exists photo_fingerprints_hash_idx
  on private.photo_fingerprints (sha256_hash);

create table if not exists private.safety_signals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  signal_type text not null check (
    signal_type in (
      'duplicate_photo',
      'scam_crypto_lure',
      'scam_money_request',
      'scam_offplatform_lure',
      'scam_shortlink'
    )
  ),
  weight integer not null check (weight between 1 and 100),
  context_id uuid,
  summary text,
  created_at timestamptz not null default now()
);

create index if not exists safety_signals_user_recent_idx
  on private.safety_signals (user_id, created_at desc);

revoke all on table private.photo_fingerprints from public, anon, authenticated;
revoke all on table private.safety_signals from public, anon, authenticated;

create or replace function public.register_profile_photo_hash(
  p_sha256 text,
  p_photo_url text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_hash text := lower(trim(coalesce(p_sha256, '')));
  v_url text := nullif(left(trim(coalesce(p_photo_url, '')), 500), '');
  v_other_count integer := 0;
begin
  if v_me is null then
    raise exception 'Authentication required';
  end if;

  if v_hash !~ '^[a-f0-9]{64}$' then
    raise exception 'Invalid photo fingerprint';
  end if;

  insert into private.photo_fingerprints (user_id, sha256_hash, photo_url)
  values (v_me, v_hash, v_url)
  on conflict (user_id, sha256_hash) do update
    set photo_url = coalesce(excluded.photo_url, private.photo_fingerprints.photo_url);

  select count(distinct pf.user_id)::integer
  into v_other_count
  from private.photo_fingerprints pf
  join public.profiles p on p.id = pf.user_id
  where pf.sha256_hash = v_hash
    and pf.user_id <> v_me
    and coalesce(p.moderation_status, 'active') <> 'suspended';

  if v_other_count > 0 then
    if not exists (
      select 1
      from private.safety_signals ss
      where ss.user_id = v_me
        and ss.signal_type = 'duplicate_photo'
        and ss.summary = 'sha256:' || left(v_hash, 16)
    ) then
      insert into private.safety_signals (user_id, signal_type, weight, summary)
      values (v_me, 'duplicate_photo', 35, 'sha256:' || left(v_hash, 16));
    end if;
  end if;

  return jsonb_build_object(
    'ok', true,
    'duplicate_flagged', v_other_count > 0
  );
end;
$$;

revoke all on function public.register_profile_photo_hash(text, text) from public, anon;
grant execute on function public.register_profile_photo_hash(text, text) to authenticated;

create or replace function private.score_message_safety()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_text text := lower(coalesce(new.body, ''));
  v_sender uuid := new.sender_id;
  v_context uuid := coalesce(
    case when tg_table_name = 'messages' then new.match_id else new.recipient_id end,
    new.id
  );
  v_prior_count integer := 0;
begin
  if v_sender is null or length(trim(v_text)) < 6 then
    return new;
  end if;

  if tg_table_name = 'messages' then
    select count(*)::integer into v_prior_count
    from public.messages m
    where m.match_id = new.match_id
      and m.sender_id = v_sender
      and m.id <> new.id;
  end if;

  if v_text ~ '(usdt|binance|forex|bitcoin|crypto\s*invest|guaranteed\s*profit|double\s*your\s*money|trading\s*signal|wallet\s*connect)' then
    insert into private.safety_signals (user_id, signal_type, weight, context_id, summary)
    values (v_sender, 'scam_crypto_lure', 35, v_context, tg_table_name);
  end if;

  if v_text ~ '(send\s*(me\s*)?(fare|money|ksh|kes|cash|mpesa|m-pesa|airtime)|till\s*number|paybill|cashapp|gift\s*card|urgent\s*help.*send)'
     and v_prior_count <= 2 then
    insert into private.safety_signals (user_id, signal_type, weight, context_id, summary)
    values (v_sender, 'scam_money_request', 30, v_context, tg_table_name);
  end if;

  if v_text ~ '(whatsapp|wa\.me|telegram|t\.me/|snapchat|text\s*me\s*on)'
     and v_text ~ '([+]?[0-9]{7,}|wa\.me|t\.me/|@[a-z0-9_]{4,})'
     and v_prior_count = 0 then
    insert into private.safety_signals (user_id, signal_type, weight, context_id, summary)
    values (v_sender, 'scam_offplatform_lure', 18, v_context, tg_table_name);
  end if;

  if v_text ~ '(bit\.ly/|tinyurl\.com/|rb\.gy/|cutt\.ly/|shorturl\.at/)' then
    insert into private.safety_signals (user_id, signal_type, weight, context_id, summary)
    values (v_sender, 'scam_shortlink', 22, v_context, tg_table_name);
  end if;

  return new;
end;
$$;

drop trigger if exists trg_score_message_safety on public.messages;
create trigger trg_score_message_safety
  after insert on public.messages
  for each row
  execute function private.score_message_safety();

drop trigger if exists trg_score_first_impression_safety on public.first_impressions;
create trigger trg_score_first_impression_safety
  after insert on public.first_impressions
  for each row
  execute function private.score_message_safety();

-- ============================================================================
-- 3. Server-Side North-Star Match-to-Date Funnel Analytics
-- ============================================================================
create table if not exists private.funnel_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  event_type text not null,
  target_id uuid,
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists funnel_events_type_created_idx
  on private.funnel_events (event_type, created_at desc);

create index if not exists funnel_events_user_type_idx
  on private.funnel_events (user_id, event_type, created_at desc);

revoke all on table private.funnel_events from public, anon, authenticated;

create or replace function private.track_match_funnel()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into private.funnel_events (user_id, event_type, target_id)
  values (new.user_one, 'match_created', new.id);
  return new;
end;
$$;

drop trigger if exists trg_track_match_funnel on public.matches;
create trigger trg_track_match_funnel
  after insert on public.matches
  for each row
  execute function private.track_match_funnel();

create or replace function private.track_message_funnel()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_total integer;
  v_senders integer;
begin
  select count(*)::integer, count(distinct m.sender_id)::integer
  into v_total, v_senders
  from public.messages m
  where m.match_id = new.match_id;

  if v_total = 1 then
    insert into private.funnel_events (user_id, event_type, target_id)
    values (new.sender_id, 'first_message', new.match_id);
  elsif v_total = 5 and v_senders >= 2 then
    if not exists (
      select 1 from private.funnel_events fe
      where fe.event_type = 'five_msg_convo' and fe.target_id = new.match_id
    ) then
      insert into private.funnel_events (user_id, event_type, target_id)
      values (new.sender_id, 'five_msg_convo', new.match_id);
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_track_message_funnel on public.messages;
create trigger trg_track_message_funnel
  after insert on public.messages
  for each row
  execute function private.track_message_funnel();

create or replace function private.track_date_invite_funnel()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into private.funnel_events (user_id, event_type, target_id, meta)
    values (
      new.sender_id,
      'date_invite_sent',
      new.match_id,
      jsonb_build_object('activity', left(coalesce(new.activity, ''), 40))
    );
  elsif tg_op = 'UPDATE' and new.status = 'accepted' and coalesce(old.status, '') <> 'accepted' then
    insert into private.funnel_events (user_id, event_type, target_id, meta)
    values (
      new.sender_id,
      'date_invite_accepted',
      new.match_id,
      jsonb_build_object('activity', left(coalesce(new.activity, ''), 40))
    );
  end if;
  return new;
end;
$$;

drop trigger if exists trg_track_date_invite_funnel on public.date_invites;
create trigger trg_track_date_invite_funnel
  after insert or update of status on public.date_invites
  for each row
  execute function private.track_date_invite_funnel();

create or replace function private.track_checkin_funnel()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into private.funnel_events (user_id, event_type, target_id)
  values (new.user_id, 'safety_checkin_created', new.id);
  return new;
end;
$$;

drop trigger if exists trg_track_checkin_funnel on public.date_safety_checkins;
create trigger trg_track_checkin_funnel
  after insert on public.date_safety_checkins
  for each row
  execute function private.track_checkin_funnel();

create or replace function public.log_funnel_event(
  p_event_type text,
  p_target_id uuid default null,
  p_meta jsonb default '{}'::jsonb
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_evt text := lower(trim(coalesce(p_event_type, '')));
  v_safe_meta jsonb := case
    when p_meta is not null and jsonb_typeof(p_meta) = 'object' and length(p_meta::text) <= 512
    then p_meta
    else '{}'::jsonb
  end;
begin
  if v_me is null then
    return false;
  end if;

  if v_evt not in (
    'speed_date_joined',
    'speed_date_reminder_toggled',
    'micro_date_chip_used',
    'prompt_reaction_sent',
    'vouch_link_shared',
    'checkin_link_shared',
    'range_banner_adjusted',
    'micro_pass_selected'
  ) then
    return false;
  end if;

  insert into private.funnel_events (user_id, event_type, target_id, meta)
  values (v_me, v_evt, p_target_id, v_safe_meta);
  return true;
end;
$$;

revoke all on function public.log_funnel_event(text, uuid, jsonb) from public, anon;
grant execute on function public.log_funnel_event(text, uuid, jsonb) to authenticated;

create or replace function public.get_funnel_health_summary(p_days integer default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_role text := coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '');
  v_days integer := least(greatest(coalesce(p_days, 30), 1), 365);
  v_since timestamptz := now() - make_interval(days => v_days);
begin
  if auth.uid() is null or v_role <> 'admin' then
    raise exception 'Admin permission required';
  end if;

  return jsonb_build_object(
    'window_days', v_days,
    'likes', (select count(*)::integer from public.likes where created_at >= v_since),
    'matches', (select count(*)::integer from public.matches where created_at >= v_since),
    'first_messages', (
      select count(*)::integer from (
        select match_id, min(created_at) as first_at
        from public.messages
        group by match_id
        having min(created_at) >= v_since
      ) fm
    ),
    'five_msg_convos', (
      select count(*)::integer from (
        select match_id
        from public.messages
        where created_at >= v_since
        group by match_id
        having count(*) >= 5 and count(distinct sender_id) >= 2
      ) convo
    ),
    'date_invites_sent', (select count(*)::integer from public.date_invites where created_at >= v_since),
    'date_invites_accepted', (select count(*)::integer from public.date_invites where status = 'accepted' and created_at >= v_since),
    'safety_checkins_created', (select count(*)::integer from public.date_safety_checkins where created_at >= v_since),
    'weekly_reveals_claimed', (select count(*)::integer from private.funnel_events where event_type = 'weekly_reveal_claimed' and created_at >= v_since),
    'speed_dates_joined', (select count(*)::integer from private.funnel_events where event_type = 'speed_date_joined' and created_at >= v_since),
    'micro_date_chips_used', (select count(*)::integer from private.funnel_events where event_type = 'micro_date_chip_used' and created_at >= v_since),
    'prompt_reactions_sent', (select count(*)::integer from private.funnel_events where event_type = 'prompt_reaction_sent' and created_at >= v_since),
    'safety_signals_total', (select count(*)::integer from private.safety_signals where created_at >= v_since),
    'duplicate_photo_flags', (select count(*)::integer from private.safety_signals where signal_type = 'duplicate_photo' and created_at >= v_since),
    'throttled_accounts', (
      select count(*)::integer from (
        select user_id from private.safety_signals
        where created_at >= now() - interval '30 days'
        group by user_id
        having sum(weight) >= 60
      ) t
    )
  );
end;
$$;

revoke all on function public.get_funnel_health_summary(integer) from public, anon;
grant execute on function public.get_funnel_health_summary(integer) to authenticated;

-- ============================================================================
-- 4. Free Weekly "Who Liked You" Reveal (1 admirer unblurred every 7 days)
-- ============================================================================
create table if not exists public.weekly_like_reveals (
  id uuid primary key default gen_random_uuid(),
  viewer_id uuid not null references public.profiles(id) on delete cascade,
  revealed_user_id uuid not null references public.profiles(id) on delete cascade,
  revealed_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '7 days')
);

create index if not exists weekly_like_reveals_viewer_idx
  on public.weekly_like_reveals (viewer_id, revealed_at desc);

alter table public.weekly_like_reveals enable row level security;

drop policy if exists "weekly_like_reveals_select_own" on public.weekly_like_reveals;
create policy "weekly_like_reveals_select_own"
  on public.weekly_like_reveals for select
  to authenticated
  using (viewer_id = (select auth.uid()));

grant select on table public.weekly_like_reveals to authenticated;

create or replace function public.claim_weekly_like_reveal()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_verified_only boolean := false;
  v_existing public.weekly_like_reveals%rowtype;
  v_pick uuid;
  v_created public.weekly_like_reveals%rowtype;
begin
  if v_me is null then
    raise exception 'Authentication required';
  end if;

  -- Serialize per-user claims to prevent concurrent double-reveals
  perform pg_advisory_xact_lock(hashtext('velo_weekly_reveal:' || v_me::text));

  select * into v_existing
  from public.weekly_like_reveals r
  where r.viewer_id = v_me
    and r.revealed_at >= now() - interval '7 days'
  order by r.revealed_at desc
  limit 1;

  if found then
    return jsonb_build_object(
      'ok', true,
      'already_claimed', true,
      'revealed_user_id', v_existing.revealed_user_id,
      'revealed_at', v_existing.revealed_at,
      'expires_at', v_existing.expires_at,
      'next_available_at', v_existing.revealed_at + interval '7 days'
    );
  end if;

  select coalesce(ms.settings->>'photoVerifiedChat', 'false') = 'true'
  into v_verified_only
  from public.member_settings ms
  where ms.user_id = v_me;

  select l.from_user into v_pick
  from public.likes l
  join public.profiles p on p.id = l.from_user
  where l.to_user = v_me
    and p.is_complete is true
    and p.birth_date is not null
    and coalesce(p.moderation_status, 'active') <> 'suspended'
    and (not coalesce(v_verified_only, false) or coalesce(p.is_verified, false) is true)
    and not exists (select 1 from public.likes sent where sent.from_user = v_me and sent.to_user = l.from_user)
    and not exists (select 1 from public.user_passes pass where pass.user_id = v_me and pass.passed_user_id = l.from_user)
    and not exists (
      select 1 from public.user_blocks b
      where (b.blocker_id = v_me and b.blocked_id = l.from_user)
         or (b.blocker_id = l.from_user and b.blocked_id = v_me)
    )
    and not exists (
      select 1 from public.weekly_like_reveals prev
      where prev.viewer_id = v_me and prev.revealed_user_id = l.from_user
    )
  order by
    coalesce(l.is_priority, false) desc,
    coalesce(p.is_verified, false) desc,
    p.last_active_at desc nulls last,
    l.created_at desc
  limit 1;

  if v_pick is null then
    -- Fallback allowing a previously revealed admirer if still pending
    select l.from_user into v_pick
    from public.likes l
    join public.profiles p on p.id = l.from_user
    where l.to_user = v_me
      and p.is_complete is true
      and p.birth_date is not null
      and coalesce(p.moderation_status, 'active') <> 'suspended'
      and (not coalesce(v_verified_only, false) or coalesce(p.is_verified, false) is true)
      and not exists (select 1 from public.likes sent where sent.from_user = v_me and sent.to_user = l.from_user)
      and not exists (select 1 from public.user_passes pass where pass.user_id = v_me and pass.passed_user_id = l.from_user)
      and not exists (
        select 1 from public.user_blocks b
        where (b.blocker_id = v_me and b.blocked_id = l.from_user)
           or (b.blocker_id = l.from_user and b.blocked_id = v_me)
      )
    order by coalesce(l.is_priority, false) desc, l.created_at desc
    limit 1;
  end if;

  if v_pick is null then
    raise exception 'No pending likes available to reveal right now.';
  end if;

  insert into public.weekly_like_reveals (viewer_id, revealed_user_id, revealed_at, expires_at)
  values (v_me, v_pick, now(), now() + interval '7 days')
  returning * into v_created;

  insert into private.funnel_events (user_id, event_type, target_id)
  values (v_me, 'weekly_reveal_claimed', v_pick);

  return jsonb_build_object(
    'ok', true,
    'already_claimed', false,
    'revealed_user_id', v_created.revealed_user_id,
    'revealed_at', v_created.revealed_at,
    'expires_at', v_created.expires_at,
    'next_available_at', v_created.revealed_at + interval '7 days'
  );
end;
$$;

revoke all on function public.claim_weekly_like_reveal() from public, anon;
grant execute on function public.claim_weekly_like_reveal() to authenticated;

-- Update get_likes_alerts_feed to unblur the single active weekly reveal for free users
create or replace function public.get_likes_alerts_feed()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
with me as (
  select
    p.id,
    p.gender,
    p.interested_in,
    p.is_complete,
    p.latitude,
    p.longitude,
    coalesce(ms.settings->>'photoVerifiedChat', 'false') = 'true' as verified_only_inbox
  from public.profiles p
  left join public.member_settings ms on ms.user_id = p.id
  where p.id = (select auth.uid())
),
latest_reveal as (
  select r.revealed_user_id, r.revealed_at, r.expires_at
  from public.weekly_like_reveals r
  where r.viewer_id = (select id from me)
    and r.revealed_at >= now() - interval '7 days'
  order by r.revealed_at desc
  limit 1
),
pending as (
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', p.id,
    'display_name', p.display_name,
    'age', extract(year from age(current_date::timestamp, p.birth_date::timestamp))::integer,
    'liked_at', l.created_at,
    'is_priority', coalesce(l.is_priority, false),
    'is_weekly_reveal', (p.id = (select revealed_user_id from latest_reveal)),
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
    'reliability_badge', case
      when coalesce((
        select count(*) filter (where df.did_meet is true and df.created_at >= now() - interval '90 days')
        from public.date_feedback df where df.reviewed_user_id = p.id
      ), 0) >= 1
      and coalesce((
        select count(*) filter (where df.no_show is true and df.created_at >= now() - interval '90 days')
        from public.date_feedback df where df.reviewed_user_id = p.id
      ), 0) = 0
      then 'Showed up on dates'
      else null
    end,
    'approved_vouches', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', pv.id,
          'friend_name', pv.friend_name,
          'relationship', pv.relationship,
          'quote', pv.quote
        )
        order by pv.submitted_at desc nulls last, pv.created_at desc
      )
      from (
        select id, friend_name, relationship, quote, submitted_at, created_at
        from public.profile_vouches pv
        where pv.owner_id = p.id
          and pv.status = 'approved'
          and nullif(trim(coalesce(pv.quote, '')), '') is not null
        order by pv.submitted_at desc nulls last, pv.created_at desc
        limit 3
      ) pv
    ), '[]'::jsonb),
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
  ) order by (p.id = (select revealed_user_id from latest_reveal)) desc nulls last, coalesce(l.is_priority, false) desc, l.created_at desc), '[]'::jsonb) as value
  from public.likes l
  cross join me m
  join public.profiles p on p.id = l.from_user
  left join public.member_settings ms on ms.user_id = p.id
  where l.to_user = m.id
    and p.is_complete is true
    and p.birth_date is not null
    and coalesce(p.moderation_status, 'active') <> 'suspended'
    and (not m.verified_only_inbox or coalesce(p.is_verified, false) is true)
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
    'actor_id', case
      when not public.has_gold_access()
        and lower(n.notification_type) like '%like%'
        and n.actor_id is distinct from (select revealed_user_id from latest_reveal)
      then null
      else n.actor_id
    end,
    'match_id', n.match_id,
    'notification_type', n.notification_type,
    'created_at', n.created_at,
    'read_at', n.read_at,
    'actor', case
      when p.id is null or (
        not public.has_gold_access()
        and lower(n.notification_type) like '%like%'
        and n.actor_id is distinct from (select revealed_user_id from latest_reveal)
      )
      then null
      else jsonb_build_object('id', p.id, 'display_name', p.display_name, 'avatar_url', p.avatar_url)
    end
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
  'weekly_reveal', jsonb_build_object(
    'available', not exists (select 1 from latest_reveal),
    'revealed_user_id', (select revealed_user_id from latest_reveal),
    'revealed_at', (select revealed_at from latest_reveal),
    'expires_at', (select expires_at from latest_reveal),
    'next_available_at', (select revealed_at + interval '7 days' from latest_reveal)
  ),
  'pending_likes', case
    when public.has_gold_access() then (select value from pending)
    else coalesce((
      select jsonb_agg(
        case
          when coalesce((item->>'is_weekly_reveal')::boolean, false) then item
          else jsonb_build_object(
            'id', gen_random_uuid(),
            'display_name', 'Someone',
            'age', null,
            'liked_at', item->>'liked_at',
            'is_priority', false,
            'is_weekly_reveal', false,
            'gender', null,
            'interested_in', '[]'::jsonb,
            'city', '',
            'bio', null,
            'avatar_url', null,
            'is_verified', false,
            'distance_km', null,
            'last_active_at', null,
            'extra_photos', '[]'::jsonb,
            'interests', '[]'::jsonb,
            'profile_extras', '{}'::jsonb,
            'reliability_badge', null,
            'approved_vouches', '[]'::jsonb,
            'first_impression', null,
            'first_impression_context', null
          )
        end
        order by coalesce((item->>'is_weekly_reveal')::boolean, false) desc, item->>'liked_at' desc
      )
      from jsonb_array_elements((select value from pending)) item
    ), '[]'::jsonb)
  end,
  'notifications', (select value from alerts)
) end;
$$;

revoke all on function public.get_likes_alerts_feed() from public, anon;
grant execute on function public.get_likes_alerts_feed() to authenticated;

-- ============================================================================
-- 5. Upgraded get_discovery_feed: Worldwide Support + Conversation-First Ranker
-- ============================================================================
create or replace function public.get_discovery_feed(
  p_limit integer default 60,
  p_offset integer default 0,
  p_feed_tag text default null,
  p_explore_id text default null
)
returns jsonb
language sql
stable
security definer
set search_path = ''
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
    nullif(trim(coalesce(ms.settings->>'freeTonightVibe', '')), '') as free_tonight_vibe,
    nullif(trim(coalesce(ms.settings->>'freeTonightWindow', '')), '') as free_tonight_window,
    (
      select count(*)::integer
      from public.matches m
      where p.id in (m.user_one, m.user_two)
        and not exists (
          select 1 from public.user_blocks b
          where (b.blocker_id = m.user_one and b.blocked_id = m.user_two)
             or (b.blocker_id = m.user_two and b.blocked_id = m.user_one)
        )
        and (
          exists (select 1 from public.messages msg where msg.match_id = m.id and msg.created_at >= now() - interval '7 days')
          or (not exists (select 1 from public.messages msg where msg.match_id = m.id) and m.created_at >= now() - interval '7 days')
        )
    ) as active_chats_count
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
    -- Preserve Worldwide / unlimited distance when maxDistance <= 0
    case
      when coalesce(vr.preferences->>'maxDistance', '') ~ '^-?[0-9]+([.][0-9]+)?$' then
        case
          when (vr.preferences->>'maxDistance')::double precision <= 0 then null::double precision
          else greatest(1.0, least(20050.0, (vr.preferences->>'maxDistance')::double precision))
            * case when lower(coalesce(vr.settings->>'distanceUnit', 'mi')) = 'km' then 1.0 else 1.60934 end
        end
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
      then greatest(18, least(99, (vr.preferences->>'ageMax')::integer))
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
    nullif(trim(coalesce(ms.settings->>'freeTonightWindow', '')), '') as free_tonight_window,
    exists(
      select 1 from public.likes inc
      where inc.from_user = p.id and inc.to_user = v.id
    ) as liked_viewer,
    -- Real 30-day two-way reply rate (0..100, null if <2 incoming threads)
    (
      select case
        when count(*) >= 2
        then round((count(*) filter (where replied)::numeric / count(*)::numeric) * 100)::integer
        else null
      end
      from (
        select
          mt.id,
          exists (
            select 1 from public.messages my_msg
            where my_msg.match_id = mt.id and my_msg.sender_id = p.id
          ) as replied
        from public.matches mt
        where p.id in (mt.user_one, mt.user_two)
          and mt.created_at >= now() - interval '30 days'
          and exists (
            select 1 from public.messages other_msg
            where other_msg.match_id = mt.id and other_msg.sender_id <> p.id
          )
      ) threads
    ) as reply_rate_pct,
    -- Quiet spam/serial-right-swiper penalty signals
    (
      select case
        when (l_cnt + p_cnt) >= 30 and (l_cnt::double precision / nullif(l_cnt + p_cnt, 0)) > 0.85
        then -16
        else 0
      end
      from (
        select
          (select count(*) from public.likes sl where sl.from_user = p.id and sl.created_at >= now() - interval '7 days') as l_cnt,
          (select count(*) from public.user_passes sp where sp.user_id = p.id and sp.created_at >= now() - interval '7 days') as p_cnt
      ) swipe_stats
    ) as selectivity_delta,
    coalesce((
      select sum(ss.weight)::integer
      from private.safety_signals ss
      where ss.user_id = p.id
        and ss.created_at >= now() - interval '30 days'
    ), 0) as risk_score_30d,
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
    case
      when coalesce((
        select count(*) filter (where df.did_meet is true and df.created_at >= now() - interval '90 days')
        from public.date_feedback df where df.reviewed_user_id = p.id
      ), 0) >= 1
      and coalesce((
        select count(*) filter (where df.no_show is true and df.created_at >= now() - interval '90 days')
        from public.date_feedback df where df.reviewed_user_id = p.id
      ), 0) = 0
      then 'Showed up on dates'
      else null
    end as reliability_badge,
    coalesce((
      select count(*)::integer
      from public.profile_vouches pv
      where pv.owner_id = p.id
        and pv.status = 'approved'
        and nullif(trim(coalesce(pv.quote, '')), '') is not null
    ), 0) as vouch_count,
    coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', pv.id,
          'friend_name', pv.friend_name,
          'relationship', pv.relationship,
          'quote', pv.quote
        )
        order by pv.submitted_at desc nulls last, pv.created_at desc
      )
      from (
        select id, friend_name, relationship, quote, submitted_at, created_at
        from public.profile_vouches pv
        where pv.owner_id = p.id
          and pv.status = 'approved'
          and nullif(trim(coalesce(pv.quote, '')), '') is not null
        order by pv.submitted_at desc nulls last, pv.created_at desc
        limit 3
      ) pv
    ), '[]'::jsonb) as approved_vouches,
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
    and coalesce(p.last_active_at, p.created_at) >= now() - interval '14 days'
    and coalesce(ms.settings->>'enableDiscovery', 'true') <> 'false'
    and (
      coalesce(ms.settings->>'photoVerifiedChat', 'false') <> 'true'
      or v.is_verified is true
      or exists (
        select 1 from public.likes l
        where l.from_user = p.id and l.to_user = v.id
      )
    )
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
    and not exists (
      select 1 from public.matches mt
      where (mt.user_one = v.id and mt.user_two = p.id)
         or (mt.user_one = p.id and mt.user_two = v.id)
    )
),
pref_filtered as (
  select
    c.*,
    case
      when v.max_distance_km is null or c.distance_km is null then 0
      when c.distance_km <= v.max_distance_km then 0
      else 1
    end as out_of_distance_rank,
    case
      when c.age between v.pref_age_min and greatest(v.pref_age_min, v.pref_age_max) then 0
      else 1
    end as out_of_age_rank,
    (
      -- Trust & authenticity
      (case when c.is_verified then 26 else 0 end)
      + (case when c.vouch_count > 0 then 14 + least(2, c.vouch_count - 1) * 4 else 0 end)
      -- Sharp recency decay (active nearby people surface first)
      + (case
          when c.last_active_at >= now() - interval '2 hours' then 28
          when c.last_active_at >= now() - interval '24 hours' then 18
          when c.last_active_at >= now() - interval '72 hours' then 8
          else -6
        end)
      -- Distance decay bonus
      + (case
          when c.distance_km is null then 0
          when c.distance_km <= 10 then 22
          when c.distance_km <= 25 then 14
          when c.distance_km <= 60 then 6
          else 0
        end)
      -- Real conversation likelihood (two-way reply rate)
      + (case
          when c.reply_rate_pct is null then 4
          when c.reply_rate_pct >= 75 then 20
          when c.reply_rate_pct >= 50 then 12
          when c.reply_rate_pct < 20 then -12
          else 2
        end)
      + (case when c.reply_badge = 'Replies fast' then 10 else 0 end)
      -- New-member freshness boost
      + (case
          when c.created_at >= now() - interval '72 hours' then 18
          when c.created_at >= now() - interval '7 days' then 9
          else 0
        end)
      -- Mutual interest & IRL intent
      + (case when c.liked_viewer then 22 else 0 end)
      + (case when c.free_tonight_until is not null then 22 else 0 end)
      + (case when nullif(trim(coalesce(c.profile_extras->>'voiceAudioUrl', '')), '') is not null then 10 else 0 end)
      + least(16, c.photo_count * 4)
      + (case when length(trim(coalesce(c.bio, ''))) >= 35 then 8 else 0 end)
      + (coalesce(array_length(c.shared_interests, 1), 0) * 14)
      + (case when v.my_goal is not null and lower(coalesce(c.profile_extras->>'relationshipGoal', '')) = lower(v.my_goal) then 22 else 0 end)
      + (case when v.my_family_plans is not null and lower(coalesce(c.profile_extras->>'familyPlans', '')) = lower(v.my_family_plans) then 10 else 0 end)
      + c.reliability_delta
      + c.selectivity_delta
      -- Quiet anti-spam / anti-catfish soft throttle
      + (case
          when c.risk_score_30d >= 60 then -120
          when c.risk_score_30d >= 35 then -45
          else 0
        end)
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
          case when c.vouch_count > 0
            then 'Vouched by ' || c.vouch_count::text || case when c.vouch_count = 1 then ' friend' else ' friends' end
            else null end,
          case when c.reliability_badge is not null
            then c.reliability_badge
            else null end,
          case when c.free_tonight_until is not null
            then (
              case coalesce(c.free_tonight_window, 'tonight')
                when 'week' then 'Free this week'
                when 'weekend' then 'Free this weekend'
                else 'Free tonight'
              end
              || case when c.free_tonight_vibe is not null then ' · ' || c.free_tonight_vibe else '' end
            )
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
    (v.max_distance_km is null or not v.strict_distance or c.distance_km is null or c.distance_km <= v.max_distance_km)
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
    count(*) filter (where out_of_distance_rank = 1 or out_of_age_rank = 1)::integer as expanded_count,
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
    and pf.risk_score_30d < 60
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
    case when c.risk_score_30d >= 60 then 1 else 0 end asc,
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
      'free_tonight_vibe', free_tonight_vibe,
      'free_tonight_window', free_tonight_window,
      'active_chats_count', active_chats_count
    )
    from viewer
  ),
  'has_gold', coalesce((select has_gold_access from viewer), false),
  'max_distance_km', (select max_distance_km from viewer),
  'expanded_range_count', coalesce((select expanded_count from explore_summary), 0),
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
        'out_of_distance', (c.out_of_distance_rank = 1),
        'out_of_age', (c.out_of_age_rank = 1),
        'boosted', c.boosted,
        'reply_badge', c.reply_badge,
        'reply_rate_pct', c.reply_rate_pct,
        'reliability_badge', c.reliability_badge,
        'vouch_count', c.vouch_count,
        'approved_vouches', c.approved_vouches,
        'free_tonight_until', c.free_tonight_until,
        'free_tonight_vibe', c.free_tonight_vibe,
        'free_tonight_window', c.free_tonight_window,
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
        'out_of_distance', (c.out_of_distance_rank = 1),
        'out_of_age', (c.out_of_age_rank = 1),
        'boosted', c.boosted,
        'reply_badge', c.reply_badge,
        'reply_rate_pct', c.reply_rate_pct,
        'reliability_badge', c.reliability_badge,
        'vouch_count', c.vouch_count,
        'approved_vouches', c.approved_vouches,
        'free_tonight_until', c.free_tonight_until,
        'free_tonight_vibe', c.free_tonight_vibe,
        'free_tonight_window', c.free_tonight_window,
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

revoke all on function public.get_discovery_feed(integer, integer, text, text) from public, anon;
grant execute on function public.get_discovery_feed(integer, integer, text, text) to authenticated;

notify pgrst, 'reload schema';
