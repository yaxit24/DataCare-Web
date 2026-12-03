-- The web-provisioned purchase books 'PR', 'TPR' and 'PRT' take the desktop's tax-invoice book type.
--
-- WP-T1 (B24, B101): the purchase and purchase-return writers now write TAX_DATA exactly as Purc_GST and Purc_Rtn_GST
-- do, only for a book with BOOK_TYPE 'T' (Ac_Tax.cs:111-132, :229-246), and the return screen proposes the GST rate
-- only on such a book (TR_KR_ISU.cs:4563-4577). seedCompany.ts now creates PR, TPR and PRT with BOOK_TYPE 'T', like
-- the desktop's own GST purchase and Debit Note books (MS_UPDATE.cs:28045 inserts 348 'Debit Note' with 'T'). A
-- company provisioned before this change has them blank and would stop getting its GST register; the GST reports
-- already required 'T' (gstReportQueries.ts).
--
-- Only the web literal book codes on their own MAIN_BOOK are touched, and only while the type is still blank, so a
-- type an operator set in the Books master is kept. Desktop books use 3-digit codes and never match. Every statement
-- matches nothing on a second run. The migration role must see every tenant despite FORCE ROW LEVEL SECURITY.
BEGIN;

DO $preflight$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_roles WHERE rolname=current_user AND (rolsuper OR rolbypassrls)
  ) THEN
    RAISE EXCEPTION 'web purchase book type backfill requires a migration role with complete tenant visibility';
  END IF;
END
$preflight$;

SET LOCAL row_security=off;

UPDATE "BOOK_DATA"
   SET "BOOK_TYPE" = 'T'
 WHERE ((btrim("CO_BOOK") = 'PR' AND btrim("MAIN_BOOK") = 'PURCHASE')
     OR (btrim("CO_BOOK") = 'TPR' AND btrim("MAIN_BOOK") = 'TAG PURCHASE')
     OR (btrim("CO_BOOK") = 'PRT' AND btrim("MAIN_BOOK") = 'PURC RETURN'))
   AND coalesce(btrim("BOOK_TYPE"), '') = '';

COMMIT;
