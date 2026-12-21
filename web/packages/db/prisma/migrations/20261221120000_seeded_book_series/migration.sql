-- U158: the web-provisioned books take the voucher series (BOOK_SR_NAME) of the installer template book of their family.
--
-- The Gst prints read `@VchNo = BOOK_SR_NAME & "-" & VCH_NO` (Gstr_1.xml:311). The desktop copies every template
-- BOOK_DATA row into a new company (MS_YEAR.cs:1504, :1563-1566), so its tax sale book 026 Gold Tax Invoice prints
-- T1-00001 (C7-gst-gstr1-nosection-desk.png); the web's own SL book was created without a series and printed -00001.
-- Template series (web/apps/api/test/fixtures/desktop-template/BOOK_DATA.json): 026 SALES 'T1', 375 OTH INC 'OI',
-- 355 OTH EXP 'OE', 405 FINE SALE 'FS', 410 FINE PURC 'FP'. seedCompany.ts now creates SL, OIN, OEX, FSL and FPR with them.
--
-- Only the web literal books on their own MAIN_BOOK are touched, and only while their series is blank: a series the
-- operator set in the Books master stands. Desktop books use 3-digit codes and never match. A second run matches nothing.
-- The migration role must see every tenant despite FORCE ROW LEVEL SECURITY.
BEGIN;

DO $preflight$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_roles WHERE rolname=current_user AND (rolsuper OR rolbypassrls)
  ) THEN
    RAISE EXCEPTION 'seeded book series backfill requires a migration role with complete tenant visibility';
  END IF;
END
$preflight$;

SET LOCAL row_security=off;

UPDATE "BOOK_DATA" b
   SET "BOOK_SR_NAME" = s.series
  FROM (VALUES ('SL', 'SALES', 'T1'),
               ('OIN', 'OTH INC', 'OI'),
               ('OEX', 'OTH EXP', 'OE'),
               ('FSL', 'FINE SALE', 'FS'),
               ('FPR', 'FINE PURC', 'FP')) AS s(book, main_book, series)
 WHERE btrim(b."CO_BOOK") = s.book
   AND btrim(b."MAIN_BOOK") = s.main_book
   AND coalesce(btrim(b."BOOK_SR_NAME"), '') = '';

COMMIT;
