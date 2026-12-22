import { describe, expect, it } from 'vitest';
import { saleItemRateFromAmount } from '@datacare/core';
import { saleRowTagged, withLessFromNet, withTypedItemAmount } from '../lib/saleLineEdit';

const row = {
  pcs: '1',
  grossWt: '10.5',
  lessWt: '0.5',
  netWt: '10',
  rate: '6000',
  making: '',
  lbrPct: '',
  lbrPctApplied: '',
  metalAmount: '',
  rateWith: '',
  rateType: 'G',
};
const weights = { netWt: 10, ghtWt: 0, fineWt: 10 };

describe('SAL-202: a typed ItAmt gives the rate (TR_SALE.cs:10819-10874)', () => {
  const cells = { pcs: 3, grossWt: 10.5, netWt: 10, ghtWt: 0, fineWt: 9.16, rateWith: 'N' };
  const keep = (v: number) => v;
  it.each([
    // [rate type, RtWith, amount, rate]: 58,000 over 10 net, 10.5 gross, 9.16 fine, 3 pieces.
    ['G', 'N', 58000, 5800],
    ['G', 'G', 58800, 5600],
    ['G', 'F', 45800, 5000],
    ['1', 'N', 58000, 58000],
    ['K', 'N', 800, 80000],
    ['P', 'N', 750, 250],
  ])('type %s with %s: %d gives %d', (rateType, rateWith, amount, rate) => {
    expect(saleItemRateFromAmount({ ...cells, rateType, rateWith }, amount, keep)).toBe(rate);
  });
  it('takes the ghat weight into the weight, so rate x weight is the amount again', () => {
    expect(saleItemRateFromAmount({ ...cells, ghtWt: 0.5 }, 63000, keep)).toBe(6000);
  });
  it('gives no rate without a weight or an amount', () => {
    expect(saleItemRateFromAmount({ ...cells, netWt: 0 }, 100, keep)).toBe(0);
    expect(saleItemRateFromAmount(cells, 0, keep)).toBe(0);
  });
  it('keeps the amount as typed beside the rounded rate, and an emptied cell clears both', () => {
    // 59,999 / 10 = 5,999.9: "5999.9" at two decimals.
    const typed = withTypedItemAmount({ ...row, metalAmount: '59999' }, weights, 'N');
    expect(typed).toMatchObject({ rate: '5999.9', metalAmount: '59999' });
    const cleared = withTypedItemAmount({ ...typed, metalAmount: '' }, weights, 'N');
    expect(cleared).toMatchObject({ rate: '', metalAmount: '' });
  });
  it('prices an Lbr% that waited for a rate (:10878-10900)', () => {
    const typed = withTypedItemAmount(
      { ...row, rate: '', lbrPct: '10', metalAmount: '60000' },
      weights,
      'N',
    );
    expect(typed).toMatchObject({ rate: '6000', making: '600.00', lbrPctApplied: '10' });
  });
});

describe('SAL-195: a typed NetWt gives LsWt (TR_SALE.cs:10541-10568)', () => {
  it('is Gross - Net', () => {
    expect(withLessFromNet({ ...row, netWt: '9.8' }).lessWt).toBe('0.7');
    expect(withLessFromNet({ ...row, netWt: '10.5' }).lessWt).toBe('');
  });
  it('waits for a Gross Wt', () => {
    expect(withLessFromNet({ ...row, grossWt: '', netWt: '9' }).lessWt).toBe('0.5');
  });
});

it('SAL-028: a row is a tag row when its TagNo is filled', () => {
  expect([saleRowTagged({ tagNo: 'T1' }), saleRowTagged({ tagNo: ' ' })]).toEqual([true, false]);
});
