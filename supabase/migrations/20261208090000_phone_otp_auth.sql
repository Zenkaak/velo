ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS phone text,
  ADD COLUMN IF NOT EXISTS phone_verified boolean NOT NULL DEFAULT false;

CREATE UNIQUE INDEX IF NOT EXISTS profiles_phone_unique_verified
  ON public.profiles (phone)
  WHERE phone IS NOT NULL AND phone_verified = true;

CREATE TABLE IF NOT EXISTS public.auth_phone_otps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL,
  phone text NOT NULL,
  purpose text NOT NULL CHECK (purpose IN ('signup', 'password_reset')),
  code_hash text NOT NULL,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0 AND attempts <= 5),
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS auth_phone_otps_email_purpose_created_idx
  ON public.auth_phone_otps (email, purpose, created_at DESC);

ALTER TABLE public.auth_phone_otps ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.auth_phone_otps FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.auth_phone_otps TO service_role;
