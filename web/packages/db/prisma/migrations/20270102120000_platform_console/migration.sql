-- Phase B, S5: what our own console may ask and do beyond the tables of schema `platform`. Each function takes the shop as
-- an argument, so none of them is for app_user. They answer counts, dates and names of users, and nothing of the books.

-- How much each shop is used. One shop after the other, because the tables are read under their row security.
CREATE FUNCTION platform.shop_use(p_tenants text[])
RETURNS TABLE (tenant_id text, companies integer, users integer, last_used_at timestamptz, days_used integer)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $function$
DECLARE
  v_scope text := current_setting('app.tenant_id', true);
  v_tenant text;
BEGIN
  FOR v_tenant IN SELECT s.tenant_id FROM platform.shop s WHERE s.tenant_id = ANY (p_tenants) LOOP
    PERFORM set_config('app.tenant_id', v_tenant, true);
    RETURN QUERY SELECT v_tenant,
      (SELECT count(DISTINCT c."CO_CODE")::int FROM public."CO_MAST" c WHERE c.tenant_id = v_tenant),
      (SELECT count(DISTINCT upper(l."LOGIN_NAME"))::int FROM public."LOGIN_MAST" l
        WHERE l.tenant_id = v_tenant AND l."LOGIN_ACTIVE" = 'Y'),
      (SELECT max(a.last_used_at) FROM public.auth_session a WHERE a.tenant_id = v_tenant),
      (SELECT count(DISTINCT (a.created_at AT TIME ZONE 'Asia/Kolkata')::date)::int FROM public.auth_session a
        WHERE a.tenant_id = v_tenant AND a.created_at > clock_timestamp() - interval '30 days');
  END LOOP;
  PERFORM set_config('app.tenant_id', coalesce(v_scope, ''), true);
END
$function$;

-- The administrators of one shop, by the name they sign in with.
CREATE FUNCTION platform.shop_administrators(p_tenant text)
RETURNS TABLE (login text, companies text, paused boolean, must_change boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $function$
DECLARE
  v_scope text := current_setting('app.tenant_id', true);
BEGIN
  PERFORM set_config('app.tenant_id', p_tenant, true);
  RETURN QUERY
    SELECT n.login::text, string_agg(DISTINCT l."CO_CODE"::text, ', '),
           bool_or(coalesce(l."LOGIN_BLOCKED_UNTIL", '-infinity') >= '9999-12-31T00:00:00Z'),
           bool_or(l."PASSWORD_RESET_REQUIRED" = 'Y')
      FROM platform.login n
      JOIN public."LOGIN_MAST" l ON l.tenant_id = n.tenant_id AND upper(l."LOGIN_NAME") = upper(n.login_name)
     WHERE n.tenant_id = p_tenant AND n.released_at IS NULL
       AND l."LOGIN_ACTIVE" = 'Y' AND upper(coalesce(l."LOGIN_CATG", '')) LIKE 'A%'
     GROUP BY n.login ORDER BY n.login;
  PERFORM set_config('app.tenant_id', coalesce(v_scope, ''), true);
END
$function$;

-- A new password for an administrator who is locked out: in every company of the shop where the name stands, to be changed
-- at the next sign-in. It ends the sessions of the name; a pause stays. False when the shop has no such administrator.
CREATE FUNCTION platform.new_password(p_tenant text, p_login text, p_hash text, p_actor text, p_reason text) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $function$
DECLARE
  v_scope text := current_setting('app.tenant_id', true);
  v_name text;
BEGIN
  IF p_hash NOT LIKE '$argon2id$%' THEN RAISE EXCEPTION 'not a password hash'; END IF;
  IF btrim(coalesce(p_reason, '')) = '' THEN RAISE EXCEPTION 'who asked must be said'; END IF;
  IF NOT EXISTS (SELECT 1 FROM platform.shop_administrators(p_tenant) a WHERE a.login = p_login) THEN
    RETURN false;
  END IF;
  SELECT n.login_name INTO v_name FROM platform.login n WHERE n.login = p_login AND n.tenant_id = p_tenant;
  PERFORM set_config('app.tenant_id', p_tenant, true);
  UPDATE public."LOGIN_MAST" l
     SET "LOGIN_PWD" = p_hash, "PASSWORD_RESET_REQUIRED" = 'Y', "PASSWORD_CHANGED_AT" = clock_timestamp(),
         "FAILED_LOGIN_COUNT" = 0,
         "LOGIN_BLOCKED_UNTIL" = CASE WHEN l."LOGIN_BLOCKED_UNTIL" >= '9999-12-31T00:00:00Z' THEN l."LOGIN_BLOCKED_UNTIL" END
   WHERE l.tenant_id = p_tenant AND upper(l."LOGIN_NAME") = upper(v_name) AND l."LOGIN_ACTIVE" = 'Y';
  UPDATE public.auth_session a SET revoked_at = clock_timestamp(), revoke_reason = 'password-reset'
   WHERE a.tenant_id = p_tenant AND upper(a.login_name) = upper(v_name) AND a.revoked_at IS NULL;
  PERFORM set_config('app.tenant_id', coalesce(v_scope, ''), true);
  INSERT INTO platform.event (tenant_id, actor, action, detail)
  VALUES (p_tenant, p_actor, 'password-reset', jsonb_build_object('login', p_login, 'reason', p_reason));
  RETURN true;
END
$function$;

REVOKE ALL ON FUNCTION platform.shop_use(text[]), platform.shop_administrators(text),
  platform.new_password(text, text, text, text, text) FROM PUBLIC;
-- The roles and their rights are in packages/db/setup_roles.sql; here the console's, for a database that has the role already.
DO $grant$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'platform_user') THEN
    GRANT EXECUTE ON FUNCTION platform.shop_use(text[]), platform.shop_administrators(text),
      platform.new_password(text, text, text, text, text) TO platform_user;
  END IF;
END
$grant$;
