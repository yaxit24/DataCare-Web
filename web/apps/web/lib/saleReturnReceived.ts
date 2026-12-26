import {
  formatCell,
  saleReturnCellLeft,
  type SaleReturnGridCells,
  type SaleReturnGridColumn,
  type SaleReturnGridRules,
  type SaleReturnGridSeen,
} from '@datacare/core';
import { returnStonesForSave, returnStoneTotals } from './saleReturnStones';
import type { SaleStone } from './saleStones';

/**
 * A row of the Sales Return's "Receive Item" grid (NextDm TR_SALE_RTN MSG_PR). Its figures are the desktop's cells: each
 * edit runs CommPassTotal_Pr (core saleReturnGrid.ts) over the row as it stood when the cell was entered, so the screen
 * shows at once what the desktop shows after leaving the cell, and the save sends those cells (:14300-14475).
 */
export interface ReceivedLine {
  itCode: string;
  tagNo: string;
  /** Column 3 "Receive Item", saved as ITM_REMARK (:14319). */
  remark: string;
  tblCode: string;
  designNo: string;
  itmSize: string;
  huid: string;
  pcs: string;
  grossWt: string;
  otherWt: string;
  netWt: string;
  ghtPct: string;
  ghtWt: string;
  touch: string;
  westPct: string;
  fineWt: string;
  rate: string;
  metalAmount: string;
  labourPct: string;
  labourCode: string;
  labourRate: string;
  labourAmount: string;
  discountPct: string;
  discountAmount: string;
  otherAmount: string;
  mrp: string;
  tagLabourPct: string;
  tagLabourRate: string;
  tagLabourAmount: string;
  tagOtherAmount: string;
  tagCost: string;
  tagMrp: string;
  totalAmount: string;
  taxPct: string;
  netAmount: string;
  karigarName: string;
  /** Hidden cells the row carries. */
  rateType: string;
  itType: string;
  tagType: string;
  /** The item the TagNo cell belongs to. */
  tagItem?: string;
  prCode: string;
  designImageId: string;
  itemLot: string;
  hallmarkId2: string;
  hallmarkId3: string;
  hallmarkId4: string;
  hallmarkIdWt: string;
  hallmarkId2Wt: string;
  hallmarkId3Wt: string;
  hallmarkId4Wt: string;
  /** Hidden columns 44, 48, 57, 65 and 66. */
  seen: SaleReturnGridSeen;
  /** The row's stones (MSG_RTN_IDTL, saved to BAR_IDTL). */
  stones: SaleStone[];
  /** The stored or sold input the grid has no cell for. */
  saved?: Record<string, unknown>;
}

export type ReceivedKey = Exclude<keyof ReceivedLine, 'seen' | 'stones' | 'saved' | 'tagItem'>;

export interface ReceivedColumn {
  key: ReceivedKey;
  /** The desktop's caption, which COL_MAST 'SALES RETURNE' names to hide or rename the column. */
  caption: string;
  /** Decimals of a figure; a text column has none (:4540-4587). */
  places?: number;
  width: number;
}

/** MSG_PR_CLEAR (:3575-3697), in the desktop's order. Style has a width only in editions A and E. */
export const RECEIVED_COLUMNS: readonly ReceivedColumn[] = [
  { key: 'itCode', caption: 'RecCode', width: 72 },
  { key: 'tagNo', caption: 'TagNo', width: 90 },
  { key: 'remark', caption: 'Receive Item', width: 130 },
  { key: 'tblCode', caption: 'Counter', width: 56 },
  { key: 'designNo', caption: 'Design', width: 72 },
  { key: 'itmSize', caption: 'Size', width: 48 },
  { key: 'huid', caption: 'HmId', width: 60 },
  { key: 'pcs', caption: 'Pcs', places: 0, width: 40 },
  { key: 'grossWt', caption: 'GrWt', places: 3, width: 62 },
  { key: 'otherWt', caption: 'OthWt', places: 3, width: 54 },
  { key: 'netWt', caption: 'NetWt', places: 3, width: 62 },
  { key: 'ghtPct', caption: 'Ght%', places: 2, width: 50 },
  { key: 'ghtWt', caption: 'GhtWt', places: 3, width: 54 },
  { key: 'touch', caption: 'Touch', places: 2, width: 50 },
  { key: 'westPct', caption: 'West%', places: 2, width: 50 },
  { key: 'fineWt', caption: 'Fine', places: 3, width: 60 },
  { key: 'rate', caption: 'Rate', places: 2, width: 66 },
  { key: 'metalAmount', caption: 'ItAmt', places: 2, width: 74 },
  { key: 'labourPct', caption: 'Lbr%', places: 2, width: 46 },
  { key: 'labourCode', caption: 'Ltype', width: 40 },
  { key: 'labourRate', caption: 'LRate', places: 2, width: 58 },
  { key: 'labourAmount', caption: 'LAmt', places: 2, width: 66 },
  { key: 'discountPct', caption: 'LDisc%', places: 2, width: 50 },
  { key: 'discountAmount', caption: 'LDiscAmt', places: 2, width: 60 },
  { key: 'otherAmount', caption: 'OthAmt', places: 2, width: 62 },
  { key: 'mrp', caption: 'RtnMrp', places: 2, width: 66 },
  { key: 'tagLabourPct', caption: 'Tag%', places: 2, width: 48 },
  { key: 'tagLabourRate', caption: 'TagLRate', places: 2, width: 60 },
  { key: 'tagLabourAmount', caption: 'TagLAmt', places: 2, width: 62 },
  { key: 'tagOtherAmount', caption: 'TagOtAmt', places: 2, width: 62 },
  { key: 'tagCost', caption: 'TagCost', places: 2, width: 62 },
  { key: 'tagMrp', caption: 'TagMrp', places: 2, width: 62 },
  { key: 'totalAmount', caption: 'TotAmt', places: 2, width: 76 },
  { key: 'taxPct', caption: 'TaxPrc', places: 2, width: 48 },
  { key: 'netAmount', caption: 'NetAmt', places: 2, width: 76 },
  { key: 'karigarName', caption: 'KrCode', width: 54 },
];

/** Cells the desktop keeps in hidden columns, which the web's "All columns" shows as well. */
export const RECEIVED_HIDDEN: readonly ReceivedColumn[] = [
  { key: 'rateType', caption: 'RateType', width: 48 },
  { key: 'prCode', caption: 'PrCost', width: 48 },
  { key: 'itemLot', caption: 'ItmLot', width: 60 },
  { key: 'designImageId', caption: 'Image', width: 72 },
  { key: 'hallmarkId2', caption: 'HmId2', width: 60 },
  { key: 'hallmarkId3', caption: 'HmId3', width: 60 },
  { key: 'hallmarkId4', caption: 'HmId4', width: 60 },
  { key: 'hallmarkIdWt', caption: 'HmIdWt', places: 3, width: 58 },
  { key: 'hallmarkId2Wt', caption: 'HmId2Wt', places: 3, width: 58 },
  { key: 'hallmarkId3Wt', caption: 'HmId3Wt', places: 3, width: 58 },
  { key: 'hallmarkId4Wt', caption: 'HmId4Wt', places: 3, width: 58 },
];
/** TEXT_PR's MaxLength of the text cells (:4427-4511): 8 in Pcs and 10 in the other figures. */
const TEXT_LENGTH: Partial<Record<ReceivedKey, number>> = {
  itCode: 5,
  tagNo: 15,
  remark: 50,
  tblCode: 3,
  designNo: 20,
  itmSize: 20,
  huid: 10,
  labourCode: 1,
  prCode: 4,
  karigarName: 5,
};
export const receivedLength = (column: ReceivedColumn): number | undefined =>
  column.places === undefined ? TEXT_LENGTH[column.key] : column.key === 'pcs' ? 8 : 10;
const ALL_COLUMNS = [...RECEIVED_COLUMNS, ...RECEIVED_HIDDEN];
const PLACES = new Map(ALL_COLUMNS.map((column) => [column.key, column.places]));

/** The columns CommPassTotal_Pr reads or writes. */
const FIGURES: ReadonlySet<ReceivedKey> = new Set<ReceivedKey>([
  'pcs',
  'grossWt',
  'otherWt',
  'netWt',
  'ghtPct',
  'ghtWt',
  'touch',
  'westPct',
  'fineWt',
  'rate',
  'metalAmount',
  'labourPct',
  'labourRate',
  'labourAmount',
  'discountPct',
  'discountAmount',
  'otherAmount',
  'mrp',
  'tagLabourRate',
  'tagLabourAmount',
  'totalAmount',
  'taxPct',
  'netAmount',
]);

const LABOUR_CODES = ['G', 'N', 'K', 'P'];
export const returnLabourCode = (value: unknown): string => {
  const code = String(value ?? '')
    .trim()
    .toUpperCase();
  return LABOUR_CODES.includes(code) ? code : '';
};

const num = (value: unknown): number => {
  const n = Number(String(value ?? '').trim());
  return Number.isFinite(n) ? n : 0;
};
const text = (value: unknown): string => String(value ?? '').trim();

/** A figure as its cell shows it; 0 is a blank cell. */
export function receivedFigure(key: ReceivedKey, value: unknown): string {
  const n = num(value);
  return n === 0 ? '' : formatCell(n, PLACES.get(key) ?? 0).toFixed(PLACES.get(key) ?? 0);
}

const NO_SEEN: SaleReturnGridSeen = {
  grossWt: 0,
  rate: 0,
  labourRate: 0,
  labourPct: 0,
  taxPct: 0,
};

/** A new row (CommPassAdd_Pr, :3777-3797): one piece and the company's LType, G when it has none. */
export function blankReceivedLine(labourCode = ''): ReceivedLine {
  const line = { seen: { ...NO_SEEN }, stones: [] } as unknown as ReceivedLine;
  for (const { key } of ALL_COLUMNS) (line as unknown as Record<string, string>)[key] = '';
  return {
    ...line,
    pcs: '1',
    itType: '',
    tagType: '',
    labourCode: returnLabourCode(labourCode) || 'G',
  };
}

function gridCells(line: ReceivedLine): SaleReturnGridCells {
  const cells: Record<string, unknown> = {
    labourCode: line.labourCode,
    rateType: line.rateType,
    seen: line.seen,
  };
  for (const key of FIGURES) cells[key] = num(line[key]);
  return cells as unknown as SaleReturnGridCells;
}

/** `line` with `value` typed in `key` and the cell left. */
export function leaveReceivedCell(
  line: ReceivedLine,
  key: ReceivedKey,
  value: string,
  rules: SaleReturnGridRules,
): ReceivedLine {
  const next: ReceivedLine = { ...line, [key]: value };
  const places = PLACES.get(key);
  if (!FIGURES.has(key) && key !== 'labourCode')
    return places === undefined ? next : { ...next, [key]: receivedFigure(key, value) };
  if (key === 'labourCode') next.labourCode = returnLabourCode(value) || value.trim().toUpperCase();
  const cells = gridCells(next);
  if (places !== undefined)
    (cells as unknown as Record<string, number>)[key] = formatCell(num(value), places);
  const left = saleReturnCellLeft(cells, key as SaleReturnGridColumn, rules);
  const out: ReceivedLine = { ...next, seen: left.seen };
  for (const figure of FIGURES)
    (out as unknown as Record<string, string>)[figure] = receivedFigure(
      figure,
      (left as unknown as Record<string, number>)[figure],
    );
  return out;
}

/** The stone grid's totals in the row (CommPassTotal_Rtn_Idtl, :3482-3489), then the row worked out again. */
export function applyReceivedStones(
  line: ReceivedLine,
  stones: SaleStone[],
  rules: SaleReturnGridRules,
): ReceivedLine {
  const totals = returnStoneTotals(stones, line.grossWt);
  let next: ReceivedLine = { ...line, stones };
  if (totals.otherWt !== undefined)
    next = leaveReceivedCell(next, 'otherWt', String(totals.otherWt), rules);
  if (totals.otherAmount !== undefined)
    next = leaveReceivedCell(next, 'otherAmount', String(totals.otherAmount), rules);
  return next;
}

const seenOf = (line: ReceivedLine, over: Partial<SaleReturnGridSeen>): SaleReturnGridSeen => ({
  grossWt: num(line.grossWt),
  rate: num(line.rate),
  labourRate: num(line.labourRate),
  labourPct: num(line.labourPct),
  taxPct: num(line.taxPct),
  ...over,
});

/** The cells of a stored or sold line by name, figures formatted. */
function cellsOf(source: Record<string, unknown>): Partial<ReceivedLine> {
  const cells: Record<string, string> = {};
  for (const { key, places } of ALL_COLUMNS)
    cells[key] = places === undefined ? text(source[key]) : receivedFigure(key, source[key]);
  return cells as unknown as Partial<ReceivedLine>;
}

/**
 * B222: a sold line as tIsuNo_KeyDown copies it into the grid (:16424-16518): the item name in column 3, the karigar
 * touch, wastage and fine, the sold labour (also the tag labour, columns 30 to 32), MRP (also TagMrp) and totals. The
 * figures are not worked out again: TotAmt is the sold TOT_AMT, or NET_AMT with the Tax% cell blank on a line with its
 * own tax (:16487-16499). The hallmark numbers are the line's own; the desktop copies the bill's first line's to every
 * row (:16508-16517), which would put one piece's HUID on another (docs/handbook/web/desktop-adaptations.md).
 */
export function importedLine(l: Record<string, any>): ReceivedLine {
  const itType = text(l.itType);
  const taxed = num(l.lineTaxPct) > 0;
  // WEB-CHANGE (SRT-097): KR_FINE when there is one, as the desktop's import (:16470). When it is 0, the sale's ITM_FINE,
  // which the sale took out of stock (Ac_Stock.cs:108), with its touch and wastage, as the desktop's F1 pick of one sold
  // line (:3929). What the desktop saves in that case awaits a live measurement (issue #480, Win(2) question 41).
  const own = num(l.karigarFine) === 0 && num(l.fine) !== 0;
  const line: ReceivedLine = {
    ...blankReceivedLine(),
    ...cellsOf(l),
    itCode: text(l.IT_CODE),
    tagItem: text(l.IT_CODE),
    // An imported line keeps the sold line's tag, 'N' for loose stock (:3917, :10436): a blank cell would make it a new
    // tag (B214).
    tagNo: text(l.TAG_NO) || 'N',
    remark: text(l.itemName),
    pcs: String(l.pcs || 1),
    touch: receivedFigure('touch', own ? l.touch : l.karigarTouch),
    westPct: receivedFigure('westPct', own ? l.westPct : l.karigarWestPct),
    fineWt: receivedFigure('fineWt', own ? l.fine : l.karigarFine),
    labourCode: returnLabourCode(l.labourCode),
    tagLabourPct: '',
    tagLabourRate: receivedFigure('tagLabourRate', l.labourRate),
    tagLabourAmount: receivedFigure('tagLabourAmount', l.labourAmount),
    tagOtherAmount: receivedFigure('tagOtherAmount', l.otherAmount),
    tagMrp: receivedFigure('tagMrp', l.mrp),
    totalAmount: receivedFigure('totalAmount', taxed ? l.net : l.totalAmount || l.net),
    taxPct: '',
    netAmount: receivedFigure('netAmount', l.net),
    itType,
    // Its item type is also its tag type (column 54, :16626).
    tagType: itType,
    stones: l.stones ?? [],
    saved: {
      oldSrNo: num(l.OLD_SRNO) || num(l.SR_NO) || undefined,
      style: text(l.style) || undefined,
    },
  };
  // Column 65 is not filled by either import, so Lbr% prices the labour again on the first cell left.
  return { ...line, seen: seenOf(line, { labourPct: 0 }) };
}

/**
 * B261: the F1 pick of one line of the bill (:3872-4014). It copies the sold line as the Import does, except that touch,
 * wastage and fine are the sale's own (columns 16 to 18, :3920-3926), and works the row out.
 */
export function pickedBillLine(l: Record<string, any>, rules: SaleReturnGridRules): ReceivedLine {
  const line: ReceivedLine = {
    ...importedLine(l),
    touch: receivedFigure('touch', l.touch),
    westPct: receivedFigure('westPct', l.westPct),
    fineWt: receivedFigure('fineWt', l.fine),
  };
  return leaveReceivedCell(line, 'netAmount', line.netAmount, rules);
}

/** A reopened row (DISPLAY_DATA, :10275-10428): the stored cells and their copies, nothing worked out again. */
export function savedReceivedLine(saved: Record<string, unknown>): ReceivedLine {
  const line: ReceivedLine = {
    ...blankReceivedLine(),
    ...cellsOf(saved),
    labourCode: returnLabourCode(saved.storedLabourCode),
    labourRate: receivedFigure('labourRate', saved.storedLabourRate),
    itType: text(saved.itType),
    tagType: text(saved.tagType),
    tagItem: text(saved.itCode),
    totalAmount: receivedFigure('totalAmount', saved.totalAmount || saved.netAmount),
    stones: (saved.stones as SaleStone[] | undefined) ?? [],
    saved,
  };
  return { ...line, seen: seenOf(line, {}) };
}

/**
 * An item chosen in the RecCode cell (:4137-4179): its name, type, tag type, rate type and product. A tag of another
 * product or tag type is cleared, so the save numbers a new one (NewTagNo). The help also answers when the cursor leaves
 * the cell of a row whose item did not change; that keeps its tag.
 */
export function itemChosen(line: ReceivedLine, item: Record<string, unknown>): ReceivedLine {
  const next: ReceivedLine = {
    ...line,
    itCode: text(item.code),
    remark: text(item.name),
    itType: text(item.IT_TYPE),
    rateType: text(item.RATE_TYPE),
  };
  if (!('PR_CODE' in item) || !('TAG_TYPE' in item)) return next;
  const prCode = text(item.PR_CODE);
  const tagType = text(item.TAG_TYPE);
  if (line.tagNo && line.tagItem === next.itCode) return next;
  const otherTag = prCode !== line.prCode || tagType !== line.tagType;
  return { ...next, prCode, tagType, tagItem: next.itCode, tagNo: otherTag ? '' : line.tagNo };
}

/**
 * A design picked from the item's Design Book (TR_SALE_RTN.cs:4057-4083): its number, size and karigar, and on a new
 * voucher each of touch, wastage and labour that is not 0.
 */
export function designChosen(
  line: ReceivedLine,
  design: Record<string, unknown>,
  fresh: boolean,
  rules: SaleReturnGridRules,
): ReceivedLine {
  const picked: ReceivedLine = {
    ...line,
    designNo: text(design.code),
    itmSize: text(design.size),
    karigarName: text(design.krName),
  };
  if (!fresh) return picked;
  const figures: readonly [ReceivedKey, unknown][] = [
    ['touch', design.touch],
    ['westPct', design.west],
    ['labourPct', design.labourPct],
    ['labourRate', design.labourRate],
  ];
  return figures.reduce(
    (now, [key, value]) =>
      num(value) === 0 ? now : leaveReceivedCell(now, key, num(value).toFixed(2), rules),
    picked,
  );
}

/** Input the writer reads from the cells below, so a stored copy of it must not ride along. */
const OWN_INPUT = new Set<string>([
  ...ALL_COLUMNS.map(({ key }) => key),
  'labourType',
  'labourFixed',
  'lineTotal',
  'lineNet',
  'storedLabourCode',
  'storedLabourRate',
  'itType',
  'tagType',
  'stones',
  'employeeCode',
]);

/** The request line: every cell the desktop saves, a blank one left out (0 or '' in the row). */
export function receivedLinePayload(line: ReceivedLine): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(line.saved ?? {}))
    if (!OWN_INPUT.has(key) && value !== undefined) out[key] = value;
  for (const { key, places } of ALL_COLUMNS) {
    const cell = line[key].trim();
    if (cell === '' || key === 'labourAmount' || key === 'labourCode') continue;
    out[key] = places === undefined ? cell : num(cell);
  }
  delete out.totalAmount;
  delete out.netAmount;
  return {
    ...out,
    itCode: line.itCode.trim(),
    pcs: num(line.pcs),
    grossWt: num(line.grossWt),
    netWt: num(line.netWt),
    touch: num(line.touch),
    fineWt: num(line.fineWt),
    rate: num(line.rate),
    metalAmount: num(line.metalAmount),
    labourType: line.labourCode || 'G',
    labourRate: num(line.labourRate),
    labourFixed: num(line.labourAmount),
    discountAmount: num(line.discountAmount),
    tagMrp: num(line.tagMrp),
    lineTotal: num(line.totalAmount),
    lineNet: num(line.netAmount),
    itType: line.itType || undefined,
    tagType: line.tagType || undefined,
    stones: returnStonesForSave(line.stones),
  };
}
