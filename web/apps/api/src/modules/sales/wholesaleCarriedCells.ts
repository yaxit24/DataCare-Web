import { round } from '@datacare/core';

type Row = Record<string, unknown>;

/**
 * B146: what DISPLAY_DATA puts back into the TR_WH_SALE grid for cols 11, 33 and 50-52 (TR_WH_SALE.cs:12467 BagWt
 * "0.000", :12515-12517 KrTouch / KrWst% "0.00", KrFine "0.000", :12520 Lbr% "0.00"), which an unchanged save writes back
 * (:13095, :13111, :13129-13131); and Rate Cut's col 62 (:12448), which the Wh Sales read returns with its detail rows
 * (`storedLineDetails`).
 */
export function storedCells(l: Row, bookGuard: string | undefined) {
  if (!whSaleForm(bookGuard)) return {};
  const v = (key: string, places: number) => round(Number(l[key] ?? 0) || 0, places);
  return {
    bagWt: v('BAG_WT', 3),
    lbrPrc: v('LBR_PRC', 2),
    krTouch: v('KR_TOUCH', 2),
    krWestPct: v('KR_WEST_PRC', 2),
    krFine: v('KR_FINE', 3),
    ...(bookGuard === 'rate-cut' ? { oldSrNo: Number(l.OLD_SRNO ?? 0) || 0 } : {}),
  };
}

/** Wh Sales, Wh Quotation and Rate Cut are the one TR_WH_SALE form (MDI_FORM.cs:8113-8116, :8242). */
export function whSaleForm(bookGuard: string | undefined): boolean {
  return (
    bookGuard === 'wholesale-sale' ||
    bookGuard === 'wholesale-quotation' ||
    bookGuard === 'rate-cut'
  );
}

/**
 * B146: the RATE_CUT_ISU cells of cols 52, 50, 51, 11 and 33 (TR_WH_SALE.cs:13131, :13129-13130, :13095, :13111). Col 52
 * is the one the line brought (Approval import, reopen), else the KrNwt figure (`krNet`); cols 50 and 51 are Val() of
 * the cell, 0 when nothing filled it; BAG_WT and LBR_PRC are written only when sent (else the column default 0).
 */
export function cellColumns(
  l: { krFine?: number; krTouch?: number; krWestPct?: number; bagWt?: number; lbrPrc?: number },
  krNetWt: number,
): Row {
  const n = (value: unknown) => Number(value ?? 0) || 0;
  return {
    KR_FINE: l.krFine != null ? n(l.krFine) : krNetWt,
    KR_TOUCH: n(l.krTouch),
    KR_WEST_PRC: n(l.krWestPct),
    ...(l.bagWt != null ? { BAG_WT: n(l.bagWt) } : {}),
    ...(l.lbrPrc != null ? { LBR_PRC: n(l.lbrPrc) } : {}),
  };
}
