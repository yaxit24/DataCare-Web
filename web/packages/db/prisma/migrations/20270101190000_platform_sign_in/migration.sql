-- Phase B, S1: many shops in one database, and a sign-in by username and password alone (APP_MODE=saas).
--
-- The schema `platform` belongs to the service, not to a shop: `app_user` has no right on any table in it and reaches it
-- only through the functions at the end, which take the shop from `app.tenant_id` and never from an argument. The one
-- exception is the sign-in, which asks for one exact name. A database without a row in platform.shop (APP_MODE=single)
-- works as before: every function and trigger here then does nothing.
CREATE SCHEMA IF NOT EXISTS platform;
REVOKE ALL ON SCHEMA platform FROM PUBLIC;

CREATE TABLE platform.shop (
  tenant_id     varchar(24) PRIMARY KEY,
  shop_name     varchar(120) NOT NULL,
  status        text NOT NULL DEFAULT 'trialing',
  plan          text NOT NULL DEFAULT 'trial',
  trial_ends_at timestamptz,
  paid_until    timestamptz,
  -- The database the shop lives in, so that a large shop can move to its own later.
  home          text NOT NULL DEFAULT 'main',
  -- Kept for a shop outside India; the code reads one clock for all shops today.
  time_zone     text NOT NULL DEFAULT 'Asia/Kolkata',
  created_at    timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT shop_tenant_form CHECK (tenant_id ~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,23}$'),
  CONSTRAINT shop_name_given CHECK (btrim(shop_name) <> ''),
  CONSTRAINT shop_status_known
    CHECK (status IN ('trialing','active','grace','read_only','suspended','closed'))
);

-- One row per shop and user name. `login` is what is typed at the sign-in, unique over all shops. A name given up, or a
-- user switched off, keeps its row with `released_at`: the name stays with the shop, so its own backup can come back.
CREATE TABLE platform.login (
  login         varchar(255) PRIMARY KEY,
  tenant_id     varchar(24) NOT NULL REFERENCES platform.shop (tenant_id),
  -- The company whose LOGIN_MAST row holds the password. Opening another company does not change it.
  login_co_code varchar(2) NOT NULL,
  login_name    varchar(255) NOT NULL,
  released_at   timestamptz,
  created_at    timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT login_form CHECK (login = lower(btrim(login)) AND login <> '')
);
CREATE UNIQUE INDEX login_shop_name_key ON platform.login (tenant_id, upper(login_name));

CREATE TABLE platform.contact (
  tenant_id   varchar(24) NOT NULL REFERENCES platform.shop (tenant_id),
  kind        text NOT NULL CHECK (kind IN ('mobile','email')),
  value       varchar(254) NOT NULL CHECK (btrim(value) <> ''),
  verified_at timestamptz,
  created_at  timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, kind)
);

CREATE TABLE platform.operator (
  operator_id   bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name          varchar(60) NOT NULL,
  password_hash varchar(255) NOT NULL,
  active        boolean NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE UNIQUE INDEX operator_name_key ON platform.operator (lower(name));

CREATE TABLE platform.operator_session (
  token_hash  char(64) PRIMARY KEY,
  operator_id bigint NOT NULL REFERENCES platform.operator (operator_id),
  created_at  timestamptz NOT NULL DEFAULT clock_timestamp(),
  expires_at  timestamptz NOT NULL,
  revoked_at  timestamptz
);

CREATE TABLE platform.event (
  event_id  bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  at        timestamptz NOT NULL DEFAULT clock_timestamp(),
  tenant_id varchar(24),
  actor     varchar(80) NOT NULL,
  action    varchar(60) NOT NULL,
  detail    jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX event_shop_idx ON platform.event (tenant_id, at);

CREATE FUNCTION platform.refuse_event_change() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $function$
BEGIN
  RAISE EXCEPTION 'platform.event is append-only';
END
$function$;
CREATE TRIGGER event_append_only BEFORE UPDATE OR DELETE ON platform.event
  FOR EACH ROW EXECUTE FUNCTION platform.refuse_event_change();
CREATE TRIGGER event_no_truncate BEFORE TRUNCATE ON platform.event
  FOR EACH STATEMENT EXECUTE FUNCTION platform.refuse_event_change();

-- When a piece of work of a whole database was last done (see take_turn).
CREATE TABLE platform.turn (
  name varchar(40) PRIMARY KEY,
  at   timestamptz NOT NULL
);

-- A free name like the wanted one, no longer than User Create takes (MS_USER.cs, 15 letters): ramesh2, ramesh3, and after a
-- few tries a random number, so that a common name does not count through thousands of shops.
CREATE FUNCTION platform.free_login(p_wanted text) RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $function$
DECLARE
  -- Only letters and digits, so that the suggestion can be read in a message and typed on any keyboard.
  v_stem text := coalesce(nullif(regexp_replace(lower(p_wanted), '[^a-z0-9]', '', 'g'), ''), 'user');
  v_tail text;
  v_try text;
BEGIN
  FOR i IN 2..60 LOOP
    v_tail := CASE WHEN i < 10 THEN i::text
                   WHEN i < 30 THEN (100 + floor(random() * 900))::int::text
                   ELSE (100000 + floor(random() * 900000))::int::text END;
    v_try := left(v_stem, 15 - length(v_tail)) || v_tail;
    IF NOT EXISTS (SELECT 1 FROM platform.login WHERE login = v_try) THEN
      RETURN v_try;
    END IF;
  END LOOP;
  RAISE EXCEPTION 'no free login name found';
END
$function$;

-- Brings platform.login in line with the LOGIN_MAST rows of one name of one shop.
-- A name another shop has: refused with SQLSTATE DCL01 and a free name in the message, which User Create shows. Work that
-- must not stop there (a restore, a shop taken over from a single installation) sets app.login_clash='rename' in its
-- transaction; the sign-in name then differs from LOGIN_NAME.
CREATE FUNCTION platform.keep_login(p_tenant text, p_name text) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $function$
DECLARE
  v_companies text[];
  v_name text;
  v_login text := lower(btrim(p_name));
  v_company text;
  v_had boolean;
  v_scope text := current_setting('app.tenant_id', true);
BEGIN
  IF coalesce(btrim(p_name), '') = '' THEN RETURN; END IF;
  -- The owner of the tables reads LOGIN_MAST under its row security like everybody else.
  PERFORM set_config('app.tenant_id', p_tenant, true);
  SELECT array_agg("CO_CODE"::text ORDER BY "CO_CODE", row_id), min("LOGIN_NAME"::text)
    INTO v_companies, v_name
    FROM public."LOGIN_MAST"
   WHERE tenant_id = p_tenant AND upper("LOGIN_NAME") = upper(p_name)
     AND "LOGIN_ACTIVE" = 'Y' AND "CO_CODE" IS NOT NULL;
  PERFORM set_config('app.tenant_id', coalesce(v_scope, ''), true);

  SELECT login_co_code INTO v_company
    FROM platform.login WHERE tenant_id = p_tenant AND upper(login_name) = upper(p_name) FOR UPDATE;
  v_had := FOUND;

  IF v_companies IS NULL THEN
    IF v_had THEN
      UPDATE platform.login SET released_at = clock_timestamp()
       WHERE tenant_id = p_tenant AND upper(login_name) = upper(p_name) AND released_at IS NULL;
    END IF;
    RETURN;
  END IF;

  IF v_had THEN
    UPDATE platform.login
       SET released_at = NULL,
           login_name = v_name,
           login_co_code = CASE WHEN login_co_code = ANY (v_companies) THEN login_co_code ELSE v_companies[1] END
     WHERE tenant_id = p_tenant AND upper(login_name) = upper(p_name)
       AND (released_at IS NOT NULL OR login_name <> v_name OR NOT login_co_code = ANY (v_companies));
    RETURN;
  END IF;

  LOOP
    INSERT INTO platform.login (login, tenant_id, login_co_code, login_name)
    VALUES (v_login, p_tenant, v_companies[1], v_name)
    ON CONFLICT DO NOTHING;
    EXIT WHEN FOUND;
    -- The same name made at the same moment in another company of this shop: it is this shop's name already.
    IF EXISTS (SELECT 1 FROM platform.login WHERE tenant_id = p_tenant AND upper(login_name) = upper(p_name)) THEN
      RETURN;
    END IF;
    IF coalesce(current_setting('app.login_clash', true), '') <> 'rename' THEN
      RAISE EXCEPTION 'login-taken:%;', platform.free_login(v_login) USING ERRCODE = 'DCL01';
    END IF;
    v_login := platform.free_login(v_login);
  END LOOP;
END
$function$;

CREATE FUNCTION platform.login_mast_changed() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $function$
BEGIN
  IF TG_OP <> 'INSERT' AND EXISTS (SELECT 1 FROM platform.shop WHERE tenant_id = OLD.tenant_id) THEN
    PERFORM platform.keep_login(OLD.tenant_id, OLD."LOGIN_NAME");
  END IF;
  IF TG_OP = 'INSERT'
     OR (TG_OP = 'UPDATE' AND (OLD.tenant_id, upper(OLD."LOGIN_NAME")) IS DISTINCT FROM (NEW.tenant_id, upper(NEW."LOGIN_NAME")))
  THEN
    IF EXISTS (SELECT 1 FROM platform.shop WHERE tenant_id = NEW.tenant_id) THEN
      PERFORM platform.keep_login(NEW.tenant_id, NEW."LOGIN_NAME");
    END IF;
  END IF;
  RETURN NULL;
END
$function$;
-- A constraint trigger, so that a restore can put it off to its end (SET CONSTRAINTS ... DEFERRED): it takes a company's
-- users out and puts them back, and in between the password would move to another company's row of the same name.
CREATE CONSTRAINT TRIGGER login_mast_platform_login
  AFTER INSERT OR DELETE OR UPDATE OF tenant_id, "CO_CODE", "LOGIN_NAME", "LOGIN_ACTIVE" ON public."LOGIN_MAST"
  DEFERRABLE INITIALLY IMMEDIATE
  FOR EACH ROW EXECUTE FUNCTION platform.login_mast_changed();

-- A shop entered for a tenant that has users already (a single installation moving in).
CREATE FUNCTION platform.shop_created() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $function$
DECLARE
  v_scope text := current_setting('app.tenant_id', true);
  v_names text[];
  v_name text;
BEGIN
  PERFORM set_config('app.tenant_id', NEW.tenant_id, true);
  SELECT array_agg(name ORDER BY name) INTO v_names
    FROM (SELECT DISTINCT upper("LOGIN_NAME") AS name FROM public."LOGIN_MAST"
           WHERE tenant_id = NEW.tenant_id AND coalesce(btrim("LOGIN_NAME"), '') <> '') n;
  PERFORM set_config('app.tenant_id', coalesce(v_scope, ''), true);
  FOREACH v_name IN ARRAY coalesce(v_names, '{}') LOOP
    PERFORM platform.keep_login(NEW.tenant_id, v_name);
  END LOOP;
  RETURN NULL;
END
$function$;
CREATE TRIGGER shop_takes_its_logins AFTER INSERT ON platform.shop
  FOR EACH ROW EXECUTE FUNCTION platform.shop_created();

-- ---- What app_user may call ------------------------------------------------------------------------------------------

-- The sign-in: one exact name, one row or none.
CREATE FUNCTION platform.find_login(p_login text)
RETURNS TABLE (tenant_id text, login_co_code text, login_name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $function$
  SELECT l.tenant_id::text, l.login_co_code::text, l.login_name::text
    FROM platform.login l
   WHERE l.login = lower(btrim(p_login)) AND l.released_at IS NULL
$function$;

-- The shop of this transaction. No row: this tenant is no shop of the service (APP_MODE=single).
CREATE FUNCTION platform.this_shop()
RETURNS TABLE (shop_name text, status text, plan text, trial_ends_at timestamptz, paid_until timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $function$
  SELECT s.shop_name::text, s.status, s.plan, s.trial_ends_at, s.paid_until
    FROM platform.shop s WHERE s.tenant_id = current_setting('app.tenant_id', true)
$function$;

-- The sign-in names of this shop's users, for User Create.
CREATE FUNCTION platform.this_shop_logins()
RETURNS TABLE (login_name text, login text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $function$
  SELECT l.login_name::text, l.login::text
    FROM platform.login l
   WHERE l.tenant_id = current_setting('app.tenant_id', true) AND l.released_at IS NULL
   ORDER BY l.login_name
$function$;

-- True when this shop may do a piece of work that loads the whole database, at most once in ten minutes over all shops. A
-- tenant that is no shop of the service has the database to itself and always may.
CREATE FUNCTION platform.take_turn(p_name text) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $function$
BEGIN
  IF p_name NOT IN ('statistics') THEN RAISE EXCEPTION 'unknown turn'; END IF;
  IF NOT EXISTS (SELECT 1 FROM platform.shop WHERE tenant_id = current_setting('app.tenant_id', true)) THEN
    RETURN true;
  END IF;
  INSERT INTO platform.turn AS t (name, at) VALUES (p_name, clock_timestamp())
  ON CONFLICT (name) DO UPDATE SET at = excluded.at WHERE t.at < clock_timestamp() - interval '10 minutes';
  RETURN FOUND;
END
$function$;

REVOKE ALL ON ALL TABLES IN SCHEMA platform FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA platform FROM PUBLIC;
-- The roles and their rights are in packages/db/setup_roles.sql; here app_user's, for a database that has the role already.
DO $grant$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'app_user') THEN
    GRANT USAGE ON SCHEMA platform TO app_user;
    GRANT EXECUTE ON FUNCTION platform.find_login(text), platform.this_shop(), platform.this_shop_logins(),
      platform.take_turn(text) TO app_user;
  END IF;
END
$grant$;
