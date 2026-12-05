create or replace function public.enforce_paid_discovery_modes()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  if (select auth.uid()) is not null
     and (select auth.uid()) = new.user_id
     and public.get_my_membership_tier() = 'free' then
    if coalesce(new.settings ->> 'visibility', 'standard') = 'incognito' then
      new.settings := jsonb_set(coalesce(new.settings, '{}'::jsonb), '{visibility}', '"standard"'::jsonb, true);
    end if;

    if nullif(btrim(coalesce(new.preferences ->> 'cityFilter', '')), '') is not null then
      new.preferences := coalesce(new.preferences, '{}'::jsonb) - 'cityFilter';
    end if;
  end if;

  return new;
end;
$function$;

drop trigger if exists enforce_paid_discovery_modes on public.member_settings;
create trigger enforce_paid_discovery_modes
before insert or update of settings, preferences on public.member_settings
for each row execute function public.enforce_paid_discovery_modes();

update public.member_settings ms
set
  settings = case
    when coalesce(ms.settings ->> 'visibility', 'standard') = 'incognito'
      then jsonb_set(coalesce(ms.settings, '{}'::jsonb), '{visibility}', '"standard"'::jsonb, true)
    else coalesce(ms.settings, '{}'::jsonb)
  end,
  preferences = coalesce(ms.preferences, '{}'::jsonb) - 'cityFilter'
where not exists (
  select 1
  from private.member_entitlements e
  where e.user_id = ms.user_id
    and e.status = 'active'
    and e.starts_at <= now()
    and e.expires_at > now()
    and e.tier in ('plus', 'gold', 'platinum')
)
and (
  coalesce(ms.settings ->> 'visibility', 'standard') = 'incognito'
  or nullif(btrim(coalesce(ms.preferences ->> 'cityFilter', '')), '') is not null
);