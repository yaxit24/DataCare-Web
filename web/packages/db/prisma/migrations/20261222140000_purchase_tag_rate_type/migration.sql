-- A tag bought on a purchase line carries its item's rate type, G, 1, K or P (P is per piece).
--
-- TR_PURC_HM writes one grid cell, the item's RATE_TYPE, to PR_DETL and to BAR_DETL (TR_PURC_HM.cs:5282, :7999, :8264), and
-- TR_PURC's tag grid copies the item's (TR_PURC.cs:10208, :13010). The web wrote its own marker on the tag of a purchase
-- line instead: A when the amount had been typed over, P otherwise. Another form that picks the tag reads P as per piece.
--
-- A tag is corrected to its item's rate type only where the marker is certain:
-- * A: no desktop item has it (MS_ITEM.cs:2731-2734 offers G, 1, K and P);
-- * P on a tag whose own purchase line says another type. The desktop writes both from one cell, so they cannot differ.
-- A tag of a line that says P, a tag without its line (tag opening, TR_PURC's tag grid) and a tag whose item is gone or
-- has no rate type are left as they are. Vouchers that copied the marker from a tag are not rewritten.
-- A second run matches nothing. The migration role must see every tenant despite FORCE ROW LEVEL SECURITY.
BEGIN;

DO $preflight$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_roles WHERE rolname=current_user AND (rolsuper OR rolbypassrls)
  ) THEN
    RAISE EXCEPTION 'purchase tag rate type backfill requires a migration role with complete tenant visibility';
  END IF;
END
$preflight$;

SET LOCAL row_security=off;

UPDATE "BAR_DETL" b
   SET "RATE_TYPE" = btrim(i."RATE_TYPE")
  FROM "PR_DETL" d, "ITEM_MAST" i
 WHERE d.tenant_id=b.tenant_id AND d."CO_CODE"=b."CO_CODE" AND d."LC_CODE"=b."LC_CODE" AND d."CO_YEAR"=b."CO_YEAR"
   AND d."CO_BOOK"=b."CO_BOOK" AND d."VCH_NO"=b."VCH_NO" AND d."SR_NO"=b."SR_NO"
   AND btrim(d."TAG_NO") = btrim(b."TAG_NO")
   AND i.tenant_id=b.tenant_id AND i."CO_CODE"=b."CO_CODE" AND i."IT_CODE"=b."IT_CODE"
   AND b."ENTRY_TYPE" = 'P'
   AND btrim(b."TAG_NO") <> ''
   AND btrim(coalesce(i."RATE_TYPE", '')) IN ('G', '1', 'K', 'P')
   AND (   btrim(b."RATE_TYPE") = 'A'
        OR (btrim(b."RATE_TYPE") = 'P' AND btrim(coalesce(d."RATE_TYPE", '')) IN ('G', '1', 'K')))
   AND btrim(b."RATE_TYPE") <> btrim(i."RATE_TYPE");

COMMIT;
