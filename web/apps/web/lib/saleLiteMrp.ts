import type { RoundingPolicy, SaleGridLabourCells } from '@datacare/core';
import {
  hiddenColumnSet,
  saleLiteMrpRow,
  saleLiteWalkedBlanks,
  saleMrpHidden,
  saleMrpPricesRow,
  saleMrpRowTotals,
  vbVal,
} from '@datacare/core';
import { editSaleGridRow } from './lineRecalc';
import { applySaleTagScan, type SaleScanRow, type SaleTagScanCells } from './saleTagScan';

/**
 * B157: the Sales row of a picked MRP tag on a company that hides the Mrp cell (COL_MAST 'SALES' Mrp `YES_NO = 'N'`, the
 * Lite edition), as the desktop's Enter walk leaves it: the MRP in LbrAmt, ItRate / ItAmt / LbrRate / OthAmt / Mrp
 * blank, Lbr% and the line discount blank when hidden. Rule and citations: core `saleLiteMrpRow`
 * (packages/core/src/saleLiteMrp.ts); the API saves the same row (apps/api saleLiteMrp.ts).
 *
 * The LbrAmt is the one the Tot Amt leave wrote (TR_SALE.cs:11245-11252 NextDm), so it is held as it stands
 * (`lbrHeld`, saleLineTotals.ts) and a later labour-cell or weight edit prices the row again, as on the desktop.
 */
export interface SaleLiteMrpRow {
  mrp: string;
  taxPct?: string;
  discountPct: string;
  discountAmount: string;
  rate: string;
  metalAmount: string;
  making: string;
  lbrAmt: string;
  lbrHeld?: boolean;
  lbrPct: string;
  lbrPctApplied?: string;
  othAmt: string;
  otherAmount: string;
  labourType?: 'per_gram' | 'per_piece' | 'percentage' | 'fixed';
  labourRate?: number;
  labourFixed?: number;
  /** G505: the tag this row was scanned from, when that tag has an MRP: the row is an Mrp line though the walk blanked Mrp. */
  mrpTag?: string;
}

const n = (v: string | undefined) => vbVal(v); // Val(cell.Text), B338

export function walkSaleLiteMrpRow<T extends SaleLiteMrpRow>(
  row: T,
  hidden: ReadonlySet<string>,
): T {
  const walked = saleLiteMrpRow(hidden, {
    mrp: n(row.mrp),
    taxPct: n(row.taxPct),
    discountPct: n(row.discountPct),
    discountAmount: n(row.discountAmount),
  });
  if (!walked) return row;
  return {
    ...row,
    mrp: '',
    rate: '',
    metalAmount: '',
    making: '',
    othAmt: '',
    otherAmount: '',
    lbrAmt: String(walked.labourAmount),
    lbrHeld: true,
    labourType: undefined,
    labourRate: undefined,
    labourFixed: undefined,
    ...(walked.blankLabourPct ? { lbrPct: '', lbrPctApplied: '' } : {}),
    ...(walked.blankDiscountPct ? { discountPct: '' } : {}),
    ...(walked.blankDiscountAmount ? { discountAmount: '' } : {}),
  };
}

/**
 * B157 (issue #480 D2): the hidden cells of a picked tag row the Lite Enter walk crosses, as it leaves them (core
 * `saleLiteWalkedBlanks`, TR_SALE.cs:9143-9173): Style and Bag blank, and Ght%, GhtWt, Touch and West% blanked
 * through the grid's edit rules, so Fine (NetWt + GhtWt, :10753-10760) and the item amount are worked out again. Counter
 * (col 4) and RtWith keep their value. The API walks the saved line the same way (apps/api saleLiteMrp.ts).
 */
export function walkSaleLiteHiddenCells<
  T extends SaleGridLabourCells & {
    style?: string;
    bagWt?: string;
    ghtPct?: string;
    ghtWt?: string;
    touch?: string;
    westPct?: string;
    fineWt?: string;
  },
>(row: T, hidden: ReadonlySet<string>, policy?: RoundingPolicy, edition?: string | null): T {
  const { blanks, fineAgain } = saleLiteWalkedBlanks(hidden, edition);
  let next: T = row;
  for (const key of Object.keys(blanks) as Array<keyof typeof blanks>) {
    // Through the grid's edit rules for the cells the fine depends on, so Fine and ItAmt are worked out again.
    if (key !== 'style' && key !== 'bagWt' && n(next[key] as string | undefined) !== 0)
      next = editSaleGridRow(next, key as keyof T, '', policy);
    else next = { ...next, [key]: '' };
  }
  return fineAgain ? { ...next, fineWt: '' } : next;
}

/** What the tag pick needs of the company (GET /sales/entry-helps). */
export interface SaleRowWalk {
  hidden: ReadonlySet<string>;
  /** SAL-105: the stone grid's hidden columns (COL_MAST 'TAG_IDTL'); undefined until they are read. */
  hiddenStones?: ReadonlySet<string>;
  /** SAL-022: the company's names of the grid columns (COL_NEW_NAME), by the desktop caption in upper case. */
  captions?: Readonly<Record<string, string>>;
  edition: string | null;
  /** The company is a UAE one, which has the Rate UnFix box (TR_SALE.cs:13741-13744). */
  rateUnfixOffered?: boolean;
  /** CO_SET.SL_ROW_CHANGE is 'Y'. */
  rowChange: boolean;
  /** The UPI types used before, for the UPI grid (TR_SALE.cs:6983). */
  upiTypes: readonly string[];
  /** The company's setup has been read. */
  read?: boolean;
}

/** The same as the answer carries it. */
export interface SaleRowSetup {
  hiddenColumns?: string[];
  hiddenStoneColumns?: string[];
  columnCaptions?: Record<string, string>;
  edition?: string | null;
  rowChange?: boolean;
  rateUnfixOffered?: boolean;
  upiTypes?: string[];
}

export const saleRowWalk = (setup: SaleRowSetup): SaleRowWalk => ({
  hidden: hiddenColumnSet(setup.hiddenColumns ?? []),
  hiddenStones: setup.hiddenStoneColumns && hiddenColumnSet(setup.hiddenStoneColumns),
  captions: setup.columnCaptions ?? {},
  edition: setup.edition ?? null,
  rowChange: setup.rowChange === true,
  rateUnfixOffered: setup.rateUnfixOffered === true,
  upiTypes: setup.upiTypes ?? [],
  read: setup.hiddenColumns !== undefined,
});

const FILLED_CELLS = ['tagNo', 'itCode', 'grossWt', 'netWt', 'rate', 'mrp'] as const;

/**
 * B265, TR_SALE.cs:12716-12733: under SL_ROW_CHANGE 'Y' a tag picked on the last row ends in a new row with the cursor in
 * its TagNo, and the picked row is not walked. The web grid can hold spare blank rows, so a row with only blank rows
 * below it is the last one.
 */
export function saleTagOpensRow(
  rows: readonly object[],
  index: number,
  rowChange: boolean,
): boolean {
  return (
    rowChange &&
    rows
      .slice(index + 1)
      .every((row) => FILLED_CELLS.every((key) => !String((row as any)[key] ?? '').trim()))
  );
}

/**
 * The rows after a tag scan filled row `index`: that row as the Enter walk leaves it (its hidden cells blank, a hidden
 * MRP in the labour), or, when `opensRow`, with the tag's own cells and a blank row under it.
 */
export function saleRowsWithTag<T extends SaleLiteMrpRow & SaleScanRow>(
  rows: T[],
  index: number,
  scan: SaleTagScanCells,
  walk: SaleRowWalk & { opensRow: boolean; blank: () => T; policy?: RoundingPolicy },
): T[] {
  const { hidden, edition, policy } = walk;
  const next = rows.map((row, i) => {
    if (i !== index) return row;
    const filled = applySaleTagScan(row, scan, policy);
    return {
      ...(walk.opensRow
        ? filled
        : blankMrpPricedCells(
            walkSaleLiteMrpRow(walkSaleLiteHiddenCells(filled, hidden, policy, edition), hidden),
            hidden,
          )),
      // U209: the tag's own stone rows show in the stone grid (TR_SALE.cs:12683-12712).
      stones: scan.stones ?? [],
      stonesFromTag: true,
      stonesEdited: false,
      storedRow: undefined, // another tag: the row is a new one
      // G505: an MRP tag prices the row by its MRP, also when the Lite walk moved it into LbrAmt: no rate question.
      mrpTag: Number(scan.mrp || 0) !== 0 ? scan.tagNo : undefined,
    };
  });
  return walk.opensRow && index === rows.length - 1 ? [...next, walk.blank()] : next;
}

/**
 * B265: Tot Amt and Net Amt of a row its Mrp prices (core `saleMrpPricesRow`, `saleMrpRowTotals`), or null for any other row. Its
 * rate, amounts and labour are blank whatever the cells hold, as the server saves them.
 */
export function saleKeptMrpTotals(
  row: {
    tagNo: string;
    isuNo?: string;
    ordNo?: string;
    storedRow?: boolean;
    mrp?: string;
    discountPct?: string;
    taxPct?: string;
  },
  walk: SaleRowWalk,
  policy: RoundingPolicy,
): { totAmt: number; netAmt: number } | null {
  if (!saleMrpPricesRow(walk.hidden, walk.rowChange, row)) return null;
  return saleMrpRowTotals(
    { mrp: n(row.mrp), discountPct: n(row.discountPct), taxPct: n(row.taxPct) },
    policy,
  );
}

/**
 * TR_SALE.cs:11146-11165: on a company that shows the Mrp cell, a row with a Mrp has its ItRate, ItAmt, LbrAmt, LbrRate
 * and OthAmt cells blanked by every `CommPassTotal`, a figure just typed in one of them included.
 */
export function blankMrpPricedCells<T extends SaleLiteMrpRow>(
  row: T,
  hidden: ReadonlySet<string>,
): T {
  if (saleMrpHidden(hidden) || !saleMrpPricesRow(hidden, false, row as object)) return row;
  return {
    ...row,
    rate: '',
    metalAmount: '',
    making: '',
    lbrAmt: '',
    lbrHeld: undefined,
    othAmt: '',
    otherAmount: '',
    labourType: undefined,
    labourRate: undefined,
    labourFixed: undefined,
  };
}
