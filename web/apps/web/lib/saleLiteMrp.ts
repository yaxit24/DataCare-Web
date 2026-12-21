import type { RoundingPolicy, SaleGridLabourCells } from '@datacare/core';
import { saleLiteMrpRow, saleLiteWalkedBlanks, saleMrpHidden } from '@datacare/core';
import { editSaleGridRow } from './lineRecalc';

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
}

const n = (v: string | undefined) => Number(v || 0);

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

/** The row-panel field of each crossed hidden cell (core `saleLiteWalkedBlanks`), and Fine. */
const PANEL_FIELD: Record<string, string> = {
  style: 'style',
  bagWt: 'bagWt',
  ghtPct: 'ghtPct',
  ghtWt: 'ghtWt',
  westPct: 'westPct',
};

/**
 * The row-panel fields the Sales page shows: the Mrp cell only when the company shows it (TR_SALE.cs:8963-8979), and
 * not the hidden cells the Lite walk blanks (issue #480 D2) nor a hidden Fine.
 */
export function saleShownLineFields<K>(
  fields: Array<[K, string]>,
  hidden: ReadonlySet<string>,
  edition?: string | null,
): Array<[K, string]> {
  const { blanks } = saleLiteWalkedBlanks(hidden, edition);
  const gone = new Set(
    Object.keys(blanks)
      .map((k) => PANEL_FIELD[k])
      .filter(Boolean),
  );
  if (gone.size && hidden.has('FINE')) gone.add('fineWt');
  if (saleMrpHidden(hidden)) gone.add('mrp');
  return fields.filter(([key]) => !gone.has(String(key)));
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
