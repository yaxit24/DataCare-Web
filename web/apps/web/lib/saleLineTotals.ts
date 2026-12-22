'use client';

import {
  effectiveSaleRateWith,
  saleLineTotalsStep,
  type RoundingPolicy,
  type SaleLineTotalsCells,
} from '@datacare/core';

/**
 * U209: the Sale grid's Tot Amt, Tax% and Net Amt cells (TR_SALE.cs MSG columns 35-37, captions :8950-8958), on the
 * row's Enter path after Oth Amt; Net Amt Enter goes to the next row (:13138-13158).
 *
 * The arithmetic is core `saleLineTotalsStep` (CommPassTotal :11290-11816). The desktop runs it when a cell is LEFT, not
 * on every key, and a taxed row's reversal moves money out of the labour each time it runs, so the page commits it on
 * a cell leave (`commitSaleLineTotals`) and only previews it between leaves (`saleLineTotalsView`).
 *
 * Row state, besides the grid cells:
 * - `taxPct`: column 36 as stored; the cells being typed live in `totalsDraft` until the leave.
 * - `totHeld` / `netHeld` / `taxApplied`: columns 35, 37 and 93 after the last reversal. Column 93 goes back to 'N'
 *   whenever the item amount or labour is priced again (:10448, :10543, :10585, :10936, :11135): `totalsAt` records
 *   ItAmt and LbrAmt at the reversal, and a row whose figures moved since is reversed again at its next leave.
 * - `lbrHeld`: column 27 written by the step (it differs from its tracker 77), so the save sends that amount with the
 *   derived rate beside it (`saleGridRowLabour`) rather than rate x basis. A labour-cell or weight edit prices it from
 *   the rate again (:10448 resets 76, :11135).
 */
export interface SaleLineTotalsRow {
  taxPct?: string;
  totHeld?: string;
  netHeld?: string;
  taxApplied?: boolean;
  totalsAt?: string;
  lbrHeld?: boolean;
  totalsDraft?: Partial<Record<TotalsCell, string>>;
  making?: string;
  lbrAmt?: string;
  lbrPct?: string;
  lbrPctApplied?: string;
  lbrType?: string;
  rate?: string;
  metalAmount?: string;
  othAmt?: string;
  mrp?: string;
  discountPct?: string;
  discountAmount?: string;
  pcs?: string;
  grossWt?: string;
  rateWith?: string;
  rateType?: string;
}
export type TotalsCell = 'totAmt' | 'taxPct' | 'netAmt';
const COLUMN: Record<TotalsCell, 35 | 36 | 37> = { totAmt: 35, taxPct: 36, netAmt: 37 };

/** The preview figures of the row (the page's recalculation). */
export interface SaleLinePreview {
  netWt: number;
  ghtWt: number;
  fineWt: number;
  metal: number;
  labour: number;
}

export interface SaleLineTotalsContext {
  policy: RoundingPolicy;
  labourWithGhat: boolean;
  labourRateGeneration: boolean;
  saleAmountType: string;
  /** The row's effective LType (column 25). */
  lbrType: string;
}

const n = (v: unknown) => {
  const x = Number(String(v ?? '').trim() || 0);
  return Number.isFinite(x) ? x : 0;
};
const signature = (p: SaleLinePreview) => `${p.metal}|${p.labour}`;
const cellText = (v: number) => (v === 0 ? '' : String(v));

function cellsOf(
  row: SaleLineTotalsRow,
  p: SaleLinePreview,
  ctx: SaleLineTotalsContext,
): SaleLineTotalsCells {
  const applied = !!row.taxApplied && row.totalsAt === signature(p);
  return {
    pcs: n(row.pcs),
    grossWt: n(row.grossWt),
    netWt: p.netWt,
    ghtWt: p.ghtWt,
    fineWt: p.fineWt,
    rateWith: effectiveSaleRateWith(row.rateWith, ctx.saleAmountType),
    rateType: row.rateType,
    rate: ctx.policy.roundItemRate(n(row.rate)),
    amount: p.metal,
    lbrPct: n(row.lbrPct),
    lbrType: ctx.lbrType,
    making: n(row.making),
    lbrAmt: p.labour,
    othAmt: n(row.othAmt),
    mrp: n(row.mrp),
    discPct: n(row.discountPct),
    discAmt: n(row.discountAmount),
    totAmt: applied ? n(row.totHeld) : 0,
    taxPct: n(row.taxPct),
    netAmt: applied ? n(row.netHeld) : 0,
    taxApplied: applied,
  };
}

const settings = (ctx: SaleLineTotalsContext) => ({
  allRoundingRemoved: !!ctx.policy.allRoundingRemoved,
  labourRateDecimals: ctx.policy.labourDecimals,
  itemRateDecimals: ctx.policy.itemRateDecimals,
  labourWithGhat: ctx.labourWithGhat,
  labourRateGeneration: ctx.labourRateGeneration,
});

/** Tot Amt and Net Amt as the row shows them before its next leave. */
export function saleLineTotalsView(
  row: SaleLineTotalsRow,
  p: SaleLinePreview,
  ctx: SaleLineTotalsContext,
): { totAmt: number; netAmt: number } {
  const r = saleLineTotalsStep(cellsOf(row, p, ctx), null, settings(ctx));
  return { totAmt: r.totAmt, netAmt: r.netAmt };
}

/**
 * The row after a cell leave: `cell` is the totals cell left (its draft is the typed value), or null for any other
 * cell. Rows without a Tax% need no commit for another cell: their totals are the live parts.
 */
export function commitSaleLineTotals<T extends SaleLineTotalsRow>(
  row: T,
  cell: TotalsCell | null,
  preview: (row: T) => SaleLinePreview,
  ctx: SaleLineTotalsContext,
): T {
  const draft = cell ? row.totalsDraft?.[cell] : undefined;
  if (!cell && n(row.taxPct) === 0) return row;
  const p = preview(row);
  const edit = cell && draft !== undefined ? { column: COLUMN[cell], typed: n(draft) } : null;
  const r = saleLineTotalsStep(cellsOf(row, p, ctx), edit, settings(ctx));
  let next: T = { ...row, totalsDraft: undefined, taxPct: cellText(r.taxPct) };
  if (r.amountChanged) {
    next = { ...next, metalAmount: String(r.amount), rate: cellText(r.rate) };
  }
  // Column 83 follows Lbr% only from the Tax% step (TR_SALE.cs:11800); after a typed Tot Amt the next edit derives the
  // rate from the new Lbr% again, as CommPassTotal does when LBR_PRC differs from column 83 (:10999-11021).
  if (r.lbrPctChanged)
    next = {
      ...next,
      lbrPct: String(r.lbrPct),
      ...(r.lbrPctTracked ? { lbrPctApplied: String(r.lbrPct) } : {}),
    };
  if (r.lbrAmtChanged) {
    next =
      r.lbrAmt === 0
        ? { ...next, lbrAmt: '', making: '', lbrHeld: false }
        : { ...next, lbrAmt: String(r.lbrAmt), making: cellText(r.making), lbrHeld: true };
  }
  return {
    ...next,
    totHeld: String(r.totAmt),
    netHeld: String(r.netAmt),
    taxApplied: r.taxApplied,
    totalsAt: signature(preview(next)),
  };
}

/**
 * A reopened line keeps its stored LbrAmt beside its LbrRate: the desktop loads 26 and 27 with their trackers 76 and 77
 * (TR_SALE.cs:14394-14400), so nothing is priced again until the rate, the LType or a weight changes. Bills made on the
 * desktop hold amounts that are not rate x basis (a typed LbrAmt, 0 included); they are held as they stand.
 */
export function holdStoredLabour<T extends SaleLineTotalsRow>(
  row: T,
  stored: number | null | undefined,
  p: SaleLinePreview,
): T {
  if (row.lbrHeld || n(row.making) === 0 || n(stored) === p.labour) return row;
  return { ...row, lbrHeld: true, lbrAmt: String(n(stored)) };
}

/**
 * LbrAmt typed beside an LbrRate stands (:9421-9424; only the rate, the LType or a weight prices it again). With
 * LBR_RATE_GEN 'Y' the rate follows it: Round(LbrAmt / basis, LBR_ROF) (:11139-11186).
 */
export function holdTypedLabour<T extends SaleLineTotalsRow>(
  row: T,
  p: SaleLinePreview,
  ctx: SaleLineTotalsContext,
): T {
  if (n(row.making) === 0) return row;
  if (!String(row.lbrAmt ?? '').trim()) return { ...row, lbrHeld: false };
  const net = p.netWt + p.ghtWt;
  const basis =
    ctx.lbrType === 'P'
      ? n(row.pcs)
      : ctx.lbrType === 'N'
        ? ctx.labourWithGhat
          ? net
          : p.netWt
        : ctx.lbrType === 'K'
          ? net / 1000
          : n(row.grossWt);
  const amount = n(row.lbrAmt);
  if (!ctx.labourRateGeneration || amount === 0 || basis <= 0) return { ...row, lbrHeld: true };
  const rate = ctx.policy.roundLabourRate(amount / basis);
  return { ...row, lbrHeld: true, making: cellText(rate) };
}

/** The keys whose edit prices the labour from the rate again (column 76 reset or a new rate, TR_SALE.cs:10448, :11135). */
export const LABOUR_REPRICE_KEYS = new Set([
  'making',
  'lbrPct',
  'lbrType',
  'grossWt',
  'lessWt',
  'netWt',
  'ghtWt',
  'ghtPct',
]);

/** The line's cells 35-37 as the save sends them: only a row with its own Tax% (sales.ts reads them then). */
export function saleLineTotalsBody(
  row: SaleLineTotalsRow,
  p: SaleLinePreview,
  ctx: SaleLineTotalsContext,
): { taxPct?: number; totAmt?: number; netAmt?: number } {
  const tax = n(row.taxPct);
  if (tax === 0) return {};
  const v = saleLineTotalsView(row, p, ctx);
  return { taxPct: tax, totAmt: v.totAmt, netAmt: v.netAmt };
}

/** A reopened taxed row: column 93 'Y' against its figures as loaded (TR_SALE.cs:14625). */
export function settleSaleLineTotals<T extends SaleLineTotalsRow>(row: T, p: SaleLinePreview): T {
  return row.taxApplied ? { ...row, totalsAt: signature(p) } : row;
}
