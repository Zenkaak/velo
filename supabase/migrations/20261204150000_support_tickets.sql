create table if not exists public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  message text not null check (char_length(btrim(message)) between 10 and 4000),
  status text not null default 'open' check (status in ('open','triaged','closed')),
  created_at timestamptz not null default now()
);
alter table public.support_tickets enable row level security;
revoke all on table public.support_tickets from public, anon;
grant select, insert on table public.support_tickets to authenticated;
drop policy if exists "Members can submit support tickets" on public.support_tickets;
create policy "Members can submit support tickets"
on public.support_tickets for insert to authenticated
with check ((select auth.uid()) = user_id);
drop policy if exists "Members can read own support tickets" on public.support_tickets;
create policy "Members can read own support tickets"
on public.support_tickets for select to authenticated
using ((select auth.uid()) = user_id or coalesce((select auth.jwt())->'app_metadata'->>'role' = 'admin', false));

create index if not exists support_tickets_user_created_idx on public.support_tickets(user_id, created_at desc);
