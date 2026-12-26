import { describe, expect, it } from 'vitest';
import { cell, keepFine, saleLineFromView } from '../lib/saleResidual';

/** WP-26 review of #250: the reopened line carries the stored ITM_AMT, ITM_FINE and KR_* back, zero included. */
describe('Sales Invoice reopen line (TR_SALE.cs:14365-14412)', () => {
  it('keeps typed ITM_AMT, ITM_FINE and a zero KR_NET_WT as stored', () => {
    const row = saleLineFromView({
      itCode: 'G',
      metalAmount: 61000,
      fineWt: 9.2,
      karigarNetWt: 0,
      karigarFine: 0,
    });
    expect([row.metalAmount, row.fineWt, row.karigarNetWt, row.karigarFine]).toEqual([
      '61000',
      '9.2',
      '0',
      '0',
    ]);
    expect([cell(row.metalAmount as string), cell(row.karigarNetWt as string), cell('')]).toEqual([
      61000,
      0,
      undefined,
    ]);
  });

  it('brings back every cell of the row, the hidden ones included (C10, TR_SALE.cs:14375-14430)', () => {
    const stored = {
      tblCode: '002',
      huid: 'AB1234',
      westPct: 2,
      ghtWt: 0.05,
      mrp: 1200,
      metal: 'S',
    };
    expect(saleLineFromView({ ...stored, discountAmount: 15 })).toMatchObject({
      ...{ tblCode: '002', huid: 'AB1234', westPct: '2', ghtWt: '0.05', mrp: '1200', metal: 'S' },
      discountAmount: '15',
    });
  });

  it('a weight or touch edit drops the reopened fine; other edits keep it', () => {
    expect(keepFine({ fineWt: '9.2' }, 'netWt').fineWt).toBe('');
    expect(keepFine({ fineWt: '9.2' }, 'remark').fineWt).toBe('9.2');
  });
});
