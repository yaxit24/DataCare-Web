import { describe, expect, it } from 'vitest';
import { STOCK_REFRESH_VERIFIED } from '../src/modules/utilities/stockRefreshApply.js';
import { STOCK_AREAS } from '../src/modules/utilities/stockRefreshSpecs.js';

// G47 / D11: Stock repair apply is on only for the areas whose real-year replay showed no `differs`
// (Windows lab, WIN2-VERIFY-2 R1 and WIN2-VERIFY-3 R2). Adding an area needs that evidence first.
describe('STOCK_REFRESH_VERIFIED (D11)', () => {
  it('lists exactly the areas the real-year replay cleared', () => {
    expect([...STOCK_REFRESH_VERIFIED].sort()).toEqual(['purchase', 'sales-order', 'wholesale']);
  });

  it('names only real stock areas', () => {
    const ids = new Set(STOCK_AREAS.map((a) => a.id));
    for (const id of STOCK_REFRESH_VERIFIED) expect(ids.has(id), id).toBe(true);
  });

  it('keeps the areas without real-year evidence preview-only', () => {
    for (const id of ['sales', 'tag-opening', 'item-opening', 'sales-return', 'tag-cancel'])
      expect(STOCK_REFRESH_VERIFIED.has(id), id).toBe(false);
  });
});
