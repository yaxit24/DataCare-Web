-- B420: the gold accounts 00003 / 00008 that 20261231174860_gold_accounts added stand where the company's SALES / PURCHASE
-- account stands.
--
-- That migration took the location of CO_MAST. A company made on the Company page of an older version has LC_CODE '00' there
-- while all its accounts stand at '01': the helps listed its new gold accounts, but the Party master did not open them from
-- '01'. Moved is only an account as that migration wrote it (code, name, group, main group) with nothing posted on it or
-- against it; a shop's own 00003 and every other account stay. A second run moves nothing. The migration role must see every
-- tenant despite FORCE ROW LEVEL SECURITY.
BEGIN;

DO $preflight$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_roles WHERE rolname=current_user AND (rolsuper OR rolbypassrls)
  ) THEN
    RAISE EXCEPTION 'gold account location repair requires a migration role with complete tenant visibility';
  END IF;
END
$preflight$;

SET LOCAL row_security=off;

UPDATE "AC_MAST" a SET "LC_CODE"=home.lc
  FROM (VALUES ('00003', 'SALES GOLD A/C', '25', '3', 'SALES'),
               ('00008', 'PURCHASE GOLD A/C', '30', '4', 'PURCHASE')) AS g(code, name, gr, main_gr, beside)
  JOIN (SELECT DISTINCT ON (s.tenant_id, s."CO_CODE", btrim(s."AC_CODE"))
               s.tenant_id, s."CO_CODE" AS co, btrim(s."AC_CODE") AS code, btrim(s."LC_CODE") AS lc
          FROM "AC_MAST" s
         WHERE btrim(s."AC_CODE") IN ('SALES', 'PURCHASE') AND coalesce(btrim(s."LC_CODE"), '') <> ''
         ORDER BY s.tenant_id, s."CO_CODE", btrim(s."AC_CODE"), s.row_id) home ON home.code=g.beside
 WHERE a.tenant_id=home.tenant_id AND a."CO_CODE"=home.co AND btrim(a."AC_CODE")=g.code
   AND btrim(a."AC_NAME")=g.name AND btrim(a."AC_GR")=g.gr AND btrim(a."AC_MAIN_GR")=g.main_gr
   AND btrim(a."LC_CODE") IS DISTINCT FROM home.lc
   AND NOT EXISTS (SELECT 1 FROM "AC_DATA" d
                    WHERE d.tenant_id=a.tenant_id AND d."CO_CODE"=a."CO_CODE"
                      AND (btrim(d."AC_CODE")=g.code OR btrim(d."LD_CODE")=g.code));

COMMIT;
