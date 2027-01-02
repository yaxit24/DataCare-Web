-- Phase B, S1 (APP_MODE=saas): the wait after wrong passwords does not fall on the owner of a name when somebody else
-- types it. A browser that has signed in with a name before is known for that name and has its own count; every other
-- browser goes on counting on LOGIN_MAST. The cookie holds a random number, here only its SHA-256.
CREATE TABLE platform.browser (
  login         varchar(255) NOT NULL REFERENCES platform.login (login) ON DELETE CASCADE,
  token_hash    char(64) NOT NULL,
  failed        integer NOT NULL DEFAULT 0,
  blocked_until timestamptz,
  last_used     timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (login, token_hash)
);
REVOKE ALL ON platform.browser FROM PUBLIC;

-- No row: this browser is not known for this name.
CREATE FUNCTION platform.known_browser(p_login text, p_token_hash text) RETURNS TABLE (blocked boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $function$
  SELECT coalesce(b.blocked_until > clock_timestamp(), false)
    FROM platform.browser b
   WHERE b.login = lower(btrim(p_login)) AND b.token_hash = p_token_hash
$function$;

-- After a sign-in: known from now on, its count begins again. A name keeps its fifty browsers used last.
CREATE FUNCTION platform.browser_signed_in(p_login text, p_token_hash text) RETURNS void
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $function$
  INSERT INTO platform.browser AS b (login, token_hash)
  SELECT l.login, p_token_hash FROM platform.login l WHERE l.login = lower(btrim(p_login))
  ON CONFLICT (login, token_hash) DO UPDATE SET failed = 0, blocked_until = NULL, last_used = clock_timestamp();
  DELETE FROM platform.browser b
   WHERE b.login = lower(btrim(p_login)) AND b.token_hash <> p_token_hash
     AND b.token_hash NOT IN (SELECT k.token_hash FROM platform.browser k
                               WHERE k.login = lower(btrim(p_login)) ORDER BY k.last_used DESC LIMIT 50);
$function$;

-- A wrong password: the same steps as on LOGIN_MAST (sessionContextLogin.ts).
CREATE FUNCTION platform.browser_failed(p_login text, p_token_hash text, p_after integer, p_first integer, p_most integer)
RETURNS void
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $function$
  UPDATE platform.browser
     SET failed = failed + 1,
         blocked_until = CASE WHEN failed + 1 >= p_after
           THEN clock_timestamp() + make_interval(secs => least(p_most, p_first * (2 ^ least(failed + 1 - p_after, 10))::int))
           ELSE blocked_until END
   WHERE login = lower(btrim(p_login)) AND token_hash = p_token_hash
$function$;

REVOKE ALL ON FUNCTION platform.known_browser(text, text), platform.browser_signed_in(text, text),
  platform.browser_failed(text, text, integer, integer, integer) FROM PUBLIC;
DO $grant$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'app_user') THEN
    GRANT EXECUTE ON FUNCTION platform.known_browser(text, text), platform.browser_signed_in(text, text),
      platform.browser_failed(text, text, integer, integer, integer) TO app_user;
  END IF;
END
$grant$;
