-- Preserve the `cityFilter` key as an empty string (`""`) instead of removing the key
-- when enforcing free-tier Passport Mode restrictions on `public.member_settings`.
-- Keeps all 26 `VeloPrefsState` keys present in JSONB across saves and matches
-- `strip_unverified_paid_settings`.

create or replace function public.enforce_paid_discovery_modes()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null
     and (select auth.uid()) = new.user_id
     and public.get_my_membership_tier() = 'free' then
    if coalesce(new.settings ->> 'visibility', 'standard') = 'incognito' then
      new.settings := jsonb_set(coalesce(new.settings, '{}'::jsonb), '{visibility}', '"standard"'::jsonb, true);
    end if;

    if nullif(btrim(coalesce(new.preferences ->> 'cityFilter', '')), '') is not null then
      new.preferences := jsonb_set(coalesce(new.preferences, '{}'::jsonb), '{cityFilter}', '""'::jsonb, true);
    end if;
  end if;

  return new;
end;
$$;
