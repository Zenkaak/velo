-- Store the default notification preference in the database as well as the app defaults.
alter table public.member_settings
  alter column settings set default '{"pushAlerts": true}'::jsonb;

update public.member_settings
set settings = jsonb_set(settings, '{pushAlerts}', 'true'::jsonb, true)
where not (settings ? 'pushAlerts');

