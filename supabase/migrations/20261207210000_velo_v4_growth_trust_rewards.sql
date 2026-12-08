-- VELO V4: Friend Wingman Vouches, Earnable Community Rewards,
-- Live 3-Minute Audio Speed Date Lounge, 14-Day Ghost Profile Pruning,
-- and Public Reliability + Vouch Enrichment across Feeds & Threads.

-- =============================================================================
-- 1. FRIEND "WINGMAN VOUCH" QUOTES
-- =============================================================================
create table if not exists public.profile_vouches (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  token text not null unique,
  friend_name text,
  relationship text,
  quote text,
  status text not null default 'pending'
    check (status in ('pending', 'submitted', 'approved', 'hidden')),
  created_at timestamptz not null default now(),
  submitted_at timestamptz
);

create index if not exists idx_profile_vouches_owner_status
  on public.profile_vouches (owner_id, status, created_at desc);

alter table public.profile_vouches enable row level security;

drop policy if exists "Owners read own profile vouches" on public.profile_vouches;
create policy "Owners read own profile vouches"
on public.profile_vouches
for select
to authenticated
using (owner_id = (select auth.uid()));

grant select on public.profile_vouches to authenticated;
revoke insert, update, delete on public.profile_vouches from anon, authenticated;

create or replace function public.create_vouch_invite(p_force_new boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_existing public.profile_vouches%rowtype;
  v_total_count integer := 0;
  v_token text;
begin
  if v_me is null then
    raise exception 'Authentication required';
  end if;

  select count(*)::integer into v_total_count
  from public.profile_vouches pv
  where pv.owner_id = v_me;

  if not coalesce(p_force_new, false) then
    select * into v_existing
    from public.profile_vouches pv
    where pv.owner_id = v_me
      and pv.status = 'pending'
      and pv.created_at >= now() - interval '7 days'
    order by pv.created_at desc
    limit 1;

    if v_existing.id is not null then
      return jsonb_build_object(
        'id', v_existing.id,
        'token', v_existing.token,
        'status', v_existing.status,
        'created_at', v_existing.created_at
      );
    end if;
  end if;

  if v_total_count >= 12 then
    raise exception 'You have reached the maximum of 12 vouch slots. Remove an older invite or vouch first.';
  end if;

  v_token := replace(pg_catalog.gen_random_uuid()::text || pg_catalog.gen_random_uuid()::text, '-', '');

  insert into public.profile_vouches (owner_id, token, status)
  values (v_me, left(v_token, 40), 'pending')
  returning * into v_existing;

  return jsonb_build_object(
    'id', v_existing.id,
    'token', v_existing.token,
    'status', v_existing.status,
    'created_at', v_existing.created_at
  );
end;
$$;

create or replace function public.get_public_vouch_invite(p_token text)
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
    pv.status,
    split_part(coalesce(p.display_name, 'VELO Member'), ' ', 1) as owner_first_name,
    coalesce(p.city, '') as owner_city,
    p.avatar_url as owner_avatar_url
  from public.profile_vouches pv
  cross join clean c
  join public.profiles p on p.id = pv.owner_id
  where c.tok ~ '^[a-f0-9]{24,64}$'
    and pv.token = c.tok
    and coalesce(p.moderation_status, 'active') <> 'suspended'
  limit 1
)
select coalesce(
  (
    select jsonb_build_object(
      'valid', true,
      'already_submitted', (r.status <> 'pending'),
      'owner_first_name', r.owner_first_name,
      'owner_city', r.owner_city,
      'owner_avatar_url', r.owner_avatar_url
    )
    from row_data r
  ),
  jsonb_build_object('valid', false)
);
$$;

create or replace function public.submit_friend_vouch(
  p_token text,
  p_friend_name text,
  p_relationship text,
  p_quote text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tok text := trim(coalesce(p_token, ''));
  v_name text := regexp_replace(trim(coalesce(p_friend_name, '')), '\s+', ' ', 'g');
  v_rel text := regexp_replace(trim(coalesce(p_relationship, '')), '\s+', ' ', 'g');
  v_quote text := regexp_replace(trim(coalesce(p_quote, '')), '\s+', ' ', 'g');
  v_row public.profile_vouches%rowtype;
  v_owner_first text;
begin
  if v_tok !~ '^[a-f0-9]{24,64}$' then
    raise exception 'This vouch link is invalid or has expired.';
  end if;
  if char_length(v_name) < 1 or char_length(v_name) > 40 then
    raise exception 'Enter your first name (1 to 40 characters).';
  end if;
  if char_length(v_rel) < 2 or char_length(v_rel) > 40 then
    raise exception 'Choose how you know them (2 to 40 characters).';
  end if;
  if char_length(v_quote) < 10 or char_length(v_quote) > 180 then
    raise exception 'Write a vouch between 10 and 180 characters.';
  end if;

  select * into v_row
  from public.profile_vouches pv
  where pv.token = v_tok
  for update;

  if v_row.id is null then
    raise exception 'This vouch link was not found.';
  end if;
  if v_row.status <> 'pending' then
    raise exception 'A vouch was already submitted with this invite link.';
  end if;

  update public.profile_vouches
  set
    friend_name = v_name,
    relationship = v_rel,
    quote = v_quote,
    status = 'submitted',
    submitted_at = now()
  where id = v_row.id
  returning * into v_row;

  select split_part(coalesce(p.display_name, 'your friend'), ' ', 1)
  into v_owner_first
  from public.profiles p
  where p.id = v_row.owner_id;

  return jsonb_build_object(
    'ok', true,
    'owner_first_name', coalesce(v_owner_first, 'your friend')
  );
end;
$$;

create or replace function public.get_my_vouches()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
select coalesce((
  select jsonb_agg(
    jsonb_build_object(
      'id', pv.id,
      'token', pv.token,
      'friend_name', pv.friend_name,
      'relationship', pv.relationship,
      'quote', pv.quote,
      'status', pv.status,
      'created_at', pv.created_at,
      'submitted_at', pv.submitted_at
    )
    order by
      case pv.status when 'submitted' then 0 when 'approved' then 1 when 'pending' then 2 else 3 end,
      coalesce(pv.submitted_at, pv.created_at) desc
  )
  from public.profile_vouches pv
  where pv.owner_id = (select auth.uid())
), '[]'::jsonb);
$$;

create or replace function public.moderate_my_vouch(p_vouch_id uuid, p_action text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_action text := lower(trim(coalesce(p_action, '')));
  v_row public.profile_vouches%rowtype;
begin
  if v_me is null then
    raise exception 'Authentication required';
  end if;
  if v_action not in ('approve', 'hide', 'delete') then
    raise exception 'Unsupported vouch action';
  end if;

  select * into v_row
  from public.profile_vouches pv
  where pv.id = p_vouch_id
    and pv.owner_id = v_me
  for update;

  if v_row.id is null then
    raise exception 'Vouch not found';
  end if;

  if v_action = 'delete' then
    delete from public.profile_vouches where id = v_row.id;
    return jsonb_build_object('ok', true, 'id', p_vouch_id, 'deleted', true);
  end if;

  if v_row.status = 'pending' or nullif(trim(coalesce(v_row.quote, '')), '') is null then
    raise exception 'Wait for your friend to submit their quote before approving.';
  end if;

  update public.profile_vouches
  set status = case when v_action = 'approve' then 'approved' else 'hidden' end
  where id = v_row.id
  returning * into v_row;

  return jsonb_build_object(
    'ok', true,
    'id', v_row.id,
    'status', v_row.status
  );
end;
$$;

revoke all on function public.create_vouch_invite(boolean) from public, anon;
grant execute on function public.create_vouch_invite(boolean) to authenticated;

revoke all on function public.get_public_vouch_invite(text) from public;
grant execute on function public.get_public_vouch_invite(text) to anon, authenticated;

revoke all on function public.submit_friend_vouch(text, text, text, text) from public;
grant execute on function public.submit_friend_vouch(text, text, text, text) to anon, authenticated;

revoke all on function public.get_my_vouches() from public, anon;
grant execute on function public.get_my_vouches() to authenticated;

revoke all on function public.moderate_my_vouch(uuid, text) from public, anon;
grant execute on function public.moderate_my_vouch(uuid, text) to authenticated;

-- =============================================================================
-- 2. EARNABLE COMMUNITY REWARDS (GOOD BEHAVIOR PERKS)
-- =============================================================================
create table if not exists public.community_rewards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  reward_key text not null check (reward_key in ('video_verified', 'story_voice_complete', 'first_friend_vouch')),
  reward_type text not null check (reward_type in ('super_like', 'boost')),
  amount integer not null check (amount between 1 and 5),
  granted_at timestamptz not null default now(),
  constraint community_rewards_user_key_unique unique (user_id, reward_key)
);

alter table public.community_rewards enable row level security;

drop policy if exists "Members read own community rewards" on public.community_rewards;
create policy "Members read own community rewards"
on public.community_rewards
for select
to authenticated
using (user_id = (select auth.uid()));

grant select on public.community_rewards to authenticated;
revoke insert, update, delete on public.community_rewards from anon, authenticated;

create or replace function public.get_my_reward_status()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
with me as (
  select
    p.id,
    coalesce(p.is_verified, false) as is_verified,
    p.bio,
    coalesce(ms.profile_extras, '{}'::jsonb) as extras
  from public.profiles p
  left join public.member_settings ms on ms.user_id = p.id
  where p.id = (select auth.uid())
),
flags as (
  select
    m.id,
    m.is_verified as eligible_verified,
    (
      length(trim(coalesce(m.bio, ''))) >= 35
      and nullif(trim(coalesce(m.extras->>'prompt3Answer', '')), '') is not null
      and nullif(trim(coalesce(m.extras->>'voiceAudioUrl', '')), '') is not null
    ) as eligible_story_voice,
    exists (
      select 1 from public.profile_vouches pv
      where pv.owner_id = m.id and pv.status = 'approved'
    ) as eligible_vouch,
    exists (
      select 1 from public.community_rewards cr
      where cr.user_id = m.id and cr.reward_key = 'video_verified'
    ) as claimed_verified,
    exists (
      select 1 from public.community_rewards cr
      where cr.user_id = m.id and cr.reward_key = 'story_voice_complete'
    ) as claimed_story_voice,
    exists (
      select 1 from public.community_rewards cr
      where cr.user_id = m.id and cr.reward_key = 'first_friend_vouch'
    ) as claimed_vouch,
    coalesce((select sw.balance from private.super_like_wallets sw where sw.user_id = m.id), 0) as super_likes_balance,
    coalesce((select bw.credits from private.boost_wallets bw where bw.user_id = m.id), 0) as boost_credits
  from me m
)
select case when not exists (select 1 from flags) then null else (
  select jsonb_build_object(
    'super_likes_balance', f.super_likes_balance,
    'boost_credits', f.boost_credits,
    'milestones', jsonb_build_array(
      jsonb_build_object(
        'key', 'video_verified',
        'title', 'Complete Video Verification',
        'description', 'Verify with the 10-second live camera check',
        'reward_type', 'super_like',
        'amount', 1,
        'eligible', f.eligible_verified,
        'claimed', f.claimed_verified
      ),
      jsonb_build_object(
        'key', 'story_voice_complete',
        'title', 'Bio, Prompt & Voice Intro',
        'description', 'Write 35+ bio characters, answer a prompt, and add a voice clip',
        'reward_type', 'super_like',
        'amount', 1,
        'eligible', f.eligible_story_voice,
        'claimed', f.claimed_story_voice
      ),
      jsonb_build_object(
        'key', 'first_friend_vouch',
        'title', 'Approve a Friend Wingman Vouch',
        'description', 'Get a friend to vouch for you and approve their quote',
        'reward_type', 'boost',
        'amount', 1,
        'eligible', f.eligible_vouch,
        'claimed', f.claimed_vouch
      )
    )
  )
  from flags f
) end;
$$;

create or replace function public.claim_community_reward(p_reward_key text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_key text := trim(coalesce(p_reward_key, ''));
  v_eligible boolean := false;
  v_type text;
  v_amount integer := 1;
  v_inserted uuid;
  v_super_bal integer := 0;
  v_boost_bal integer := 0;
begin
  if v_me is null then
    raise exception 'Authentication required';
  end if;
  if v_key not in ('video_verified', 'story_voice_complete', 'first_friend_vouch') then
    raise exception 'Unknown community reward';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_me::text || ':reward', 0));

  if exists (
    select 1 from public.community_rewards cr
    where cr.user_id = v_me and cr.reward_key = v_key
  ) then
    raise exception 'You have already claimed this community perk.';
  end if;

  if v_key = 'video_verified' then
    v_type := 'super_like';
    select coalesce(p.is_verified, false) into v_eligible
    from public.profiles p where p.id = v_me;
  elsif v_key = 'story_voice_complete' then
    v_type := 'super_like';
    select (
      length(trim(coalesce(p.bio, ''))) >= 35
      and nullif(trim(coalesce(ms.profile_extras->>'prompt3Answer', '')), '') is not null
      and nullif(trim(coalesce(ms.profile_extras->>'voiceAudioUrl', '')), '') is not null
    ) into v_eligible
    from public.profiles p
    left join public.member_settings ms on ms.user_id = p.id
    where p.id = v_me;
  else
    v_type := 'boost';
    select exists (
      select 1 from public.profile_vouches pv
      where pv.owner_id = v_me and pv.status = 'approved'
    ) into v_eligible;
  end if;

  if not coalesce(v_eligible, false) then
    raise exception 'Complete this milestone first to unlock your free credit.';
  end if;

  insert into public.community_rewards (user_id, reward_key, reward_type, amount)
  values (v_me, v_key, v_type, v_amount)
  on conflict (user_id, reward_key) do nothing
  returning id into v_inserted;

  if v_inserted is null then
    raise exception 'You have already claimed this community perk.';
  end if;

  if v_type = 'super_like' then
    insert into private.super_like_wallets (user_id, balance, updated_at)
    values (v_me, v_amount, now())
    on conflict (user_id) do update
      set balance = private.super_like_wallets.balance + excluded.amount,
          updated_at = now();
  else
    insert into private.boost_wallets (user_id, credits, updated_at)
    values (v_me, v_amount, now())
    on conflict (user_id) do update
      set credits = private.boost_wallets.credits + excluded.amount,
          updated_at = now();
  end if;

  select coalesce(sw.balance, 0) into v_super_bal from private.super_like_wallets sw where sw.user_id = v_me;
  select coalesce(bw.credits, 0) into v_boost_bal from private.boost_wallets bw where bw.user_id = v_me;

  return jsonb_build_object(
    'ok', true,
    'reward_key', v_key,
    'reward_type', v_type,
    'amount', v_amount,
    'super_likes_balance', v_super_bal,
    'boost_credits', v_boost_bal
  );
end;
$$;

revoke all on function public.get_my_reward_status() from public, anon;
grant execute on function public.get_my_reward_status() to authenticated;

revoke all on function public.claim_community_reward(text) from public, anon;
grant execute on function public.claim_community_reward(text) to authenticated;

-- =============================================================================
-- 3. LIVE 3-MINUTE AUDIO SPEED DATE LOUNGE
-- =============================================================================
create table if not exists public.speed_date_queue (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles(id) on delete cascade,
  topic text not null default 'Quick Coffee Vibe',
  status text not null default 'waiting' check (status in ('waiting', 'matched')),
  match_id uuid references public.matches(id) on delete set null,
  partner_id uuid references public.profiles(id) on delete set null,
  joined_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '10 minutes')
);

create index if not exists idx_speed_date_queue_waiting
  on public.speed_date_queue (status, expires_at, joined_at);

alter table public.speed_date_queue enable row level security;

drop policy if exists "Members view own lounge status" on public.speed_date_queue;
create policy "Members view own lounge status"
on public.speed_date_queue
for select
to authenticated
using (user_id = (select auth.uid()));

grant select on public.speed_date_queue to authenticated;
revoke insert, update, delete on public.speed_date_queue from anon, authenticated;

create or replace function public.join_speed_date_lounge(p_topic text default 'Quick Coffee Vibe')
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_topic text := left(coalesce(nullif(trim(p_topic), ''), 'Quick Coffee Vibe'), 60);
  v_my_gender text;
  v_my_int text[];
  v_my_complete boolean := false;
  v_my_mod text := 'active';
  v_partner record;
  v_first uuid;
  v_second uuid;
  v_match_id uuid;
  v_waiting_count integer := 0;
begin
  if v_me is null then
    raise exception 'Authentication required';
  end if;

  select p.gender, coalesce(p.interested_in, '{}'::text[]), coalesce(p.is_complete, false), coalesce(p.moderation_status, 'active')
  into v_my_gender, v_my_int, v_my_complete, v_my_mod
  from public.profiles p
  where p.id = v_me;

  if not v_my_complete or v_my_mod = 'suspended' then
    raise exception 'Complete your profile before entering the Voice Lounge.';
  end if;

  delete from public.speed_date_queue
  where expires_at < now();

  -- Look for a compatible member already waiting in the queue
  select
    q.id as queue_id,
    q.user_id,
    q.topic,
    p.display_name,
    extract(year from age(current_date::timestamp, p.birth_date::timestamp))::integer as age,
    p.city,
    p.avatar_url,
    coalesce(p.is_verified, false) as is_verified
  into v_partner
  from public.speed_date_queue q
  join public.profiles p on p.id = q.user_id
  where q.status = 'waiting'
    and q.user_id <> v_me
    and q.expires_at > now()
    and p.is_complete is true
    and coalesce(p.moderation_status, 'active') <> 'suspended'
    and (
      'everyone' = any(v_my_int)
      or (p.gender = 'man' and 'men' = any(v_my_int))
      or (p.gender = 'woman' and 'women' = any(v_my_int))
      or (p.gender = 'non-binary' and 'non-binary' = any(v_my_int))
      or coalesce(array_length(v_my_int, 1), 0) = 0
    )
    and (
      'everyone' = any(coalesce(p.interested_in, '{}'::text[]))
      or (v_my_gender = 'man' and 'men' = any(coalesce(p.interested_in, '{}'::text[])))
      or (v_my_gender = 'woman' and 'women' = any(coalesce(p.interested_in, '{}'::text[])))
      or (v_my_gender = 'non-binary' and 'non-binary' = any(coalesce(p.interested_in, '{}'::text[])))
      or v_my_gender is null
    )
    and not exists (
      select 1 from public.user_blocks b
      where (b.blocker_id = v_me and b.blocked_id = q.user_id)
         or (b.blocker_id = q.user_id and b.blocked_id = v_me)
    )
    and not exists (
      select 1 from public.user_passes up
      where up.user_id = v_me and up.passed_user_id = q.user_id
    )
  order by case when lower(q.topic) = lower(v_topic) then 0 else 1 end, q.joined_at asc
  for update of q skip locked
  limit 1;

  if v_partner.user_id is not null then
    if v_me < v_partner.user_id then
      v_first := v_me; v_second := v_partner.user_id;
    else
      v_first := v_partner.user_id; v_second := v_me;
    end if;

    insert into public.matches(user_one, user_two)
    values (v_first, v_second)
    on conflict (user_one, user_two) do nothing;

    select m.id into v_match_id
    from public.matches m
    where m.user_one = v_first and m.user_two = v_second
    limit 1;

    update public.speed_date_queue
    set status = 'matched',
        match_id = v_match_id,
        partner_id = v_me,
        expires_at = now() + interval '5 minutes'
    where id = v_partner.queue_id;

    insert into public.speed_date_queue (user_id, topic, status, match_id, partner_id, joined_at, expires_at)
    values (v_me, v_topic, 'matched', v_match_id, v_partner.user_id, now(), now() + interval '5 minutes')
    on conflict (user_id) do update
      set topic = excluded.topic,
          status = 'matched',
          match_id = excluded.match_id,
          partner_id = excluded.partner_id,
          joined_at = now(),
          expires_at = excluded.expires_at;

    return jsonb_build_object(
      'status', 'matched',
      'match_id', v_match_id,
      'topic', coalesce(v_partner.topic, v_topic),
      'partner', jsonb_build_object(
        'id', v_partner.user_id,
        'display_name', v_partner.display_name,
        'age', v_partner.age,
        'city', v_partner.city,
        'avatar_url', v_partner.avatar_url,
        'is_verified', v_partner.is_verified
      )
    );
  end if;

  insert into public.speed_date_queue (user_id, topic, status, match_id, partner_id, joined_at, expires_at)
  values (v_me, v_topic, 'waiting', null, null, now(), now() + interval '10 minutes')
  on conflict (user_id) do update
    set topic = excluded.topic,
        status = 'waiting',
        match_id = null,
        partner_id = null,
        joined_at = now(),
        expires_at = excluded.expires_at;

  select count(*)::integer into v_waiting_count
  from public.speed_date_queue
  where status = 'waiting' and expires_at > now();

  return jsonb_build_object(
    'status', 'waiting',
    'topic', v_topic,
    'waiting_count', v_waiting_count
  );
end;
$$;

create or replace function public.poll_speed_date_lounge()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_row public.speed_date_queue%rowtype;
  v_partner record;
  v_waiting_count integer := 0;
begin
  if v_me is null then
    raise exception 'Authentication required';
  end if;

  delete from public.speed_date_queue where expires_at < now();

  select count(*)::integer into v_waiting_count
  from public.speed_date_queue
  where status = 'waiting' and expires_at > now();

  select * into v_row
  from public.speed_date_queue
  where user_id = v_me
    and expires_at > now()
  limit 1;

  if v_row.id is null then
    return jsonb_build_object('status', 'idle', 'waiting_count', v_waiting_count);
  end if;

  if v_row.status = 'matched' and v_row.match_id is not null then
    select
      p.id,
      p.display_name,
      extract(year from age(current_date::timestamp, p.birth_date::timestamp))::integer as age,
      p.city,
      p.avatar_url,
      coalesce(p.is_verified, false) as is_verified
    into v_partner
    from public.profiles p
    where p.id = v_row.partner_id;

    return jsonb_build_object(
      'status', 'matched',
      'match_id', v_row.match_id,
      'topic', v_row.topic,
      'partner', case when v_partner.id is null then null else jsonb_build_object(
        'id', v_partner.id,
        'display_name', v_partner.display_name,
        'age', v_partner.age,
        'city', v_partner.city,
        'avatar_url', v_partner.avatar_url,
        'is_verified', v_partner.is_verified
      ) end
    );
  end if;

  -- Re-attempt immediate match while waiting
  return public.join_speed_date_lounge(v_row.topic);
end;
$$;

create or replace function public.leave_speed_date_lounge()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
begin
  if v_me is null then
    raise exception 'Authentication required';
  end if;
  delete from public.speed_date_queue where user_id = v_me;
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.join_speed_date_lounge(text) from public, anon;
grant execute on function public.join_speed_date_lounge(text) to authenticated;

revoke all on function public.poll_speed_date_lounge() from public, anon;
grant execute on function public.poll_speed_date_lounge() to authenticated;

revoke all on function public.leave_speed_date_lounge() from public, anon;
grant execute on function public.leave_speed_date_lounge() to authenticated;

-- =============================================================================
-- 4. ENRICH CONVERSATION BUNDLE, MATCHES INBOX, LIKES FEED & DISCOVERY FEED
--    WITH APPROVED VOUCHES, RELIABILITY BADGE, AND 14-DAY GHOST PRUNING
-- =============================================================================
create or replace function public.get_conversation_bundle(p_match_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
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
        ), '[]'::jsonb)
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

create or replace function public.get_matches_inbox()
returns jsonb
language sql
stable
security definer
set search_path = ''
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
      ), '[]'::jsonb)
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
    -- 14-day ghost-profile pruning: hide profiles inactive > 14 days
    and coalesce(p.last_active_at, p.created_at) >= now() - interval '14 days'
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
      + (case when jsonb_array_length(c.approved_vouches) > 0 then 10 else 0 end)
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
          case when c.reliability_badge is not null
            then c.reliability_badge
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
        'reliability_badge', c.reliability_badge,
        'approved_vouches', c.approved_vouches,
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
        'reliability_badge', c.reliability_badge,
        'approved_vouches', c.approved_vouches,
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

create or replace function public.get_likes_alerts_feed()
returns jsonb
language sql
stable
security definer
set search_path = ''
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
        'reliability_badge', null,
        'approved_vouches', '[]'::jsonb,
        'first_impression', null,
        'first_impression_context', null
      ) order by item->>'liked_at' desc)
      from jsonb_array_elements((select value from pending)) item
    ), '[]'::jsonb)
  end,
  'notifications', (select value from alerts)
) end;
$$;
