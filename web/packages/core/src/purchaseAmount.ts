import { Decimal } from 'decimal.js';
import type { LabourType } from './calc.js';
import { dotNetRoundDouble, round, roundHalfEven, PRECISION } from './money.js';
import type { SaleAmountBasis } from './saleAmount.js';

const D = (value: Decimal.Value | null | undefined): Decimal => new Decimal(value ?? 0);

export type PurchaseAmountType = 'N' | 'G' | 'F' | 'P';

/**
 * The desktop's own line L Type codes (mSG_PR column 33, `PR_DETL.LBR_TYPE`): G gross, N net + ghat, K net + ghat per
 * kilogram, P pieces (TR_PURC.cs:7449-7463). A line takes `MsLbrType` = CO_SET.LBR_TYPE, blank -> G
 * (TR_PURC.cs:6506; MS_OPNCOMP.cs:664, :733-735).
 */
export type PurchaseDesktopLabourType = 'G' | 'N' | 'K' | 'P';
const DESKTOP_LBR_TYPES: readonly string[] = ['G', 'N', 'K', 'P'];
export function isPurchaseDesktopLabourType(value: unknown): value is PurchaseDesktopLabourType {
  return DESKTOP_LBR_TYPES.includes(String(value ?? ''));
}
/** The line L Type a new purchase row takes: CO_SET.LBR_TYPE, blank (or unknown) -> 'G' (MS_OPNCOMP.cs:733-735). */
export function purchaseDefaultLabourType(companyLbrType: unknown): PurchaseDesktopLabourType {
  const code = String(companyLbrType ?? '')
    .trim()
    .toUpperCase()
    .slice(0, 1);
  return isPurchaseDesktopLabourType(code) ? code : 'G';
}

export interface PurchaseAmountLine {
  pieces?: Decimal.Value | null;
  grossWt?: Decimal.Value | null;
  netWt?: Decimal.Value | null;
  ghatWt?: Decimal.Value | null;
  fineWt?: Decimal.Value | null;
  rate?: number | null;
  rateType?: unknown;
  urdRateType?: unknown;
  itemAmount?: number | null;
  labourType?: LabourType | PurchaseDesktopLabourType;
  labourRate?: Decimal.Value | null;
  labourPct?: Decimal.Value | null;
  labourFixed?: Decimal.Value | null;
  labourAmount?: number | null;
  otherAmount?: Decimal.Value | null;
}

export interface PurchaseLineAmounts {
  item: number;
  labour: number;
  net: number;
}

/** Normalize an operator-entered Purchase fine to the persisted three-decimal cell contract. */
export function normalizePurchaseExplicitFine(
  value: Decimal.Value | null | undefined,
): number | undefined {
  return value == null ? undefined : round(value, PRECISION.fine);
}

/** CO_SET.PR_AMT_TYPE as ordinary Purchase uses it: blank/unknown means Fine Wise. */
export function purchaseAmountType(value: unknown): PurchaseAmountType {
  const code = String(value ?? '')
    .trim()
    .toUpperCase()
    .slice(0, 1);
  return code === 'N' || code === 'G' || code === 'P' ? code : 'F';
}

/**
 * Ordinary Purchase item basis (`TR_PURC.cs:7394-7417`). URD_RATE_TYPE=N forces net + ghat;
 * otherwise PR_AMT_TYPE selects gross, net + ghat, or fine. RATE_TYPE=P selects pieces, while
 * RATE_TYPE=1/K retains the selected weight and changes only the divisor.
 */
export function purchaseAmountBasis(
  line: PurchaseAmountLine,
  companyAmountType: unknown,
): SaleAmountBasis {
  const rateType = String(line.rateType ?? '')
    .trim()
    .toUpperCase();
  if (rateType === 'P') return { quantity: D(line.pieces).toNumber(), rateDivisor: 1 };

  const urdRateType = String(line.urdRateType ?? '')
    .trim()
    .toUpperCase();
  const netWithGhat = D(line.netWt).plus(line.ghatWt ?? 0);
  const amountType = purchaseAmountType(companyAmountType);
  const quantity =
    urdRateType === 'N'
      ? netWithGhat
      : amountType === 'G'
        ? D(line.grossWt)
        : amountType === 'N'
          ? netWithGhat
          : D(line.fineWt);

  return {
    quantity: quantity.toNumber(),
    rateDivisor: rateType === '1' ? 10 : rateType === 'K' ? 1000 : 1,
  };
}

/** Derived ordinary-Purchase item amount, rounded directly to whole rupees, midpoint-to-even. */
export function purchaseItemAmount(
  basis: SaleAmountBasis,
  rate: Decimal.Value | null | undefined,
): number {
  return roundHalfEven(D(basis.quantity).times(D(rate).div(basis.rateDivisor)), 0);
}

/** Derived web labour modes at the ordinary-Purchase whole-rupee stage. */
export function purchaseLabourAmount(
  type: LabourType | PurchaseDesktopLabourType,
  line: PurchaseAmountLine,
  itemAmount: Decimal.Value,
  labourWithGhat: boolean = true,
): number {
  let raw: Decimal;
  switch (type) {
    // B205: the desktop L Type codes. TR_PURC.cs:7449-7463 rounds the DOUBLE product with Math.Round(.., 0), so the
    // product is taken in doubles here too (1.1 x 195 = 214.50000000000003 -> 215, where an exact 214.5 gives 214).
    case 'P':
      return dotNetRoundDouble(Number(line.pieces ?? 0) * Number(line.labourRate ?? 0), 0);
    case 'N':
      return dotNetRoundDouble(
        (Number(line.netWt ?? 0) + Number(line.ghatWt ?? 0)) * Number(line.labourRate ?? 0),
        0,
      );
    case 'K':
      return dotNetRoundDouble(
        (Number(line.netWt ?? 0) + Number(line.ghatWt ?? 0)) *
          (Number(line.labourRate ?? 0) / 1000),
        0,
      );
    case 'G':
      return dotNetRoundDouble(Number(line.grossWt ?? 0) * Number(line.labourRate ?? 0), 0);
    case 'per_gram':
      raw = D(line.netWt)
        .plus(labourWithGhat ? D(line.ghatWt) : 0)
        .times(D(line.labourRate));
      break;
    case 'per_piece':
      raw = D(line.pieces).times(D(line.labourRate));
      break;
    case 'percentage':
      raw = D(itemAmount).times(D(line.labourPct)).div(100);
      break;
    case 'fixed':
      raw = D(line.labourFixed);
      break;
  }
  return roundHalfEven(raw, 0);
}

/**
 * Shared ordinary-Purchase component calculation for the writer and browser preview.
 * Explicit item/labour amounts remain untouched. Only derived components become whole rupees;
 * the detail net retains two decimals so a fractional other charge is not lost.
 */
export function purchaseLineAmounts(
  line: PurchaseAmountLine,
  companyAmountType: unknown,
  labourWithGhat: boolean = true,
): PurchaseLineAmounts {
  // The rate as the cell shows it (NextDm TR_PURC.cs:7168-7188); PR_RATE_ROF rounds only a rate worked back from an
  // amount (:7198-7207, :7301-7310).
  const rate = line.rate == null ? undefined : Number(line.rate);
  const item =
    line.itemAmount != null
      ? Number(line.itemAmount)
      : rate == null
        ? 0
        : purchaseItemAmount(purchaseAmountBasis(line, companyAmountType), rate);
  const labour =
    line.labourAmount != null
      ? Number(line.labourAmount)
      : line.labourType
        ? purchaseLabourAmount(line.labourType, line, item, labourWithGhat)
        : 0;
  const net = round(
    D(item)
      .plus(labour)
      .plus(line.otherAmount ?? 0),
    PRECISION.amount,
  );
  return { item, labour, net };
}
