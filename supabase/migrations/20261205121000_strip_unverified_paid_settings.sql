create or replace function public.strip_unverified_paid_settings()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  new.settings := coalesce(new.settings, '{}'::jsonb) - 'membershipTier' - 'boostExpiresAt';
  return new;
end;
$function$;

drop trigger if exists strip_unverified_paid_settings on public.member_settings;
create trigger strip_unverified_paid_settings
before insert or update of settings on public.member_settings
for each row execute function public.strip_unverified_paid_settings();

update public.member_settings
set settings = coalesce(settings, '{}'::jsonb) - 'membershipTier' - 'boostExpiresAt'
where coalesce(settings, '{}'::jsonb) ?| array['membershipTier', 'boostExpiresAt'];