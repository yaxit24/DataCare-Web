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
