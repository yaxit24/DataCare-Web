-- WHS-102/WHS-305: RATE_CUT_ISU.FIX_WEST_PRC, the Wh Sales issue grid's FixWst% (column 22), which the save writes
-- (TR_WH_SALE.cs:13081) and the desktop schema carries (Ac_Image.cs:8711). The web table lacked the column. Nullable, no
-- default: the existing rows were saved without a fixed wastage and keep NULL, which reads as 0.
ALTER TABLE "RATE_CUT_ISU" ADD COLUMN IF NOT EXISTS "FIX_WEST_PRC" DECIMAL(9,4);
