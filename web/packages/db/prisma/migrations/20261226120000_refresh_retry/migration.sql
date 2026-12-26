-- A token refresh whose answer was lost can be asked again by the page that asked for it.
--
-- The session keeps the token that was exchanged last, the page's own number for that exchange (both as SHA-256) and the
-- time of it. All three are empty when the page sent no number; no session is changed here.
ALTER TABLE public.auth_session
  ADD COLUMN IF NOT EXISTS previous_refresh_jti_hash char(64),
  ADD COLUMN IF NOT EXISTS refresh_attempt_hash char(64),
  ADD COLUMN IF NOT EXISTS refresh_rotated_at timestamptz(6);
