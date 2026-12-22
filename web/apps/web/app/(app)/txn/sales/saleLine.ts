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
  savedRow?: boolean; // a reopened bill's row: column 63 is not 'A' (TR_SALE.cs:14388)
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

/**
 * P7 dead cells removed, found by scripts/check-dead-cells.mjs.
 *
 * Nine columns were rendered here that the sales writer never reads, so every value an operator typed
 * into them was silently discarded — and the depth metric counted all nine as parity. Five have NO
 * SL_DETL COLUMN AT ALL despite the interface carrying a column comment (ITM_MARGIN, TAG_LBR_PRC,
 * TAG_LBR_RATE, TAG_LBR_AMT, TAG_OTH_AMT), verified against information_schema. `tagSrNo` and
 * `tagType` are server-assigned, `margin` is deliberately server-derived (sales.ts:1866 notes a
 * client-supplied cost would let the margin be manipulated), and `dataTransfer` and
 * `lineDiscountAmount` are read by nothing.
 *
 * The same nine were removed from hallmark-sale earlier; this page was never re-checked, which is why
 * the audit is now a script rather than a habit.
 */
/** TR_SALE:8976/8978 hides the saved ordinal and item-type cells.
 * OLD_SRNO and IT_TYPE remain server-owned; expose neither as a discarded operator edit.
 * The supported metal input below still undergoes the server's ITEM_MAST validation. */
export const allExtendedLineFields: Array<[keyof Line, string]> = [
  ['otherWt', 'Other Wt'],

  ['bagWt', 'Bag Wt'],
  ['tagGrossWt', 'Tag Gross Wt'],
  ['tagNetWt', 'Tag Net Wt'],
  ['ghtPct', 'Ghat %'],
  ['style', 'Style'],
  ['itemLot', 'Item Lot'],
  ['remark', 'Remark'],
  ['discountPct', 'Line Disc %'],
  ['ghatAmount', 'Ghat Amt'],
  ['rateWith', 'Rate With'],
  ['rateType', 'Rate Type'],
  ['tagCost', 'Tag Cost'],
  ['karigarNetWt', 'Karigar Net Wt'],
  ['karigarTouch', 'Karigar Touch'],
  ['karigarWestPct', 'Karigar West %'],
  ['karigarFine', 'Karigar Fine'],
  ['karigarName', 'Karigar'],
  ['employeeCode', 'Line Employee'],
  ['prCode', 'PR Code'],
  ['orderTagStockAdd', 'Order Tag Stock Add'],
  ['designImageId', 'Design Image ID'],
  ['hallmarkId2', 'Hallmark ID 2'],
  ['hallmarkId3', 'Hallmark ID 3'],
  ['hallmarkId4', 'Hallmark ID 4'],
  ['hallmarkIdWt', 'Hallmark ID Wt'],
  ['hallmarkId2Wt', 'Hallmark ID 2 Wt'],
  ['hallmarkId3Wt', 'Hallmark ID 3 Wt'],
  ['hallmarkId4Wt', 'Hallmark ID 4 Wt'],
  ['westPct', 'Wastage %'],
  ['ghtWt', 'Ghat Wt'],
  ['fineWt', 'Fine Wt (override)'],
  ['labourPct', 'Labour % (alt)'],
  ['tblCode', 'Counter'],
  ['mrp', 'MRP'],
  ['otherAmount', 'Other Amt (alt)'],
  ['discountAmount', 'Disc Amt (alt)'],
  ['metalAmount', 'Metal Amt (override)'],
  ['metal', 'Metal (G/S)'],
];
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
  ['tcsAmount', 'Tcs Amount'],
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
