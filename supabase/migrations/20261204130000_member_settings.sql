create table if not exists public.member_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  preferences jsonb not null default '{}'::jsonb check (jsonb_typeof(preferences) = 'object'),
  settings jsonb not null default '{}'::jsonb check (jsonb_typeof(settings) = 'object'),
  profile_extras jsonb not null default '{}'::jsonb check (jsonb_typeof(profile_extras) = 'object'),
  double_date_friends jsonb not null default '[]'::jsonb check (jsonb_typeof(double_date_friends) = 'array'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.member_settings enable row level security;
revoke all on table public.member_settings from anon, public;
grant select, insert, update on table public.member_settings to authenticated;

drop policy if exists "Members can read their own settings" on public.member_settings;
create policy "Members can read their own settings"
on public.member_settings for select to authenticated
using ((select auth.uid()) = user_id);

drop policy if exists "Members can create their own settings" on public.member_settings;
create policy "Members can create their own settings"
on public.member_settings for insert to authenticated
with check ((select auth.uid()) = user_id);

drop policy if exists "Members can update their own settings" on public.member_settings;
create policy "Members can update their own settings"
on public.member_settings for update to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

create or replace function public.set_member_settings_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists member_settings_updated_at on public.member_settings;
create trigger member_settings_updated_at
before update on public.member_settings
for each row execute function public.set_member_settings_updated_at();
