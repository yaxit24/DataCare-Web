-- G370 / G371 (decided by the Mac, 1 Jan 2027): the Sales Return SRT and the Credit Note 346 get slot 4, the received kasar (KASAR).
--
-- SaleReturn_Ledr posts a kasar the customer is let off on the receipt side of an exchange as the pair 26 party Cr /
-- 27 slot 4 Dr (Ac_Ledr.cs:1377-1379), and SaleReturn_RojMel writes the refund kasar's day-book row 10 on slot 4 Cr
-- (Ac_Rojmel.cs:606); the installer's 046 / 346 carry 00042 KASAR AVAK in BOOK_DETL SR_NO 4. seedCompany.ts and
-- seedLiteSalesBooks.ts now create both books with slot 4 = KASAR; a company provisioned before has slots 1-3 only, so such
-- a Sales Return was refused ("book SRT account row 4 is missing") and row 10 was skipped.
--
-- This adds slot 4 where a company's SRT or 346 of the Sales Return family (MAIN_BOOK SALES RETURNE) has no slot 4 and the
-- company has the KASAR account; the row copies the book's slot-1 row (name, short name, type, item type, family,
-- direction, reset, data type) and names KASAR. A slot 4 the company has of its own, a book of another family under the
-- same code and every other row are left alone. A second run inserts nothing. The migration role must see every tenant
-- despite FORCE ROW LEVEL SECURITY.
BEGIN;

DO $preflight$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_roles WHERE rolname=current_user AND (rolsuper OR rolbypassrls)
  ) THEN
    RAISE EXCEPTION 'return books kasar slot backfill requires a migration role with complete tenant visibility';
  END IF;
END
$preflight$;

SET LOCAL row_security=off;

INSERT INTO "BOOK_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","SR_NO","BOOK_NAME","BOOK_SNAME","BOOK_TYPE","ITM_TYPE",
                        "MAIN_BOOK","BOOK_INOUT","AC_CODE","AC_NAME","RESET_BOOK","DATA_TYPE")
SELECT d.tenant_id, d."CO_CODE", d."LC_CODE", d."CO_BOOK", 4, s."BOOK_NAME", s."BOOK_SNAME", s."BOOK_TYPE", s."ITM_TYPE",
       s."MAIN_BOOK", s."BOOK_INOUT", 'KASAR', a."AC_NAME", s."RESET_BOOK", s."DATA_TYPE"
  FROM "BOOK_DATA" d
  JOIN LATERAL (SELECT x."BOOK_NAME", x."BOOK_SNAME", x."BOOK_TYPE", x."ITM_TYPE", x."MAIN_BOOK", x."BOOK_INOUT",
                       x."RESET_BOOK", x."DATA_TYPE" FROM "BOOK_DETL" x
                 WHERE x.tenant_id=d.tenant_id AND x."CO_CODE"=d."CO_CODE" AND x."LC_CODE"=d."LC_CODE"
                   AND x."CO_BOOK"=d."CO_BOOK" AND coalesce(x."SR_NO", 0) = 1
                 ORDER BY x.row_id LIMIT 1) s ON true
  JOIN LATERAL (SELECT m."AC_NAME" FROM "AC_MAST" m
                 WHERE m.tenant_id=d.tenant_id AND m."CO_CODE"=d."CO_CODE" AND btrim(m."AC_CODE") = 'KASAR'
                 ORDER BY m.row_id LIMIT 1) a ON true
 WHERE btrim(d."CO_BOOK") IN ('SRT', '346')
   AND btrim(d."MAIN_BOOK") = 'SALES RETURNE'
   AND NOT EXISTS (SELECT 1 FROM "BOOK_DETL" x
                    WHERE x.tenant_id=d.tenant_id AND x."CO_CODE"=d."CO_CODE" AND x."LC_CODE"=d."LC_CODE"
                      AND x."CO_BOOK"=d."CO_BOOK" AND coalesce(x."SR_NO", 0) = 4);

COMMIT;
