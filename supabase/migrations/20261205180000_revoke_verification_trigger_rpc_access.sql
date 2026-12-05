-- Trigger-only verification functions must not be callable as public RPC endpoints.
-- PostgreSQL continues to invoke them through their attached triggers.
revoke all on function public.protect_member_settings_verification() from public, anon, authenticated;
revoke all on function public.protect_profile_verification_fields() from public, anon, authenticated;
