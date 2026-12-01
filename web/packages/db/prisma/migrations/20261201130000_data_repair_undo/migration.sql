-- Data Refresh: undo of an applied run (WP-D3, G48).
--
-- An applied repair keeps the rows it replaced in `before_rows` (migration 20261127130000). Undo puts them back. Two
-- things have to be recorded for that to be safe:
--
--  * `after_marks`: a fingerprint of the rows the repair wrote, taken inside the apply's own transaction. Undo restores a
--    voucher only if its rows still carry that fingerprint, so a voucher saved or changed after the repair is never
--    overwritten with the older rows.
--  * `undoes_run_id`: an undo is a new, append-only run (state 'undone') that names the applied run it reverses. The
--    applied run is never edited, and a unique index lets a run be undone once.
--
-- Additive: no existing column, policy or row changes. The immutability trigger now protects 'undone' runs the same way
-- it protects 'applied' and 'failed' ones; its body is otherwise the one of migration 20260730010000.
ALTER TABLE "data_repair_run"
  ADD COLUMN IF NOT EXISTS "after_marks"   jsonb,
  ADD COLUMN IF NOT EXISTS "undoes_run_id" bigint;

COMMENT ON COLUMN "data_repair_run"."after_marks" IS
  'fingerprint of the rows an applied repair wrote, checked before the repair is undone';
COMMENT ON COLUMN "data_repair_run"."undoes_run_id" IS
  'the applied run an undo (state undone) reverses';

-- A run is undone at most once.
CREATE UNIQUE INDEX IF NOT EXISTS "data_repair_run_undone_uq"
  ON "data_repair_run" ("tenant_id", "undoes_run_id") WHERE "state" = 'undone';

CREATE OR REPLACE FUNCTION "data_repair_run_immutable"() RETURNS trigger AS $$
BEGIN
  IF OLD."state" NOT IN ('applied', 'failed', 'undone') THEN
    RETURN NEW;                                  -- a preview row may still be superseded
  END IF;
  IF TG_OP = 'DELETE'
     AND coalesce(current_setting('app.allow_repair_purge', true), '') = 'on' THEN
    RETURN OLD;                                  -- explicit retention/purge
  END IF;
  RAISE EXCEPTION 'data_repair_run %: terminal runs are immutable', OLD."row_id";
END;
$$ LANGUAGE plpgsql;
