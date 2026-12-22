-- The day book's cash row names the party in AC_CODE and the cash account in LD_CODE (CRC-088, CPY-085).
--
-- Cash_Rojmel writes `A.AC_CODE,B.AC_CODE` for the row of the cash movement, type 01 of a receipt and 04 of a payment
-- (Ac_Rojmel.cs:181, :187). The web wrote the two the other way round. No Lite report reads the codes of this row; amounts
-- and names were right. Without this change Data Refresh would report every saved cash voucher as different.
--
-- A row is turned round only when its own CASH_DATA row proves it: LD_CODE is that row's party and AC_CODE is not. Type 01
-- is matched on inward vouchers and 04 on outward ones, so the kasar row a bank receipt keeps under type 04 is not touched.
-- A second run matches nothing. The migration role must see every tenant despite FORCE ROW LEVEL SECURITY.
BEGIN;

DO $preflight$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_roles WHERE rolname=current_user AND (rolsuper OR rolbypassrls)
  ) THEN
    RAISE EXCEPTION 'cash day book backfill requires a migration role with complete tenant visibility';
  END IF;
END
$preflight$;

SET LOCAL row_security=off;

UPDATE "ROJ_MEL_DATA" r
   SET "AC_CODE" = r."LD_CODE", "LD_CODE" = r."AC_CODE"
  FROM "CASH_DATA" c
 WHERE c.tenant_id=r.tenant_id AND c."CO_CODE"=r."CO_CODE" AND c."LC_CODE"=r."LC_CODE" AND c."CO_YEAR"=r."CO_YEAR"
   AND c."CO_BOOK"=r."CO_BOOK" AND c."VCH_NO"=r."VCH_NO"
   AND (   (substring(r."LEDR_KEY" from 22 for 2)='01' AND upper(btrim(coalesce(c."INOUT_TYPE",'')))='I')
        OR (substring(r."LEDR_KEY" from 22 for 2)='04' AND upper(btrim(coalesce(c."INOUT_TYPE",'')))='O'))
   AND btrim(substring(r."LEDR_KEY" from 24)) = c."SR_NO"::int::text
   AND coalesce(c."REC_AMT",0) <> 0
   AND btrim(coalesce(r."LD_CODE",'')) = btrim(c."AC_CODE")
   AND btrim(coalesce(r."AC_CODE",'')) NOT IN ('', btrim(c."AC_CODE"));

COMMIT;
