-- Keep synthetic load-test accounts out of real member discovery.
-- Marker is stored in a private schema so members cannot self-edit it.

create table if not exists private.test_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  reason text not null default 'load_test',
  created_at timestamptz not null default now()
);

alter table private.test_profiles enable row level security;
revoke all on table private.test_profiles from public, anon, authenticated;
grant all on table private.test_profiles to service_role;

insert into private.test_profiles (user_id, reason)
select u.id, 'velo_loadtest_seed'
from auth.users u
where u.email like 'velo-loadtest-%@example.com'
on conflict (user_id) do nothing;

-- Patch the existing production discovery RPC without changing its ranking logic.
do $$
declare
  v_def text;
  v_old text;
  v_new text;
begin
  v_def := pg_get_functiondef('public.get_discovery_feed(integer,integer,text,text)'::regprocedure);
  v_old := 'and p.id <> v.id';
  v_new := v_old || E'\n    and not exists (select 1 from private.test_profiles tp where tp.user_id = p.id)';
  if position(v_old in v_def) = 0 then
    raise exception 'Could not locate candidate exclusion point in get_discovery_feed';
  end if;
  v_def := replace(v_def, v_old, v_new);
  execute v_def;

  v_def := pg_get_functiondef('private.discover_profiles()'::regprocedure);
  v_old := 'and p.id <> (select auth.uid());';
  v_new := 'and p.id <> (select auth.uid())' || E'\n    and not exists (select 1 from private.test_profiles tp where tp.user_id = p.id);';
  if position(v_old in v_def) = 0 then
    raise exception 'Could not locate candidate exclusion point in private.discover_profiles';
  end if;
  v_def := replace(v_def, v_old, v_new);
  execute v_def;
end $$;
