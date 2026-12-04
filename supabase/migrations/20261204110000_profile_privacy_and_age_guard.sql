-- Restrict direct profile reads to the owner/admin and expose a curated,
-- adult-only discovery projection through a private SECURITY DEFINER function.

create or replace function private.discover_profiles()
returns table (
  id uuid,
  display_name text,
  age integer,
  gender text,
  interested_in text[],
  city text,
  bio text,
  avatar_url text
)
language sql
stable
security definer
set search_path = ''
as $function$
  select
    p.id,
    p.display_name,
    extract(year from age(current_date::timestamp, p.birth_date::timestamp))::integer as age,
    p.gender,
    p.interested_in,
    p.city,
    p.bio,
    p.avatar_url
  from public.profiles as p
  where (select auth.uid()) is not null
    and p.is_complete is true
    and p.birth_date is not null
    and p.birth_date <= current_date - interval '18 years'
    and p.birth_date >= current_date - interval '120 years'
    and p.id <> (select auth.uid());
$function$;

revoke all on function private.discover_profiles() from public, anon, authenticated;
grant usage on schema private to authenticated;
grant execute on function private.discover_profiles() to authenticated;

drop policy if exists "Members and admins can view profiles" on public.profiles;
drop policy if exists "Users and admins can view profile records" on public.profiles;
create policy "Users and admins can view profile records"
on public.profiles
for select
to authenticated
using (
  id = (select auth.uid())
  or coalesce((select auth.jwt())->'app_metadata'->>'role' = 'admin', false)
);

create or replace view public.discover_profiles
with (security_invoker = true)
as
select * from private.discover_profiles();

revoke all on public.discover_profiles from anon, public;
grant select on public.discover_profiles to authenticated;

-- Enforce the same 18–120 age boundary at the database layer, not only in UI.
create or replace function private.enforce_profile_birth_date()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  if new.birth_date is not null
     and (new.birth_date > current_date - interval '18 years'
          or new.birth_date < current_date - interval '120 years') then
    raise exception 'Date of birth must indicate an age between 18 and 120 years.'
      using errcode = '23514';
  end if;
  return new;
end;
$function$;

revoke all on function private.enforce_profile_birth_date() from public, anon, authenticated;

drop trigger if exists enforce_profile_birth_date on public.profiles;
create trigger enforce_profile_birth_date
before insert or update of birth_date on public.profiles
for each row execute function private.enforce_profile_birth_date();
