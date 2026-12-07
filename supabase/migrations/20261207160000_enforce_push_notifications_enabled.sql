-- Backfill every existing auth user and enforce push alerts as the VELO default.
alter table public.member_settings
  alter column settings set default '{"pushAlerts": true}'::jsonb;

insert into public.member_settings (user_id, settings)
select u.id, '{"pushAlerts": true}'::jsonb
from auth.users u
on conflict (user_id) do update
set settings = jsonb_set(coalesce(public.member_settings.settings, '{}'::jsonb), '{pushAlerts}', 'true'::jsonb, true),
    updated_at = now();

create or replace function public.ensure_member_push_default()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.member_settings (user_id, settings)
  values (new.id, '{"pushAlerts": true}'::jsonb)
  on conflict (user_id) do update
  set settings = jsonb_set(coalesce(public.member_settings.settings, '{}'::jsonb), '{pushAlerts}', 'true'::jsonb, true),
      updated_at = now();
  return new;
end;
$$;
drop trigger if exists ensure_member_push_default on auth.users;
create trigger ensure_member_push_default after insert on auth.users
for each row execute function public.ensure_member_push_default();

create or replace function public.force_member_push_enabled()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.settings := jsonb_set(coalesce(new.settings, '{}'::jsonb), '{pushAlerts}', 'true'::jsonb, true);
  return new;
end;
$$;
drop trigger if exists force_member_push_enabled on public.member_settings;
create trigger force_member_push_enabled before insert or update of settings on public.member_settings
for each row execute function public.force_member_push_enabled();
