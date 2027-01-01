-- Phase B, S9a: the base of the customisation per shop.
--
-- A difference between shops is a row here, read in one place (apps/api/src/modules/shopConfig). Empty tables mean exactly
-- the program without them. "CO_CODE" stands in capitals because that is how the backup, the restore and the purge of a
-- company find the tables that belong to it (ops/backupManifest.ts, ops/companyPurge.ts).

CREATE TABLE "shop_config" (
  "row_id"    bigserial PRIMARY KEY,
  "tenant_id" varchar(24) NOT NULL,
  "CO_CODE"   varchar(2) NOT NULL,
  "kind"      varchar(20) NOT NULL,
  "key"       varchar(120) NOT NULL,
  "value"     jsonb NOT NULL,
  "version"   integer NOT NULL DEFAULT 1,
  CONSTRAINT "shop_config_kind_known"
    CHECK ("kind" IN ('field-rule','own-field','tag-pattern','message','report-view')),
  CONSTRAINT "shop_config_value_is_an_object" CHECK (jsonb_typeof("value") = 'object')
);
CREATE UNIQUE INDEX "shop_config_key" ON "shop_config" ("tenant_id", "CO_CODE", "kind", "key");

-- Who changed what. In small letters ("co_code"), so that a restore and a Company Reset leave the history alone.
CREATE TABLE "shop_config_log" (
  "row_id"     bigserial PRIMARY KEY,
  "tenant_id"  varchar(24) NOT NULL,
  "co_code"    varchar(2) NOT NULL,
  "kind"       varchar(20) NOT NULL,
  "key"        varchar(120) NOT NULL,
  "version"    integer NOT NULL,
  "before"     jsonb,
  "after"      jsonb,
  "changed_by" varchar(15) NOT NULL,
  "changed_at" timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX "shop_config_log_key" ON "shop_config_log" ("tenant_id", "co_code", "kind", "key", "row_id");

-- The differences of a shop's print from the standard one, by the name of the object.
CREATE TABLE "print_layout" (
  "row_id"       bigserial PRIMARY KEY,
  "tenant_id"    varchar(24) NOT NULL,
  "CO_CODE"      varchar(2) NOT NULL,
  "layout"       varchar(60) NOT NULL,
  "version"      integer NOT NULL,
  "base_version" varchar(40) NOT NULL,
  "patch"        jsonb NOT NULL,
  "state"        varchar(5) NOT NULL DEFAULT 'draft',
  CONSTRAINT "print_layout_state_known" CHECK ("state" IN ('draft','live','old')),
  CONSTRAINT "print_layout_patch_is_an_object" CHECK (jsonb_typeof("patch") = 'object')
);
CREATE UNIQUE INDEX "print_layout_version_key" ON "print_layout" ("tenant_id", "CO_CODE", "layout", "version");
CREATE UNIQUE INDEX "print_layout_one_live" ON "print_layout" ("tenant_id", "CO_CODE", "layout") WHERE "state" = 'live';

CREATE FUNCTION "shop_config_log_immutable"() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $function$
BEGIN
  -- Only the purge of a company that was deleted 30 days ago takes its history along (ops/companyPurge.ts).
  IF TG_OP = 'DELETE' AND coalesce(current_setting('app.allow_repair_purge', true), '') = 'on' THEN RETURN OLD; END IF;
  RAISE EXCEPTION 'shop_config_log is append-only';
END
$function$;
CREATE TRIGGER "shop_config_log_immutable_trg" BEFORE UPDATE OR DELETE ON "shop_config_log"
  FOR EACH ROW EXECUTE FUNCTION "shop_config_log_immutable"();

-- A version that was live keeps what it prints: old bills are printed again with it. Only its state may change.
CREATE FUNCTION "print_layout_live_immutable"() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $function$
BEGIN
  IF OLD."state" <> 'draft' AND (NEW."state" = 'draft'
     OR (OLD.tenant_id, OLD."CO_CODE", OLD."layout", OLD."version", OLD."base_version", OLD."patch")
        IS DISTINCT FROM (NEW.tenant_id, NEW."CO_CODE", NEW."layout", NEW."version", NEW."base_version", NEW."patch")) THEN
    RAISE EXCEPTION 'a print layout that was live is not changed; make a new version';
  END IF;
  RETURN NEW;
END
$function$;
CREATE TRIGGER "print_layout_live_immutable_trg" BEFORE UPDATE ON "print_layout"
  FOR EACH ROW EXECUTE FUNCTION "print_layout_live_immutable"();

DO $policy$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['shop_config','shop_config_log','print_layout'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY "tenant_isolation" ON %I USING (tenant_id::text = current_setting(''app.tenant_id'', true)) WITH CHECK (tenant_id::text = current_setting(''app.tenant_id'', true))', t);
  END LOOP;
END
$policy$;

-- The values of a shop's own fields (S9c): on party, item and tag, and on head and line of every voucher of the Lite menus.
-- A constant default, so no row is written again.
DO $custom$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['AC_MAST','ITEM_MAST','BAR_DATA','BAR_DETL','SL_DATA','SL_DETL','PR_DATA','PR_DETL',
    'SL_ORD_DATA','SL_ORD_DETL','APR_DATA','APR_DETL','CONTRA_DATA','CASH_DATA','BAR_CAN_DATA','BAR_CAN_DETL'] LOOP
    EXECUTE format('ALTER TABLE %I ADD COLUMN "custom" jsonb NOT NULL DEFAULT ''{}''::jsonb', t);
  END LOOP;
END
$custom$;
