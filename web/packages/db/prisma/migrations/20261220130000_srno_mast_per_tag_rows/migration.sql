-- B235: SRNO_MAST holds the desktop's per-tag rows beside the web's tag-serial counter.
--
-- The desktop writes one SRNO_MAST row per saved tag (CO_CODE, LC_CODE, TAG_SRNO, VCH_SRNO, TAG_NO, IT_CODE): the
-- Purchase tag grid (NextDm TR_PURC.cs:13052-13055) and Tag Opening (NextDm TR_TAG_OPBL.cs:10941-10953) delete the row of
-- the same TAG_SRNO + TAG_NO and insert it again, and a voucher delete removes each tag's row by VCH_SRNO + TAG_NO
-- (TR_PURC.cs:13462, TR_TAG_OPBL.cs:11225). The web numbers tags from one counter row per company and location
-- (numbering.ts nextTagNoTx), which `uq_srno_mast_tenant_company_location` kept unique on (tenant, CO_CODE, LC_CODE), so a
-- row per tag could not be stored.
--
-- The counter stays as the row with a blank TAG_NO (seedCompany.ts inserts it with TAG_NO NULL, nextTagNoTx with ''), and
-- only that row is unique per company and location; per-tag rows carry their TAG_NO. Before the index is relaxed, a key whose
-- one row carries a TAG_NO (no web writer stores one, but the old index allowed it) has that row made the counter, so
-- nextTagNoTx keeps finding the serial it had; this runs only while the old full index still exists, so a second run never
-- blanks a per-tag row. A second run changes nothing. The migration role must see every tenant despite FORCE ROW LEVEL
-- SECURITY.
BEGIN;

DO $preflight$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_roles WHERE rolname=current_user AND (rolsuper OR rolbypassrls)
  ) THEN
    RAISE EXCEPTION 'SRNO_MAST per-tag migration requires a migration role with complete tenant visibility';
  END IF;
END
$preflight$;

SET LOCAL row_security=off;

DO $counter$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_indexes
     WHERE schemaname = current_schema() AND indexname = 'uq_srno_mast_tenant_company_location'
  ) THEN
    UPDATE "SRNO_MAST" SET "TAG_NO" = ''
     WHERE coalesce("TAG_NO", '') <> '';
  END IF;
END
$counter$;

DROP INDEX IF EXISTS "uq_srno_mast_tenant_company_location";

-- One counter row per tenant, company and location.
CREATE UNIQUE INDEX IF NOT EXISTS "uq_srno_mast_counter"
  ON "SRNO_MAST" (tenant_id, "CO_CODE", "LC_CODE")
  WHERE coalesce("TAG_NO", '') = '';

-- The per-tag deletes look a row up by TAG_NO.
CREATE INDEX IF NOT EXISTS "idx_srno_mast_tag"
  ON "SRNO_MAST" (tenant_id, "CO_CODE", "LC_CODE", "TAG_NO");

COMMIT;
