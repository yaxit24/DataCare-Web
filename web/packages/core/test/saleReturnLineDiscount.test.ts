import { describe, expect, it } from 'vitest';
import { resolveRoundingPolicy } from '../src/roundingPolicy.js';
import {
  saleReturnDiscountedNet,
  saleReturnLabourDiscount,
} from '../src/saleReturnLineDiscount.js';

/**
 * G115: LDisc% / LDiscAmt of the Sales Return "Receive Item" line (CommPassTotal_Pr, TR_SALE_RTN.cs:5022-5025,
 * :5051-5071), worked by hand.
 */
describe('Sales Return line labour discount (G115)', () => {
  const rof0 = resolveRoundingPolicy({ LBR_ROF: 0 });
  const rof2 = resolveRoundingPolicy({ LBR_ROF: 2 });

  it('LDiscAmt = Math.Round(LAmt x LDisc% / 100, LBR_ROF), midpoint to even', () => {
    // 900 x 2.5% = 22.5: Math.Round(22.5, 0) = 22 (even); at 2 dp 22.50.
    expect(saleReturnLabourDiscount({ labour: 900, discountPct: 2.5 }, rof0)).toBe(22);
    expect(saleReturnLabourDiscount({ labour: 900, discountPct: 2.5 }, rof2)).toBe(22.5);
    // 450 x 7% = 31.5 -> 32 (even).
    expect(saleReturnLabourDiscount({ labour: 450, discountPct: 7 }, rof0)).toBe(32);
    // LDisc% recomputes over a typed amount.
    expect(
      saleReturnLabourDiscount({ labour: 900, discountPct: 10, discountAmount: 5 }, rof0),
    ).toBe(90);
  });

  it('without LDisc%, or without labour, the typed or imported LDiscAmt is kept', () => {
    expect(saleReturnLabourDiscount({ labour: 900, discountAmount: 50 }, rof0)).toBe(50);
    expect(
      saleReturnLabourDiscount({ labour: 0, discountPct: 10, discountAmount: 12.5 }, rof0),
    ).toBe(12.5);
    expect(saleReturnLabourDiscount({ labour: 900 }, rof0)).toBe(0);
  });

  it('an RtnMrp line takes the discount on the MRP and keeps its total (:5051-5067)', () => {
    expect(saleReturnLabourDiscount({ labour: 900, discountPct: 5, mrp: 2010 }, rof0)).toBe(100);
    expect(saleReturnDiscountedNet(2010, 100, 2010)).toBe(2010);
  });

  it('line total = ItAmt + LAmt + OthAmt - LDiscAmt at "0.00" (:5071)', () => {
    expect(saleReturnDiscountedNet(12900, 22)).toBe(12878);
    expect(saleReturnDiscountedNet(12900, 22.5)).toBe(12877.5);
  });
});
