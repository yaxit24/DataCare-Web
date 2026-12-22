-- Every company gets the desktop's cash purchase party 00050, so a counter purchase can be entered.
--
-- The desktop knows the cash purchase party by its code alone (TR_PURC.cs:11590-11604, :13285, :15087-15090, :15271): books
-- 037 and 038 start with it, its name is typed, and its bill is paid in full in cash. Its new company copies the account
-- from the installer chart (MS_YEAR.cs:1515-1520, :1560: AC_CODE below 101; AC_MAST.json 00050 CASH PURCHASE A/C, group 05,
-- main group 1, AC_GST_TYPE 'L'). The web company had no such account, so a purchase of 00050 was refused. seedCompany.ts
-- now creates it; a company provisioned before has none, so this adds it once per company (CO_MAST) without a 00050, in
-- the company's location. Nothing else is changed; a second run inserts nothing. The migration role must see every tenant
-- despite FORCE ROW LEVEL SECURITY.
BEGIN;

DO $preflight$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_roles WHERE rolname=current_user AND (rolsuper OR rolbypassrls)
  ) THEN
    RAISE EXCEPTION 'cash purchase account backfill requires a migration role with complete tenant visibility';
  END IF;
END
$preflight$;

SET LOCAL row_security=off;

INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_SHORT","AC_GR","AC_MAIN_GR","AC_GST_TYPE",
                      "AC_TYPE","DATA_TRFR","VISIT_TRAN","APP_TRFR")
SELECT c.tenant_id, c."CO_CODE", coalesce(nullif(btrim(c."LC_CODE"), ''), '01'),
       '00050', 'CASH PURCHASE A/C', '', '05', '1', 'L', 'A', 'N', 'AC', 'N'
  FROM "CO_MAST" c
 WHERE coalesce(btrim(c."CO_CODE"), '') <> ''
   AND NOT EXISTS (SELECT 1 FROM "AC_MAST" a
                    WHERE a.tenant_id=c.tenant_id AND a."CO_CODE"=c."CO_CODE" AND btrim(a."AC_CODE") = '00050');

COMMIT;
