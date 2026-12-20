import {
  billTotals,
  fineFor,
  labourCharge,
  round,
  roundHalfEven,
  saleReturnAmountBasis,
  saleReturnDiscountedNet,
  saleReturnLabourDiscount,
  saleItemAmountWhole,
  saleReturnLabourAmount,
  salesReturnRoundingPolicy,
  type BillTotals,
  type RoundingPolicy,
} from '@datacare/core';

export interface SaleReturnPreviewLine {
  pcs?: unknown;
  grossWt?: unknown;
  netWt?: unknown;
  touch?: unknown;
  rate?: unknown;
  making?: unknown;
  ghtWt?: unknown;
  westPct?: unknown;
  fineWt?: unknown;
  metalAmount?: unknown;
  otherAmount?: unknown;
  rateType?: unknown;
  /** B222: an imported or reopened line's LType (G/N/K/P); blank = Making/g on net weight, the grid's own entry. */
  labourCode?: unknown;
  /** G115: columns 25 LDisc% and 26 LDiscAmt, and 28 RtnMrp (TR_SALE_RTN.cs:3659-3667). */
  discountPct?: unknown;
  discountAmount?: unknown;
  mrp?: unknown;
}

const number = (value: unknown): number => Number(value || 0);

/** TR_SALE_RTN.cs:4928-4952: F and G are explicit; N, blank and P use net + ghat. */
export function saleReturnAmountType(value: unknown): 'N' | 'G' | 'F' {
  const code = String(value ?? '')
    .trim()
    .toUpperCase();
  return code === 'F' || code === 'G' ? code : 'N';
}

/** Desktop Sales Return line preview, shared by every render of the New return grid. */
export function saleReturnLinePreview(
  line: SaleReturnPreviewLine,
  policy: RoundingPolicy,
  amountType: 'N' | 'G' | 'F',
  labourWithGhat: boolean,
): { fine: number; metal: number; mk: number; discount: number; net: number } {
  const returnPolicy = salesReturnRoundingPolicy(policy);
  const fine = line.fineWt
    ? number(line.fineWt)
    : fineFor('sale', {
        netWt: number(line.netWt),
        touch: number(line.touch),
        ghtWt: number(line.ghtWt),
        westPct: number(line.westPct),
      });
  const rate = policy.roundItemRate(number(line.rate));
  const basis = saleReturnAmountBasis(
    {
      pcs: number(line.pcs),
      grossWt: number(line.grossWt),
      netWt: number(line.netWt),
      ghtWt: number(line.ghtWt),
      fineWt: fine,
    },
    amountType,
    line.rateType,
  );
  const metal = line.metalAmount
    ? returnPolicy.roundBillTotal(number(line.metalAmount))
    : basis.quantity > 0 && rate
      ? saleItemAmountWhole(basis, rate)
      : 0;
  const code = String(line.labourCode ?? '').trim();
  const mk = line.making
    ? code
      ? // The LType switch of CommPassTotal_Pr (TR_SALE_RTN.cs:4975-4993): G gross, N net, K per kg, P pieces.
        saleReturnLabourAmount(
          code,
          { pcs: line.pcs, grossWt: line.grossWt, netWt: line.netWt, ghtWt: line.ghtWt },
          number(line.making),
          labourWithGhat,
        )
      : labourCharge(
          'per_gram',
          {
            netWt: number(line.netWt),
            ghatWt: number(line.ghtWt),
            withGhat: labourWithGhat,
            rate: number(line.making),
          },
          returnPolicy,
        )
    : 0;
  // G115: LDiscAmt from LDisc% on the labour (or the MRP), taken off the line total (CommPassTotal_Pr,
  // TR_SALE_RTN.cs:5022-5025, :5051-5071), the writer's own function.
  const discount = saleReturnLabourDiscount(
    {
      labour: mk,
      discountPct: number(line.discountPct),
      discountAmount: number(line.discountAmount),
      mrp: number(line.mrp),
    },
    policy,
  );
  return {
    fine,
    metal,
    mk,
    discount,
    // Sales Return keeps a whole-rupee, midpoint-to-even line net (salesReturnRoundingPolicy, TR_SALE_RTN.cs).
    // This is deliberately not `lineTotalDesktop`, which follows the Sale grid and keeps paise.
    net: saleReturnDiscountedNet(
      roundHalfEven(round(metal + mk + number(line.otherAmount), 2), 0),
      discount,
      number(line.mrp),
    ),
  };
}

export function saleReturnBillTotals(
  input: {
    lineNetTotal: number;
    discountAmount?: number;
    taxRatePct: number;
    interState: boolean;
  },
  policy: RoundingPolicy,
): BillTotals {
  return billTotals(input, salesReturnRoundingPolicy(policy));
}
