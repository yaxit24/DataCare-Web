import { round } from '@datacare/core';
import type { CopiedLineFields } from './wholesaleDetailRows.js';

type Row = Record<string, unknown>;

/** The extra hallmark ids a tag carries beside HM_ID (TR_WH_SALE.cs:10719-10725, saved at :13119-13125). */
const HUIDS = [2, 3, 4] as const;

/**
 * B146: what DISPLAY_DATA puts back into the TR_WH_SALE grid for cols 11, 33 and 50-52 (TR_WH_SALE.cs:12467 BagWt
 * "0.000", :12515-12517 KrTouch / KrWst% "0.00", KrFine "0.000", :12520 Lbr% "0.00"), which an unchanged save writes back
 * (:13095, :13111, :13129-13131); and Rate Cut's col 62 (:12448), which the Wh Sales read returns with its detail rows
 * (`storedLineDetails`). FixWst% (:12470), Style, Color, HM_ID2-4 and the picture id come back the same way, so an unchanged
 * save keeps them.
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
    fixWestPct: v('FIX_WEST_PRC', 2),
    itemStyle: String(l.ITM_STYLE ?? '').trim(),
    itemColor: String(l.ITM_COLOR ?? '').trim(),
    designImgId: String(l.DESIGN_IMG_ID ?? '').trim(),
    ...Object.fromEntries(
      HUIDS.flatMap((i) => [
        [`hallmarkId${i}`, String(l[`HM_ID${i}`] ?? '').trim()],
        [`hallmarkId${i}Wt`, v(`HM_ID${i}_WT`, 3)],
      ]),
    ),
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

type CarriedLine = CopiedLineFields & Record<string, unknown>;

/**
 * The RATE_CUT_ISU cells no grid arithmetic sets. B146: cols 52, 50, 51, 11 and 33 (TR_WH_SALE.cs:13131, :13129-13130,
 * :13095, :13111). Col 52 is the one the line brought (Approval import, reopen), else the KrNwt figure (`krNet`); cols 50
 * and 51 are Val() of the cell, 0 when nothing filled it; BAG_WT and LBR_PRC are written only when sent (else the column
 * default 0). Style, Color and FixWst% (:13067-13068, :13081), HM_ID2-4 with their weights (:13119-13125) and
 * DESIGN_IMG_ID (:13126), 'N' without a picture.
 */
export function cellColumns(line: CopiedLineFields, krNetWt: number): Row {
  const l = line as CarriedLine;
  const n = (value: unknown) => Number(value ?? 0) || 0;
  const text = (value: unknown, width: number) =>
    String(value ?? '')
      .trim()
      .slice(0, width);
  const out: Row = {
    KR_FINE: l.krFine != null ? n(l.krFine) : krNetWt,
    KR_TOUCH: n(l.krTouch),
    KR_WEST_PRC: n(l.krWestPct),
    DESIGN_IMG_ID: text(l.designImgId, 50) || 'N',
  };
  if (l.bagWt != null) out.BAG_WT = n(l.bagWt);
  if (l.lbrPrc != null) out.LBR_PRC = n(l.lbrPrc);
  if (l.fixWestPct != null) out.FIX_WEST_PRC = n(l.fixWestPct);
  if (l.itemStyle) out.ITM_STYLE = text(l.itemStyle, 20);
  if (l.itemColor) out.ITM_COLOR = text(l.itemColor, 15);
  for (const i of HUIDS) {
    if (l[`hallmarkId${i}`]) out[`HM_ID${i}`] = text(l[`hallmarkId${i}`], 10);
    if (n(l[`hallmarkId${i}Wt`])) out[`HM_ID${i}_WT`] = n(l[`hallmarkId${i}Wt`]);
  }
  return out;
}

/**
 * The cells a picked tag fills beside `withDesktopDefaults` (TR_WH_SALE.cs:10624-10726): Style, Color, BagWt and Lbr%,
 * the other hallmark ids with their weights and the picture; OthWt (col 16) is GrWt less NetWt, not the tag's own other
 * weight (:10635-10641). A hidden Style, Color, BagWt or Lbr% is blanked by the walk after this
 * (wholesaleHiddenCells.ts). What the caller sent stands.
 */
export function withTagCells<T extends CopiedLineFields>(
  sent: T,
  filled: T,
  tag: Record<string, unknown> | undefined,
): T {
  if (!tag) return filled;
  const out = { ...filled } as Record<string, unknown>;
  const fill = (field: string, column: string, numeric = false) => {
    if (out[field] != null) return;
    const value = numeric ? Number(tag[column] ?? 0) || 0 : String(tag[column] ?? '').trim();
    if (value) out[field] = value;
  };
  fill('itemStyle', 'ITM_STYLE');
  fill('itemColor', 'ITM_COLOR');
  fill('bagWt', 'BAG_WT', true);
  fill('lbrPrc', 'LBR_PRC', true);
  fill('designImgId', 'DESIGN_IMG_ID');
  for (const i of HUIDS) {
    fill(`hallmarkId${i}`, `HM_ID${i}`);
    fill(`hallmarkId${i}Wt`, `HM_ID${i}_WT`, true);
  }
  const { grossWt, netWt, othWt } = sent as Record<string, unknown>;
  if (grossWt == null && netWt == null && othWt == null && tag.ITM_NWT != null)
    out.othWt = round(Number(tag.ITM_GWT ?? 0) - Number(tag.ITM_NWT), 3);
  return out as T;
}

/**
 * The rows TR_WH_SALE saves. An issue row needs a weight, a net amount or an other amount, or an item with an Mrp (:13039);
 * a receive row an item with a net weight or a net amount (:13240). A row that has none of the figures that make one of
 * them (an item code or pieces alone) is left out without a word. A receive row with figures and no item is kept here, so
 * the save refuses it (desktop-adaptations.md).
 */
export function savedRows<T>(lines: T[], bookGuard: string | undefined): T[] {
  if (!whSaleForm(bookGuard)) return lines;
  const n = (value: unknown) => Number(value ?? 0) || 0;
  return lines.filter((line) => {
    const l = line as Record<string, unknown>;
    const tag = String(l.tagNo ?? '')
      .trim()
      .toUpperCase();
    if (tag && tag !== 'N') return true;
    const figures = [l.grossWt, l.netWt, l.fine, l.othAmt, l.lbrAmt, l.itemAmount, l.mrp];
    if (figures.some((value) => n(value) !== 0) || (l.details as unknown[] | undefined)?.length)
      return true;
    return n(l.pcs) !== 0 && [l.rate, l.convRate, l.lbrRate].some((value) => n(value) !== 0);
  });
}
