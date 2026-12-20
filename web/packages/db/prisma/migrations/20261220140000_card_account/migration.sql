-- Every company gets the desktop's card account, so the Sales card help lists BANK A/C and CARD A/C (B246).
--
-- The Sales totals grid's card row opens MS_HELP over AC_GR 02/19/22/23 (TR_SALE.cs:18630), and the installer chart has
-- 00040 CARD A/C in group 19 SUNDRY D/R - CARDS beside 00075 BANK A/C in group 22 (AC_MAST.json: AC_SHORT '', AC_MAIN_GR
-- '2', AC_GST_TYPE 'L', AC_TYPE 'A', DATA_TRFR 'N', VISIT_TRAN 'AC', APP_TRFR 'N'); a card sale debits the account picked
-- (SL_DATA.CARD_AC, Sales_Ledr legs 17/18, Ac_Ledr.cs:120-122). The web company had no group-19 account, so its card
-- help listed BANK only and the card leg went to BANK. seedCompany.ts now creates the account as CARD (the web's role
-- code for 00040, dataImportLite.ts INSTALLER_ACCOUNTS); a company provisioned before has none, so this adds it, with the
-- installer row's columns, once per company (CO_MAST, one row per tenant and company) that has no CARD, in the company's
-- location as provisioning writes its accounts. Nothing else is changed; a second run inserts nothing. The migration role
-- must see every tenant despite FORCE ROW LEVEL SECURITY.
BEGIN;

DO $preflight$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_roles WHERE rolname=current_user AND (rolsuper OR rolbypassrls)
  ) THEN
    RAISE EXCEPTION 'card account backfill requires a migration role with complete tenant visibility';
  END IF;
END
$preflight$;

SET LOCAL row_security=off;

INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_SHORT","AC_GR","AC_MAIN_GR","AC_GST_TYPE",
                      "AC_TYPE","DATA_TRFR","VISIT_TRAN","APP_TRFR")
SELECT c.tenant_id, c."CO_CODE", coalesce(nullif(btrim(c."LC_CODE"), ''), '01'),
       'CARD', 'CARD A/C', '', '19', '2', 'L', 'A', 'N', 'AC', 'N'
  FROM "CO_MAST" c
 WHERE coalesce(btrim(c."CO_CODE"), '') <> ''
   AND NOT EXISTS (SELECT 1 FROM "AC_MAST" a
                    WHERE a.tenant_id=c.tenant_id AND a."CO_CODE"=c."CO_CODE" AND btrim(a."AC_CODE") = 'CARD');

COMMIT;
