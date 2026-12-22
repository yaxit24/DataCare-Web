import { dotNetRoundDouble } from './money.js';
import type { RoundingPolicy } from './roundingPolicy.js';
import { formatCell } from './saleLine.js';
import { saleReturnLabourDiscount } from './saleReturnLineDiscount.js';

/**
 * One row of the Sales Return's "Receive Item" grid (MSG_PR), worked out as `CommPassTotal_Pr` does when the cursor
 * leaves a cell (NextDm TR_SALE_RTN.cs:4790-5082; the cells that call it: MSG_PR_LeaveCell :4527-4590).
 *
 * The desktop keeps the row's last gross, rate, LRate, Lbr% and Tax% in hidden columns 44, 48, 57, 65 and 66 and works a
 * figure out again only when its cell differs from that copy; `seen` is those columns. So a typed LAmt stays, a line tax
 * is taken out of the price once, and a line copied from the bill keeps the sold figures until a cell is left.
 *
 * One rule is the web's own (ledger row SRT-106, settled by the Windows comparison): a changed weight, piece count or
 * LType works the labour out again from LRate at once, where the desktop keeps the old amount until LRate is retyped.
 */
export interface SaleReturnGridCells {
  /** Columns 9 to 12 and 14 to 18. */
  pcs: number;
  grossWt: number;
  otherWt: number;
  netWt: number;
  ghtPct: number;
  ghtWt: number;
  touch: number;
  westPct: number;
  fineWt: number;
  /** Columns 19 to 28. */
  rate: number;
  metalAmount: number;
  labourPct: number;
  labourCode: string;
  labourRate: number;
  labourAmount: number;
  discountPct: number;
  discountAmount: number;
  otherAmount: number;
  mrp: number;
  /** Columns 30 and 31, the labour of the tag that goes back to stock. */
  tagLabourRate: number;
  tagLabourAmount: number;
  /** Columns 35 to 37: TotAmt, TaxPrc, NetAmt. */
  totalAmount: number;
  taxPct: number;
  netAmount: number;
  /** Column 43: P by pieces, 1 per 10 g, K per kg. */
  rateType: string;
  /** Hidden columns 44, 48, 57, 65 and 66. */
  seen: SaleReturnGridSeen;
}

export interface SaleReturnGridSeen {
  grossWt: number;
  rate: number;
  labourRate: number;
  labourPct: number;
  taxPct: number;
}

export type SaleReturnGridColumn = Exclude<keyof SaleReturnGridCells, 'seen' | 'rateType'>;

export interface SaleReturnGridRules {
  /** CO_SET.SL_AMT_TYPE (MsSlAmtType). */
  amountType: string;
  /** The Fine column has a width (COL_MAST 'SALES RETURNE' Fine is not hidden); a Fine wise company prices on it. */
  fineShown: boolean;
  /** CO_SET_NEW.LBR_WITH_GHT is not N. */
  labourWithGhat: boolean;
  /** CO_SET.LBR_RATE_GEN is Y (MsLbrGen): a typed LAmt gives LRate back. */
  labourRateFromAmount: boolean;
  /** Math.Round(x, LBR_ROF). */
  policy: Pick<RoundingPolicy, 'roundLabourRate'>;
}

const whole = (value: number): number => (Number.isFinite(value) ? dotNetRoundDouble(value, 0) : 0);
const upper = (value: string): string => value.trim().toUpperCase();

/** The quantity LRate multiplies, by LType (:4900-4915): any code but P, N and K is gross weight. */
function labourBasis(c: SaleReturnGridCells, rules: SaleReturnGridRules): number {
  switch (upper(c.labourCode)) {
    case 'P':
      return c.pcs;
    case 'N':
      return rules.labourWithGhat ? c.netWt + c.ghtWt : c.netWt;
    case 'K':
      return c.netWt + c.ghtWt;
    default:
      return c.grossWt;
  }
}

/** Basis x rate; a K rate is per kg, and the desktop divides the rate first (:4910). */
const labourProduct = (c: SaleReturnGridCells, rate: number, rules: SaleReturnGridRules): number =>
  labourBasis(c, rules) * (upper(c.labourCode) === 'K' ? rate / 1000 : rate);

/** The weight the item rate multiplies (:4841-4859): a hidden Fine column makes a Fine wise company price on the net. */
export function saleReturnRateWeight(
  c: Pick<SaleReturnGridCells, 'grossWt' | 'netWt' | 'ghtWt' | 'touch' | 'westPct'>,
  rules: Pick<SaleReturnGridRules, 'amountType' | 'fineShown'>,
): number {
  const type = upper(rules.amountType);
  if (type === 'G') return c.grossWt;
  if (type !== 'F') return c.netWt + c.ghtWt;
  if (!rules.fineShown) return c.netWt;
  const purity = c.touch + c.westPct;
  return purity !== 0 && c.netWt !== 0
    ? formatCell(((c.netWt + c.ghtWt) * purity) / 100, 3)
    : c.netWt;
}

/** The columns whose change moves the labour basis (the web rule of SRT-106). */
const BASIS_COLUMNS: ReadonlySet<string> = new Set([
  'pcs',
  'grossWt',
  'otherWt',
  'netWt',
  'ghtPct',
  'ghtWt',
  'labourCode',
]);

/** The row after the cell `column` was left; `cells` already holds what was typed in it. */
export function saleReturnCellLeft(
  cells: SaleReturnGridCells,
  column: SaleReturnGridColumn,
  rules: SaleReturnGridRules,
): SaleReturnGridCells {
  const taxTyped = column === 'taxPct' && cells.taxPct !== cells.seen.taxPct;
  const once = pass(cells, column, rules);
  // Enter goes on from TaxPrc to NetAmt, whose leave runs the statement again: TotAmt then shows the price without tax.
  return taxTyped ? pass(once, 'netAmount', rules) : once;
}

function pass(
  input: SaleReturnGridCells,
  column: SaleReturnGridColumn,
  rules: SaleReturnGridRules,
): SaleReturnGridCells {
  const c: SaleReturnGridCells = { ...input, seen: { ...input.seen } };
  const typedTotal = input.totalAmount;
  if (c.ghtPct !== 0 && c.netWt !== 0) c.ghtWt = formatCell((c.netWt * c.ghtPct) / 100, 3);
  if (c.grossWt !== c.seen.grossWt) {
    c.seen.grossWt = c.grossWt;
    c.netWt = formatCell(c.grossWt - c.otherWt, 3);
  }
  if (c.otherWt !== 0 && c.grossWt !== 0) c.netWt = formatCell(c.grossWt - c.otherWt, 3);
  const purity = c.touch + c.westPct;
  c.fineWt =
    purity === 0
      ? formatCell(c.netWt + c.ghtWt, 3)
      : c.netWt !== 0
        ? formatCell(((c.netWt + c.ghtWt) * purity) / 100, 3)
        : 0;

  if (c.rate !== c.seen.rate) {
    c.seen.rate = c.rate;
    c.seen.labourPct = 0;
    c.seen.taxPct = 0;
  }
  const weight = saleReturnRateWeight(c, rules);
  if (c.rate !== 0 && weight + c.pcs !== 0) {
    const by = upper(c.rateType);
    c.metalAmount =
      by === 'P'
        ? whole(c.pcs * c.rate)
        : whole(weight * (by === '1' ? c.rate / 10 : by === 'K' ? c.rate / 1000 : c.rate));
  }

  if (c.labourPct !== c.seen.labourPct && c.rate !== 0) {
    c.seen.labourPct = c.labourPct;
    c.seen.taxPct = 0;
    c.labourRate = formatCell(rules.policy.roundLabourRate((c.rate * c.labourPct) / 100), 2);
  }
  const givesRate = rules.labourRateFromAmount && c.labourAmount !== 0;
  if (c.labourRate !== c.seen.labourRate) {
    c.seen.labourRate = c.labourRate;
    c.seen.taxPct = 0;
    c.labourAmount = whole(labourProduct(c, c.labourRate, rules));
  } else if (BASIS_COLUMNS.has(column) && c.labourRate !== 0 && !givesRate) {
    c.labourAmount = whole(labourProduct(c, c.labourRate, rules));
  } else if (givesRate) {
    c.labourRate = rateOf(c, rules, upper(c.labourCode) === 'K' ? 1000 : 1);
    c.seen.labourRate = c.labourRate;
  }

  // LDisc% on the labour, or on the MRP when the row has one (:4945-4947, :4975-4977).
  c.discountAmount = saleReturnLabourDiscount(
    {
      labour: c.labourAmount,
      discountPct: c.discountPct,
      discountAmount: c.discountAmount,
      mrp: c.mrp,
    },
    rules.policy,
  );
  if (c.tagLabourRate !== 0)
    c.tagLabourAmount = formatCell(
      rules.policy.roundLabourRate(labourProduct(c, c.tagLabourRate, rules)),
      2,
    );

  if (c.mrp !== 0) {
    const total = saleReturnMrpTotal(c.mrp, c.discountAmount, c.taxPct);
    c.totalAmount = total;
    c.netAmount = total;
    return c;
  }
  c.totalAmount = formatCell(c.labourAmount + c.otherAmount + c.metalAmount - c.discountAmount, 2);
  if (column === 'totalAmount' && typedTotal !== c.totalAmount) {
    // A typed total is the price asked for: the labour takes the difference (:4997-5037).
    const labour = formatCell(typedTotal - c.otherAmount - c.metalAmount + c.discountAmount, 2);
    c.labourAmount = labour < 0 ? 0 : labour;
    if (c.labourAmount !== 0 && c.labourRate !== 0) {
      c.labourRate = rateOf(c, rules, upper(c.labourCode) === 'K' ? 1 / 1000 : 1);
      c.seen.labourRate = c.labourRate;
    }
    c.totalAmount = formatCell(typedTotal, 2);
    if (c.labourPct !== 0 && c.rate !== 0) {
      // Three decimals in the cell; the copy in column 65 is left behind, so the next pass prices from the new Lbr%.
      c.labourPct = formatCell((c.labourRate * 100) / c.rate, 3);
    }
  }
  c.netAmount = c.totalAmount;
  if (c.taxPct !== c.seen.taxPct) {
    // The total holds the tax: the net is the price without it, and the labour takes the difference (:5042-5072).
    c.seen.taxPct = c.taxPct;
    c.netAmount = whole((c.totalAmount / (c.taxPct + 100)) * 100);
    c.labourAmount = whole(c.netAmount - c.metalAmount - c.otherAmount);
    if (c.labourAmount !== 0) {
      const code = upper(c.labourCode);
      const per =
        code === 'P' || code === 'N'
          ? labourBasis(c, rules)
          : code === 'K' || code === 'G'
            ? c.grossWt
            : 0;
      if (per !== 0)
        c.labourRate = formatCell((c.labourAmount / per) * (code === 'K' ? 1000 : 1), 2);
      c.seen.labourRate = c.labourRate;
    }
  }
  return c;
}

function rateOf(c: SaleReturnGridCells, rules: SaleReturnGridRules, factor: number): number {
  const basis = labourBasis(c, rules);
  return basis === 0
    ? 0
    : formatCell(rules.policy.roundLabourRate((c.labourAmount / basis) * factor), 2);
}

/**
 * TotAmt and NetAmt of a row with an RtnMrp (:4974-4990, :5074-5077). Without a Tax% both are the MRP. With one, NetAmt =
 * Math.Round((MRP - LDiscAmt) / (Tax% + 100) x 100, 0) and TotAmt = NetAmt - LDiscAmt, and the last statement copies
 * TotAmt over NetAmt: the discount comes off twice, as on the desktop.
 */
export function saleReturnMrpTotal(mrp: number, discountAmount: number, taxPct: number): number {
  if (taxPct === 0) return formatCell(mrp, 2);
  const net = whole(((mrp - discountAmount) / (taxPct + 100)) * 100);
  return formatCell(net - discountAmount, 2);
}

/**
 * A received row the save writes to SL_DETL_RTN: an item code, and NetWt + NetAmt not 0 (TR_SALE_RTN.cs:14131-14135).
 */
export const saleReturnRowSaved = (row: {
  itCode?: unknown;
  netWt?: unknown;
  netAmount?: unknown;
}): boolean =>
  String(row.itCode ?? '').trim() !== '' &&
  (Number(row.netWt ?? 0) || 0) + (Number(row.netAmount ?? 0) || 0) !== 0;
