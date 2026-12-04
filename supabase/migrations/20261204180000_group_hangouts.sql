create table if not exists public.hangout_events (
  id uuid primary key default gen_random_uuid(),
  host_user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 3 and 80),
  topic text not null check (char_length(trim(topic)) between 2 and 60),
  city text not null check (char_length(trim(city)) between 2 and 100),
  starts_at timestamptz not null,
  details text not null default '' check (char_length(details) <= 1000),
  status text not null default 'open' check (status in ('open','cancelled','completed')),
  created_at timestamptz not null default now()
);
create index if not exists hangout_events_open_city_date_idx
  on public.hangout_events (city, starts_at) where status = 'open';
create table if not exists public.hangout_event_members (
  event_id uuid not null references public.hangout_events(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (event_id, user_id)
);
create index if not exists hangout_event_members_user_idx
  on public.hangout_event_members (user_id, joined_at desc);
alter table public.hangout_events enable row level security;
alter table public.hangout_event_members enable row level security;
drop policy if exists "Members can view open future hangouts" on public.hangout_events;
create policy "Members can view open future hangouts" on public.hangout_events
  for select to authenticated using (status = 'open' and starts_at > now() - interval '2 hours');
drop policy if exists "Members can create own hangouts" on public.hangout_events;
create policy "Members can create own hangouts" on public.hangout_events
  for insert to authenticated with check (host_user_id = (select auth.uid()));
drop policy if exists "Hosts can update own hangouts" on public.hangout_events;
create policy "Hosts can update own hangouts" on public.hangout_events
  for update to authenticated using (host_user_id = (select auth.uid()))
  with check (host_user_id = (select auth.uid()));
drop policy if exists "Members can see own hangout memberships" on public.hangout_event_members;
create policy "Members can see own hangout memberships" on public.hangout_event_members
  for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "Members can join hangouts as themselves" on public.hangout_event_members;
create policy "Members can join hangouts as themselves" on public.hangout_event_members
  for insert to authenticated with check (user_id = (select auth.uid()) and exists (
    select 1 from public.hangout_events e where e.id = event_id and e.status = 'open'
      and e.starts_at > now() - interval '2 hours'
  ));
grant select, insert, update on public.hangout_events to authenticated;
grant select, insert on public.hangout_event_members to authenticated;
