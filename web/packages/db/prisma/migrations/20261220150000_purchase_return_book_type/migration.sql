-- The web-provisioned Purchase Return book 'PRT' takes the type of the desktop's return book, 'F' (B247).
--
-- The Lite desktop's Purchase Rtn books in use are 048 Purchase Return Gold and 049 Purches Return Silver, both BOOK_TYPE
-- 'F' (installer BOOK_DATA; the 'T' Debit Note 348 is created CUR_USE 'N', MS_UPDATE.cs:27493). On a book that is not 'T'
-- TR_KR_ISU proposes no tax (TR_KR_ISU.cs:4505-4521) and Purc_Rtn_GST writes no TAX_DATA (Ac_Tax.cs:229-246), so a
-- return of 61,000 debits the supplier 61,000. Migration 20261201140000 had made PRT a 'T' book, so the web proposed GST 3%
-- and debited 62,830 with a GST leg and two TAX_DATA rows. seedCompany.ts now creates PRT with 'F'.
--
-- Only the web literal book PRT on its own MAIN_BOOK is touched, only while its type is 'T', and only where no saved
-- return in that book carries tax: a company that already keeps GST returns there keeps its tax book (and its
-- GST register, which the Data Refresh check re-derives only for a 'T' book). Desktop books use 3-digit codes and never
-- match. A second run matches nothing. The migration role must see every tenant despite FORCE ROW LEVEL SECURITY.
BEGIN;

DO $preflight$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_roles WHERE rolname=current_user AND (rolsuper OR rolbypassrls)
  ) THEN
    RAISE EXCEPTION 'purchase return book type backfill requires a migration role with complete tenant visibility';
  END IF;
END
$preflight$;

SET LOCAL row_security=off;

UPDATE "BOOK_DATA" b
   SET "BOOK_TYPE" = 'F'
 WHERE btrim(b."CO_BOOK") = 'PRT'
   AND btrim(b."MAIN_BOOK") = 'PURC RETURN'
   AND upper(coalesce(btrim(b."BOOK_TYPE"), '')) = 'T'
   AND NOT EXISTS (SELECT 1 FROM "PR_DATA" p
                    WHERE p.tenant_id=b.tenant_id AND p."CO_CODE"=b."CO_CODE" AND p."CO_BOOK"=b."CO_BOOK"
                      AND coalesce(p."TAX_AMT", 0) <> 0);

COMMIT;
