import { describe, expect, it } from 'vitest';
import { oldGoldRowAmount } from '../lib/oldGoldRow';
import {
  editOldGoldRow,
  ogBlank,
  oldGoldBody,
  oldGoldItemPicked,
  oldGoldRowFine,
  oldGoldValue,
  ogRowsFromView,
  typeOldGoldAmount,
  type OgRow,
} from '../lib/saleOldGold';

const NO_RATE = { gold: 0, silver: 0 };
const typed = (edits: Array<[keyof OgRow, string]>, start: OgRow = ogBlank(), today = NO_RATE) =>
  edits.reduce((row, [key, value]) => editOldGoldRow(row, key, value, today), start);

/** 12.500 gross less 0.300: 12.200 net; touch 90: 10.980 fine; at 6,000 a fine gram 65,880. */
const ROW = typed([
  ['itCode', 'OG'],
  ['grossWt', '12.5'],
  ['otherWt', '0.3'],
  ['touch', '90'],
  ['rate', '6000'],
]);

describe('the old gold grid of the Sales bill (TR_SALE.cs:7336-7929)', () => {
  it('SAL-177: a new row is priced by fine', () => {
    expect(ogBlank()).toMatchObject({ rateType: 'F', itCode: '' });
  });
  it('SAL-170, 171, 172: NetWt = GrWt - LsWt, and Fine follows (:7821-7839)', () => {
    expect(ROW.netWt).toBe('12.2');
    expect(oldGoldRowFine(ROW)).toBe(10.98);
    expect(oldGoldRowAmount(ROW)).toBe(65880);
    expect(oldGoldRowAmount(editOldGoldRow(ROW, 'rateType', 'N', NO_RATE))).toBe(73200);
  });
  it('SAL-182: a typed NetAmt changes the rate and stands as typed (:7799-7810, :7896-7906)', () => {
    // 65,500 / 10.98 = 5,965.391... = 5,965.39 a fine gram; 10.98 x 5,965.39 is 65,499.98, and the bill keeps 65,500.
    const row = typeOldGoldAmount(ROW, '65500', { rate: '6000', touch: '90' }, NO_RATE);
    expect([row.rate, oldGoldRowAmount(row)]).toEqual(['5965.39', 65500]);
    expect(oldGoldBody([row])[0]).toMatchObject({ rate: 5965.39, amount: 65500 });
    // A paise amount stays too: 65,500.50 / 10.98 = 5,965.44.
    const paise = typeOldGoldAmount(ROW, '65500.5', { rate: '6000', touch: '90' }, NO_RATE);
    expect([paise.rate, oldGoldRowAmount(paise)]).toEqual(['5965.44', 65500.5]);
    // Reopened it is the same row; a weight change prices it from the rate again: 12 x 0.9 = 10.8 x 5,965.39.
    const [back] = ogRowsFromView({ oldGold: [{ ...oldGoldBody([row])[0], itType: 'G' }] });
    expect(oldGoldValue([back!])).toBe(65500);
    expect(oldGoldRowAmount(editOldGoldRow(back!, 'grossWt', '12.3', NO_RATE))).toBe(64426);
  });
  it('an emptied NetAmt goes back to the rate the row had', () => {
    const before = { rate: '6000', touch: '90' };
    const row = typeOldGoldAmount(ROW, '5', before, NO_RATE);
    expect(oldGoldRowAmount(typeOldGoldAmount(row, '', before, NO_RATE))).toBe(65880);
  });
  it('SAL-183: on an N row of OG the touch follows the day rate (:7909-7917)', () => {
    // 10 g net at 5,400 with fine gold at 6,000: 54,000 / 6,000 / 10 = 90.
    const row = typed(
      [
        ['itCode', 'OG'],
        ['rateType', 'N'],
        ['grossWt', '10'],
        ['rate', '5400'],
      ],
      ogBlank(),
      { gold: 6000, silver: 0 },
    );
    expect(row.touch).toBe('90');
  });
  it('SAL-167, 168: the item gives the name and the metal (:7593-7594)', () => {
    const silver = oldGoldItemPicked(ROW, { code: 'OS', name: 'OLD SILVER', IT_TYPE: 'S' });
    expect(silver).toMatchObject({ description: 'OLD SILVER', itType: 'S', metal: 'S' });
    expect(oldGoldItemPicked(ROW, { code: 'OG', name: 'OLD GOLD', IT_TYPE: 'G' }).metal).toBe('G');
  });
  it('a row with a weight and no rate is written, an empty one is not (:15636)', () => {
    expect(oldGoldBody([ogBlank(), typed([['grossWt', '2']])])).toMatchObject([
      { grossWt: 2, netWt: 2, amount: 0 },
    ]);
  });
});
