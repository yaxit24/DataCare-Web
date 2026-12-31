-- O7 (owner decision, 31 Dec): every company gets the installer's 00003 SALES GOLD A/C and 00008 PURCHASE GOLD A/C.
--
-- The desktop's installer chart has both beside the silver pair (AC_MAST.json: 00003 group 25 main group 3, 00008 group 30
-- main group 4, AC_GST_TYPE 'L'), its gold groups and gold books link them (GROUP_MAST SALE_AC / PURC_AC, BOOK_DETL SR_NO 1)
-- and the Group master's Sales Ac / Purchase Ac helps list them (MS_GROUP.cs:2195-2290, groups 25 and 30). A company the
-- web provisioned had SALES A/C and PURCHASE A/C in their place, so the helps showed the silver accounts and no gold ones.
-- seedCompany.ts now creates both; a company provisioned before has neither, so this adds them once per company (CO_MAST)
-- that lacks the code, in the company's location. Only rows are added: no posting, account, group or book link is changed,
-- so everything already linked to SALES or PURCHASE stays there. A second run inserts nothing. The migration role must see
-- every tenant despite FORCE ROW LEVEL SECURITY.
BEGIN;

DO $preflight$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_roles WHERE rolname=current_user AND (rolsuper OR rolbypassrls)
  ) THEN
    RAISE EXCEPTION 'gold account backfill requires a migration role with complete tenant visibility';
  END IF;
END
$preflight$;

SET LOCAL row_security=off;

INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_SHORT","AC_GR","AC_MAIN_GR","AC_GST_TYPE",
                      "AC_TYPE","DATA_TRFR","VISIT_TRAN","APP_TRFR")
SELECT c.tenant_id, c."CO_CODE", coalesce(nullif(btrim(c."LC_CODE"), ''), '01'),
       g.code, g.name, '', g.gr, g.main_gr, 'L', 'A', 'N', 'AC', 'N'
  FROM "CO_MAST" c
 CROSS JOIN (VALUES ('00003', 'SALES GOLD A/C', '25', '3'),
                    ('00008', 'PURCHASE GOLD A/C', '30', '4')) AS g(code, name, gr, main_gr)
 WHERE coalesce(btrim(c."CO_CODE"), '') <> ''
   AND NOT EXISTS (SELECT 1 FROM "AC_MAST" a
                    WHERE a.tenant_id=c.tenant_id AND a."CO_CODE"=c."CO_CODE" AND btrim(a."AC_CODE") = g.code);

COMMIT;
