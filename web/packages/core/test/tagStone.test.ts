import { describe, expect, it } from 'vitest';
import { tagStoneRow, tagStoneTotals, type TagStoneRow } from '../src/tagStone.js';

// Expected values are worked out by hand from TR_TAG_OPBL.cs CommPassTotal_Idtl (:4704-4957), not read back from the
// implementation. Column numbers are MSG_IDTL's (headers :3995-4157). "0.000" / "0.00" formats round half away from
// zero; Math.Round rounds half to even.
const visible = {
  karigarActWt: true,
  karigarLessWt: true,
  karigarConPct: true,
  karigarRateType: true,
  discPct: true,
};

describe('tag stone row, KrAWt column shown (the default, :4722-4778)', () => {
  it('KrAWt = Pcs x PcsWt; KrWt = KrAWt x KrA% / 100; Weight follows KrWt on the first pass', () => {
    // :4726 4 x 0.025 = 0.100; :4730 0.1 x 95 / 100 = 0.095; :4741-4744 old KrWt 0 <> 0.1 and Weight 0, so
    // OldKrWt = 0.100 and Weight = KrWt = 0.095.
    const row = tagStoneRow({ pcs: 4, pcsWt: 0.025, karigarActPct: 95 }, visible);
    expect(row).toMatchObject({
      karigarActWt: 0.1,
      karigarWt: 0.095,
      grossWt: 0.095,
      oldKrWt: 0.1,
    });
  });

  it('KrAWt without KrA% copies into KrWt (:4732-4735)', () => {
    expect(tagStoneRow({ karigarActWt: 0.2 }, visible)).toMatchObject({
      karigarWt: 0.2,
      grossWt: 0.2,
    });
  });

  it('KrLs% gives Weight = KrAWt x KrLs% / 100 and remembers it as OldGrWt (:4736-4740)', () => {
    // 0.5 x 90 / 100 = 0.45
    const row = tagStoneRow({ karigarActWt: 0.5, karigarLessPct: 90 }, visible);
    expect(row).toMatchObject({ grossWt: 0.45, oldGrWt: 0.45, karigarWt: 0.5 });
  });

  it('a Weight typed with KrWt blank fills KrWt (:4746-4750)', () => {
    expect(tagStoneRow({ grossWt: 0.3, oldKrWt: 0 }, visible)).toMatchObject({
      karigarWt: 0.3,
      oldGrWt: 0.3,
    });
  });

  it('ConWt = Weight x Con%; KrConWt = KrWt x KrCon% (:4751-4769)', () => {
    // 0.1 x 5 = 0.500 (Con% is the carat-to-gram factor, not a percentage); KrWt 0.1 x 4.8 = 0.480
    const row = tagStoneRow({ karigarActWt: 0.1, conPct: 5, karigarConPct: 4.8 }, visible);
    expect(row).toMatchObject({ conWt: 0.5, karigarConWt: 0.48 });
  });

  it('with KrCon% hidden, KrConWt = KrWt x Con% (:4770-4773)', () => {
    const row = tagStoneRow(
      { karigarActWt: 0.1, conPct: 5, karigarConPct: 4.8 },
      { ...visible, karigarConPct: false },
    );
    expect(row.karigarConWt).toBe(0.5);
  });
});

describe('tag stone row, KrAWt column hidden (:4779-4843)', () => {
  const hidden = { ...visible, karigarActWt: false };

  it('KrWt = Pcs x PcsWt; KrLsWt = KrWt x KrLs% / 100; Weight = KrWt - KrLsWt (:4781-4793)', () => {
    // KrWt 10 x 0.02 = 0.200; KrLsWt 0.2 x 10 / 100 = 0.020; Weight 0.2 - 0.02 = 0.180
    expect(tagStoneRow({ pcs: 10, pcsWt: 0.02, karigarLessPct: 10 }, hidden)).toMatchObject({
      karigarWt: 0.2,
      karigarLessWt: 0.02,
      grossWt: 0.18,
    });
  });

  it('a typed Weight stays and fills an empty KrWt, so the stone has its amount (B340)', () => {
    // NextDm TR_TAG_OPBL.cs:4673-4677. 0.300 x 3000 = 900.00
    const first = tagStoneRow({ pcs: 1, grossWt: 0.3 }, hidden);
    expect(first).toMatchObject({ grossWt: 0.3, karigarWt: 0.3 });
    const priced = tagStoneRow({ ...first, rate: 3000 }, hidden);
    expect(priced).toMatchObject({ grossWt: 0.3, amount: 900, netAmount: 900 });
    // A correction of the Weight stays too, also when another cell is left afterwards; KrWt keeps its value.
    const corrected = tagStoneRow({ ...priced, grossWt: 0.4 }, hidden);
    expect(tagStoneRow({ ...corrected, rate: 2000 }, hidden)).toMatchObject({
      grossWt: 0.4,
      karigarWt: 0.3,
      amount: 800,
    });
    // KrWt changed or emptied afterwards decides the Weight again.
    expect(tagStoneRow({ ...priced, karigarWt: 0.5 }, hidden).grossWt).toBe(0.5);
    expect(tagStoneRow({ ...priced, karigarWt: 0 }, hidden)).toMatchObject({
      grossWt: 0,
      karigarWt: 0,
    });
  });

  it('with KrLsWt hidden too, a new KrWt is copied into Weight (:4794-4806)', () => {
    expect(
      tagStoneRow({ pcs: 10, pcsWt: 0.02 }, { ...hidden, karigarLessWt: false }),
    ).toMatchObject({ karigarWt: 0.2, grossWt: 0.2, oldKrWt: 0.2 });
  });
});

describe('tag stone amounts (:4844-4919)', () => {
  it('blank P/W prices the weight; NetAmt = ItAmt - DiscAmt + LbrAmt', () => {
    // ItAmt 0.18 x 52000 = 9360.00; LbrAmt 3 pcs x 15 = 45.00; DiscAmt Math.Round(9360 x 2.5 / 100) = 234;
    // NetAmt 9360 - 234 + 45 = 9171.00
    const row = tagStoneRow(
      {
        pcs: 3,
        grossWt: 0.18,
        karigarWt: 0.18,
        oldGrWt: 0.18,
        rate: 52000,
        discPct: 2.5,
        lbrRate: 15,
      },
      visible,
    );
    expect(row).toMatchObject({ amount: 9360, discAmt: 234, lbrAmount: 45, netAmount: 9171 });
  });

  it('blank P/W with no weight prices the pieces (:4846-4849)', () => {
    expect(tagStoneRow({ pcs: 3, rate: 120 }, visible).amount).toBe(360);
  });

  it('P prices the pieces, any other P/W the weight (:4855-4862)', () => {
    const base = { pcs: 3, grossWt: 0.2, karigarWt: 0.2, oldGrWt: 0.2, rate: 100 };
    expect(tagStoneRow({ ...base, rateType: 'P' }, visible).amount).toBe(300);
    expect(tagStoneRow({ ...base, rateType: 'W' }, visible).amount).toBe(20);
  });

  it("P with a rate that Math.Round makes 0 falls through to weight pricing (:4855, banker's rounding)", () => {
    // Math.Round(0.5) = 0 (half to even), so the P branch is skipped and the rate prices the weight: 0.2 x 0.5 = 0.10
    const row = tagStoneRow(
      { pcs: 3, grossWt: 0.2, karigarWt: 0.2, oldGrWt: 0.2, rate: 0.5, rateType: 'P' },
      visible,
    );
    expect(row.amount).toBe(0.1);
  });

  it('the discount rounds half to even (Math.Round(x, 0), :4906)', () => {
    // 2500 x 1 / 100 = 25 -> 25; 2450 x 1 / 100 = 24.5 -> 24; 2550 x 1 / 100 = 25.5 -> 26
    const at = (amount: number) =>
      tagStoneRow({ amount, discPct: 1, rateType: 'X' }, visible).discAmt;
    expect(at(2450)).toBe(24);
    expect(at(2550)).toBe(26);
  });

  it('with Disc% hidden no discount is worked out (:4904)', () => {
    expect(
      tagStoneRow({ amount: 1000, discPct: 10, rateType: 'X' }, { ...visible, discPct: false })
        .discAmt,
    ).toBe(0);
  });

  it('PAmt follows KrP/W when shown, else P/W (:4863-4903); KrLAmt = KrLRate x Pcs (:4912-4915)', () => {
    const base = { pcs: 2, karigarActWt: 0.1, karigarRate: 1000, karigarLabourRate: 20 };
    // KrWt 0.100 priced by weight: 1000 x 0.1 = 100.00; KrLAmt 20 x 2 = 40.00
    expect(tagStoneRow({ ...base, karigarRateType: '' }, visible)).toMatchObject({
      karigarAmount: 100,
      karigarLabourAmount: 40,
    });
    // KrP/W P: 1000 x 2 pcs = 2000.00
    expect(tagStoneRow({ ...base, karigarRateType: 'P' }, visible).karigarAmount).toBe(2000);
    // KrP/W hidden: P/W decides, P prices the pieces
    expect(
      tagStoneRow(
        { ...base, rateType: 'P', karigarRateType: 'W' },
        { ...visible, karigarRateType: false },
      ).karigarAmount,
    ).toBe(2000);
  });

  it('formats: PcsWt-derived weights "0.000" half away from zero', () => {
    // 3 x 0.0335 = 0.1005 -> 0.101 (half away from zero)
    expect(tagStoneRow({ pcs: 3, pcsWt: 0.0335 }, visible).karigarActWt).toBe(0.101);
  });
});

describe('tag totals from the stone rows (:4920-4957)', () => {
  const rows: TagStoneRow[] = [
    {
      conWt: 0.5,
      karigarConWt: 0.48,
      netAmount: 9171,
      karigarAmount: 100,
      karigarLabourAmount: 40,
    },
    { conWt: 0.25, karigarConWt: 0, netAmount: 829, karigarAmount: 0, karigarLabourAmount: 10 },
  ];

  it('LsWt = sum ConWt, NetWt = GrWt - LsWt, KrOthWt = sum KrConWt, KrNwt = GrWt - KrOthWt', () => {
    // LsWt 0.750, NetWt 10.5 - 0.75 = 9.750; KrOthWt 0.480, KrNwt 10.5 - 0.48 = 10.020;
    // OthAmt 9171 + 829 = 10000.00; KrOthAmt 100 + 40 + 0 + 10 = 150.00
    expect(tagStoneTotals(rows, 10.5)).toEqual({
      lessWt: 0.75,
      netWt: 9.75,
      karigarOthWt: 0.48,
      karigarNetWt: 10.02,
      othAmt: 10000,
      karigarOthAmt: 150,
    });
  });

  it('a zero sum leaves the tag cell as it stands (undefined)', () => {
    expect(tagStoneTotals([{ netAmount: 50 }], 3)).toEqual({ othAmt: 50 });
    expect(tagStoneTotals([], 3)).toEqual({});
  });
});
