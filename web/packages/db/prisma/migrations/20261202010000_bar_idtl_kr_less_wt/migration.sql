-- WP-M2 (G103): BAR_IDTL.KR_LESS_WT, the Tag Opening stone grid's KrLsWt (column 18), which BtnSave_Click writes
-- (TR_TAG_OPBL.cs:11264) and the desktop schema carries. The web table lacked the column. Nullable, no default:
-- existing rows keep NULL.
ALTER TABLE "BAR_IDTL" ADD COLUMN IF NOT EXISTS "KR_LESS_WT" DECIMAL(14,3);
