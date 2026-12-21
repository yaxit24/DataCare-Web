import { saleLiteMrpRow, saleMrpHidden } from '@datacare/core';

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

/** The row-panel fields the Sales page shows: the Mrp cell only when the company shows it (TR_SALE.cs:8963-8979). */
export function saleShownLineFields<K>(
  fields: Array<[K, string]>,
  hidden: ReadonlySet<string>,
): Array<[K, string]> {
  return saleMrpHidden(hidden) ? fields.filter(([key]) => key !== 'mrp') : fields;
}
