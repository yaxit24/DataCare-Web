-- WP-V2 (G23): TR_CONTRA reads CONTRA_DATA.RE_TRFR on reopen (TR_CONTRA.cs:2454-2457: a voucher whose RE_TRFR is 'Y'
-- counts as already transferred) and writes it on every save (:2806-2812: 'Y' when the reopened voucher was
-- transferred, otherwise 'N'). The web table lacked the column. Nullable, no default: existing rows keep NULL.
ALTER TABLE "CONTRA_DATA"
  ADD COLUMN IF NOT EXISTS "RE_TRFR" VARCHAR(1);
