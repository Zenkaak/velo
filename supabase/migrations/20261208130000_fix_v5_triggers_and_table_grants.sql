-- Fix VELO v5 trigger record-field bugs and restore least-privilege table grants
-- for RLS-protected member tables (date_invites, double_date_*, hangout_event_members).

-- ============================================================================
-- 1. Strongly-typed safety scoring triggers (messages vs first_impressions)
--    Fixes: ERROR 42703 record "new" has no field "recipient_id" / "match_id"
-- ============================================================================
create or replace function private.record_message_safety_signals(
  p_sender uuid,
  p_text text,
  p_context uuid,
  p_source text,
  p_prior_count integer default 0
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_text text := lower(coalesce(p_text, ''));
begin
  if p_sender is null or length(trim(v_text)) < 6 then
    return;
  end if;

  if v_text ~ '(usdt|binance|forex|bitcoin|crypto\s*invest|guaranteed\s*profit|double\s*your\s*money|trading\s*signal|wallet\s*connect)' then
    insert into private.safety_signals (user_id, signal_type, weight, context_id, summary)
    values (p_sender, 'scam_crypto_lure', 35, p_context, p_source);
  end if;

  if v_text ~ '(send\s*(me\s*)?(fare|money|ksh|kes|cash|mpesa|m-pesa|airtime)|till\s*number|paybill|cashapp|gift\s*card|urgent\s*help.*send)'
     and coalesce(p_prior_count, 0) <= 2 then
    insert into private.safety_signals (user_id, signal_type, weight, context_id, summary)
    values (p_sender, 'scam_money_request', 30, p_context, p_source);
  end if;

  if v_text ~ '(whatsapp|wa\.me|telegram|t\.me/|snapchat|text\s*me\s*on)'
     and v_text ~ '([+]?[0-9]{7,}|wa\.me|t\.me/|@[a-z0-9_]{4,})'
     and coalesce(p_prior_count, 0) = 0 then
    insert into private.safety_signals (user_id, signal_type, weight, context_id, summary)
    values (p_sender, 'scam_offplatform_lure', 18, p_context, p_source);
  end if;

  if v_text ~ '(bit\.ly/|tinyurl\.com/|rb\.gy/|cutt\.ly/|shorturl\.at/)' then
    insert into private.safety_signals (user_id, signal_type, weight, context_id, summary)
    values (p_sender, 'scam_shortlink', 22, p_context, p_source);
  end if;
end;
$$;

revoke all on function private.record_message_safety_signals(uuid, text, uuid, text, integer)
  from public, anon, authenticated;

create or replace function private.score_chat_message_safety()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_prior_count integer := 0;
begin
  if new.sender_id is null or length(trim(coalesce(new.body, ''))) < 6 then
    return new;
  end if;

  select count(*)::integer into v_prior_count
  from public.messages m
  where m.match_id = new.match_id
    and m.sender_id = new.sender_id
    and m.id <> new.id;

  perform private.record_message_safety_signals(
    new.sender_id,
    new.body,
    coalesce(new.match_id, new.id),
    'messages',
    v_prior_count
  );
  return new;
end;
$$;

create or replace function private.score_first_impression_safety()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.sender_id is null or length(trim(coalesce(new.body, ''))) < 6 then
    return new;
  end if;

  perform private.record_message_safety_signals(
    new.sender_id,
    new.body,
    coalesce(new.recipient_id, new.id),
    'first_impressions',
    0
  );
  return new;
end;
$$;

-- Keep legacy trigger helper safe via to_jsonb(new) so it can never throw 42703
create or replace function private.score_message_safety()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row jsonb := to_jsonb(new);
  v_sender uuid := nullif(v_row->>'sender_id', '')::uuid;
  v_body text := coalesce(v_row->>'body', '');
  v_match_id uuid := nullif(v_row->>'match_id', '')::uuid;
  v_recipient_id uuid := nullif(v_row->>'recipient_id', '')::uuid;
  v_row_id uuid := nullif(v_row->>'id', '')::uuid;
  v_prior_count integer := 0;
begin
  if v_sender is null or length(trim(v_body)) < 6 then
    return new;
  end if;

  if tg_table_name = 'messages' and v_match_id is not null then
    select count(*)::integer into v_prior_count
    from public.messages m
    where m.match_id = v_match_id
      and m.sender_id = v_sender
      and m.id <> v_row_id;
  end if;

  perform private.record_message_safety_signals(
    v_sender,
    v_body,
    coalesce(v_match_id, v_recipient_id, v_row_id),
    tg_table_name,
    v_prior_count
  );
  return new;
end;
$$;

drop trigger if exists trg_score_message_safety on public.messages;
create trigger trg_score_message_safety
  after insert on public.messages
  for each row
  execute function private.score_chat_message_safety();

drop trigger if exists trg_score_first_impression_safety on public.first_impressions;
create trigger trg_score_first_impression_safety
  after insert on public.first_impressions
  for each row
  execute function private.score_first_impression_safety();

-- ============================================================================
-- 2. Fix date_safety_checkins funnel trigger column (creator_id, not user_id)
-- ============================================================================
create or replace function private.track_checkin_funnel()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into private.funnel_events (user_id, event_type, target_id)
  values (new.creator_id, 'safety_checkin_created', new.id);
  return new;
end;
$$;

drop trigger if exists trg_track_checkin_funnel on public.date_safety_checkins;
create trigger trg_track_checkin_funnel
  after insert on public.date_safety_checkins
  for each row
  execute function private.track_checkin_funnel();

-- ============================================================================
-- 3. Restore minimal column-scoped grants on RLS-protected public tables
--    (Every table below enforces strict authenticated RLS policies.)
-- ============================================================================

-- Date invites: participants read & propose; status transitions remain RPC-only (respond_date_invite)
grant select on table public.date_invites to authenticated;
grant insert (match_id, sender_id, activity, place, proposed_at, note)
  on table public.date_invites to authenticated;

-- Double Date crews & group chat: crew-member RLS enforced
grant select on table public.double_date_crews to authenticated;
grant select on table public.double_date_members to authenticated;
grant select on table public.double_date_messages to authenticated;
grant insert (crew_id, sender_id, body)
  on table public.double_date_messages to authenticated;

-- Group hangouts: allow members to leave their own RSVPs (user_id = auth.uid() RLS enforced)
grant delete on table public.hangout_event_members to authenticated;
