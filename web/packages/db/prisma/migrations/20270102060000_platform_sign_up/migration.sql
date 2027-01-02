-- Phase B, S2: a new shop made on the sign-up page (APP_MODE=saas).
--
-- The API enters the shop, its company, books, masters and first user in one transaction as `app_user`, which has no right
-- on a table of this schema. So the shop itself is entered by the function below, for the tenant of the transaction only.

-- An invitation: a code we give somebody, good for one shop. Only its SHA-256 is kept.
CREATE TABLE platform.invite (
  code_hash  char(64) PRIMARY KEY CHECK (code_hash ~ '^[0-9a-f]{64}$'),
  note       varchar(120) NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  expires_at timestamptz NOT NULL,
  used_at    timestamptz,
  tenant_id  varchar(24) REFERENCES platform.shop (tenant_id),
  CONSTRAINT invite_used_by_a_shop CHECK ((used_at IS NULL) = (tenant_id IS NULL))
);

-- From which addresses shops were made in the last day, for the limit per address. The address itself is not kept, only the
-- API's keyed hash of it, and a row is gone after a day.
CREATE TABLE platform.sign_up_address (
  address_hash char(64) NOT NULL,
  at           timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX sign_up_address_idx ON platform.sign_up_address (address_hash, at);

-- Enters the shop of this transaction; it is active at once and has no end date (owner decision, 2 Jan 2027). Answers
-- 'made', 'invite' (the code is unknown, used or too old) or 'busy' (so many shops were made in the last day already, from
-- this address or over all). Without a code there is no invitation to check: whether one is needed is decided by
-- SIGNUP_MODE in the API. An invited shop is not counted, we asked for it.
CREATE FUNCTION platform.sign_up_shop(
  p_shop_name text, p_mobile text, p_email text, p_code_hash text,
  p_address_hash text, p_most_of_address integer, p_most_in_a_day integer, p_terms_date text
) RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $function$
DECLARE
  v_tenant text := current_setting('app.tenant_id', true);
  v_day_ago timestamptz := clock_timestamp() - interval '1 day';
BEGIN
  -- Only a tenant of the sign-up's own form, so that no tenant that is there already can be made a shop from here.
  IF v_tenant IS NULL OR v_tenant !~ '^s[0-9a-f]{23}$' THEN RAISE EXCEPTION 'not a tenant of the sign-up'; END IF;
  IF p_code_hash IS NOT NULL THEN
    PERFORM 1 FROM platform.invite
      WHERE code_hash = p_code_hash AND used_at IS NULL AND expires_at > clock_timestamp() FOR UPDATE;
    IF NOT FOUND THEN RETURN 'invite'; END IF;
  ELSE
    DELETE FROM platform.sign_up_address WHERE at < v_day_ago;
    IF (SELECT count(*) FROM platform.sign_up_address WHERE address_hash = p_address_hash) >= p_most_of_address
       OR (SELECT count(*) FROM platform.event
            WHERE action = 'shop-signed-up' AND at > v_day_ago AND detail->>'invited' = 'false') >= p_most_in_a_day THEN
      RETURN 'busy';
    END IF;
    INSERT INTO platform.sign_up_address (address_hash) VALUES (p_address_hash);
  END IF;
  INSERT INTO platform.shop (tenant_id, shop_name, status, plan) VALUES (v_tenant, btrim(p_shop_name), 'active', 'free');
  INSERT INTO platform.contact (tenant_id, kind, value)
  SELECT v_tenant, c.kind, btrim(c.value)
    FROM (VALUES ('mobile', p_mobile), ('email', p_email)) c (kind, value) WHERE coalesce(btrim(c.value), '') <> '';
  IF p_code_hash IS NOT NULL THEN
    UPDATE platform.invite SET used_at = clock_timestamp(), tenant_id = v_tenant WHERE code_hash = p_code_hash;
  END IF;
  INSERT INTO platform.event (tenant_id, actor, action, detail)
  VALUES (v_tenant, 'sign-up', 'shop-signed-up',
          jsonb_build_object('invited', p_code_hash IS NOT NULL, 'terms', p_terms_date));
  RETURN 'made';
END
$function$;
CREATE INDEX event_action_idx ON platform.event (action, at);

REVOKE ALL ON platform.invite, platform.sign_up_address FROM PUBLIC;
REVOKE ALL ON FUNCTION platform.sign_up_shop(text, text, text, text, text, integer, integer, text) FROM PUBLIC;
DO $grant$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'app_user') THEN
    GRANT EXECUTE ON FUNCTION platform.sign_up_shop(text, text, text, text, text, integer, integer, text) TO app_user;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'platform_user') THEN
    GRANT SELECT, INSERT, UPDATE ON platform.invite TO platform_user;
  END IF;
END
$grant$;
