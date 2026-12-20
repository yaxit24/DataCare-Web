-- Every company gets the hallmark expense account the desktop's purchase posts to (G48, MS_UPDATE.cs:19646).
--
-- Purc_Ledr debits a purchase's hallmark charge to 00096 HALLMARK EXP A/C (Ac_Ledr.cs:440, '00096',A.AC_CODE,0,HM_AMT),
-- the account the desktop's Old Field creates when it is missing (MS_UPDATE.cs:19646: AC_NAME 'HALLMARK EXP A/C', AC_SHORT
-- '', AC_GR '46', AC_MAIN_GR '6', AC_TYPE 'A', DATA_TRFR 'N', VISIT_TRAN 'AC', APP_TRFR 'N'). The web posted it to HMCHRG,
-- the hallmark INCOME account (00097). seedCompany.ts now creates the account as HMEXP (the web's role code for 00096,
-- dataImportLite.ts INSTALLER_ACCOUNTS) and the purchase debits it; a company provisioned before has no HMEXP, so this adds
-- it, with the desktop statement's columns, once per company (CO_MAST, one row per tenant and company) that has none, in the company's location as
-- provisioning writes its accounts. Nothing else is changed; a second run inserts nothing. The migration role must see
-- every tenant despite FORCE ROW LEVEL SECURITY.
BEGIN;

DO $preflight$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_roles WHERE rolname=current_user AND (rolsuper OR rolbypassrls)
  ) THEN
    RAISE EXCEPTION 'hallmark expense account backfill requires a migration role with complete tenant visibility';
  END IF;
END
$preflight$;

SET LOCAL row_security=off;

INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_SHORT","AC_GR","AC_MAIN_GR","AC_TYPE",
                      "DATA_TRFR","VISIT_TRAN","APP_TRFR")
SELECT c.tenant_id, c."CO_CODE", coalesce(nullif(btrim(c."LC_CODE"), ''), '01'),
       'HMEXP', 'HALLMARK EXP A/C', '', '46', '6', 'A', 'N', 'AC', 'N'
  FROM "CO_MAST" c
 WHERE coalesce(btrim(c."CO_CODE"), '') <> ''
   AND NOT EXISTS (SELECT 1 FROM "AC_MAST" a
                    WHERE a.tenant_id=c.tenant_id AND a."CO_CODE"=c."CO_CODE" AND btrim(a."AC_CODE") = 'HMEXP');

COMMIT;
