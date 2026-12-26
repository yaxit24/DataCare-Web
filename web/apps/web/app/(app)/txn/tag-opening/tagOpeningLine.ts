import {
  stoneRowFromApi,
  subDetailInputs,
  type SubDetailRow,
} from '../../../../components/SubDetailGrid';
import { savedFigure } from '../../../../lib/savedFigure';
import { withStoneHistory } from './tagOpeningGrid';
import type { TagColumnView } from './tagOpeningColumns';

/**
 * A row of the Tag Opening / Only Tag Entry grid: its fields, a new row, a saved row read back, and the row as the save
 * sends it (TR_TAG_OPBL).
 */

const n = (value: string): number => Number(value || 0);

/** One grid row: every BAR_DETL field the form keeps, as typed text. */
export interface Line {
  tagNo: string;
  vchSrno?: number;
  itCode: string;
  tblCode: string;
  designNo: string;
  itmSize: string;
  pcs: string;
  grossWt: string;
  lessWt: string;
  netWt: string;
  touch: string;
  lbrPct: string;
  lbrRate: string;
  othAmt: string;
  rate: string;
  mrp: string;
  // Desktop tag-grid columns (TR_TAG_OPBL mSG): item attributes, retail pricing, hallmark,
  // karigar costing, jadtar weights and the order/manufacturing links.
  designImageId: string;
  empIsu: string;
  fineWt: string;
  ghtWt: string;
  hallmarkId2: string;
  hallmarkId2Wt: string;
  hallmarkId3: string;
  hallmarkId3Wt: string;
  hallmarkId4: string;
  hallmarkId4Wt: string;
  hallmarkIdWt: string;
  itmColor: string;
  itmMargin: string;
  itmStyle: string;
  jdtGhtWt: string;
  jdtJdtWt: string;
  jdtKunNet: string;
  jdtKunTouch: string;
  jdtKunWt: string;
  jdtWaxWt: string;
  // The karigar weight block, desktop columns 17-23 (N204).
  karigarOthWt: string;
  karigarNetWt: string;
  karigarGhtPct: string;
  karigarGhtWt: string;
  karigarTouch: string;
  karigarWestPct: string;
  karigarFine: string;
  karigarCost: string;
  karigarGwtTouch: string;
  karigarLbrAmt: string;
  karigarLbrRate: string;
  karigarName: string;
  karigarOthAmt: string;
  karigarOthFine: string;
  karigarOthRate: string;
  karigarTotFine: string;
  karigarWaxWt: string;
  lbrAmt: string;
  lbrCode: string;
  /** The labour code the row's labour cells were last filled from (not saved): see labourCodeCells. */
  lbrCodeApplied: string;
  lbrType: string;
  mainMarginPct: string;
  mainMrp: string;
  mfgDbcd: string;
  mfgNo: string;
  mfgSrno: string;
  mfgYrcd: string;
  ordAc: string;
  ordDbcd: string;
  ordLcCode: string;
  ordNo: string;
  ordSrno: string;
  ordYrcd: string;
  sfNo: string;
  slType: string;
  tagCost: string;
  westPct: string;
  /** G103: the tag's stone/component rows (MSG_IDTL, TR_TAG_OPBL.cs:3303-3308). */
  stones?: SubDetailRow[];
  /** HuId, BagWt, Ght%, ItAmt and Remark (mSG 11, 12, 25, 44, 52). */
  hallmarkId: string;
  bagWt: string;
  ghtPct: string;
  itmAmt: string;
  remark: string;
  /** The Image cell (mSG 51): Y and Enter opens the camera; not saved. */
  image: string;
  /** The item's PR_CODE, TAG_TYPE and RATE_TYPE (mSG 66, 65, 63), which its number and ItAmt follow. */
  prCode: string;
  tagType: string;
  rateType: string;
  /** The item the tag was saved with; blank in a new row. */
  savedItCode: string;
  /** The margins the Mrp and MainMrp were last worked out with (mSG 96, 98); not saved. */
  marginApplied: string;
  mainMarginApplied: string;
  /** The number is the one the screen made when the item was entered (TOP-026), not a typed one. */
  tagNoProposed?: boolean;
}
/**
 * The fields of the "more fields" panel and the Full grid: [field, name, desktop column]. A field with a desktop column is
 * in the main row instead when the company shows that column, and nowhere when the company hides it, as on the desktop
 * (COL_MAST TAG_DETL, NextDm TR_TAG_OPBL.cs:5293-5306); a company without a row for it finds it here.
 */
export const extendedLineFields: ReadonlyArray<readonly [keyof Line, string, string?]> = [
  ['bagWt', 'BagWt', 'BagWt'],
  ['ghtPct', 'Ght%', 'Ght%'],
  ['rate', 'ItRate', 'ItRate'],
  ['itmAmt', 'ItAmt', 'ItAmt'],
  ['remark', 'Remark', 'Remark'],
  // TR_TAG_OPBL columns 17-23 follow NetWt on the desktop grid, with these headers (TR_TAG_OPBL.cs:5146-5172).
  ['karigarOthWt', 'KrOthWt', 'KrOthWt'],
  ['karigarNetWt', 'KrNwt', 'KrNwt'],
  ['karigarGhtPct', 'KrGht%', 'KrGht%'],
  ['karigarGhtWt', 'KrGht', 'KrGht'],
  ['karigarTouch', 'KrTouch', 'KrTouch'],
  ['karigarWestPct', 'KrWst%', 'KrWst%'],
  ['karigarFine', 'KrFine', 'KrFine'],
  ['designImageId', 'Design Image Id'],
  ['empIsu', 'Emp Isu'],
  ['fineWt', 'Fine Wt'],
  ['ghtWt', 'Ght Wt', 'GhtWt'],
  ['hallmarkId2', 'Hallmark Id2'],
  ['hallmarkId2Wt', 'Hallmark Id2 Wt'],
  ['hallmarkId3', 'Hallmark Id3'],
  ['hallmarkId3Wt', 'Hallmark Id3 Wt'],
  ['hallmarkId4', 'Hallmark Id4'],
  ['hallmarkId4Wt', 'Hallmark Id4 Wt'],
  ['hallmarkIdWt', 'Hallmark Id Wt'],
  ['itmColor', 'Itm Color', 'Color'],
  ['itmMargin', 'Itm Margin', 'Margin'],
  ['itmStyle', 'Itm Style', 'Style'],
  ['jdtGhtWt', 'Jdt Ght Wt'],
  ['jdtJdtWt', 'Jdt Jdt Wt'],
  ['jdtKunNet', 'Jdt Kun Net'],
  ['jdtKunTouch', 'Jdt Kun Touch'],
  ['jdtKunWt', 'Jdt Kun Wt'],
  ['jdtWaxWt', 'Jdt Wax Wt'],
  ['karigarCost', 'Karigar Cost', 'PrCost'],
  ['karigarGwtTouch', 'Karigar Gwt Touch'],
  ['karigarLbrAmt', 'Karigar Lbr Amt', 'KrLAmt'],
  ['karigarLbrRate', 'Karigar Lbr Rate', 'KrLRate'],
  ['karigarName', 'Karigar Name', 'KrCod'],
  ['karigarOthAmt', 'Karigar Oth Amt', 'KrOthAmt'],
  ['karigarOthFine', 'Karigar Oth Fine'],
  ['karigarOthRate', 'Karigar Oth Rate'],
  ['karigarTotFine', 'Karigar Tot Fine'],
  ['karigarWaxWt', 'Karigar Wax Wt'],
  ['mainMarginPct', 'Main Margin Pct', 'MMargin'],
  ['mainMrp', 'Main Mrp', 'MainMrp'],
  ['mfgDbcd', 'Mfg Dbcd'],
  ['mfgNo', 'Mfg No'],
  ['mfgSrno', 'Mfg Srno'],
  ['mfgYrcd', 'Mfg Yrcd'],
  ['ordAc', 'Ord Ac'],
  ['ordDbcd', 'Ord Dbcd'],
  ['ordLcCode', 'Ord Lc Code'],
  ['ordNo', 'Ord No', 'OrdNo'],
  ['ordSrno', 'Ord Srno'],
  ['ordYrcd', 'Ord Yrcd'],
  ['sfNo', 'Sf No'],
  ['slType', 'Sl Type'],
  ['tagCost', 'Tag Cost', 'TagCost'],
  ['westPct', 'West Pct', 'West%'],
];
/**
 * A new row (CommPassAdd, NextDm TR_TAG_OPBL.cs:5452-5530): one piece, the company's labour type, the lot's touch and
 * wastage as the karigar's once the lot has one, and no counter (TOP-019). Then the cells the column setup marks
 * (COL_RPT 'Y') come down from the row above (TOP-020).
 */
export function newRow(
  lbrType: string,
  above: Line | undefined,
  columns: readonly TagColumnView[],
  lot: { touch: string; westPct: string },
): Line {
  const line = blank(lbrType);
  if (Number(lot.touch) !== 0) {
    line.karigarTouch = Number(lot.touch).toFixed(2);
    line.karigarWestPct = Number(lot.westPct || 0).toFixed(2);
  }
  if (!above) return line;
  // `repeat` is on the shown and the hidden columns alike; a hidden cell is emptied as the cursor passes it (:5567-5590).
  for (const { key, repeat } of columns)
    if (repeat && key !== 'fine' && key !== 'tagNo') line[key] = above[key];
  line.lbrCodeApplied = line.lbrCode;
  // A repeated item is the item with its number parts; a repeated margin is worked out for the new row's own cost.
  if (line.itCode)
    Object.assign(line, {
      prCode: above.prCode,
      tagType: above.tagType,
      rateType: above.rateType,
    });
  return line;
}

/** A new row: L Type is the company's labour type (CommPassAdd, TR_TAG_OPBL.cs:5555); a row made before the setup is read
 *  has none yet and takes it once it arrives. */
export const blank = (lbrType = ''): Line => ({
  tagNo: '',
  itCode: '',
  // CommPassAdd fills no counter (TOP-019).
  tblCode: '',
  designNo: '',
  itmSize: '',
  pcs: '1',
  grossWt: '',
  lessWt: '',
  netWt: '',
  touch: '',
  lbrPct: '',
  lbrRate: '',
  othAmt: '',
  rate: '',
  mrp: '',
  designImageId: '',
  empIsu: '',
  fineWt: '',
  ghtWt: '',
  hallmarkId2: '',
  hallmarkId2Wt: '',
  hallmarkId3: '',
  hallmarkId3Wt: '',
  hallmarkId4: '',
  hallmarkId4Wt: '',
  hallmarkIdWt: '',
  itmColor: '',
  itmMargin: '',
  itmStyle: '',
  jdtGhtWt: '',
  jdtJdtWt: '',
  jdtKunNet: '',
  jdtKunTouch: '',
  jdtKunWt: '',
  jdtWaxWt: '',
  karigarOthWt: '',
  karigarNetWt: '',
  karigarGhtPct: '',
  karigarGhtWt: '',
  karigarTouch: '',
  karigarWestPct: '',
  karigarFine: '',
  karigarCost: '',
  karigarGwtTouch: '',
  karigarLbrAmt: '',
  karigarLbrRate: '',
  karigarName: '',
  karigarOthAmt: '',
  karigarOthFine: '',
  karigarOthRate: '',
  karigarTotFine: '',
  karigarWaxWt: '',
  lbrAmt: '',
  lbrCode: '',
  lbrCodeApplied: '',
  lbrType,
  mainMarginPct: '',
  mainMrp: '',
  mfgDbcd: '',
  mfgNo: '',
  mfgSrno: '',
  mfgYrcd: '',
  ordAc: '',
  ordDbcd: '',
  ordLcCode: '',
  ordNo: '',
  ordSrno: '',
  ordYrcd: '',
  sfNo: '',
  slType: '',
  tagCost: '',
  westPct: '',
  hallmarkId: '',
  bagWt: '',
  ghtPct: '',
  itmAmt: '',
  remark: '',
  image: 'N', // :5479
  prCode: '',
  tagType: '',
  rateType: '',
  savedItCode: '',
  marginApplied: '',
  mainMarginApplied: '',
});
/** The decimals DISPLAY_DATA gives the cells of a reopened row (NextDm TR_TAG_OPBL.cs:10292-10379); Pcs shows as stored. */
const SAVED_DECIMALS: Partial<Record<keyof Line, 2 | 3>> = {
  bagWt: 3,
  grossWt: 3,
  lessWt: 3,
  netWt: 3,
  karigarOthWt: 3,
  karigarNetWt: 3,
  karigarGhtPct: 2,
  karigarGhtWt: 3,
  karigarTouch: 2,
  karigarWestPct: 2,
  karigarFine: 3,
  ghtPct: 2,
  ghtWt: 3,
  touch: 2,
  westPct: 2,
  fineWt: 3,
  lbrPct: 2,
  lbrRate: 2,
  lbrAmt: 2,
  othAmt: 2,
  karigarLbrRate: 2,
  karigarLbrAmt: 2,
  karigarOthAmt: 2,
  karigarCost: 2,
  karigarOthRate: 2,
  karigarOthFine: 3,
  karigarTotFine: 3,
  karigarGwtTouch: 2,
  rate: 2,
  itmAmt: 2,
  tagCost: 2,
  mainMarginPct: 2,
  mainMrp: 2,
  itmMargin: 2,
  mrp: 2,
  hallmarkIdWt: 3,
  hallmarkId2Wt: 3,
  hallmarkId3Wt: 3,
  hallmarkId4Wt: 3,
  jdtJdtWt: 3,
  jdtGhtWt: 3,
  jdtKunWt: 3,
  jdtKunTouch: 2,
  jdtKunNet: 3,
  jdtWaxWt: 3,
  karigarWaxWt: 3,
};

/** A saved row as the grid shows it: text as stored, numbers with the desktop's decimals, zero as blank. */
export function fromSaved(saved: Record<string, unknown>): Line {
  const line = blank();
  for (const key of Object.keys(line) as Array<keyof Line>) {
    if (key === 'vchSrno' || key === 'stones' || key === 'tagNoProposed') continue;
    const value = saved[key];
    if (value === undefined || value === null) continue;
    const decimals = SAVED_DECIMALS[key];
    (line as unknown as Record<string, string>)[key] =
      typeof value !== 'number'
        ? String(value)
        : decimals !== undefined
          ? savedFigure(value, decimals)
          : value === 0
            ? ''
            : String(value);
  }
  line.vchSrno = Number(saved.vchSrno ?? 0) || undefined;
  line.lbrCodeApplied = line.lbrCode;
  line.stones = Array.isArray(saved.stones)
    ? (saved.stones as Array<Record<string, unknown>>).map((row) =>
        withStoneHistory(stoneRowFromApi(row)),
      )
    : [];
  // The margins the saved prices stand on (:10342, :10345).
  line.savedItCode = line.itCode;
  line.marginApplied = line.itmMargin;
  line.mainMarginApplied = line.mainMarginPct;
  return line;
}

/** The row as POST and PUT /stock/tag-opening take it. */
export const lineInput = (line: Line) => ({
  tagNo: line.tagNo || undefined,
  tagNoProposed: line.tagNoProposed || undefined,
  // Sent blank too: these five keep what is saved when a request leaves them out.
  hallmarkId: line.hallmarkId.trim(),
  bagWt: n(line.bagWt),
  ghtPct: n(line.ghtPct),
  itmAmt: n(line.itmAmt),
  remark: line.remark.trim(),
  vchSrno: line.vchSrno,
  itCode: line.itCode,
  tblCode: line.tblCode || undefined,
  designNo: line.designNo || undefined,
  itmSize: line.itmSize || undefined,
  designImageId: line.designImageId || undefined,
  empIsu: line.empIsu || undefined,
  fineWt: Number(line.fineWt || 0) || undefined,
  ghtWt: Number(line.ghtWt || 0) || undefined,
  // P0-06/WP-08: HUIDs are ALPHANUMERIC and the contract types them as strings
  // (stockVoucherLifecycle.ts:61-63; the writer stores text(...).slice(0, 10) at :647).
  // This page sent Number(...), so any id containing a letter became NaN and was then
  // dropped by `|| undefined` — the id was silently lost on every save. The *_WT fields
  // beside these ARE numeric, so their coercion is correct and is left alone.
  hallmarkId2: line.hallmarkId2?.trim() || undefined,
  hallmarkId2Wt: Number(line.hallmarkId2Wt || 0) || undefined,
  hallmarkId3: line.hallmarkId3?.trim() || undefined,
  hallmarkId3Wt: Number(line.hallmarkId3Wt || 0) || undefined,
  hallmarkId4: line.hallmarkId4?.trim() || undefined,
  hallmarkId4Wt: Number(line.hallmarkId4Wt || 0) || undefined,
  hallmarkIdWt: Number(line.hallmarkIdWt || 0) || undefined,
  itmColor: line.itmColor || undefined,
  itmMargin: Number(line.itmMargin || 0) || undefined,
  itmStyle: line.itmStyle || undefined,
  jdtGhtWt: Number(line.jdtGhtWt || 0) || undefined,
  jdtJdtWt: Number(line.jdtJdtWt || 0) || undefined,
  jdtKunNet: Number(line.jdtKunNet || 0) || undefined,
  jdtKunTouch: Number(line.jdtKunTouch || 0) || undefined,
  jdtKunWt: Number(line.jdtKunWt || 0) || undefined,
  jdtWaxWt: Number(line.jdtWaxWt || 0) || undefined,
  karigarOthWt: Number(line.karigarOthWt || 0) || undefined,
  karigarNetWt: Number(line.karigarNetWt || 0) || undefined,
  karigarGhtPct: Number(line.karigarGhtPct || 0) || undefined,
  karigarGhtWt: Number(line.karigarGhtWt || 0) || undefined,
  karigarTouch: Number(line.karigarTouch || 0) || undefined,
  karigarWestPct: Number(line.karigarWestPct || 0) || undefined,
  karigarFine: Number(line.karigarFine || 0) || undefined,
  karigarCost: Number(line.karigarCost || 0) || undefined,
  karigarGwtTouch: Number(line.karigarGwtTouch || 0) || undefined,
  karigarLbrAmt: Number(line.karigarLbrAmt || 0) || undefined,
  karigarLbrRate: Number(line.karigarLbrRate || 0) || undefined,
  karigarName: line.karigarName || undefined,
  karigarOthAmt: Number(line.karigarOthAmt || 0) || undefined,
  karigarOthFine: Number(line.karigarOthFine || 0) || undefined,
  karigarOthRate: Number(line.karigarOthRate || 0) || undefined,
  karigarTotFine: Number(line.karigarTotFine || 0) || undefined,
  karigarWaxWt: Number(line.karigarWaxWt || 0) || undefined,
  lbrAmt: Number(line.lbrAmt || 0) || undefined,
  lbrCode: line.lbrCode || undefined,
  lbrType: line.lbrType || undefined,
  mainMarginPct: Number(line.mainMarginPct || 0) || undefined,
  mainMrp: Number(line.mainMrp || 0) || undefined,
  mfgDbcd: line.mfgDbcd || undefined,
  mfgNo: line.mfgNo || undefined,
  mfgSrno: Number(line.mfgSrno || 0) || undefined,
  mfgYrcd: line.mfgYrcd || undefined,
  ordAc: line.ordAc || undefined,
  ordDbcd: line.ordDbcd || undefined,
  ordLcCode: line.ordLcCode || undefined,
  ordNo: line.ordNo || undefined,
  ordSrno: Number(line.ordSrno || 0) || undefined,
  ordYrcd: line.ordYrcd || undefined,
  sfNo: line.sfNo || undefined,
  // Only a new row takes the lot's touch (mSG 69 = 'A', NextDm :10794).
  sourceType: line.vchSrno ? 'E' : 'A',
  slType: line.slType || undefined,
  tagCost: Number(line.tagCost || 0) || undefined,
  westPct: Number(line.westPct || 0) || undefined,
  stones: subDetailInputs(line.stones ?? []),

  pcs: n(line.pcs),
  grossWt: n(line.grossWt),
  lessWt: n(line.lessWt),
  netWt: n(line.netWt),
  touch: n(line.touch),
  lbrPct: n(line.lbrPct),
  lbrRate: n(line.lbrRate),
  othAmt: n(line.othAmt),
  rate: n(line.rate),
  mrp: n(line.mrp),
});
