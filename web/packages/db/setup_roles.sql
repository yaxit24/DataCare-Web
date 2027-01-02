-- Runtime role for the app (RLS only enforces for NON-superusers). Idempotent.
-- Required invocation:
--   psql "$MIGRATE_DATABASE_URL" -v ON_ERROR_STOP=1 -v app_password="$APP_DB_PASSWORD" -f packages/db/setup_roles.sql
\if :{?app_password}
\else
  \echo 'setup_roles.sql requires -v app_password=...'
  \set app_password ''
\endif

-- Deliberately fail before changing the role when an empty/weak bootstrap secret is supplied.
SELECT CASE WHEN length(:'app_password') >= 16 THEN 1 ELSE 1 / 0 END AS password_length_ok;

DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'app_user') THEN
    CREATE ROLE app_user LOGIN;
  END IF;
END
$$;

-- format(%L) quotes the psql literal safely; the secret is never committed to this file.
SELECT format(
  'ALTER ROLE app_user WITH LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS',
  :'app_password'
) \gexec

SELECT format('GRANT CONNECT ON DATABASE %I TO app_user', current_database()) \gexec
GRANT USAGE ON SCHEMA public TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO app_user;
-- A print layout that was live is never changed; only its state is (S9a).
REVOKE UPDATE ON public.print_layout FROM app_user;
GRANT UPDATE ("state") ON public.print_layout TO app_user;
REVOKE UPDATE, DELETE, TRUNCATE ON TABLE "audit_log" FROM app_user;
GRANT SELECT, INSERT ON TABLE "audit_log" TO app_user;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO app_user;
GRANT EXECUTE ON FUNCTION public.datacare_advance_owned_sequence(regclass,name) TO app_user;
GRANT EXECUTE ON FUNCTION public.datacare_refresh_statistics() TO app_user;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app_user;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO app_user;

-- The schema of the service (APP_MODE=saas): app_user calls the functions named here and sees no table.
REVOKE ALL ON ALL TABLES IN SCHEMA platform FROM app_user;
GRANT USAGE ON SCHEMA platform TO app_user;
GRANT EXECUTE ON FUNCTION platform.find_login(text), platform.this_shop(), platform.this_shop_logins(),
  platform.take_turn(text), platform.known_browser(text, text), platform.browser_signed_in(text, text),
  platform.browser_failed(text, text, integer, integer, integer),
  platform.sign_up_shop(text, text, text, text, text, integer, integer, text) TO app_user;

-- platform_user: our own console. The sign-up is app_user's, because one transaction makes the shop and its books. It sees the shops and the sign-in names, and no table of a shop's books.
-- It can sign in only once it is given a password: -v platform_password=...
\if :{?platform_password}
\else
  \set platform_password ''
\endif
SELECT CASE WHEN length(:'platform_password') = 0 OR length(:'platform_password') >= 16 THEN 1 ELSE 1 / 0 END
  AS platform_password_ok;
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'platform_user') THEN
    CREATE ROLE platform_user NOLOGIN;
  END IF;
END
$$;
ALTER ROLE platform_user NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
SELECT format('ALTER ROLE platform_user WITH LOGIN PASSWORD %L', :'platform_password')
 WHERE :'platform_password' <> '' \gexec
SELECT format('GRANT CONNECT ON DATABASE %I TO platform_user', current_database()) \gexec
GRANT USAGE ON SCHEMA platform TO platform_user;
GRANT SELECT, INSERT, UPDATE ON platform.shop, platform.contact, platform.operator, platform.operator_session,
  platform.invite TO platform_user;
GRANT SELECT ON platform.login TO platform_user;
GRANT SELECT, INSERT ON platform.event TO platform_user;
GRANT EXECUTE ON FUNCTION platform.free_login(text), platform.shop_use(text[]), platform.shop_administrators(text),
  platform.new_password(text, text, text, text, text) TO platform_user;
