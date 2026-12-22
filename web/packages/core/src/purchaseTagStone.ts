import { round, roundHalfEven } from './money.js';

/**
 * The stones of a Purchase tag-grid row, worked out as `CommPassTotal_Idtl` does (NextDm TR_PURC.cs:8158-8330, grid
 * MSG_IDTL). It is not Tag Opening's statement (tagStone.ts): there is no KrAWt, Disc% or KrLsWt, the con weights are
 * taken before KrLs% changes the Weight, and PAmt is priced by P/W.
 *
 * Columns: 10 Pcs, 11 PcsWt, 12 KrWt, 13 KrLs%, 14 Weight, 15 Con%, 16 P/W, 17 Rate, 18 ItAmt, 19 KrCon%, 21 PRate,
 * 22 PAmt, 23 LbrRate, 24 LbrAmt, 25 NetAmt, 26 ConWt, 27 KrConWt, 30 OldKrWt, 31 OldGrWt.
 */
export interface PurchaseTagStoneRow {
  pcs?: number;
  pcsWt?: number;
  karigarWt?: number;
  karigarLessPct?: number;
  grossWt?: number;
  conPct?: number;
  rateType?: string;
  rate?: number;
  amount?: number;
  karigarConPct?: number;
  karigarRate?: number;
  karigarAmount?: number;
  lbrRate?: number;
  lbrAmount?: number;
  netAmount?: number;
  conWt?: number;
  karigarConWt?: number;
  oldKrWt?: number;
  oldGrWt?: number;
}

/** The columns whose width decides a branch (COL_MAST TAG_IDTL): 19 KrCon% (:8197) and 12 KrWt (:8250). */
export interface PurchaseTagStoneColumns {
  karigarConPct: boolean;
  karigarWt: boolean;
}

const w = (x: number) => round(x, 3);
const a = (x: number) => round(x, 2);
const v = (x: number | undefined) => (Number.isFinite(x) ? (x as number) : 0);

/** ItAmt and PAmt: by weight, by pieces with P/W P (unless Math.Round makes the rate 0) or when there is no weight. */
function priced(rateType: string, rate: number, pcs: number, tested: number, wt: number): number {
  if (rateType === '') {
    if (tested === 0) return pcs !== 0 && rate !== 0 ? a(rate * pcs) : NaN;
    return rate !== 0 ? a(rate * wt) : NaN;
  }
  if (rateType === 'P' && roundHalfEven(rate, 0) !== 0) return a(rate * pcs);
  return rate !== 0 ? a(rate * wt) : NaN;
}

/** The row after one of its cells was left (:8171-8286). A figure with nothing to work it out from stays as typed. */
export function purchaseTagStoneRow<T extends PurchaseTagStoneRow>(
  input: T,
  columns: PurchaseTagStoneColumns,
): T & PurchaseTagStoneRow {
  const r: T & PurchaseTagStoneRow = { ...input };
  if (v(r.pcs) !== 0 && v(r.pcsWt) !== 0) r.karigarWt = w(v(r.pcs) * v(r.pcsWt));
  if (v(r.karigarWt) !== v(r.oldKrWt) && v(r.grossWt) === 0) {
    r.oldKrWt = w(v(r.karigarWt));
    r.grossWt = r.oldKrWt;
  }
  if (v(r.grossWt) !== v(r.oldGrWt) && v(r.karigarWt) === 0) {
    r.oldGrWt = w(v(r.grossWt));
    r.karigarWt = r.oldGrWt;
  }
  // Con% is a factor: 0.2 turns carats into grams (:8188-8218).
  r.conWt = w(v(r.grossWt) * v(r.conPct));
  r.karigarConWt = w(v(r.karigarWt) * v(columns.karigarConPct ? r.karigarConPct : r.conPct));
  if (v(r.karigarLessPct) !== 0) {
    r.grossWt = w((v(r.karigarWt) * v(r.karigarLessPct)) / 100);
    r.oldGrWt = r.grossWt;
  }
  const by = String(r.rateType ?? '')
    .trim()
    .toUpperCase();
  const amount = priced(by, v(r.rate), v(r.pcs), v(r.grossWt), v(r.grossWt));
  if (!Number.isNaN(amount)) r.amount = amount;
  const karigar = priced(
    by,
    v(r.karigarRate),
    v(r.pcs),
    v(r.karigarWt),
    v(columns.karigarWt ? r.karigarWt : r.grossWt),
  );
  if (!Number.isNaN(karigar)) r.karigarAmount = karigar;
  if (v(r.lbrRate) !== 0) r.lbrAmount = a(v(r.lbrRate) * v(r.pcs));
  if (v(r.amount) + v(r.lbrAmount) !== 0) r.netAmount = a(v(r.amount) + v(r.lbrAmount));
  return r;
}

/**
 * What the stones give the tag row (:8287-8330): LsWt = the con weights (NetWt then follows) and OthAmt = the net
 * amounts. A sum of zero leaves the tag cell as it stands, so its key is absent. KrOthWt and KrOthAmt go to hidden cells
 * of the tag row, which MSG_EnterCell blanks as the cursor passes them (:8826-8851).
 */
export function purchaseTagStoneTotals(rows: readonly PurchaseTagStoneRow[]): {
  lessWt?: number;
  otherAmount?: number;
} {
  let con = 0;
  let net = 0;
  for (const row of rows) {
    con += v(row.conWt);
    net += v(row.netAmount);
  }
  return {
    ...(con !== 0 ? { lessWt: w(con) } : {}),
    ...(net !== 0 ? { otherAmount: a(net) } : {}),
  };
}
