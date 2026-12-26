import { describe, expect, it } from 'vitest';
import { closingBalance, partyBalanceLabel } from '../lib/partyBalanceLabels';

describe('U325: money, gold and silver each have their own label on Wh Sales', () => {
  it('writes the words of TR_WH_SALE.cs:12316-12356', () => {
    const texts = ([12.345, -12.345, 0] as const).map((value) =>
      (['amount', 'gold', 'silver'] as const).map((unit) => partyBalanceLabel(value, unit).text),
    );
    expect(texts).toEqual([
      ['12.35 : Cr Amt', '12.345 : Cr Gold', '12.345 : Cr Silvr'],
      ['12.35 : Dr Amt', '12.345 : Dr Gold', '12.345 : Dr Silvr'],
      [': Amt', ': Gold', ': Silvr'],
    ]);
  });
  it('adds the fine of the voucher to the metal of the Item Type box (:15621-15674)', () => {
    const opening = { amount: 100, gold: 2, silver: -3 };
    const band = { paymentOs: 50, receivedOs: 200, totFineCr: 1, totFineDr: 5 };
    expect(closingBalance(opening, band, 'G')).toEqual({ amount: -50, gold: -2, silver: -3 });
    expect(closingBalance(opening, band, 'S')).toEqual({ amount: -50, gold: 2, silver: -7 });
  });
});
