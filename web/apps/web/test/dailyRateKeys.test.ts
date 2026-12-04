import { describe, expect, it } from 'vitest';
import { nextRateBox, RATE_TAB_ORDER } from '../lib/dailyRateKeys';

/**
 * B31: Daily Rate's rate boxes pass the cursor on with Enter, in the desktop's tab order (MS_RATE.cs: nGoldRate_KeyDown
 * :2303-2310 sends TAB, nSilverRate_KeyDown :2314-2368 sends TAB only when the USD boxes show and otherwise prices the
 * grid and enters it at row 1, column 5; nPrGoldRate, nPrSilverRate and nGoldOzRate (:2466-2504) send TAB, and
 * nSilverOzRate, the last, prices the grid). The order is the designer's TabIndex: nGoldRate 1, nSilverRate 2,
 * nPrGoldRate 3, nPrSilverRate 4, nGoldOzRate 5, nSilverOzRate 6 (web/apps/api/form-specs/MS_RATE.initcomp.json).
 */
describe('nextRateBox', () => {
  it('a company without the purchase and USD boxes goes Gold Rate, Silver Rate, then the grid', () => {
    expect(nextRateBox('goldRate', false)).toBe('silverRate');
    expect(nextRateBox('silverRate', false)).toBeNull();
  });
  it('a UAE company goes through the purchase and USD boxes in TabIndex order, the last one enters the grid', () => {
    const walk: string[] = ['goldRate'];
    for (let box = nextRateBox('goldRate', true); box; box = nextRateBox(box, true)) walk.push(box);
    expect(walk).toEqual([
      'goldRate',
      'silverRate',
      'prGoldRate',
      'prSilverRate',
      'goldOzRate',
      'silverOzRate',
    ]);
    expect(nextRateBox('silverOzRate', true)).toBeNull();
  });
  it('the order is the one the designer gives', () => {
    expect(RATE_TAB_ORDER).toEqual([
      'goldRate',
      'silverRate',
      'prGoldRate',
      'prSilverRate',
      'goldOzRate',
      'silverOzRate',
    ]);
  });
});
