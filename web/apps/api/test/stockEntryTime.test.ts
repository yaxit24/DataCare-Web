import { describe, expect, it } from 'vitest';
import { withStockEntryTime } from '../src/modules/shared/stockEntryTime.js';

/**
 * B131 (WP-X3F): the MAIN_STOCK.ENTRY_TIME rule of the posting layer.
 *
 * Desktop: the stock builders copy the voucher's time from the line they post (`A.VCH_TIME`, Sale_Stk
 * Ac_Stock.cs:114 and :116, Purc_Stk :140), a few copy the line's date (`A.VCH_DATE`, Item_Lot_Stk :42), and
 * Itm_Opbl_Stk writes the day before the year opens into VCH_DATE and ENTRY_TIME alike (:15).
 */
describe('MAIN_STOCK.ENTRY_TIME of a posted stock row (B131)', () => {
  // VCH_TIME of a voucher dated 28 November and saved at 00:53:45 on the shop's clock (UTC parts = wall clock).
  const voucherTime = new Date('2026-11-28T00:53:45.678Z');
  const voucherDay = new Date('2026-11-28T00:00:00.000Z');

  it('copies the voucher time onto a stock row that carries none (Sale_Stk A.VCH_TIME, Ac_Stock.cs:114)', () => {
    expect(withStockEntryTime({ SR_NO: 3, VCH_DATE: voucherDay }, voucherTime)).toEqual({
      SR_NO: 3,
      VCH_DATE: voucherDay,
      ENTRY_TIME: voucherTime,
    });
    expect(
      withStockEntryTime({ SR_NO: 3, VCH_DATE: voucherDay, ENTRY_TIME: null }, voucherTime)
        .ENTRY_TIME,
    ).toBe(voucherTime);
  });

  it('keeps the value a writer supplies (Itm_Opbl_Stk: the day before the year opens, Ac_Stock.cs:15)', () => {
    const eve = new Date('2026-03-31T00:00:00.000Z');
    expect(withStockEntryTime({ VCH_DATE: eve, ENTRY_TIME: eve }, voucherTime).ENTRY_TIME).toBe(
      eve,
    );
  });

  it('takes the row date when the voucher carries no VCH_TIME (Item_Lot_Stk A.VCH_DATE, Ac_Stock.cs:42)', () => {
    expect(withStockEntryTime({ VCH_DATE: voucherDay }, null).ENTRY_TIME).toBe(voucherDay);
  });

  it('leaves a row with neither a voucher time nor a date as it is, and never changes its argument', () => {
    const bare = { SR_NO: 1 };
    expect(withStockEntryTime(bare, null)).toEqual({ SR_NO: 1 });
    const row = { SR_NO: 1, VCH_DATE: voucherDay };
    withStockEntryTime(row, voucherTime);
    expect(row).toEqual({ SR_NO: 1, VCH_DATE: voucherDay });
  });
});
