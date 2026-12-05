-- Remove the legacy 4-argument overload so PostgREST resolves the 5-argument pack RPC unambiguously.
drop function if exists public.create_velo_super_like_payment_intent(uuid, text, text, text);
