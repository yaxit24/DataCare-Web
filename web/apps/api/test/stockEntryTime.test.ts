import { describe, expect, it } from 'vitest';
import {
  voucherTimeOf,
  withStockEntryTime,
  withStockEntryTimes,
} from '../src/modules/shared/stockEntryTime.js';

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

/** The voucher time is read once for the whole write set, as AC_DATA.ENTRY_TIME reads it (Ac_Ledr.cs:64). */
describe('the voucher time of a write set and the stock rows it stamps (B131)', () => {
  const header = { VCH_DATE: new Date('2026-11-28T00:00:00.000Z') };
  const time = new Date('2026-11-28T00:53:45.678Z');

  it('is the first valid VCH_TIME in write order: a Date, or a text longer than a bare date', () => {
    expect(
      voucherTimeOf([
        { table: 'SL_DATA', rows: [{ ...header, VCH_TIME: new Date('invalid') }] },
        { table: 'SL_DETL', rows: [{ VCH_TIME: '2026-11-28' }, { VCH_TIME: time }] },
        { table: 'SL_PR_DETL', rows: [{ VCH_TIME: '2026-11-29 01:02:03' }] },
      ]),
    ).toBe(time);
    expect(voucherTimeOf([{ table: 'RATE_CUT_DATA', rows: [{ VCH_TIME: ' 2026-11-28 ' }] }])).toBe(
      null,
    );
    expect(
      voucherTimeOf([{ table: 'RATE_CUT_DATA', rows: [{ VCH_TIME: '2026-11-28 00:53:45.678' }] }]),
    ).toBe('2026-11-28 00:53:45.678');
    expect(voucherTimeOf([])).toBe(null);
  });

  it('stamps every MAIN_STOCK row with it and leaves every other table, and the input, as they were', () => {
    const detail = { table: 'SL_DETL', rows: [{ SR_NO: 1, VCH_TIME: time }] };
    const stock = {
      table: 'MAIN_STOCK',
      rows: [
        { SR_NO: 3, ISR_NO: 1, ...header },
        { SR_NO: 4, ISR_NO: 1, ...header, ENTRY_TIME: header.VCH_DATE },
      ],
    };
    const ledger = { table: 'AC_DATA', rows: [{ LEDR_KEY: 'k', VCH_DATE: header.VCH_DATE }] };
    const stamped = withStockEntryTimes([detail, stock, ledger]);
    expect(stamped[0]).toBe(detail);
    expect(stamped[2]).toBe(ledger);
    expect(stamped[1]!.rows).toEqual([
      { SR_NO: 3, ISR_NO: 1, ...header, ENTRY_TIME: time },
      { SR_NO: 4, ISR_NO: 1, ...header, ENTRY_TIME: header.VCH_DATE },
    ]);
    expect(stock.rows[0]).not.toHaveProperty('ENTRY_TIME');
  });

  it('gives a stock voucher with no VCH_TIME anywhere the row date (Item_Lot_Stk A.VCH_DATE, Ac_Stock.cs:42)', () => {
    const [stock] = withStockEntryTimes([{ table: 'MAIN_STOCK', rows: [{ SR_NO: 1, ...header }] }]);
    expect(stock!.rows).toEqual([{ SR_NO: 1, ...header, ENTRY_TIME: header.VCH_DATE }]);
  });
});
