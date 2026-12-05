alter table public.profiles
  add column if not exists country_code text;

alter table public.profiles
  add constraint profiles_country_code_format
  check (country_code is null or country_code ~ '^[A-Z]{2}$');

create index if not exists profiles_country_code_idx
  on public.profiles(country_code);
