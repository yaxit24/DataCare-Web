-- G201 (WP-C1G): companies provisioned before this change get the Lite desktop's Estimate (032) and Credit Note (346) books.
--
-- The desktop's Lite template has six enabled Sales-family books: 026 Gold Tax Invoice, 032 Estimate (MIXSL, type M),
-- 046 Sales Return, 346 Credit Note (CRNOT, type T, series CR), 020 Sales Order and 081 Order Cancel. A new company copies
-- every BOOK_DATA and BOOK_DETL row of template company 01 (NewCompParmCreat, MS_YEAR.cs:1504, :1563-1566), and the one book
-- it adds by code is 346, in the Old Field upgrade script run from Data Refresh (MS_UPDATE.cs:23668). seedCompany.ts now
-- creates 032 and 346 for a new company (seedLiteSalesBooks.ts). It only seeds absent books, so a company provisioned before kept the web's Sales (SL) and Sales
-- Return (SRT) books alone, and the Sales and Sales Return book lists, which the desktop fills from every in-use book of the
-- family (DC_Main.cs:1495), offered one book each.
--
-- This adds the books where a company has the web-seeded sibling book: 032 where SL (MAIN_BOOK SALES) is, 346 where SRT
-- (MAIN_BOOK SALES RETURNE) is, at the same company and location. A book is written with the installer's settings, and
-- its slots are the sibling's (the installer gives 032 the slots of 026 and 346 those of 046), named for the new book. The
-- data type follows the sibling: a company that keeps its sales on the B side keeps the new books there.
--
-- Nothing is overwritten and nothing is added twice:
--   * a location where the code is already in use (any family) or the book name is already taken, in any letter case (the
--     Books master refuses a second book of the same name), keeps what it has: an operator's own estimate or credit note
--     stands alone, and a book the operator retired stays retired;
--   * a sibling that is not the web's (another family on the code, or no slot 1 of its own family and direction) is not
--     completed, and only slot rows the sibling can itself resolve (its family and direction, as resolveBookAccountTx reads
--     them) are copied;
--   * desktop-numbered companies have no SL or SRT and are never matched.
-- The slots are inserted only for the books this statement inserts, so a 032 or 346 that already existed gains no slot.
-- A second run inserts nothing. The migration role must see every tenant despite FORCE ROW LEVEL SECURITY.
BEGIN;

DO $preflight$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_roles WHERE rolname=current_user AND (rolsuper OR rolbypassrls)
  ) THEN
    RAISE EXCEPTION 'Lite sales books backfill requires a migration role with complete tenant visibility';
  END IF;
END
$preflight$;

SET LOCAL row_security=off;

WITH wanted(code, name, sname, inout, family, book_type, series, menu, sibling) AS (
  VALUES ('032', 'Estimate',    'MIXSL', 'O', 'SALES',         'M', NULL::text, 'Sales',        'SL'),
         ('346', 'Credit Note', 'CRNOT', 'I', 'SALES RETURNE', 'T', 'CR',       'Sales Return', 'SRT')
),
created AS (
  INSERT INTO "BOOK_DATA"(tenant_id, "CO_CODE", "LC_CODE", "CO_BOOK", "BOOK_NAME", "BOOK_SNAME", "CUR_USE", "BOOK_INOUT",
                          "MAIN_BOOK", "ITM_TYPE", "BOOK_TYPE", "BOOK_SR_NAME", "RESET_BOOK", "DATA_TYPE", "TRFR_BOOK",
                          "DATA_TRFR", "MENU_NAME", "BOOK_TBL_NAME", "BOOK_TBL_DETL", "WITH_MOBILE_ENTRY")
  SELECT DISTINCT ON (s.tenant_id, s."CO_CODE", s."LC_CODE", w.code)
         s.tenant_id, s."CO_CODE", s."LC_CODE", w.code, w.name, w.sname, 'Y', w.inout,
         w.family, 'A', w.book_type, w.series, 'N', coalesce(nullif(btrim(s."DATA_TYPE"), ''), 'A'), 'N',
         'N', w.menu, 'SL_DATA', 'SL_DETL', 'N'
    FROM "BOOK_DATA" s
    JOIN wanted w ON btrim(s."CO_BOOK") = w.sibling AND upper(btrim(s."MAIN_BOOK")) = w.family
   WHERE EXISTS (SELECT 1 FROM "BOOK_DETL" x
                  WHERE x.tenant_id = s.tenant_id AND x."CO_CODE" = s."CO_CODE" AND x."LC_CODE" = s."LC_CODE"
                    AND btrim(x."CO_BOOK") = btrim(s."CO_BOOK") AND coalesce(x."SR_NO", 0) = 1
                    AND btrim(coalesce(x."AC_CODE", '')) <> ''
                    AND upper(btrim(coalesce(x."MAIN_BOOK", ''))) = w.family
                    AND upper(btrim(coalesce(x."BOOK_INOUT", ''))) = w.inout)
     AND NOT EXISTS (SELECT 1 FROM "BOOK_DATA" t
                      WHERE t.tenant_id = s.tenant_id AND t."CO_CODE" = s."CO_CODE" AND t."LC_CODE" = s."LC_CODE"
                        AND (btrim(t."CO_BOOK") = w.code OR upper(btrim(t."BOOK_NAME")) = upper(w.name)))
   ORDER BY s.tenant_id, s."CO_CODE", s."LC_CODE", w.code, s.row_id
  RETURNING tenant_id, "CO_CODE", "LC_CODE", "CO_BOOK", "DATA_TYPE"
)
INSERT INTO "BOOK_DETL"(tenant_id, "CO_CODE", "LC_CODE", "CO_BOOK", "SR_NO", "BOOK_NAME", "BOOK_SNAME", "BOOK_TYPE",
                        "ITM_TYPE", "BOOK_INOUT", "AC_CODE", "AC_NAME", "MAIN_BOOK", "RESET_BOOK", "DATA_TYPE")
SELECT c.tenant_id, c."CO_CODE", c."LC_CODE", c."CO_BOOK", d."SR_NO", w.name, w.sname, w.book_type,
       'A', w.inout, d."AC_CODE", d."AC_NAME", w.family, 'N', c."DATA_TYPE"
  FROM created c
  JOIN wanted w ON w.code = c."CO_BOOK"
  JOIN "BOOK_DETL" d ON d.tenant_id = c.tenant_id AND d."CO_CODE" = c."CO_CODE" AND d."LC_CODE" = c."LC_CODE"
                    AND btrim(d."CO_BOOK") = w.sibling
                    AND upper(btrim(coalesce(d."MAIN_BOOK", ''))) = w.family
                    AND upper(btrim(coalesce(d."BOOK_INOUT", ''))) = w.inout;

COMMIT;
