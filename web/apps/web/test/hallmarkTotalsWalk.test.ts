import { describe, expect, it } from 'vitest';
import { nextTotalsStop, type TotalsWalkState } from '../lib/hallmarkTotalsWalk';

// TR_SALE_HM MSG2_TOTAL_KeyDown, TR_SALE_HM.cs:13560-13716.
const base: TotalsWalkState = {
  chequeAmt: '',
  cardAmt: '',
  schemeAmount: '',
  order: 0,
  oldGold: 0,
  oldSilver: 0,
};
const walk = (state: Partial<TotalsWalkState>, from = 'Cheque Amt') => {
  const s = { ...base, ...state };
  const out: string[] = [];
  let at: string | undefined = from;
  while (at && at !== 'save' && out.length < 30) {
    at = nextTotalsStop(at, s);
    if (at) out.push(at);
  }
  return out;
};

describe('Hallmark totals Enter walk', () => {
  it('a zero walk goes Cheque, Card, Scheme, Cash, Cash Paid, Kasar, Employee, Bank Name, Narration, Save', () => {
    expect(walk({})).toEqual([
      'Card Amt',
      'Scheme Amt',
      'Cash Amt',
      'Cash Paid Amt',
      'Kasar Amt',
      'Employee',
      'Bank Name',
      'Narration',
      'save',
    ]);
  });
  it('a non-zero Cheque or Card amount enters the row account cell', () => {
    expect(walk({ chequeAmt: '500', cardAmt: '100' }).slice(0, 5)).toEqual([
      'Cheque Bank A/c',
      'Chq No',
      'Card Amt',
      'Card A/c',
      'Scheme Amt',
    ]);
  });
  it('a non-zero Order or Old metal amount enters its grid', () => {
    expect(walk({ order: 100 }, 'Card Amt')[0]).toBe('order-grid');
    expect(walk({ oldGold: 100 }, 'Card Amt')[0]).toBe('old-gold-grid');
    expect(walk({ oldSilver: 100 }, 'Card Amt')[0]).toBe('old-silver-grid');
  });
  it('a non-zero Scheme amount enters the scheme account', () => {
    expect(walk({ schemeAmount: '5' }, 'Scheme Amt')).toEqual([
      'Scheme A/c',
      'Cash Amt',
      'Cash Paid Amt',
      'Kasar Amt',
      'Employee',
      'Bank Name',
      'Narration',
      'save',
    ]);
  });
});
