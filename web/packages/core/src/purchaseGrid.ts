import { dotNetRoundDouble } from './money.js';
import { formatCell } from './saleLine.js';
import type { PurchaseAmountType } from './purchaseAmount.js';

/**
 * One row of the Purchase item grid, recalculated the way `CommPassTotal_Pr` does when a cell is left (NextDm
 * TR_PURC.cs:7046-7405). The desktop keeps hidden copies of the figures a result was worked out from (columns 44-56),
 * and works a result out again only when its source differs from the copy. That is what decides whether a typed fine,
 * item amount or labour amount stands, so the copies (`was`) travel with the row.
 *
 * Arithmetic is IEEE double in the desktop's statement order; `Math.Round` is half to even on the double
 * (`dotNetRoundDouble`), `Strings.Format(x, "0.000")` is half away from zero (`formatCell`).
 */
export interface PurchaseGridCells {
  itCode: string;
  /** Column 43, ITEM_MAST.RATE_TYPE: P per piece, 1 per 10 gram, K per kilo, else per gram. */
  rateType: string;
  /** Column 27 RTyp, shown on the old gold and old silver books only: N prices net + ghat. */
  urdRateType: string;
  /** Column 30 Ltype: G, N, K or P. */
  lType: string;
  /** 8 */ bagWt: number;
  /** 9 */ pcs: number;
  /** 10 */ bagTot: number;
  /** 11, shown only where the company switches the column on; not stored */ psWt: number;
  /** 12 */ grossWt: number;
  /** 13 */ otherWt: number;
  /** 14 */ lossWt: number;
  /** 15 */ netWt: number;
  /** 16 */ ghtPct: number;
  /** 17 */ ghtWt: number;
  /** 18 */ touch: number;
  /** 19 */ westPct: number;
  /** 20 */ lessTouch: number;
  /** 21 */ fineWt: number;
  /** 24 */ convRate: number;
  /** 25 */ convPct: number;
  /** 26 */ rate: number;
  /** 28 */ itemAmount: number;
  /** 31 */ labourRate: number;
  /** 32 */ labourAmount: number;
  /** 33 */ otherAmount: number;
  /** 34 */ otherRate: number;
  /** 35 */ otherFine: number;
  /** 36 */ mrp: number;
  /** 37 */ totalAmount: number;
  /** 38 */ commissionPct: number;
  /** 39 */ commissionAmount: number;
  /** 40 */ taxPct: number;
  /** 41 */ netAmount: number;
}

/** The hidden copies (columns 44-56): the figure each result was last worked out from. */
export interface PurchaseGridWas {
  /** 44 */ grossWt: number;
  /** 45 */ netWt: number;
  /** 46 */ touch: number;
  /** 47 */ westPct: number;
  /** 48 */ rate: number;
  /** 49 */ lessTouch: number;
  /** 51 */ labourRate: number;
  /** 52 */ labourAmount: number;
  /** 53 */ itemAmount: number;
  /** 55 */ taxPct: number;
  /** 56 */ ghtWt: number;
}

export interface PurchaseGridRow extends PurchaseGridCells {
  was: PurchaseGridWas;
}

/** The numeric cells an operator can type into. */
export type PurchaseGridColumn = Exclude<
  keyof PurchaseGridCells,
  'itCode' | 'rateType' | 'urdRateType' | 'lType'
>;

export interface PurchaseGridPolicy {
  /** CO_SET.PR_AMT_TYPE (`MsPrAmtType`): G gross, N net + ghat, else fine. */
  amountType: PurchaseAmountType;
  /** `MsPrRateRof`: decimals of a rate worked back from an amount. */
  rateDecimals: number;
  /** `MsLbrRof`: decimals of a labour rate worked back from an amount. */
  labourDecimals: number;
  /** `MsLbrGen` = 'Y': a labour amount fills the labour rate. */
  labourRateGeneration: boolean;
  /** `MsOldPurcTchGen` = 'Y' on book 037, 038, 043 or 044: a typed item amount works the fine and touch back. */
  oldPurchaseTouch?: boolean;
  /** RATE_MAST FINE_GL_RATE / 10 and FINE_SL_RATE / 1000 on the bill's date (:7470-7480). */
  goldRate?: number;
  silverRate?: number;
}

const PLACES: Record<PurchaseGridColumn, number> = {
  bagWt: 3,
  pcs: 0,
  bagTot: 3,
  psWt: 3,
  grossWt: 3,
  otherWt: 3,
  lossWt: 3,
  netWt: 3,
  ghtPct: 2,
  ghtWt: 3,
  touch: 2,
  westPct: 2,
  lessTouch: 2,
  fineWt: 3,
  convRate: 2,
  convPct: 2,
  rate: 2,
  itemAmount: 2,
  labourRate: 2,
  labourAmount: 2,
  otherAmount: 2,
  otherRate: 2,
  otherFine: 3,
  mrp: 2,
  totalAmount: 2,
  commissionPct: 2,
  commissionAmount: 2,
  taxPct: 2,
  netAmount: 2,
};

/** A typed cell as LeaveCell stores it: `Strings.Format(Val(TEXT_PR.Text), "0.000")` (TR_PURC.cs:6965-7042). */
export function purchaseGridCell(column: PurchaseGridColumn, value: number): number {
  return formatCell(value, PLACES[column]);
}

const f2 = (value: number): number => formatCell(value, 2);
const f3 = (value: number): number => formatCell(value, 3);
const round = (value: number, places: number): number =>
  Number.isFinite(value) ? dotNetRoundDouble(value, places) : 0;

export const NEW_PURCHASE_GRID_WAS: PurchaseGridWas = {
  grossWt: 0,
  netWt: 0,
  touch: 0,
  westPct: 0,
  rate: 0,
  lessTouch: 0,
  labourRate: 0,
  labourAmount: 0,
  itemAmount: 0,
  taxPct: 0,
  ghtWt: 0,
};

/** The copies of a stored line (GetData, TR_PURC.cs:12004-12061): nothing is worked out again until a cell changes. */
export function storedPurchaseGridWas(cells: PurchaseGridCells): PurchaseGridWas {
  return {
    grossWt: cells.grossWt,
    netWt: cells.netWt,
    touch: cells.touch,
    westPct: cells.westPct,
    rate: cells.rate,
    lessTouch: cells.lessTouch,
    labourRate: cells.labourRate,
    labourAmount: cells.labourAmount,
    itemAmount: cells.itemAmount,
    taxPct: cells.taxPct,
    ghtWt: cells.ghtWt,
  };
}

/** The quantity a rate is charged on (`num`, :7167); RTyp N is net + ghat whatever PR_AMT_TYPE says. */
function pricedQuantity(r: PurchaseGridRow, policy: PurchaseGridPolicy): number {
  if (r.urdRateType === 'N') return r.netWt + r.ghtWt;
  if (policy.amountType === 'G') return r.grossWt;
  if (policy.amountType === 'N') return r.netWt + r.ghtWt;
  return r.fineWt;
}

/** The rate behind an item amount (:7195-7210, :7298-7312, :7356-7369), `MsPrRateRof` decimals. */
function rateFromAmount(
  r: PurchaseGridRow,
  amount: number,
  quantity: number,
  policy: PurchaseGridPolicy,
): number {
  const rate =
    r.rateType === 'P'
      ? amount / r.pcs
      : r.rateType === '1'
        ? (amount / quantity) * 10
        : r.rateType === 'K'
          ? (amount / quantity) * 1000
          : amount / quantity;
  return f2(round(rate, policy.rateDecimals));
}

function pass(
  input: PurchaseGridRow,
  column: PurchaseGridColumn | null,
  policy: PurchaseGridPolicy,
): PurchaseGridRow {
  const r: PurchaseGridRow = { ...input, was: { ...input.was } };
  const typed = column ? r[column] : 0;
  const net = (): number => f3(r.grossWt - (r.otherWt + r.bagTot + r.lossWt));
  const fine = (): number => f3(((r.netWt + r.ghtWt) * (r.touch + r.westPct - r.lessTouch)) / 100);

  // :7049-7056. Column 63 holds the stored BAG_TOT, never the bag weight, so the total is taken again each time. A bag
  // weight taken back to blank clears the hidden total with it.
  if (r.bagWt !== 0 || (column === 'bagWt' && r.bagTot !== 0)) {
    r.bagTot = f3(r.bagWt * r.pcs);
    if (r.grossWt !== 0) r.netWt = net();
  }
  // :7057-7060, with the PsWt column shown (the Lite layout hides it, so PsWt stays 0): GrWt = Pcs x PsWt.
  if (r.pcs !== 0 && r.psWt !== 0) r.grossWt = f3(r.pcs * r.psWt);
  if (r.grossWt !== r.was.grossWt) {
    r.was.grossWt = f3(r.grossWt);
    r.netWt = net();
  }
  if (r.lossWt !== 0 && r.grossWt !== 0) r.netWt = net();
  if (r.otherWt !== 0 && r.grossWt !== 0) r.netWt = net();
  else if (r.netWt === 0) r.netWt = net();
  if (r.netWt !== r.was.netWt) {
    r.was.netWt = f3(r.netWt);
    r.fineWt = r.touch + r.westPct !== 0 && r.netWt !== 0 ? fine() : f3(r.netWt);
    r.was.rate = 0;
  }
  if (r.ghtPct !== 0 && r.netWt !== 0) r.ghtWt = f3((r.netWt * r.ghtPct) / 100);
  if (r.was.ghtWt !== r.ghtWt) {
    r.was.ghtWt = f3(r.ghtWt);
    r.was.touch = 0;
    r.was.rate = 0;
  }
  if (r.touch !== r.was.touch) {
    r.was.touch = f2(r.touch);
    if (r.touch + r.westPct !== 0 && r.netWt !== 0) r.fineWt = fine();
    r.was.rate = 0;
  }
  if (r.westPct !== r.was.westPct) {
    r.was.westPct = f2(r.westPct);
    if (r.touch + r.westPct !== 0 && r.netWt !== 0) r.fineWt = fine();
    r.was.rate = 0;
  }
  if (r.lessTouch !== r.was.lessTouch) {
    r.was.lessTouch = f2(r.lessTouch);
    if (r.touch + r.lessTouch !== 0 && r.netWt !== 0) r.fineWt = fine();
  }
  if (r.touch + r.westPct === 0) r.fineWt = f3(r.netWt + r.ghtWt);

  // :7139-7157 the other amount turned into fine at its own rate.
  if (r.otherRate !== 0 && r.otherAmount !== 0) {
    const per = r.rateType === '1' ? 10 : r.rateType === 'K' ? 1000 : 1;
    r.otherFine = f3(round((r.otherAmount * per) / r.otherRate, 3));
  }
  // :7158-7165
  if (r.convRate !== 0 && r.convPct !== 0) r.rate = round((r.convRate / r.convPct) * 100, 2);
  else if (r.convRate !== 0) r.rate = f2(r.convRate);

  const quantity = pricedQuantity(r, policy);
  if (r.was.rate !== r.rate) r.was.taxPct = 0;
  if (r.rate !== r.was.rate && quantity + r.pcs !== 0) {
    r.was.rate = f2(r.rate);
    const raw =
      r.rateType === 'P'
        ? r.pcs * r.rate
        : r.rateType === '1'
          ? quantity * (r.rate / 10)
          : r.rateType === 'K'
            ? quantity * (r.rate / 1000)
            : quantity * r.rate;
    r.itemAmount = f2(round(raw, 0));
    r.was.itemAmount = f2(r.itemAmount);
  }
  // :7193-7211 an amount typed on a row without a rate fills the rate.
  if (column === 'itemAmount' && r.rate === 0 && r.itemAmount !== 0 && r.grossWt + r.pcs !== 0) {
    r.rate = rateFromAmount(r, typed, quantity, policy);
    r.was.rate = r.rate;
  }
  // :7212-7219
  if (
    policy.oldPurchaseTouch &&
    r.urdRateType !== 'N' &&
    column === 'itemAmount' &&
    r.rate !== 0 &&
    r.itemAmount !== 0 &&
    r.fineWt !== 0 &&
    r.was.itemAmount !== 0
  ) {
    r.fineWt = f3((typed * r.fineWt) / r.was.itemAmount);
    r.touch = r.netWt ? f2((r.fineWt * 100) / r.netWt) : r.touch;
    r.was.itemAmount = f2(typed);
    r.was.touch = f2(r.touch);
  }

  // :7220-7257 labour: only a labour rate that differs from the last one charged gives an amount.
  if (r.labourRate !== 0 && r.was.labourRate !== r.labourRate) {
    const raw =
      r.lType === 'P'
        ? r.pcs * r.labourRate
        : r.lType === 'N'
          ? (r.netWt + r.ghtWt) * r.labourRate
          : r.lType === 'K'
            ? (r.netWt + r.ghtWt) * (r.labourRate / 1000)
            : r.grossWt * r.labourRate;
    r.labourAmount = f2(round(raw, 0));
    r.was.labourRate = f2(r.labourRate);
  } else if (r.labourAmount !== 0 && policy.labourRateGeneration) {
    const raw =
      r.lType === 'P'
        ? r.labourAmount / r.pcs
        : r.lType === 'N'
          ? r.labourAmount / r.netWt
          : r.lType === 'K'
            ? (r.labourAmount / r.netWt) * 1000
            : r.labourAmount / r.grossWt;
    r.labourRate = f2(round(raw, policy.labourDecimals));
    r.was.labourRate = r.labourRate;
  }

  // :7258-7316 a typed line total: the labour takes the difference, or the item amount when the row has no labour.
  if (column === 'totalAmount') {
    if (r.netAmount !== typed) r.was.taxPct = 0;
    if (r.labourAmount !== 0) {
      r.labourAmount = Math.max(0, f2(typed - r.otherAmount - r.itemAmount));
      if (r.labourAmount !== r.was.labourAmount && r.labourAmount !== 0 && r.labourRate !== 0) {
        const raw =
          r.lType === 'P'
            ? r.labourAmount / r.pcs
            : r.lType === 'N'
              ? r.labourAmount / (r.netWt + r.ghtWt)
              : r.lType === 'K'
                ? (r.labourAmount / (r.netWt + r.ghtWt)) * 1000
                : r.labourAmount / r.grossWt;
        r.labourRate = round(raw, 2);
        r.was.labourRate = r.labourRate;
        r.was.labourAmount = r.labourAmount;
      }
    } else {
      r.itemAmount = f2(typed - r.otherAmount);
      if (r.itemAmount !== 0 && r.grossWt + r.pcs !== 0) {
        r.rate = rateFromAmount(r, r.itemAmount, quantity, policy);
        r.was.rate = r.rate;
      }
    }
  }
  r.totalAmount = f2(r.labourAmount + r.otherAmount + r.itemAmount);
  if (r.commissionPct !== 0 && r.totalAmount !== 0)
    r.commissionAmount = f2((r.totalAmount * r.commissionPct) / 100);

  // :7322-7371 TaxPrc: the typed total includes the tax, so the net is taken out of it and labour or item amount follows.
  if (r.taxPct !== r.was.taxPct) {
    r.was.taxPct = f2(r.taxPct);
    r.netAmount = round(((r.totalAmount + r.commissionAmount) / (r.taxPct + 100)) * 100, 0);
    r.labourAmount = round(r.netAmount - r.itemAmount - r.otherAmount, 0);
    if (r.labourAmount > 0) {
      if (r.lType === 'P' && r.pcs !== 0) r.labourRate = f2(r.labourAmount / r.pcs);
      else if (r.lType === 'N' && r.netWt !== 0)
        r.labourRate = f2(r.labourAmount / (r.netWt + r.ghtWt));
      else if (r.lType === 'K' && r.grossWt !== 0)
        r.labourRate = f2((r.labourAmount / r.grossWt) * 1000);
      else if (r.lType === 'G' && r.grossWt !== 0) r.labourRate = f2(r.labourAmount / r.grossWt);
    } else if (r.itemAmount !== 0 && r.grossWt + r.pcs !== 0) {
      r.labourAmount = 0;
      r.itemAmount = round(r.netAmount - r.otherAmount, 0);
      r.rate = rateFromAmount(r, r.itemAmount, quantity, policy);
      r.was.rate = r.rate;
    }
  } else {
    r.netAmount = f2(r.totalAmount + r.commissionAmount);
  }

  // :7372-7390 old gold or old silver bought net wise: touch and fine from the day's fine rate.
  if (r.urdRateType === 'N') {
    const day = r.itCode === 'OG' ? policy.goldRate : r.itCode === 'OS' ? policy.silverRate : 0;
    if (day && r.netWt !== 0 && r.itemAmount !== 0)
      r.touch = f2((r.itemAmount / day / r.netWt) * 100);
    if (r.touch !== 0 && r.netWt !== 0) r.fineWt = f3((r.netWt * r.touch) / 100);
  }
  if (r.mrp !== 0) {
    r.totalAmount = f2(r.mrp);
    r.netAmount = f2(r.mrp);
  }
  return r;
}

/**
 * The row after the operator left `column` (null: another cell, or the row's item was picked). The desktop runs the
 * calculation again on every following cell (TaxPrc is always followed by NetAmt), so the row settles on a second run.
 */
export function recalcPurchaseGridRow(
  row: PurchaseGridRow,
  column: PurchaseGridColumn | null,
  policy: PurchaseGridPolicy,
): PurchaseGridRow {
  return pass(pass(row, column, policy), null, policy);
}

/** The grid's total row and the two figures the save takes from it (MSG_PR_TOT_FILL, TR_PURC.cs:7501-7553). */
export function purchaseGridTotals(rows: readonly PurchaseGridCells[]): {
  sum: Record<PurchaseGridColumn, number>;
  /** `PurcAcFine`: the metal of the lines without an amount, kept in fine. */
  accountFine: number;
  /** `PrOthAmtLess`: other amounts settled in fine, taken off the bill's net. */
  otherAmountLess: number;
} {
  const sum = Object.fromEntries(Object.keys(PLACES).map((k) => [k, 0])) as Record<
    PurchaseGridColumn,
    number
  >;
  let accountFine = 0;
  let otherAmountLess = 0;
  for (const row of rows) {
    for (const key of Object.keys(sum) as PurchaseGridColumn[])
      sum[key] = formatCell(sum[key] + row[key], PLACES[key]);
    if (row.otherRate !== 0) otherAmountLess = f2(otherAmountLess + row.otherAmount);
    if (row.itemAmount === 0) accountFine = f3(accountFine + row.fineWt + row.otherFine);
  }
  return { sum, accountFine, otherAmountLess };
}
