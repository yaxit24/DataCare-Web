-- MAIN_STOCK.ENTRY_TIME is a datetime on the desktop: its builders copy the voucher's VCH_TIME into it (Ac_Stock.cs:114,
-- :140, :247, :331). The web's writers pass that time too, but the column kept only the day. Found on a copy of a real
-- shop: 615 of its stock rows have a time of day.
--
-- Rows already stored keep their day at 00:00:00; Data Refresh (Stock) writes the voucher's time into them.
ALTER TABLE "MAIN_STOCK" ALTER COLUMN "ENTRY_TIME" TYPE TIMESTAMP(6);
