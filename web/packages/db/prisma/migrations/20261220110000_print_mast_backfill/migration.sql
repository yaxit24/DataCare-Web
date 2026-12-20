-- Every company provisioned before B216 gets the desktop's nine print files (PRINT_MAST), once (B233).
--
-- The desktop's new-company branch copies all of company 01's PRINT_MAST rows (MS_YEAR.cs:1585-1586: PRINT_TYPE,
-- PRINT_FILE, BOOK_TYPE, PRINT_SET_A); Tag Print lists the company's TAG files and selects the PRINT_SET_A 'Y' one,
-- BarPrint10 (UT_TAG_PRINT.cs:4925-4957, :5209), and the Sales, Wh Sales and Rate Cut prints pick theirs the same way.
-- The web seeds the nine rows for a new company (desktopTemplateMasters.ts, B216); a company provisioned before has
-- none, so Tag Print offers no file and answers "Unknown print file:". This inserts the same nine rows for each company
-- (CO_MAST, per tenant and company, not deleted) that has no PRINT_MAST row at all. A company with any row of its own (a data import
-- or a file the operator set) is left as it is; no existing row is changed, and a second run inserts nothing. The
-- migration role must see every tenant despite FORCE ROW LEVEL SECURITY.
BEGIN;

DO $preflight$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_roles WHERE rolname=current_user AND (rolsuper OR rolbypassrls)
  ) THEN
    RAISE EXCEPTION 'print file backfill requires a migration role with complete tenant visibility';
  END IF;
END
$preflight$;

SET LOCAL row_security=off;

INSERT INTO "PRINT_MAST"(tenant_id,"CO_CODE","PRINT_TYPE","PRINT_FILE","BOOK_TYPE","PRINT_SET_A")
SELECT c.tenant_id, c."CO_CODE", t.print_type, t.print_file, t.book_type, t.print_set_a
  FROM (SELECT DISTINCT tenant_id, "CO_CODE" FROM "CO_MAST" WHERE coalesce(btrim("CO_CODE"), '') <> '' AND deleted_at IS NULL) c
 CROSS JOIN (VALUES
  ('QR','QrPrint10','T','Y',1),
  ('RATE CUT','RateCutItmBill','F','Y',2),
  ('SALES','SalesBillA4','M','Y',3),
  ('SALES','SalesBillA4Gst','T','Y',4),
  ('SALES','SalesBillHz','M','N',5),
  ('SALES','SalesBillVr','M','N',6),
  ('TAG','BarPrint10','F','Y',7),
  ('TAG','BarSatoPrint','F','N',8),
  ('WH SALES','WhSalesBill','F','Y',9)
       ) AS t(print_type,print_file,book_type,print_set_a,ord)
 WHERE NOT EXISTS (SELECT 1 FROM "PRINT_MAST" p WHERE p.tenant_id=c.tenant_id AND p."CO_CODE"=c."CO_CODE")
 ORDER BY c.tenant_id, c."CO_CODE", t.ord;

COMMIT;
