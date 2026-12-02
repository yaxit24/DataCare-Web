-- B200: the master tables take the desktop's column defaults.
--
-- The desktop's screens save a DataRow that names only the boxes of the form (MS_GROUP.cs:1862-1885, MS_ITEM.cs:3225-3263,
-- MS_AUTO_ITEM.cs:2892-2912, MS_RATE.cs:1906-1926); SQL Server fills every other column from the table's default
-- constraints, so a group, an item, an AutoItem item or a Daily Rate row has 0 in the average, day-close, opening and
-- rate columns, 'Y' in ITEM_MAST.BULK_SALE, 'N' in DATA_TRFR and 'W' in OTH_RATE_TYPE. The web tables had no defaults, so
-- the same screens left NULL (side-by-side SQL of 1 Dec 2026, C5-04, C5-07, C5-17, C5-20), and the desktop's
-- `BULK_SALE <> 'N'` filters (TR_SALE.cs:12791, TR_SALE_RTN.cs:8416, TR_SALE_LBR.cs:7662, TR_TAG_SPLIT.cs:8732) drop a
-- NULL row.
--
-- The defaults are the desktop's own: the default constraints of the real desktop database, captured in
-- project-memory/catalogs/realdb-schema-full.json ("Next24r (authoritative real DB)"). The DDL in
-- unified/database/schema/01_Schema.sql agrees where it names a column (GROUP_MAST :1652-1677, ITEM_MAST :353 and
-- :1748-1815, AC_MAST :749-750, EMP_MAST :1637-1641) and does not show GROUP_MAST.GR_RATE; ITEM_MAST.MIN_STK,
-- OTHER_RATE, CON_PRC, DISC_PRC, ITEM_RATE; RATE_MAST.CASH_AMT, for which the capture is the evidence. The test
-- mastersDesktopDefaults.db.test.ts reads every value from that capture and checks this file, the table defaults and the
-- backfill against it. They apply to an INSERT that omits the column: a value a writer sets, an explicit NULL and every
-- reopened or unchanged row keep what they hold.
--
-- Checked and left alone: OP_DATA (insertRowTx writes the defaults measured on the desktop's rows, '' for DATA_TRFR where
-- the DDL says 'Y'), OP_DETL (the web writes the columns the desktop's grid insert does, TR_AC_OPBL.cs:2724-2760), TAX_MAST (the desktop's
-- INPUT_TAX_AC is not a web column) and RATE_MAST.GR_NAME (the capture gives it no default: the desktop leaves it NULL).
--
-- Rows that are already there take the defaults where a listed column is NULL (a row the web wrote before this change,
-- a seeded master): the numeric ones become 0, the flags their desktop letter. A value that is set is never changed, and
-- a second run finds nothing to change. The migration role must see every tenant despite FORCE ROW LEVEL SECURITY.
BEGIN;

ALTER TABLE "GROUP_MAST"
  ALTER COLUMN "GR_RATE" SET DEFAULT 0,
  ALTER COLUMN "TAX_PRC" SET DEFAULT 0,
  ALTER COLUMN "AVG_TOUCH" SET DEFAULT 0,
  ALTER COLUMN "AVG_FINE" SET DEFAULT 0,
  ALTER COLUMN "AVG_NWT" SET DEFAULT 0,
  ALTER COLUMN "AVG_RATE" SET DEFAULT 0,
  ALTER COLUMN "DAY_OP_PCS" SET DEFAULT 0,
  ALTER COLUMN "DAY_OP_WT" SET DEFAULT 0,
  ALTER COLUMN "DAY_CL_PCS" SET DEFAULT 0,
  ALTER COLUMN "DAY_CL_WT" SET DEFAULT 0,
  ALTER COLUMN "OP_TOUCH" SET DEFAULT 0,
  ALTER COLUMN "OP_FINE" SET DEFAULT 0,
  ALTER COLUMN "TOT_PCS" SET DEFAULT 0,
  ALTER COLUMN "PCS_RATE" SET DEFAULT 0,
  ALTER COLUMN "DATA_TRFR" SET DEFAULT 'N';

ALTER TABLE "ITEM_MAST"
  ALTER COLUMN "LBR_PRC" SET DEFAULT 0,
  ALTER COLUMN "IT_TOUCH" SET DEFAULT 0,
  ALTER COLUMN "IT_WEST" SET DEFAULT 0,
  ALTER COLUMN "OTH_RATE" SET DEFAULT 0,
  ALTER COLUMN "IT_LBR_RATE" SET DEFAULT 0,
  ALTER COLUMN "IT_GHT_PRC" SET DEFAULT 0,
  ALTER COLUMN "IT_BAG_WT" SET DEFAULT 0,
  ALTER COLUMN "MRP_DISC_PRC" SET DEFAULT 0,
  ALTER COLUMN "OP_TOUCH" SET DEFAULT 0,
  ALTER COLUMN "OP_FINE" SET DEFAULT 0,
  ALTER COLUMN "TOT_PCS" SET DEFAULT 0,
  ALTER COLUMN "PCS_RATE" SET DEFAULT 0,
  ALTER COLUMN "AVG_RATE" SET DEFAULT 0,
  ALTER COLUMN "AVG_TOUCH" SET DEFAULT 0,
  ALTER COLUMN "AVG_FINE" SET DEFAULT 0,
  ALTER COLUMN "AVG_NWT" SET DEFAULT 0,
  ALTER COLUMN "MIN_STK" SET DEFAULT 0,
  ALTER COLUMN "OTHER_RATE" SET DEFAULT 0,
  ALTER COLUMN "CON_PRC" SET DEFAULT 0,
  ALTER COLUMN "DISC_PRC" SET DEFAULT 0,
  ALTER COLUMN "ITEM_RATE" SET DEFAULT 0,
  ALTER COLUMN "BULK_SALE" SET DEFAULT 'Y',
  ALTER COLUMN "DATA_TRFR" SET DEFAULT 'N',
  ALTER COLUMN "ITM_WITH_LOT_STK" SET DEFAULT 'N',
  ALTER COLUMN "OTH_DETL_POSTING" SET DEFAULT 'N',
  ALTER COLUMN "OTH_ITM_WT_REMOVE" SET DEFAULT 'N',
  ALTER COLUMN "OTH_RATE_TYPE" SET DEFAULT 'W';

ALTER TABLE "RATE_MAST"
  ALTER COLUMN "CASH_AMT" SET DEFAULT 0;

ALTER TABLE "AC_MAST"
  ALTER COLUMN "APP_TRFR" SET DEFAULT 'N';

ALTER TABLE "EMP_MAST"
  ALTER COLUMN "DAY_HOURS" SET DEFAULT 0,
  ALTER COLUMN "TDS_PRC" SET DEFAULT 0,
  ALTER COLUMN "TDS_AMT" SET DEFAULT 0,
  ALTER COLUMN "PF_PRC" SET DEFAULT 0,
  ALTER COLUMN "PF_AMT" SET DEFAULT 0;

DO $preflight$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_roles WHERE rolname=current_user AND (rolsuper OR rolbypassrls)
  ) THEN
    RAISE EXCEPTION 'master column defaults backfill requires a migration role with complete tenant visibility';
  END IF;
END
$preflight$;

SET LOCAL row_security=off;

UPDATE "GROUP_MAST" SET
  "GR_RATE" = COALESCE("GR_RATE", 0),
  "TAX_PRC" = COALESCE("TAX_PRC", 0),
  "AVG_TOUCH" = COALESCE("AVG_TOUCH", 0),
  "AVG_FINE" = COALESCE("AVG_FINE", 0),
  "AVG_NWT" = COALESCE("AVG_NWT", 0),
  "AVG_RATE" = COALESCE("AVG_RATE", 0),
  "DAY_OP_PCS" = COALESCE("DAY_OP_PCS", 0),
  "DAY_OP_WT" = COALESCE("DAY_OP_WT", 0),
  "DAY_CL_PCS" = COALESCE("DAY_CL_PCS", 0),
  "DAY_CL_WT" = COALESCE("DAY_CL_WT", 0),
  "OP_TOUCH" = COALESCE("OP_TOUCH", 0),
  "OP_FINE" = COALESCE("OP_FINE", 0),
  "TOT_PCS" = COALESCE("TOT_PCS", 0),
  "PCS_RATE" = COALESCE("PCS_RATE", 0),
  "DATA_TRFR" = COALESCE("DATA_TRFR", 'N')
WHERE "GR_RATE" IS NULL
   OR "TAX_PRC" IS NULL
   OR "AVG_TOUCH" IS NULL
   OR "AVG_FINE" IS NULL
   OR "AVG_NWT" IS NULL
   OR "AVG_RATE" IS NULL
   OR "DAY_OP_PCS" IS NULL
   OR "DAY_OP_WT" IS NULL
   OR "DAY_CL_PCS" IS NULL
   OR "DAY_CL_WT" IS NULL
   OR "OP_TOUCH" IS NULL
   OR "OP_FINE" IS NULL
   OR "TOT_PCS" IS NULL
   OR "PCS_RATE" IS NULL
   OR "DATA_TRFR" IS NULL;

UPDATE "ITEM_MAST" SET
  "LBR_PRC" = COALESCE("LBR_PRC", 0),
  "IT_TOUCH" = COALESCE("IT_TOUCH", 0),
  "IT_WEST" = COALESCE("IT_WEST", 0),
  "OTH_RATE" = COALESCE("OTH_RATE", 0),
  "IT_LBR_RATE" = COALESCE("IT_LBR_RATE", 0),
  "IT_GHT_PRC" = COALESCE("IT_GHT_PRC", 0),
  "IT_BAG_WT" = COALESCE("IT_BAG_WT", 0),
  "MRP_DISC_PRC" = COALESCE("MRP_DISC_PRC", 0),
  "OP_TOUCH" = COALESCE("OP_TOUCH", 0),
  "OP_FINE" = COALESCE("OP_FINE", 0),
  "TOT_PCS" = COALESCE("TOT_PCS", 0),
  "PCS_RATE" = COALESCE("PCS_RATE", 0),
  "AVG_RATE" = COALESCE("AVG_RATE", 0),
  "AVG_TOUCH" = COALESCE("AVG_TOUCH", 0),
  "AVG_FINE" = COALESCE("AVG_FINE", 0),
  "AVG_NWT" = COALESCE("AVG_NWT", 0),
  "MIN_STK" = COALESCE("MIN_STK", 0),
  "OTHER_RATE" = COALESCE("OTHER_RATE", 0),
  "CON_PRC" = COALESCE("CON_PRC", 0),
  "DISC_PRC" = COALESCE("DISC_PRC", 0),
  "ITEM_RATE" = COALESCE("ITEM_RATE", 0),
  "BULK_SALE" = COALESCE("BULK_SALE", 'Y'),
  "DATA_TRFR" = COALESCE("DATA_TRFR", 'N'),
  "ITM_WITH_LOT_STK" = COALESCE("ITM_WITH_LOT_STK", 'N'),
  "OTH_DETL_POSTING" = COALESCE("OTH_DETL_POSTING", 'N'),
  "OTH_ITM_WT_REMOVE" = COALESCE("OTH_ITM_WT_REMOVE", 'N'),
  "OTH_RATE_TYPE" = COALESCE("OTH_RATE_TYPE", 'W')
WHERE "LBR_PRC" IS NULL
   OR "IT_TOUCH" IS NULL
   OR "IT_WEST" IS NULL
   OR "OTH_RATE" IS NULL
   OR "IT_LBR_RATE" IS NULL
   OR "IT_GHT_PRC" IS NULL
   OR "IT_BAG_WT" IS NULL
   OR "MRP_DISC_PRC" IS NULL
   OR "OP_TOUCH" IS NULL
   OR "OP_FINE" IS NULL
   OR "TOT_PCS" IS NULL
   OR "PCS_RATE" IS NULL
   OR "AVG_RATE" IS NULL
   OR "AVG_TOUCH" IS NULL
   OR "AVG_FINE" IS NULL
   OR "AVG_NWT" IS NULL
   OR "MIN_STK" IS NULL
   OR "OTHER_RATE" IS NULL
   OR "CON_PRC" IS NULL
   OR "DISC_PRC" IS NULL
   OR "ITEM_RATE" IS NULL
   OR "BULK_SALE" IS NULL
   OR "DATA_TRFR" IS NULL
   OR "ITM_WITH_LOT_STK" IS NULL
   OR "OTH_DETL_POSTING" IS NULL
   OR "OTH_ITM_WT_REMOVE" IS NULL
   OR "OTH_RATE_TYPE" IS NULL;

UPDATE "RATE_MAST" SET
  "CASH_AMT" = COALESCE("CASH_AMT", 0)
WHERE "CASH_AMT" IS NULL;

UPDATE "AC_MAST" SET
  "APP_TRFR" = COALESCE("APP_TRFR", 'N')
WHERE "APP_TRFR" IS NULL;

UPDATE "EMP_MAST" SET
  "DAY_HOURS" = COALESCE("DAY_HOURS", 0),
  "TDS_PRC" = COALESCE("TDS_PRC", 0),
  "TDS_AMT" = COALESCE("TDS_AMT", 0),
  "PF_PRC" = COALESCE("PF_PRC", 0),
  "PF_AMT" = COALESCE("PF_AMT", 0)
WHERE "DAY_HOURS" IS NULL
   OR "TDS_PRC" IS NULL
   OR "TDS_AMT" IS NULL
   OR "PF_PRC" IS NULL
   OR "PF_AMT" IS NULL;

COMMIT;
