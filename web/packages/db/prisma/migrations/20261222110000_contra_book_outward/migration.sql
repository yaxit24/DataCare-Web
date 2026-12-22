-- The web-provisioned Contra book 'CON' takes the direction of the desktop's contra book, 'O', and its saved vouchers get
-- the ledger legs they never had (CON-066).
--
-- Contra_Ledr inserts the AC_DATA legs of a contra voucher only WHERE MAIN_BOOK = 'CONTRA' AND BOOK_INOUT = 'O'
-- (Ac_Ledr.cs:842, :844). The installer's contra book in use, 017 Contra Entry, is 'O' (BOOK_DATA.json); the web seeded
-- CON as 'I', the direction of 214 Contra Entry 1, which is not in use (CUR_USE 'N', MS_UPDATE.cs:19237), so cash paid
-- into the bank changed neither balance. seedCompany.ts now creates CON with 'O'.
--
-- 1. CON on MAIN_BOOK CONTRA goes from 'I' to 'O'. Desktop books use 3-digit codes, so an imported company's own contra
--    book (017, 214) is never matched and keeps its direction.
-- 2. CONTRA_DATA.INOUT_TYPE of the CON vouchers follows: it is the book's own flag (TR_CONTRA.cs:2774).
-- 3. Every CON voucher that has no ledger row, and whose rows balance, gets the legs Contra_Ledr makes from CONTRA_DATA:
--    a credit row keyed STR(SR_NO)+'01', a debit row STR(SR_NO)+'02'. The values are the web writer's (contraLedger.ts and
--    enrichLedgerLine in posting.ts), so Data Refresh finds nothing to repair. A voucher that already has a ledger row is
--    left alone.
-- A second run matches nothing. The migration role must see every tenant despite FORCE ROW LEVEL SECURITY.
BEGIN;

DO $preflight$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_roles WHERE rolname=current_user AND (rolsuper OR rolbypassrls)
  ) THEN
    RAISE EXCEPTION 'contra book direction backfill requires a migration role with complete tenant visibility';
  END IF;
END
$preflight$;

SET LOCAL row_security=off;

UPDATE "BOOK_DATA" b
   SET "BOOK_INOUT" = 'O'
 WHERE btrim(b."CO_BOOK") = 'CON'
   AND upper(btrim(b."MAIN_BOOK")) = 'CONTRA'
   AND upper(coalesce(btrim(b."BOOK_INOUT"), '')) = 'I';

UPDATE "CONTRA_DATA" c
   SET "INOUT_TYPE" = 'O'
  FROM "BOOK_DATA" b
 WHERE b.tenant_id=c.tenant_id AND b."CO_CODE"=c."CO_CODE" AND b."LC_CODE"=c."LC_CODE" AND b."CO_BOOK"=c."CO_BOOK"
   AND btrim(b."CO_BOOK") = 'CON'
   AND upper(btrim(b."MAIN_BOOK")) = 'CONTRA'
   AND upper(btrim(b."BOOK_INOUT")) = 'O'
   AND upper(coalesce(btrim(c."INOUT_TYPE"), '')) = 'I';

INSERT INTO "AC_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_TYPE","VCH_NO","VCH_DATE","LEDR_KEY",
                      "BOOK_NAME","BILL_NO","BILL_DATE","CHQ_NO","AC_CODE","LD_CODE","CR_AMT","DR_AMT","IT_TYPE","SIGN",
                      "FINE_WT","IT_DESC","ENTRY_TIME","HD_VCH_NO","CLR_DATE","DATA_TYPE","DATA_TRFR","MAIN_USER",
                      "FINE_RATE","PARTY_AC_CODE","LDR_NAME")
SELECT c.tenant_id, c."CO_CODE", c."LC_CODE", c."CO_YEAR", c."CO_BOOK", btrim(b."BOOK_SNAME"), c."VCH_NO", c."VCH_DATE",
       c."CO_CODE"||c."LC_CODE"||c."CO_YEAR"||c."CO_BOOK"||lpad(c."VCH_NO", 5, '0')
         ||lpad(c."SR_NO"::int::text||CASE WHEN c."CR_AMT" <> 0 THEN '01' ELSE '02' END, 12, ' '),
       btrim(b."MAIN_BOOK"), '', NULL, '', btrim(c."AC_CODE"), btrim(c."LD_CODE"),
       coalesce(c."CR_AMT", 0), coalesce(c."DR_AMT", 0), 'A', '', 0, coalesce(btrim(c."IT_DESC"), ''),
       coalesce(c."VCH_TIME", c."VCH_DATE"::timestamp), '00000', NULL,
       coalesce(nullif(btrim(b."DATA_TYPE"), ''), 'A'), 'N', '', 0, btrim(c."AC_CODE"), ''
  FROM "CONTRA_DATA" c
  JOIN "BOOK_DATA" b
    ON b.tenant_id=c.tenant_id AND b."CO_CODE"=c."CO_CODE" AND b."LC_CODE"=c."LC_CODE" AND b."CO_BOOK"=c."CO_BOOK"
 WHERE btrim(b."CO_BOOK") = 'CON'
   AND upper(btrim(b."MAIN_BOOK")) = 'CONTRA'
   AND upper(btrim(b."BOOK_INOUT")) = 'O'
   AND coalesce(c."CR_AMT", 0) + coalesce(c."DR_AMT", 0) <> 0
   AND NOT EXISTS (SELECT 1 FROM "AC_DATA" a
                    WHERE a.tenant_id=c.tenant_id AND a."CO_CODE"=c."CO_CODE" AND a."LC_CODE"=c."LC_CODE"
                      AND a."CO_YEAR"=c."CO_YEAR" AND a."CO_BOOK"=c."CO_BOOK" AND a."VCH_NO"=c."VCH_NO")
   AND (SELECT sum(coalesce(v."DR_AMT", 0)) = sum(coalesce(v."CR_AMT", 0)) FROM "CONTRA_DATA" v
         WHERE v.tenant_id=c.tenant_id AND v."CO_CODE"=c."CO_CODE" AND v."LC_CODE"=c."LC_CODE"
           AND v."CO_YEAR"=c."CO_YEAR" AND v."CO_BOOK"=c."CO_BOOK" AND v."VCH_NO"=c."VCH_NO");

COMMIT;
