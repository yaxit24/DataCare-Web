import { describe, it, expect } from 'vitest';
import {
  buildPurchaseFineLedger,
  buildPurchaseLedger,
  buildExpenseLegs,
  computeLine,
  lineFine,
} from '../src/modules/purchase/purchase.js';
import { ledgerBalance } from '../src/modules/posting/posting.js';
import { purchaseExpenseSplit } from '../src/modules/shared/settingsBehavior.js';
import { billTotals, resolveRoundingPolicy } from '@datacare/core';

const key = { CO_CODE: '01', LC_CODE: '01', CO_YEAR: '2024', CO_BOOK: 'PUR', VCH_NO: '1' };

describe('purchase builders', () => {
  it('posts TCS debit leg 13 against the supplier (Ac_Ledr.cs:434, B255 source numbering)', () => {
    const lines = buildPurchaseLedger({
      key,
      acCode: 'SUPP',
      purchaseAc: 'PUR',
      taxAc: 'GST',
      roundAc: 'ROUND',
      totals: { total: 200000, taxable: 200000, tax: 0, roundOff: 0 },
      tcs: 200,
      tcsAc: 'TCSAC',
    });
    expect(lines.find((l) => l.legType === 13)).toMatchObject({
      AC_CODE: 'TCSAC',
      LD_CODE: 'SUPP',
      DR_AMT: 200,
      CR_AMT: 0,
    });
    expect(lines.find((l) => l.AC_CODE === 'SUPP')?.CR_AMT).toBe(200200);
    expect(ledgerBalance(lines).balanced).toBe(true);
  });
  it('lineFine uses the standard purchase-item policy', () => {
    expect(lineFine({ itCode: 'I1', netWt: 10, touch: 91.6 })).toBe(9.16);
    expect(lineFine({ itCode: 'I1', fineWt: 5 })).toBe(5); // explicit wins
    expect(lineFine({ itCode: 'I1', fineWt: 9.1605 })).toBe(9.161);
  });
  it('lineFine folds in ghat weight + wastage% (desktop (net+ght)×(touch+west)/100)', () => {
    expect(lineFine({ itCode: 'I1', netWt: 10, ghtWt: 2, touch: 90, westPct: 2 })).toBe(11.04); // (10+2)×(90+2)/100
    expect(lineFine({ itCode: 'I1', netWt: 10, touch: 91.6, westPct: 0, ghtWt: 0 })).toBe(9.16); // back-compat
  });
  it('lineFine selects the old-gold/Kun policy when its optional inputs are present', () => {
    expect(
      lineFine({
        itCode: 'OLD',
        netWt: 10,
        ghtWt: 2,
        touch: 90,
        westPct: 2,
        lesTouch: 5,
        kunFine: 0.4,
      }),
    ).toBe(10.84);
  });
  it('computeLine: metal = fine × rate, net = metal + labour', () => {
    const c = computeLine({
      itCode: 'I1',
      netWt: 10,
      touch: 100,
      rate: 100,
      labourType: 'fixed',
      labourFixed: 50,
    });
    expect(c.fine).toBe(10);
    expect(c.metal).toBe(1000);
    expect(c.net).toBe(1050);
  });
  it('buildPurchaseLedger balances (Cr supplier = Dr purchase + Dr tax)', () => {
    const lines = buildPurchaseLedger({
      key,
      acCode: 'SUPP',
      purchaseAc: 'PURCHASE',
      taxAc: 'GST-INPUT',
      roundAc: 'ROF',
      controlAc: 'CTRL',
      totals: { total: 1030, taxable: 1000, tax: 30, roundOff: 0 },
    });
    const b = ledgerBalance(lines);
    expect(b.balanced).toBe(true);
    expect(b.cr).toBe(1030); // supplier credited the full total
    expect(lines.length).toBe(3);
    expect(lines).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ AC_CODE: 'SUPP', LD_CODE: 'CTRL', CR_AMT: 1030 }),
        expect.objectContaining({ AC_CODE: 'PURCHASE', LD_CODE: 'SUPP', DR_AMT: 1000 }),
        expect.objectContaining({ AC_CODE: 'GST-INPUT', LD_CODE: 'SUPP', DR_AMT: 30 }),
      ]),
    );
  });
});

describe('per-group expense allocation (GROUP_MAST.PURC_AC)', () => {
  const sum = (legs: { amount: number }[]) =>
    Math.round(legs.reduce((s, l) => s + l.amount, 0) * 100) / 100;
  it('single account → one leg = taxable', () => {
    expect(buildExpenseLegs([{ net: 800, ac: 'PURCHASE' }], 800, 800)).toEqual([
      { ac: 'PURCHASE', amount: 800 },
    ]);
  });
  it('multi-group splits proportional, Σ == taxable exactly', () => {
    const legs = buildExpenseLegs(
      [
        { net: 700, ac: 'GOLD_PURC' },
        { net: 300, ac: 'SILVER_PURC' },
      ],
      1000,
      1000,
    );
    expect(legs.length).toBe(2);
    expect(sum(legs)).toBe(1000);
  });
});

describe('desktop purchase fine sub-ledger policy', () => {
  it('posts only zero-money fixed-rate lines with workflow-specific gold/silver weights', () => {
    const lines = buildPurchaseFineLedger({
      key,
      acCode: 'SUPP',
      purchaseAc: 'PURCHASE',
      purcAcByItem: { GOLD: 'GOLD_PURC' },
      lines: [
        { itCode: 'GOLD', metal: 'G', fine: 10.111, otherFineWt: 0.222, metalAmount: 0 },
        { itCode: 'SILV', metal: 'S', fine: 20, silverFineWt: 5.555, metalAmount: 0 },
        { itCode: 'PAID', metal: 'G', fine: 99, metalAmount: 100 },
      ],
    });
    // B255: leg 29 per line with ITM_FINE <> 0 (party / D.PURC_AC, A.IT_TYPE, ITM_FINE + ITM_OTH_FINE, Ac_Ledr.cs:466)
    // and leg 30 per line with SILVER_FINE <> 0 (party / '00009', 'S', SILVER_FINE, :468).
    expect(
      lines.map((l) => [
        (l as never as { legKeySuffix: string }).legKeySuffix,
        l.IT_TYPE,
        l.LD_CODE,
        l.FINE_WT,
      ]),
    ).toEqual([
      ['129'.padStart(12), 'G', 'GOLD_PURC', 10.333],
      ['229'.padStart(12), 'S', 'PURCHASE', 20],
      ['230'.padStart(12), 'S', '00009', 5.555],
    ]);
    expect(lines.every((line) => line.SIGN === '+' && line.DR_AMT === 0 && line.CR_AMT === 0)).toBe(
      true,
    );
    expect(
      buildPurchaseFineLedger({
        key,
        acCode: 'SUPP',
        purchaseAc: 'PURCHASE',
        rateUnfix: true,
        lines: [{ itCode: 'GOLD', metal: 'G', fine: 10, metalAmount: 0 }],
      }),
    ).toEqual([]);
  });
});

it.each([
  ['F', 900],
  ['G', 1200],
  ['N', 1100],
  ['P', 900],
] as const)('computeLine applies PR_AMT_TYPE=%s to metal amount', (type, expected) => {
  const c = computeLine(
    { itCode: 'I1', grossWt: 12, netWt: 10, ghtWt: 1, fineWt: 9, rate: 100 },
    undefined,
    type,
  );
  expect(c.metal).toBe(expected);
});

describe('TR_PURC whole-rupee component stages (G198/N188)', () => {
  const line = {
    itCode: 'GOLD',
    pcs: 1,
    grossWt: 10,
    netWt: 10,
    ghtWt: 0,
    touch: 91.6,
    rate: 6123.45,
    labourType: 'per_gram' as const,
    labourRate: 237.5,
    rateType: 'G' as const,
  };
  const policy = resolveRoundingPolicy({ PR_RATE_ROF: 2, TAX_ROF: 2, TOT_AMT_ROF: 0 });

  it('computes the primary desktop vector without a paise intermediate', () => {
    expect(computeLine(line, policy, 'F', true)).toEqual({
      fine: 9.16,
      metal: 56091,
      labour: 2375,
      net: 58466,
    });
  });

  it('normalizes four-decimal explicit fine before the whole-rupee item stage', () => {
    expect(computeLine({ ...line, fineWt: 9.1605, rate: 1000 }, policy, 'F', true)).toEqual({
      fine: 9.161,
      metal: 9161,
      labour: 2375,
      net: 11536,
    });
  });

  it('preserves a 0.40 other charge in the detail net', () => {
    expect(computeLine({ ...line, otherAmount: 0.4 }, policy, 'F', true)).toEqual({
      fine: 9.16,
      metal: 56091,
      labour: 2375,
      net: 58466.4,
    });
  });

  it('leaves explicit item and labour amount overrides unchanged', () => {
    expect(
      computeLine({ ...line, metalAmount: 56090.8, labourAmount: 2375.25 }, policy, 'F', true),
    ).toEqual({ fine: 9.16, metal: 56090.8, labour: 2375.25, net: 58466.05 });
  });

  it('keeps header TOT_AMT_ROF and TAX_ROF separate from component rounding', () => {
    const zeroDecimal = billTotals(
      { lineNetTotal: 58466.4, taxRatePct: 3, interState: false },
      policy,
    );
    expect(zeroDecimal).toMatchObject({
      net: 58466,
      taxable: 58466,
      tax: 1753.98,
      roundOff: 0.02,
      total: 60220,
    });

    const twoDecimal = billTotals(
      { lineNetTotal: 58466.4, taxRatePct: 3, interState: false },
      resolveRoundingPolicy({ PR_RATE_ROF: 2, TAX_ROF: 2, TOT_AMT_ROF: 2 }),
    );
    expect(twoDecimal).toMatchObject({
      net: 58466.4,
      taxable: 58466.4,
      tax: 1753.99,
      roundOff: 0,
      total: 60220.39,
    });
  });
});

it('PURC_WITH_LBR allocates labour and other either with purchase or separately', () => {
  expect(purchaseExpenseSplit(120, 15, 5, true)).toEqual({ primary: 120, labourOther: 0 });
  expect(purchaseExpenseSplit(120, 15, 5, false)).toEqual({ primary: 100, labourOther: 20 });
});

describe('purchase fine legs are per LINE, not per metal/account', () => {
  // Measured on book 035: 42 real type-21 legs, and voucher 00004 alone has THREE - lines 1, 2 and 3 carrying
  // 12.712, 11.950 and 3.950, all gold and all against purchase account 00008. Aggregating by metal+account
  // collapsed them into a single leg of 28.612.
  //
  // The keys are 33 characters with `<line><leg>` right-aligned in 12 - the cash books' shape - while the SAME
  // BOOK's money legs are 23 with the leg type at 22-23. One table, two layouts, chosen by leg type:
  //
  //     [01002024-202503500004         121]  fine 12.712
  //     [01002024-202503500004         221]  fine 11.950
  //     [01002024-202503500004         321]  fine  3.950
  const key = {
    CO_CODE: '01',
    LC_CODE: '00',
    CO_YEAR: '2024-2025',
    CO_BOOK: '035',
    VCH_NO: '00004',
  };
  const line = (fine: number) => ({
    itCode: 'GOLD',
    metal: 'G' as const,
    fine,
    metalAmount: 0,
  });

  it('writes one leg per line, each with its own fine weight and line number', () => {
    const legs = buildPurchaseFineLedger({
      key,
      acCode: '000258',
      purchaseAc: '00008',
      lines: [line(12.712), line(11.95), line(3.95)],
    } as never);
    // THREE legs, not one aggregate of 28.612.
    expect(legs).toHaveLength(3);
    expect(legs.map((l) => Number((l as never as { FINE_WT: number }).FINE_WT))).toEqual([
      12.712, 11.95, 3.95,
    ]);
    // Each carries its line in the key tail, leg type 29 (Ac_Ledr.cs:466; the older build that wrote the 2024-25
    // data numbered it 21, B255).
    expect(legs.map((l) => (l as never as { legKeySuffix: string }).legKeySuffix.trim())).toEqual([
      '129',
      '229',
      '329',
    ]);
  });

  it('carries no money — a fine leg is weight only', () => {
    const legs = buildPurchaseFineLedger({
      key,
      acCode: '000258',
      purchaseAc: '00008',
      lines: [line(7.917)],
    } as never);
    const l = legs[0] as never as { DR_AMT: number; CR_AMT: number; IT_TYPE: string; SIGN: string };
    expect(Number(l.DR_AMT)).toBe(0);
    expect(Number(l.CR_AMT)).toBe(0);
    // All 42 real legs are IT_TYPE 'G' with SIGN '+' — metal coming IN on a purchase.
    expect(l.IT_TYPE).toBe('G');
    expect(l.SIGN).toBe('+');
  });
});

describe('purchase money leg codes are measured, and differ from the sale family', () => {
  // Real voucher 035/00001 is a cash purchase with FOUR legs, all 23-character keys:
  //
  //     [01002024-20250350000101]  ac 000903  ld 00008   Cr 6780.00     party
  //     [01002024-20250350000103]  ac 00008   ld 000903  Dr 6780.00     purchase
  //     [01002024-20250350000116]  ac 000903  ld 00001   Dr 6780.00     settlement, party
  //     [01002024-20250350000117]  ac 00001   ld 000903  Cr 6780.00     settlement, cash
  //
  // NOTE THE TAX CODE, measured separately: purchase uses 06 where the SALE family uses 04 for the same role.
  // The codes are per BOOK, not a universal role map - the third independent confirmation of that, after the
  // cash/bank split and the receipt/payment split.
  // B255: the web now keys Purc_Ledr's source codes (01 party :377, 09 header-path purchase :414), not the older
  // build's 01/03 above.
  it('types the bill pair 01/09', () => {
    const legs = buildPurchaseLedger({
      key: {
        CO_CODE: '01',
        LC_CODE: '00',
        CO_YEAR: '2024-2025',
        CO_BOOK: '035',
        VCH_NO: '00001',
      },
      acCode: '000903',
      purchaseAc: '00008',
      taxAc: '00085',
      roundAc: '00057',
      totals: { total: 6780, taxable: 6780, tax: 0, roundOff: 0, discount: 0 },
    } as never);
    const types = legs.map((l) => (l as never as { legType?: number }).legType);
    // The party leg is 01 and the purchase leg 09 (PURC_WITH_LBR 'Y', the default) - NOT a 1..n sequence.
    expect(types[0]).toBe(1);
    expect(types).toContain(9);
    // Every money leg carries a code; none falls through to the reserved band.
    expect(types.every((t) => typeof t === 'number')).toBe(true);
  });
});
