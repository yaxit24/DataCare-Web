import type { SaleStone } from '../../../../lib/saleStones';
import type { SaleLineTotalsRow } from '../../../../lib/saleLineTotals';

/** One row of the sale entry grid as the page holds it (strings as typed, converted on save). */
export interface Line extends SaleLineTotalsRow {
  stones?: SaleStone[]; // WP-26: SL_IDTL stone rows carried back unchanged; U209: the stone grid's rows
  stonesFromTag?: boolean; // the scanned tag's BAR_IDTL rows, which the writer reads itself unless edited
  stonesEdited?: boolean; // the operator typed in the stone grid: the save sends the grid (TR_SALE.cs:15546-15600)
  itCode: string;
  tagNo: string;
  vchSrno?: number;
  /** G505: the MRP tag the row was scanned from (lib/saleLiteMrp.ts): an Mrp line though its Mrp cell is blank. */
  mrpTag?: string;
  savedRow?: boolean; // a reopened bill's row: column 63 is not 'A' (TR_SALE.cs:14388)
  storedRow?: boolean; // the same, until its tag or item is changed: its hidden cells stay (C10)
  labourType?: 'per_gram' | 'per_piece' | 'percentage' | 'fixed';
  labourRate?: number;
  labourFixed?: number;
  ordNo?: string;
  ordYrcd?: string;
  ordDbcd?: string;
  ordSrno?: number;
  isuNo?: string;
  isuYrcd?: string;
  isuDbcd?: string;
  isuSrno?: number;
  pcs: string;
  grossWt: string;
  netWt: string;
  touch: string;
  rate: string;
  making: string;
  designNo: string;
  itmSize: string;
  lessWt: string;
  lbrPct: string;
  lbrPctApplied?: string; // column 83 (TR_SALE.cs:10999-11021)
  lbrType: string; // column 25 LType, G / N / K / P (G107, B120)
  lbrTypeFromCompany?: boolean; // false: a stored, imported or chosen cell, blank included (lineRecalc.ts)
  lbrAmt: string; // column 27 LbrAmt, a fixed labour amount when Making/g is blank (G107)
  othAmt: string;
  bagWt: string;
  tagGrossWt: string;
  tagNetWt: string;
  ghtPct: string;
  style: string;
  itemLot: string;
  remark: string;
  discountPct: string;
  ghatAmount: string;
  rateWith: string;
  rateType: string;
  tagCost: string;
  karigarNetWt: string;
  karigarTouch: string;
  karigarWestPct: string;
  karigarFine: string;
  karigarName: string;
  employeeCode: string;
  prCode: string;
  // Desktop item-grid columns the API accepts that had no control: without them the operator
  // cannot enter wastage, ghat weight, HUID, counter, MRP or an explicit fine/amount override.
  westPct: string;
  ghtWt: string;
  fineWt: string;
  labourPct: string;
  tblCode: string;
  huid: string;
  mrp: string;
  otherAmount: string;
  discountAmount: string;
  metalAmount: string;
  metal: string;
  orderTagStockAdd: string;
  designImageId: string;
  hallmarkId2: string;
  hallmarkId3: string;
  hallmarkId4: string;
  hallmarkIdWt: string;
  hallmarkId2Wt: string;
  hallmarkId3Wt: string;
  hallmarkId4Wt: string;
  otherWt: string;
}

/** An empty grid row. */
export const blank = (): Line => ({
  otherWt: '',
  itCode: '', // desktop grids start empty; a demo default posts to the wrong item
  tagNo: '',
  pcs: '1',
  grossWt: '',
  netWt: '',
  touch: '',
  rate: '',
  making: '',
  designNo: '',
  itmSize: '',
  lessWt: '',
  lbrPct: '',
  lbrType: '',
  lbrAmt: '',
  othAmt: '',
  bagWt: '',
  westPct: '',
  ghtWt: '',
  fineWt: '',
  labourPct: '',
  tblCode: '',
  huid: '',
  mrp: '',
  otherAmount: '',
  discountAmount: '',
  metalAmount: '',
  metal: '',
  tagGrossWt: '',
  tagNetWt: '',
  ghtPct: '',
  style: '',
  itemLot: '',
  remark: '',
  discountPct: '',
  ghatAmount: '',
  rateWith: '',
  rateType: '',
  tagCost: '',
  karigarNetWt: '',
  karigarTouch: '',
  karigarWestPct: '',
  karigarFine: '',
  karigarName: '',
  employeeCode: '',
  prCode: '',
  orderTagStockAdd: '',
  designImageId: '',
  hallmarkId2: '',
  hallmarkId3: '',
  hallmarkId4: '',
  hallmarkIdWt: '',
  hallmarkId2Wt: '',
  hallmarkId3Wt: '',
  hallmarkId4Wt: '',
});

export const extendedHeaderFields: Array<[string, string]> = [
  ['cashAc', 'Cash Ac'],
  ['hmChargeAc', 'Hm Charge Ac'],
  ['hmTaxPct', 'Hm Tax Pct'],
  ['kasarAc', 'Kasar Ac'],
  ['oldGoldAc', 'Old Gold Ac'],
  ['rateUnfix', 'Rate Unfix'],
  ['roundAc', 'Round Ac'],
  ['salesAc', 'Sales Ac'],
  ['taxAc', 'Tax Ac'],
  ['tcsAc', 'Tcs Ac'],
];

/**
 * The rows the save sends. TR_SALE.cs:15206: a row is written when its Gr Wt, Lbr Amt, Net Amt or MRP is not 0, so a row of
 * labour or other charge alone is a line of the bill. A row with figures and no item code goes to the server too, which
 * refuses it with "Please Select Item Code In Row N and Try......" (:14848); an empty row is the grid's spare.
 */
export function saleLinesToSave(
  lines: readonly Line[],
  calc: (line: Line) => { labour: number; net: number },
): Line[] {
  return lines.filter((l) => {
    const c = calc(l);
    const figures = [Number(l.grossWt || 0), c.labour, c.net, Number(l.mrp || 0)];
    return figures.some((v) => v !== 0) || (!l.itCode && !!(l.netWt || l.rate));
  });
}
