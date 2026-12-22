-- WP-FX15: companies provisioned before this change get the Purchase and Purchase Rtn books of the desktop's Lite template
-- that they lack: 035-039 (purchase without tax), 041-044 (tax and URD purchase, seeded for new companies since G104),
-- 049 Purches Return Silver and 348 Debit Note (the purchase return with GST). 348 is out of use, as in the template
-- (CUR_USE 'N', MS_UPDATE.cs:27493): the operator puts it in use in Books. A new company gets the same books from
-- seedCompany.ts and seedLitePurchaseBooks.ts.
--
-- The rules are those of 20261202140000_lite_estimate_credit_note_books. A book is added where the company has the web's own
-- book of the family at the same location: PR (MAIN_BOOK PURCHASE) or PRT (MAIN_BOOK PURC RETURN) with a usable slot 1. Its
-- slots and data type are that book's. Slot 1 is the metal's purchase account where the company has it, else that book's.
--   * A location where the code is in use by any book, or where a book has the name in any letter case, keeps what it has.
--   * No row that exists is updated or deleted, and only a book this statement inserts gets slots.
--   * A company numbered like the desktop has no PR or PRT and is not matched.
-- A second run inserts nothing. The migration role must see every tenant despite FORCE ROW LEVEL SECURITY.
BEGIN;

DO $preflight$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_roles WHERE rolname=current_user AND (rolsuper OR rolbypassrls)
  ) THEN
    RAISE EXCEPTION 'Lite purchase books backfill requires a migration role with complete tenant visibility';
  END IF;
END
$preflight$;

SET LOCAL row_security=off;

WITH wanted(code, name, sname, itm_type, book_type, in_use, series, role, sibling, family, inout, menu) AS (
  VALUES ('035', 'Gold Purchase',         'FGPR',  'G', 'F', 'Y', 'P1',       NULL::text, 'PR',  'PURCHASE',    'I', 'Purchase'),
         ('036', 'Silver purchase',       'FSPR',  'S', 'F', 'Y', NULL::text, 'SLVPURC',  'PR',  'PURCHASE',    'I', 'Purchase'),
         ('037', 'Old Gold Purchase',     'FOGPR', 'G', 'F', 'Y', NULL,       'OLDGOLD',  'PR',  'PURCHASE',    'I', 'Purchase'),
         ('038', 'Old Silver Purchase',   'FOSPR', 'S', 'F', 'Y', NULL,       'OLDSLVPR', 'PR',  'PURCHASE',    'I', 'Purchase'),
         ('039', 'Other Purchase',        'FOPR',  'A', 'F', 'Y', NULL,       'OTHPURC',  'PR',  'PURCHASE',    'I', 'Purchase'),
         ('041', 'Gold Purchase Tax',     'TGLPR', 'G', 'T', 'Y', NULL,       NULL,       'PR',  'PURCHASE',    'I', 'Purchase'),
         ('042', 'Silver Purchase Tax',   'TSLPR', 'S', 'T', 'Y', NULL,       'SLVPURC',  'PR',  'PURCHASE',    'I', 'Purchase'),
         ('043', 'Gold URD Purchase',     'GLURD', 'G', 'T', 'Y', NULL,       'OLDGOLD',  'PR',  'PURCHASE',    'I', 'Purchase'),
         ('044', 'Silver URD Purchase',   'SLURD', 'S', 'T', 'Y', NULL,       'OLDSLVPR', 'PR',  'PURCHASE',    'I', 'Purchase'),
         ('049', 'Purches Return Silver', 'SPRTN', 'S', 'F', 'Y', NULL,       'OLDSLVPR', 'PRT', 'PURC RETURN', 'O', 'Purchase Rtn'),
         ('348', 'Debit Note',            'DRNOT', 'A', 'T', 'N', NULL,       NULL,       'PRT', 'PURC RETURN', 'O', 'Purchase Rtn')
),
created AS (
  INSERT INTO "BOOK_DATA"(tenant_id, "CO_CODE", "LC_CODE", "CO_BOOK", "BOOK_NAME", "BOOK_SNAME", "CUR_USE", "BOOK_INOUT",
                          "MAIN_BOOK", "ITM_TYPE", "BOOK_TYPE", "BOOK_SR_NAME", "RESET_BOOK", "DATA_TYPE", "TRFR_BOOK",
                          "DATA_TRFR", "MENU_NAME", "BOOK_TBL_NAME", "BOOK_TBL_DETL", "WITH_MOBILE_ENTRY")
  SELECT DISTINCT ON (s.tenant_id, s."CO_CODE", s."LC_CODE", w.code)
         s.tenant_id, s."CO_CODE", s."LC_CODE", w.code, w.name, w.sname, w.in_use, w.inout,
         w.family, w.itm_type, w.book_type, w.series, 'N', coalesce(nullif(btrim(s."DATA_TYPE"), ''), 'A'), 'N',
         'N', w.menu, 'PR_DATA', 'PR_DETL', 'N'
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
       w.itm_type, w.inout, coalesce(m."AC_CODE", d."AC_CODE"), coalesce(m."AC_NAME", d."AC_NAME"), w.family, 'N',
       c."DATA_TYPE"
  FROM created c
  JOIN wanted w ON w.code = c."CO_BOOK"
  JOIN "BOOK_DETL" d ON d.tenant_id = c.tenant_id AND d."CO_CODE" = c."CO_CODE" AND d."LC_CODE" = c."LC_CODE"
                    AND btrim(d."CO_BOOK") = w.sibling
                    AND upper(btrim(coalesce(d."MAIN_BOOK", ''))) = w.family
                    AND upper(btrim(coalesce(d."BOOK_INOUT", ''))) = w.inout
  LEFT JOIN LATERAL (
    SELECT a."AC_CODE", a."AC_NAME" FROM "AC_MAST" a
     WHERE d."SR_NO" = 1 AND a.tenant_id = c.tenant_id AND a."CO_CODE" = c."CO_CODE" AND a."AC_CODE" = w.role
     ORDER BY a.row_id LIMIT 1
  ) m ON true;

COMMIT;
