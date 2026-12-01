-- WP-V1 (G102): TR_CASH reads CASH_DATA.RE_TRFR on reopen (TR_CASH.cs:2767-2771: a voucher whose RE_TRFR is 'Y'
-- counts as already transferred) and writes it on every save (:3051-3058: 'Y' when the reopened voucher was
-- transferred, otherwise 'N'). The web table lacked the column. Nullable, no default: existing rows keep NULL.
ALTER TABLE "CASH_DATA"
  ADD COLUMN IF NOT EXISTS "RE_TRFR" VARCHAR(1);
