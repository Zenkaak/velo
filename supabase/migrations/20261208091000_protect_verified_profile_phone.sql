CREATE OR REPLACE FUNCTION public.protect_profile_phone_verification()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF COALESCE(current_setting('request.jwt.claim.role', true), '') <> 'service_role' THEN
    IF (TG_OP = 'INSERT' AND (NEW.phone IS NOT NULL OR NEW.phone_verified IS TRUE))
      OR (TG_OP = 'UPDATE' AND (
        NEW.phone IS DISTINCT FROM OLD.phone
        OR NEW.phone_verified IS DISTINCT FROM OLD.phone_verified
      )) THEN
      RAISE EXCEPTION 'Phone verification details can only be changed by the authentication service.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.protect_profile_phone_verification() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS protect_profile_phone_verification ON public.profiles;
CREATE TRIGGER protect_profile_phone_verification
BEFORE INSERT OR UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.protect_profile_phone_verification();