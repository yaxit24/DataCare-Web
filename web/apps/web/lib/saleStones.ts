/**
 * U209: the Sales item row's stone sub-grid (TR_SALE.cs MSG_IDTL, :8003-8556).
 *
 * The grid holds the current item row's SL_IDTL rows. A row is kept in the SL_IDTL column vocabulary the Sale request
 * already carries back (`lines[].stones`, api saleResiduals.ts STONE_COLUMNS), so a typed row, a scanned tag's
 * BAR_IDTL row and a reopened bill's row travel the same way.
 *
 * - Visible cells (MSG_IDTL_CLEAR :8003-8133 with the installer template's TAG_IDTL column settings, COL_MAST: LbrRate,
 *   LbrAmt and DmSfNo are YES_NO 'N'): ItCode, ItName, Pcs, Weight, Con%, P/W, Rate, ItAmt, NetAmt. Enter walks them in
 *   that order (`Col += 1` over the hidden ones, :8411-8440); NetAmt Enter opens the next row (:8341-8358); a blank
 *   ItCode Enter leaves the grid for the item row's Net Wt (`MSG.Col = 14`, :8243-8251).
 * - A row's figures follow CommPassTotal_Idtl (:8556-8620); the row totals write the item row (:8620-8640).
 * - The save keeps only rows with Pcs + Weight + NetAmt <> 0 and numbers them ISR_NO 1..n (:15561-15600).
 */
import { dotNetRoundDouble } from '@datacare/core';

export type SaleStone = Record<string, unknown>;

/** The editable cells, in Enter order, with the SL_IDTL column each one holds. */
export const SALE_STONE_CELLS = [
  { key: 'IT_CODE', label: 'ItCode' },
  { key: 'IT_NAME', label: 'ItName' },
  { key: 'IT_PCS', label: 'Pcs' },
  { key: 'IT_GWT', label: 'Weight' },
  { key: 'IT_CON_PRC', label: 'Con%' },
  { key: 'IT_RATE_TYPE', label: 'P/W' },
  { key: 'IT_RATE', label: 'Rate' },
  { key: 'IT_AMT', label: 'ItAmt' },
  { key: 'IT_NET_AMT', label: 'NetAmt' },
] as const;
/** SAL-105: columns 16 and 17, between ItAmt and NetAmt, for a company that shows them (TR_SALE.cs:8038-8053). */
const LABOUR_CELLS = [
  { key: 'IT_LBR_RATE', label: 'LbrRate' },
  { key: 'IT_LBR_AMT', label: 'LbrAmt' },
] as const;
export type SaleStoneCell =
  (typeof SALE_STONE_CELLS)[number]['key'] | (typeof LABOUR_CELLS)[number]['key'];
/** The cells of the grid by the company's hidden 'TAG_IDTL' columns; the two labour cells hide one by one. */
export const saleStoneCells = (
  hidden?: ReadonlySet<string>,
): ReadonlyArray<{ key: SaleStoneCell; label: string }> => [
  ...SALE_STONE_CELLS.slice(0, -1),
  ...(hidden ? LABOUR_CELLS.filter((c) => !hidden.has(c.label.toUpperCase())) : []),
  ...SALE_STONE_CELLS.slice(-1),
];

const val = (v: unknown): number => {
  const n = Number(String(v ?? '').trim());
  return Number.isFinite(n) ? n : 0;
};
/** VB `Strings.Format(x, "0.00")` / `"0.000"`: half away from zero. */
function fmt(x: number, places: number): number {
  const f = 10 ** places;
  const r = Math.round(Math.abs(x) * f + 1e-9) / f;
  return x < 0 ? -r : r;
}

/**
 * CommPassTotal_Idtl (TR_SALE.cs:8556-8606): one row's derived cells. `entered` is the row when the cursor came to its
 * cell: KrWt takes the weight when the Weight cell is left with KrWt 0, not at its first digit.
 */
export function recalcSaleStone(row: SaleStone, entered: SaleStone = row): SaleStone {
  const next: SaleStone = { ...row };
  if (val(entered.KR_WT) === 0 && val(next.IT_GWT) !== val(entered.IT_GWT)) next.KR_WT = 0;
  const pcs = val(next.IT_PCS);
  const wt = val(next.IT_GWT);
  const con = val(next.IT_CON_PRC);
  const rate = val(next.IT_RATE);
  // KrWt takes the weight when it is still 0 (:8559-8562).
  if (wt !== 0 && val(next.KR_WT) === 0) next.KR_WT = fmt(wt, 3);
  // ConWt = Weight x Con%, KrConWt = KrWt x Con% (:8563-8578).
  next.IT_CON_WT = wt !== 0 && con !== 0 ? fmt(wt * con, 3) : 0;
  const krWt = val(next.KR_WT);
  next.KR_CON_WT = krWt !== 0 && con !== 0 ? fmt(krWt * con, 3) : 0;
  // ItAmt (:8579-8594): by pieces when P/W is P (or blank with no weight), else by weight.
  const pw = String(next.IT_RATE_TYPE ?? '');
  if (pw === '') {
    if (wt === 0 && pcs !== 0 && rate !== 0) next.IT_AMT = fmt(rate * pcs, 2);
    else if (wt !== 0 && rate !== 0) next.IT_AMT = fmt(rate * wt, 2);
  } else if (pw === 'P' && dotNetRoundDouble(rate, 0) !== 0)
    // (int)Math.Round(Val(rate)) (:8587): a rate of 0.50 or less counts as none and falls to the weight.
    next.IT_AMT = fmt(rate * pcs, 2);
  else if (rate !== 0) next.IT_AMT = fmt(rate * wt, 2);
  // LbrAmt (:8595-8605) by pieces, else by weight.
  const lbrRate = val(next.IT_LBR_RATE);
  if (lbrRate !== 0) next.IT_LBR_AMT = fmt(lbrRate * (pcs !== 0 ? pcs : wt), 2);
  // NetAmt = ItAmt + LbrAmt when not 0 (:8606-8609).
  const net = val(next.IT_AMT) + val(next.IT_LBR_AMT);
  if (net !== 0) next.IT_NET_AMT = fmt(net, 2);
  return next;
}

/** The item row cells the grid's totals set (:8610-8640); undefined leaves a cell as it was. */
export interface SaleStoneTotals {
  /** Column 13 Ls Wt = sum of ConWt, and column 14 Net Wt = Gross - Ls Wt, when the sum is not 0. */
  lessWt?: string;
  netWt?: string;
  /** Column 43 KrNwt = Gross - sum of KrConWt, when the sum is not 0. */
  karigarNetWt?: string;
  /** Column 29 Oth Amt = sum of NetAmt, when the sum is not 0. */
  othAmt?: string;
}

export function saleStoneTotals(stones: readonly SaleStone[], grossWt: string): SaleStoneTotals {
  let conWt = 0;
  let krConWt = 0;
  let netAmt = 0;
  for (const s of stones) {
    conWt += val(s.IT_CON_WT);
    krConWt += val(s.KR_CON_WT);
    netAmt += val(s.IT_NET_AMT);
  }
  const gross = val(grossWt);
  const out: SaleStoneTotals = {};
  if (conWt !== 0) {
    out.lessWt = fmt(conWt, 3).toFixed(3);
    out.netWt = fmt(gross - fmt(conWt, 3), 3).toFixed(3);
  }
  if (krConWt !== 0) out.karigarNetWt = fmt(gross - fmt(krConWt, 3), 3).toFixed(3);
  if (netAmt !== 0) out.othAmt = fmt(netAmt, 2).toFixed(2);
  return out;
}

/**
 * TR_SALE.cs:10334: a changed GrWt works KrNwt out again as GrWt less KrOthWt: the karigar weight of the row's stones, or,
 * for a tag without stone rows, what the tag's own KrNwt was below its gross. A blank KrNwt is worked out at Save.
 */
export function karigarNetAfterGross<
  L extends { grossWt: string; karigarNetWt: string; tagNo?: string; stones?: SaleStone[] },
>(next: L, before: L, field: string): L {
  if (field !== 'grossWt' || !before.karigarNetWt.trim()) return next;
  let less = 0;
  if (before.stones?.length) for (const s of before.stones) less += val(s.KR_CON_WT);
  else if (before.tagNo?.trim()) less = val(before.grossWt) - val(before.karigarNetWt);
  return { ...next, karigarNetWt: fmt(val(next.grossWt) - fmt(less, 3), 3).toFixed(3) };
}

/** A row the save writes: Pcs + Weight + NetAmt <> 0 (TR_SALE.cs:15561). */
export const saleStoneKept = (s: SaleStone): boolean =>
  val(s.IT_PCS) + val(s.IT_GWT) + val(s.IT_NET_AMT) !== 0;

/**
 * The rows the request carries for a line whose stone grid the operator edited: kept rows only, numbered ISR_NO 1..n
 * (:15563-15600), with the line's tag serial (:15589). Typed text becomes numbers; KR_CON_WT and the item name stay on
 * the screen, as the desktop save writes neither (:15580-15598).
 */
export function saleStonesForSave(
  stones: readonly SaleStone[] | undefined,
  vchSrno: number | undefined,
): SaleStone[] {
  // A grid the operator emptied is sent empty: the save writes what the grid holds (no fallback to the tag's rows).
  const kept = (stones ?? []).filter(saleStoneKept);
  const numeric = (v: unknown) => (typeof v === 'string' ? val(v) : v);
  return kept.map((s, i) => {
    const { IT_NAME: _name, KR_CON_WT: _krConWt, ...rest } = s;
    const out: SaleStone = { ...rest, ISR_NO: i + 1 };
    if (out.VCH_SRNO == null && vchSrno != null) out.VCH_SRNO = vchSrno;
    for (const key of [
      'IT_PCS',
      'IT_GWT',
      'KR_WT',
      'IT_CON_PRC',
      'IT_CON_WT',
      'IT_RATE',
      'IT_AMT',
      'IT_LBR_RATE',
      'IT_LBR_AMT',
      'IT_NET_AMT',
    ])
      if (key in out) out[key] = numeric(out[key]);
    return out;
  });
}

/**
 * An item picked in the ItCode cell (:8253-8288): its name and type; on the grid's last row a Rate of 0 takes the item's
 * OTH_RATE and a Con% of 0 its CON_PRC.
 */
export function saleStoneItem(
  row: SaleStone,
  item: { code: string; name?: unknown; IT_TYPE?: unknown; OTH_RATE?: unknown; CON_PRC?: unknown },
  lastRow: boolean,
): SaleStone {
  const next: SaleStone = {
    ...row,
    IT_CODE: item.code,
    IT_NAME: String(item.name ?? ''),
    IT_TYPE: String(item.IT_TYPE ?? ''),
  };
  if (lastRow) {
    if (val(next.IT_RATE) === 0) next.IT_RATE = fmt(val(item.OTH_RATE), 2);
    if (val(next.IT_CON_PRC) === 0) next.IT_CON_PRC = fmt(val(item.CON_PRC), 3);
  }
  return next;
}
