import { describe, expect, it } from 'vitest';
import { resolveRoundingPolicy, type SaleReturnGridRules } from '@datacare/core';
import { saleReturnAmountType, saleReturnBillTotals } from '../lib/salesReturnCalculation';
import { blankReceivedLine, leaveReceivedCell, type ReceivedKey } from '../lib/saleReturnReceived';

const policy = resolveRoundingPolicy({
  TAX_ROF: '2',
  LBR_ROF: '2',
  ITM_RATE_ROF: '2',
  TOT_AMT_ROF: '2',
});
/** 10.25 g gross, 10 g net at 6,123.45 with labour 237.5 a gram on the net (LType N). */
const line: Array<[ReceivedKey, string]> = [
  ['grossWt', '10.25'],
  ['netWt', '10'],
  ['touch', '91.6'],
  ['rate', '6123.45'],
  ['labourRate', '237.5'],
];
function priced(amountType: 'N' | 'G' | 'F', more: Array<[ReceivedKey, string]> = []) {
  const rules: SaleReturnGridRules = {
    amountType,
    fineShown: true,
    labourWithGhat: true,
    labourRateFromAmount: false,
    policy,
  };
  const row = [...line, ...more].reduce(
    (at, [key, value]) => leaveReceivedCell(at, key, value, rules),
    blankReceivedLine('N'),
  );
  return {
    fine: Number(row.fineWt),
    metal: Number(row.metalAmount),
    mk: Number(row.labourAmount),
    discount: Number(row.discountAmount),
    net: Number(row.netAmount),
  };
}

describe('TR_SALE_RTN New return preview (G190/N181)', () => {
  it('prices an N company on net plus ghat with whole-rupee half-even stages', () => {
    const amountType = saleReturnAmountType('N');
    const result = priced(amountType);
    expect(result).toEqual({ fine: 9.16, metal: 61234, mk: 2375, discount: 0, net: 63609 });
    expect(
      saleReturnBillTotals({ lineNetTotal: result.net, taxRatePct: 3, interState: false }, policy),
    ).toMatchObject({ net: 63609, tax: 1908.27, total: 65517 });
  });

  it('keeps an F company on fine weight and treats blank/P as the desktop N branch', () => {
    expect(saleReturnAmountType('')).toBe('N');
    expect(saleReturnAmountType('P')).toBe('N');
    const result = priced(saleReturnAmountType('F'));
    expect(result).toEqual({ fine: 9.16, metal: 56091, mk: 2375, discount: 0, net: 58466 });
    expect(
      saleReturnBillTotals({ lineNetTotal: result.net, taxRatePct: 3, interState: false }, policy),
    ).toMatchObject({ net: 58466, tax: 1753.98, total: 60220 });
  });

  it('G115: LDisc% takes Math.Round(LAmt x LDisc% / 100, LBR_ROF) off the line (TR_SALE_RTN.cs:5022-5025, :5071)', () => {
    // 2,375 x 2.5% = 59.375 -> 59.38 at LBR_ROF 2; line 63,609 - 59.38 = 63,549.62.
    const result = priced('N', [['discountPct', '2.5']]);
    expect(result).toMatchObject({ mk: 2375, discount: 59.38, net: 63549.62 });
    // Without LDisc% a typed LDiscAmt is kept; an RtnMrp line keeps its total (:5064-5067).
    expect(priced('N', [['discountAmount', '100']])).toMatchObject({
      discount: 100,
      net: 63509,
    });
  });
});
