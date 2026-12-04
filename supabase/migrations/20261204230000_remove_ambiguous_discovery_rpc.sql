-- Remove the obsolete zero-argument overload.
-- PostgREST cannot reliably resolve the named-argument discovery RPC while
-- both this overload and the parameterized function are exposed.
drop function if exists public.get_discovery_feed();
notify pgrst, 'reload schema';
