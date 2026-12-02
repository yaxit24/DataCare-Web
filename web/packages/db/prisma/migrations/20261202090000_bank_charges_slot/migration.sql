-- Web-provisioned BANK REC / BANK PAY books get their slot 3, the bank charges account (B117, WP-V1F).
--
-- Bank_Ledr posts the bank charges of a Cash/Bank row as the pair 05/06 (BKR) or 11/12 (BKP) against the book's BOOK_DETL
-- SR_NO 3 (Ac_Ledr.cs:595-609), and Bank_Rojmel the day-book row of it (Ac_Rojmel.cs:205, :217): the installer ships
-- 00048 BANK CHARGES A/C in that slot of every BANK REC and BANK PAY book (BOOK_IDTL SR_NO 3). seedCompany.ts now creates
-- BKR and BKP with slot 3 = BANKCHRG ("BANK CHARGES A/C", group 45 as the installer's 00048); it used to stop at slot 2,
-- so on a company provisioned before, a Bank Received or Bank Payment with Charges is refused ("bank-charges account is not
-- configured: book BKR slot 3 is missing").
--
-- This adds the account and the slot where a company has the web-seeded book (code BKR with MAIN_BOOK BANK REC, code BKP
-- with BANK PAY) and the book has no slot 3: the account once per company, only when the company has no BANKCHRG; the
-- slot copies the book's slot-1 row (name, family, direction, data type) and names that account. A book of another family
-- that reuses the code, a book the operator made, a slot 3 the operator already set, and every other row are left alone.
-- A second run inserts nothing. The migration role must see every tenant despite FORCE ROW LEVEL SECURITY.
BEGIN;

DO $preflight$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_roles WHERE rolname=current_user AND (rolsuper OR rolbypassrls)
  ) THEN
    RAISE EXCEPTION 'bank charges slot backfill requires a migration role with complete tenant visibility';
  END IF;
END
$preflight$;

SET LOCAL row_security=off;

INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR")
SELECT DISTINCT ON (d.tenant_id, d."CO_CODE") d.tenant_id, d."CO_CODE", d."LC_CODE", 'BANKCHRG', 'BANK CHARGES A/C', '45'
  FROM "BOOK_DATA" d
 WHERE ((btrim(d."CO_BOOK") = 'BKR' AND btrim(d."MAIN_BOOK") = 'BANK REC')
     OR (btrim(d."CO_BOOK") = 'BKP' AND btrim(d."MAIN_BOOK") = 'BANK PAY'))
   AND NOT EXISTS (SELECT 1 FROM "BOOK_DETL" x
                    WHERE x.tenant_id=d.tenant_id AND x."CO_CODE"=d."CO_CODE" AND x."LC_CODE"=d."LC_CODE"
                      AND x."CO_BOOK"=d."CO_BOOK" AND coalesce(x."SR_NO", 0) = 3)
   AND NOT EXISTS (SELECT 1 FROM "AC_MAST" a
                    WHERE a.tenant_id=d.tenant_id AND a."CO_CODE"=d."CO_CODE" AND btrim(a."AC_CODE") = 'BANKCHRG')
 ORDER BY d.tenant_id, d."CO_CODE", d."LC_CODE";

INSERT INTO "BOOK_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","SR_NO","BOOK_NAME","BOOK_SNAME","MAIN_BOOK",
                        "BOOK_INOUT","AC_CODE","AC_NAME","DATA_TYPE")
SELECT d.tenant_id, d."CO_CODE", d."LC_CODE", d."CO_BOOK", 3, s."BOOK_NAME", s."BOOK_SNAME", s."MAIN_BOOK",
       s."BOOK_INOUT", 'BANKCHRG', a."AC_NAME", s."DATA_TYPE"
  FROM "BOOK_DATA" d
  JOIN LATERAL (SELECT x."BOOK_NAME", x."BOOK_SNAME", x."MAIN_BOOK", x."BOOK_INOUT", x."DATA_TYPE" FROM "BOOK_DETL" x
                 WHERE x.tenant_id=d.tenant_id AND x."CO_CODE"=d."CO_CODE" AND x."LC_CODE"=d."LC_CODE"
                   AND x."CO_BOOK"=d."CO_BOOK" AND coalesce(x."SR_NO", 0) = 1
                 ORDER BY x.row_id LIMIT 1) s ON true
  JOIN LATERAL (SELECT m."AC_NAME" FROM "AC_MAST" m
                 WHERE m.tenant_id=d.tenant_id AND m."CO_CODE"=d."CO_CODE" AND btrim(m."AC_CODE") = 'BANKCHRG'
                 ORDER BY m.row_id LIMIT 1) a ON true
 WHERE ((btrim(d."CO_BOOK") = 'BKR' AND btrim(d."MAIN_BOOK") = 'BANK REC')
     OR (btrim(d."CO_BOOK") = 'BKP' AND btrim(d."MAIN_BOOK") = 'BANK PAY'))
   AND NOT EXISTS (SELECT 1 FROM "BOOK_DETL" x
                    WHERE x.tenant_id=d.tenant_id AND x."CO_CODE"=d."CO_CODE" AND x."LC_CODE"=d."LC_CODE"
                      AND x."CO_BOOK"=d."CO_BOOK" AND coalesce(x."SR_NO", 0) = 3);

COMMIT;
