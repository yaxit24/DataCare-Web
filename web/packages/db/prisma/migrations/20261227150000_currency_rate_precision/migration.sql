-- The desktop keeps CONV_MAST.CURRENCY_RATE as a float with three decimals (82.772 in the row it ships with every company).
-- Two decimals made every move of a desktop shop stop and ask about rounding. The other rates of this table are floats too.
ALTER TABLE "CONV_MAST" ALTER COLUMN "CURRENCY_RATE" TYPE double precision;
