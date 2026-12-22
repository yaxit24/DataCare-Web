import type { RoundingPolicy } from '@datacare/core';
import { editSaleGridRow } from './lineRecalc';

/**
 * The Sales Invoice tag scan (B35/B36): GET /sales/tag-scan (api modules/sales/saleTagScan.ts) answers the cells the
 * desktop's scan fills (TR_SALE.cs:12487-12640). `applySaleTagScan` writes them into the row in the desktop's order:
 * the plain cells first, then weights, touch and rate through the grid's edit rules (so the row re-prices, :10822-10880),
 * then Lbr% (which re-derives Making/g from the new rate, :10999-11021), and the tag's LBR_TYPE, labour rate or amount.
 */
export interface SaleTagScanCells {
  found: boolean;
  tagNo: string;
  vchSrno?: number;
  itCode?: string;
  tblCode?: string;
  designNo?: string;
  style?: string;
  itmSize?: string;
  huid?: string;
  bagWt?: number;
  pcs?: number;
  grossWt?: number;
  lessWt?: number;
  netWt?: number;
  ghtPct?: number;
  ghtWt?: number;
  touch?: number;
  westPct?: number;
  rateType?: string;
  /** BAR_DETL.ITM_RATE, ITM_AMT and ITM_OTH_WT as saved: what the Sales Order's tag cell copies (TR_SALE_ORD.cs:7560-7590). */
  itmRate?: number;
  itmAmount?: number;
  tagLessWt?: number;
  rate?: number | null;
  labourPct?: number;
  labourCode?: string;
  labourRate?: number;
  labourAmount?: number;
  otherAmount?: number;
  mrp?: number;
  karigarNetWt?: number;
  karigarTouch?: number;
  karigarWestPct?: number;
  karigarFine?: number;
  karigarName?: string;
  tagCost?: number;
  prCode?: string;
  hallmarkId2?: string;
  hallmarkId3?: string;
  hallmarkId4?: string;
  hallmarkIdWt?: number;
  hallmarkId2Wt?: number;
  hallmarkId3Wt?: number;
  hallmarkId4Wt?: number;
  designImageId?: string;
  /** Column 75, the Print Name box (tItDesc): the tag's ITM_REMARK, else the item name (TR_SALE.cs:12487-12500). */
  remark?: string;
  /** U209: the tag's BAR_IDTL rows for the stone grid, in the SL_IDTL vocabulary (TR_SALE.cs:12683-12712). */
  stones?: Record<string, unknown>[];
}

/** The Sale grid row cells a scan writes. */
export interface SaleScanRow {
  tagNo: string;
  vchSrno?: number;
  itCode: string;
  labourType?: 'per_gram' | 'per_piece' | 'percentage' | 'fixed';
  labourRate?: number;
  labourFixed?: number;
  pcs: string;
  grossWt: string;
  netWt: string;
  touch: string;
  rate: string;
  making: string;
  lbrPct: string;
  lbrPctApplied?: string;
  metalAmount?: string;
}

const cell = (v: unknown): string => (v == null || Number(v) === 0 ? '' : String(v));
const textCell = (v: unknown): string => String(v ?? '');

export function applySaleTagScan<T extends SaleScanRow>(
  row: T,
  scan: SaleTagScanCells,
  policy?: RoundingPolicy,
): T {
  if (!scan.found) return row;
  let next = {
    ...row,
    tagNo: scan.tagNo,
    vchSrno: scan.vchSrno,
    itCode: scan.itCode || row.itCode,
    tblCode: textCell(scan.tblCode),
    designNo: textCell(scan.designNo),
    style: textCell(scan.style),
    itmSize: textCell(scan.itmSize),
    huid: textCell(scan.huid),
    bagWt: cell(scan.bagWt),
    tagGrossWt: cell(scan.grossWt),
    tagNetWt: cell(scan.netWt),
    rateType: textCell(scan.rateType),
    othAmt: cell(scan.otherAmount),
    mrp: cell(scan.mrp),
    karigarNetWt: cell(scan.karigarNetWt),
    karigarTouch: cell(scan.karigarTouch),
    karigarWestPct: cell(scan.karigarWestPct),
    karigarFine: cell(scan.karigarFine),
    karigarName: textCell(scan.karigarName),
    tagCost: cell(scan.tagCost),
    prCode: textCell(scan.prCode),
    hallmarkId2: textCell(scan.hallmarkId2),
    hallmarkId3: textCell(scan.hallmarkId3),
    hallmarkId4: textCell(scan.hallmarkId4),
    hallmarkIdWt: cell(scan.hallmarkIdWt),
    hallmarkId2Wt: cell(scan.hallmarkId2Wt),
    hallmarkId3Wt: cell(scan.hallmarkId3Wt),
    hallmarkId4Wt: cell(scan.hallmarkId4Wt),
    designImageId: textCell(scan.designImageId),
    // B213: the save writes column 75 as ITM_REMARK (TR_SALE.cs:15449).
    ...(scan.remark === undefined ? {} : { remark: textCell(scan.remark) }),
    // The tag's labour replaces whatever the row held (columns 24-27, :12584-12593).
    labourType: undefined,
    labourRate: undefined,
    labourFixed: undefined,
  } as T;
  const edits: [string, string | undefined][] = [
    ['pcs', cell(scan.pcs)],
    ['grossWt', cell(scan.grossWt)],
    ['lessWt', cell(scan.lessWt)],
    ['netWt', cell(scan.netWt)],
    ['ghtPct', cell(scan.ghtPct)],
    ['ghtWt', cell(scan.ghtWt)],
    ['touch', cell(scan.touch)],
    ['westPct', cell(scan.westPct)],
    // undefined: the scan leaves the rate cell as it was; null: no rate that day blanks it (:12576-12579).
    ['rate', scan.rate === undefined ? undefined : cell(scan.rate)],
    ['lbrPct', cell(scan.labourPct)],
  ];
  for (const [key, value] of edits)
    if (value !== undefined) next = editSaleGridRow(next, key as keyof T, value, policy);
  // Columns 25-27 (TR_SALE.cs:12586-12592): the tag's LBR_TYPE when it has one (else the row keeps its own), its rate as
  // Making/g whatever the basis, and with no rate its LBR_AMT as a fixed amount.
  next = {
    ...next,
    lbrType: scan.labourCode || (next as { lbrType?: string }).lbrType || '',
    lbrAmt: '',
  };
  const labourRate = Number(scan.labourRate ?? 0);
  if (labourRate !== 0 && Number(scan.labourPct ?? 0) === 0)
    next = editSaleGridRow(next, 'making', String(labourRate), policy);
  else if (labourRate === 0 && Number(scan.labourPct ?? 0) === 0 && Number(scan.labourAmount ?? 0))
    next = { ...next, making: '', lbrAmt: String(scan.labourAmount) };
  return next;
}
