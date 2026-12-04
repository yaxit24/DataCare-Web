import { describe, expect, it } from 'vitest';
import { emptySaleResidual } from '../lib/saleResidual';
import { hallmarkGridUpi, hallmarkTenderBody } from '../app/(app)/txn/hallmark-sale/tenderBody';

/** G16 (PR #375 spec review): an emptied UPI or order grid clears what the reopened bill stored. */
describe('hallmark tender body', () => {
  it('an emptied order grid is sent as [] so the loaded orderRef is not replayed', () => {
    expect(hallmarkTenderBody(emptySaleResidual(), 0)).toMatchObject({ orders: [] });
  });

  it('an emptied UPI grid of a bill that had UPI rows clears UPI_DATA and UPI_AMT', () => {
    expect(hallmarkTenderBody(emptySaleResidual(), 2)).toMatchObject({ upiRows: [], upiAmt: 0 });
  });

  it('a bill that never used the UPI grid keeps its typed UPI amount', () => {
    const body = hallmarkTenderBody(emptySaleResidual(), 0);
    expect(body).not.toHaveProperty('upiRows');
    expect(body).not.toHaveProperty('upiAmt');
  });

  it('grid rows travel with their total', () => {
    const residual = {
      ...emptySaleResidual(),
      upiRows: [{ acCode: 'UPI01', acName: '', type: '', upiId: 'a@b', amount: '900' }],
      orders: [{ ordNo: '00012', ordBook: 'SOR', amount: '3500', rest: {} }],
    };
    expect(hallmarkTenderBody(residual, 0)).toMatchObject({
      upiRows: [{ acCode: 'UPI01', amount: 900 }],
      upiAmt: 900,
      orders: [{ ordNo: '00012', ordBook: 'SOR', amount: 3500 }],
    });
    expect(hallmarkGridUpi(residual)).toBe(900);
    expect(hallmarkGridUpi(emptySaleResidual())).toBeNull();
  });
});
