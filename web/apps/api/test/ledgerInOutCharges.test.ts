import { describe, expect, it } from 'vitest';
import { chargesOnce, type InOutRow } from '../src/modules/reports/ledgerInOut.js';

/**
 * U476: a wholesale voucher's labour and other charges stand in its stock row (Ac_Stock.cs:144 NET_AMT) and on a ledger line
 * of their own (RP_LEDR.cs:9151, any counter account outside the groups 25 and 30). In Out prints them once.
 */
const row = (over: Partial<InOutRow>): InOutRow =>
  ({
    ...{ date: '2026-12-01', coBook: 'WHS', vchNo: '00022', sign: '-', ldCode: '', entryType: 'S' },
    ...{ amount: 0, lbrAmt: 0, othAmt: 0, netAmt: 0, crAmt: 0, drAmt: 0 },
    ...over,
  }) as InOutRow;
const leg = (ldCode: string, drAmt: number, over: Partial<InOutRow> = {}) =>
  row({ entryType: 'L', ldCode, drAmt, ...over });
const slots = new Map([
  ['WHS|LBRINC', 'lbrAmt' as const],
  ['WHS|OTHCHRG', 'othAmt' as const],
]);
const total = (rows: InOutRow[]) => rows.reduce((t, r) => t + r.drAmt, 0);

describe('In Out: a charge of a wholesale voucher is printed once (U476)', () => {
  it('other charges of 200: on their ledger line, not on the item line too', () => {
    const out = chargesOnce(
      [row({ othAmt: 200, netAmt: 200, drAmt: 200 }), leg('OTHCHRG', 200)],
      slots,
    );
    expect(out[0]).toMatchObject({ othAmt: 200, netAmt: 0, drAmt: 0 }); // the cell keeps it (U479)
    expect(out[1]).toMatchObject({ drAmt: 200 });
    expect(total(out)).toBe(200);
  });

  it('labour and other charges of two lines leave the item amounts', () => {
    const out = chargesOnce(
      [
        row({ amount: 1000, lbrAmt: 300, othAmt: 50, netAmt: 1350, drAmt: 1350 }),
        row({ amount: 2000, lbrAmt: 100, netAmt: 2100, drAmt: 2100 }),
        leg('LBRINC', 400),
        leg('OTHCHRG', 50),
      ],
      slots,
    );
    expect(out.map((r) => r.drAmt)).toEqual([1000, 2000, 400, 50]);
    expect(out.slice(0, 2).map((r) => [r.lbrAmt, r.othAmt])).toEqual([
      [300, 50],
      [100, 0],
    ]);
    expect(total(out)).toBe(3450);
  });

  it('received: the credit side the same', () => {
    const out = chargesOnce(
      [
        row({ sign: '+', othAmt: 200, netAmt: 200, crAmt: 200 }),
        leg('OTHCHRG', 0, { sign: '+', crAmt: 200 }),
      ],
      slots,
    );
    expect(out[0]).toMatchObject({ netAmt: 0, crAmt: 0 });
  });

  it('nothing moves without that ledger line, with another sum on it, in another book or on an MRP line', () => {
    const line = row({ othAmt: 200, netAmt: 200, drAmt: 200 });
    for (const rows of [
      [line],
      [line, leg('OTHCHRG', 150)],
      [line, leg('CASH', 200)],
      [line, leg('OTHCHRG', 200, { vchNo: '00023' })],
      [row({ coBook: 'SAL', othAmt: 200, netAmt: 200 }), leg('OTHCHRG', 200, { coBook: 'SAL' })],
      [row({ amount: 900, othAmt: 200, netAmt: 1000, drAmt: 1000 }), leg('OTHCHRG', 200)],
    ])
      expect(chargesOnce(rows, slots)).toEqual(rows);
  });
});
