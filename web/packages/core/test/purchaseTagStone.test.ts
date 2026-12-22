import { describe, expect, it } from 'vitest';
import { purchaseTagStoneRow, purchaseTagStoneTotals } from '../src/purchaseTagStone.js';

/** The Lite template's TAG_IDTL shows KrWt and hides KrCon% (COL_MAST). */
const lite = { karigarConPct: false, karigarWt: true };

describe('Purchase tag stones (CommPassTotal_Idtl, TR_PURC.cs:8158-8330)', () => {
  it('a weight typed in KrWt is the Weight too, Con% turns it into grams and the rate prices it', () => {
    // 1.25 ct x 0.2 = 0.250 g (:8188-8191); 4000 x 1.25 = 5000.00 (:8230-8233).
    expect(
      purchaseTagStoneRow({ pcs: 5, karigarWt: 1.25, conPct: 0.2, rate: 4000 }, lite),
    ).toMatchObject({
      ...{ karigarWt: 1.25, grossWt: 1.25, conWt: 0.25, karigarConWt: 0.25 },
      ...{ amount: 5000, netAmount: 5000 },
    });
  });

  it('Pcs x PcsWt gives KrWt, KrLs% of it is the Weight, but the con weight is of the Weight before (:8171-8223)', () => {
    // 4 x 0.5 = 2.000; first pass: Weight 2.000, ConWt 0.400; then 2.000 x 90% = 1.800.
    const row = purchaseTagStoneRow({ pcs: 4, pcsWt: 0.5, karigarLessPct: 90, conPct: 0.2 }, lite);
    expect(row).toMatchObject({ karigarWt: 2, conWt: 0.4, grossWt: 1.8 });
    expect(purchaseTagStoneRow(row, lite).conWt).toBe(0.36);
  });

  it('P/W P prices by pieces, and a rate Math.Round makes 0 prices by weight (:8235-8242)', () => {
    expect(purchaseTagStoneRow({ pcs: 3, grossWt: 2, rateType: 'P', rate: 100 }, lite).amount).toBe(
      300,
    );
    expect(purchaseTagStoneRow({ pcs: 3, grossWt: 2, rateType: 'P', rate: 0.5 }, lite).amount).toBe(
      1,
    );
  });

  it('PAmt follows KrWt when that column shows, else the Weight (:8243-8276)', () => {
    const row = { karigarWt: 2, grossWt: 1.5, karigarRate: 100 };
    expect(purchaseTagStoneRow(row, lite).karigarAmount).toBe(200);
    expect(purchaseTagStoneRow(row, { ...lite, karigarWt: false }).karigarAmount).toBe(150);
  });

  it('labour by the piece adds to NetAmt; a typed NetAmt with nothing to work it out stays (:8277-8286)', () => {
    expect(purchaseTagStoneRow({ pcs: 5, amount: 5000, lbrRate: 20 }, lite)).toMatchObject({
      lbrAmount: 100,
      netAmount: 5100,
    });
    expect(purchaseTagStoneRow({ netAmount: 750 }, lite).netAmount).toBe(750);
  });

  it('the totals are LsWt and OthAmt of the tag; a zero total leaves its cell alone (:8287-8325)', () => {
    expect(
      purchaseTagStoneTotals([
        { conWt: 0.25, netAmount: 5000 },
        { conWt: 0.1, netAmount: 250 },
      ]),
    ).toEqual({ lessWt: 0.35, otherAmount: 5250 });
    expect(purchaseTagStoneTotals([{ netAmount: 10 }])).toEqual({ otherAmount: 10 });
  });
});
