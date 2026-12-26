'use client';

import { round } from '@datacare/core';
import { LookupPicker, type LookupRow } from './LookupPicker';
import { ApprovalHelpDialog, type ApprovalHelpColumn } from './ApprovalHelpDialog';
import { focusNext } from './focus';
import { APPROVAL_TAG_PATH } from '../lib/lookupHelp';
import { useGridKeyboard } from './GridKeyboard';
import {
  APPROVAL_COLUMNS,
  APPROVAL_EXTRA_FIELDS,
  approvalColumns,
  approvalColumnTotal,
  approvalRowFilled,
  type ApprovalColumn,
} from '../lib/approvalGridColumns';
import {
  APPROVAL_STONE_COLUMNS,
  applyApprovalStones,
  approvalKarigarLess,
  approvalStoneInput,
  approvalTagStones,
  repriceTagStones,
  stonesOtherAmount,
  workApprovalStone,
} from '../lib/approvalStones';
import { gridColumns, type GridColumnSetup } from '../lib/gridColumnSetup';
import SubDetailGrid, {
  stoneRowFromApi,
  SUB_DETAIL_COLUMNS,
  type SubDetailField,
  type SubDetailRow,
  type useSubDetail,
} from './SubDetailGrid';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useCompanySettings } from '../lib/companySettings';
import { APPROVAL_WORK_FIELDS, approvalRowSettings, workApprovalRow } from '../lib/approvalRow';
import { ExtendedBodyCells, ExtendedHeaderCells, GridModeToggle } from './ExtendedGrid';

export interface ApprovalLine {
  origSrNo: string;
  oldSrNo: string;
  vchSrno: string;
  itCode: string;
  tagNo: string;
  pcs: string;
  grossWt: string;
  netWt: string;
  touch: string;
  fineWt: string;
  lotNo: string;
  itmColor: string;
  tagCost: string;
  hallmarkId2: string;
  hallmarkId3: string;
  hallmarkId4: string;
  hallmarkIdWt: string;
  hallmarkId2Wt: string;
  hallmarkId3Wt: string;
  hallmarkId4Wt: string;
  adjustGrossWt: string;
  adjustNetWt: string;
  lessTouch: string;
  lossWt: string;
  remark: string;
  isuAcName: string;
  metalColor: string;
  isuAcCode: string;
  tblCode: string;
  designNo: string;
  itmSize: string;
  huid: string;
  bagWt: string;
  lessWt: string;
  /** Ght%: typed, used in no formula and never saved (TR_APR_ISU.cs:3583). */
  ghtPct: string;
  ghtWt: string;
  westPct: string;
  labourPct: string;
  labourType: string;
  labourRate: string;
  labourAmount: string;
  otherAmount: string;
  rate: string;
  amount: string;
  mrp: string;
  discountPct: string;
  discountAmount: string;
  netAmount: string;
  /** Y while the Net cell is as the import set it, the cursor not having entered the row (TR_APR_ISU.cs:6932-7028). */
  netAsImported: string;
  itType: string;
  karigarNetWt: string;
  /** The karigar less weight (col 43, no width): KrNwt = GrWt - it; worked with, never saved nor sent. */
  karigarLessWt: string;
  karigarTouch: string;
  karigarWestPct: string;
  karigarFine: string;
  karigarName: string;
  rateType: string;
  prCode: string;
  isuNo: string;
  isuYrcd: string;
  isuDbcd: string;
  isuLcCode: string;
  isuSrNo: string;
  designImageId: string;
  /** ITEM_MAST.IT_NAME for the row name line (col 62); shown, never sent. */
  itName: string;
  /** 'E' for a row read back from the saved voucher (col 63, DISPLAY_DATA); never sent. */
  reopened: string;
}

export const blankApprovalLine = (): ApprovalLine => ({
  origSrNo: '',
  oldSrNo: '',
  vchSrno: '',
  itCode: '',
  tagNo: '',
  pcs: '1',
  grossWt: '',
  netWt: '',
  touch: '',
  fineWt: '',
  lotNo: '',
  itmColor: '',
  tagCost: '',
  hallmarkId2: '',
  hallmarkId3: '',
  hallmarkId4: '',
  hallmarkIdWt: '',
  hallmarkId2Wt: '',
  hallmarkId3Wt: '',
  hallmarkId4Wt: '',
  adjustGrossWt: '',
  adjustNetWt: '',
  lessTouch: '',
  lossWt: '',
  remark: '',
  isuAcName: '',
  metalColor: '',
  isuAcCode: '',
  tblCode: '',
  designNo: '',
  itmSize: '',
  huid: '',
  bagWt: '',
  lessWt: '',
  ghtPct: '',
  ghtWt: '',
  westPct: '',
  labourPct: '',
  labourType: '',
  labourRate: '',
  labourAmount: '',
  otherAmount: '',
  rate: '',
  amount: '',
  mrp: '',
  discountPct: '',
  discountAmount: '',
  netAmount: '',
  netAsImported: '',
  itType: '',
  karigarNetWt: '',
  karigarLessWt: '',
  karigarTouch: '',
  karigarWestPct: '',
  karigarFine: '',
  karigarName: '',
  rateType: '',
  prCode: '',
  isuNo: '',
  isuYrcd: '',
  isuDbcd: '',
  isuLcCode: '',
  isuSrNo: '',
  designImageId: '',
  itName: '',
  reopened: '',
});

const SCREEN_ONLY = new Set<keyof ApprovalLine>([
  'itName',
  'reopened',
  'karigarLessWt',
  'ghtPct',
  'netAsImported',
]);
const fields = Object.keys(blankApprovalLine()) as Array<keyof ApprovalLine>;
export function approvalLineFromApi(raw: Record<string, unknown>): ApprovalLine {
  const line = blankApprovalLine();
  for (const field of fields) {
    const value = raw[field];
    if (value != null && (String(value) !== '0' || field === 'pcs')) line[field] = String(value);
  }
  if (!line.pcs) line.pcs = '0';
  line.karigarLessWt = approvalKarigarLess(raw.stones);
  // An empty TagNo cell is saved as N with VCH_SRNO 0 and shows empty again; a loose piece picked from the help (N with
  // its id, U225, TR_APR_ISU.cs:6192-6201) shows N, so a re-save keeps its id.
  if (line.tagNo === 'N' && !line.vchSrno) line.tagNo = '';
  return line;
}

const NUMERIC = new Set<keyof ApprovalLine>([
  'origSrNo',
  'oldSrNo',
  'vchSrno',
  'pcs',
  'grossWt',
  'netWt',
  'touch',
  'fineWt',
  'tagCost',
  'hallmarkIdWt',
  'hallmarkId2Wt',
  'hallmarkId3Wt',
  'hallmarkId4Wt',
  'adjustGrossWt',
  'adjustNetWt',
  'lessTouch',
  'lossWt',
  'bagWt',
  'lessWt',
  'ghtWt',
  'westPct',
  'labourPct',
  'labourRate',
  'labourAmount',
  'otherAmount',
  'rate',
  'amount',
  'mrp',
  'discountPct',
  'discountAmount',
  'netAmount',
  'karigarNetWt',
  'karigarTouch',
  'karigarWestPct',
  'karigarFine',
  'isuSrNo',
]);

export function approvalLinesWithStableIds(lines: ApprovalLine[]): ApprovalLine[] {
  const retained = lines
    .map((line) => Number(line.oldSrNo))
    .filter((value) => Number.isSafeInteger(value) && value > 0);
  let next = Math.max(0, ...retained);
  return lines.map((line) => (line.oldSrNo.trim() ? line : { ...line, oldSrNo: String(++next) }));
}

export function approvalStonesWithStableIds(
  stones: Record<string, unknown>[],
): Record<string, unknown>[] {
  const retained = stones
    .map((stone) => Number(stone.isrNo))
    .filter((value) => Number.isSafeInteger(value) && value > 0);
  let next = Math.max(0, ...retained);
  return stones.map((stone) => (stone.isrNo == null ? { ...stone, isrNo: ++next } : stone));
}

/** The cells the grid shows and the operator can empty: an emptied one is sent as 0 or '', never left out. */
const TYPED_CELLS = new Set<keyof ApprovalLine>(
  APPROVAL_COLUMNS.filter((column) => !column.readOnly && column.field !== 'tagNo').map(
    (column) => column.field,
  ),
);

/**
 * One row as the API takes it. A field left out keeps its saved figure on an edit and the issue's on a return, so the
 * grid's own cells and the stones are always sent: a cell the operator emptied, or the last stone taken off, is a change.
 */
export function approvalLineInput(line: ApprovalLine, stones?: Record<string, unknown>[]) {
  const out: Record<string, unknown> = {};
  for (const field of fields) {
    if (SCREEN_ONLY.has(field)) continue;
    const value = line[field].trim();
    if (!value && !TYPED_CELLS.has(field)) continue;
    out[field] = NUMERIC.has(field) ? Number(value || 0) : value;
  }
  if (line.netAsImported) out.netAsImported = true;
  out.stones = approvalStonesWithStableIds((stones ?? []).map(approvalStoneInput));
  return out;
}

export function approvalStonesFromApi(raw: Record<string, unknown>): SubDetailRow[] {
  const stones = Array.isArray(raw.stones) ? raw.stones : [];
  return stones.length
    ? stones.map((stone) => stoneRowFromApi(stone as Record<string, unknown>))
    : [{}];
}

export type ApprovalExtendedField = [keyof ApprovalLine, string];

const number = (value: string) => Number(value || 0);
export const approvalFine = (line: ApprovalLine) => {
  if (line.fineWt.trim()) return Number(line.fineWt);
  const weight = number(line.netWt) + number(line.ghtWt);
  const purity = number(line.touch) + number(line.westPct);
  return round(purity === 0 ? weight : (weight * purity) / 100, 3);
};

/** LDiscAmt: Mrp x LDisc% when Mrp is set (TR_APR_ISU.cs:4290-4297), else LbrAmt x LDisc% (:3936-3941). */
export const approvalDiscountAmount = (line: ApprovalLine) => {
  const pct = number(line.discountPct);
  const mrp = number(line.mrp);
  const labour = number(line.labourAmount);
  if (pct !== 0 && mrp !== 0) return round((mrp * pct) / 100, 2);
  return round(pct !== 0 && labour !== 0 ? (labour * pct) / 100 : number(line.discountAmount), 2);
};

export const approvalNetAmount = (line: ApprovalLine) =>
  round(
    number(line.amount) +
      number(line.labourAmount) +
      number(line.otherAmount) +
      number(line.mrp) -
      approvalDiscountAmount(line),
    1,
  );

/** CommPassTotal's Net of a row (TR_APR_ISU.cs:3942), its LDiscAmt with it. */
export const withNetAmount = (line: ApprovalLine): ApprovalLine => {
  const next = { ...line, discountAmount: String(approvalDiscountAmount(line)), netAsImported: '' };
  return { ...next, netAmount: String(approvalNetAmount(next)) };
};

/**
 * The rows of an issue as the import leaves them: Net at the Mrp, or empty without one (TR_APR_ISU.cs:7750-7753). The
 * import ends in MSG_RowColChange on row 1 (:7814-7815), which works that row; every other row is worked when the cursor
 * enters it (:6932-6948, :7028).
 */
export const importedApprovalRows = (lines: ApprovalLine[]): ApprovalLine[] =>
  lines.map((line, row) =>
    row === 0
      ? withNetAmount(line)
      : { ...line, netAmount: number(line.mrp) ? line.mrp : '', netAsImported: 'Y' },
  );

/** The rows of a saved return: one saved with its Net as imported keeps it until it is entered; row 1 is (:5960-5961). */
export const reopenedApprovalRows = (lines: ApprovalLine[]): ApprovalLine[] =>
  lines.map((line, row) => {
    const imported =
      !!line.isuNo.trim() &&
      number(line.netAmount) === number(line.mrp) &&
      number(line.netAmount) !== approvalNetAmount(line);
    if (!imported) return line;
    return row === 0 ? withNetAmount(line) : { ...line, netAsImported: 'Y' };
  });

const NET_AMOUNT_FIELDS = new Set<keyof ApprovalLine>([
  'amount',
  'labourAmount',
  'otherAmount',
  'mrp',
  'discountPct',
  'discountAmount',
]);

/**
 * U285: the TagNo cell of the row after `row`, once the row the grid just appended is drawn. The desktop puts the cursor
 * there after a tag on the last row (NextDm TR_APR_ISU.cs:5208-5223 issue, :4724-4735 and :4924-4937 return:
 * `mSG.Rows += 1; mSG.Row += 1; mSG.Col = 1`, and column 1 is passed over to TagNo).
 */
export function focusNextTagNo(row: number): void {
  let attempts = 0;
  const attempt = (): void => {
    const box = document.querySelector<HTMLInputElement>(`[aria-label="TagNo line ${row + 2}"]`);
    if (box) {
      box.focus();
      box.select();
      return;
    }
    if (attempts++ < 10) window.requestAnimationFrame(attempt);
  };
  window.requestAnimationFrame(attempt);
}

/** The rate-master answer for a picked tag (apps/api approvalTagRate.ts): `fill` false leaves the cell alone. */
export interface ApprovalTagRate {
  fill: boolean;
  rate: number | null;
  /** The party's own stone rates by stone item (TOUCH_MAST), when it has any. */
  stoneRates?: Record<string, number>;
}

/** A row filled from the tag the TagNo help or a scan found (TR_APR_ISU.cs:5073-5132). */
export function lineFromTag(line: ApprovalLine, value: Record<string, unknown>): ApprovalLine {
  return {
    ...line,
    tagNo: String(value.code ?? ''),
    vchSrno: String(value.VCH_SRNO ?? ''),
    itCode: String(value.IT_CODE ?? line.itCode),
    pcs: String(value.ITM_PCS ?? line.pcs),
    grossWt: String(value.ITM_GWT ?? line.grossWt),
    netWt: String(value.ITM_NWT ?? line.netWt),
    touch: String(value.ITM_TOUCH ?? line.touch),
    fineWt: String(value.ITM_FINE ?? line.fineWt),
    lotNo: String(value.LOT_NO ?? line.lotNo),
    itmColor: String(value.ITM_COLOR ?? line.itmColor),
    tagCost: String(value.TAG_COST ?? line.tagCost),
    hallmarkId2: String(value.HM_ID2 ?? line.hallmarkId2),
    hallmarkId3: String(value.HM_ID3 ?? line.hallmarkId3),
    hallmarkId4: String(value.HM_ID4 ?? line.hallmarkId4),
    hallmarkIdWt: String(value.HM_ID_WT ?? line.hallmarkIdWt),
    hallmarkId2Wt: String(value.HM_ID2_WT ?? line.hallmarkId2Wt),
    hallmarkId3Wt: String(value.HM_ID3_WT ?? line.hallmarkId3Wt),
    hallmarkId4Wt: String(value.HM_ID4_WT ?? line.hallmarkId4Wt),
    tblCode: String(value.TBL_CODE ?? line.tblCode),
    designNo: String(value.DESIGN_NO ?? line.designNo),
    itmSize: String(value.ITM_SIZE ?? line.itmSize),
    huid: String(value.HM_ID ?? line.huid),
    bagWt: String(value.BAG_WT ?? line.bagWt),
    lessWt: String(value.ITM_OTH_WT ?? line.lessWt),
    ghtWt: String(value.ITM_GHT_WT ?? line.ghtWt),
    westPct: String(value.ITM_WEST_PRC ?? line.westPct),
    labourPct: String(value.LBR_PRC ?? line.labourPct),
    labourType: String(value.LBR_TYPE ?? line.labourType),
    labourRate: String(value.LBR_RATE ?? line.labourRate),
    labourAmount: String(value.LBR_AMT ?? line.labourAmount),
    otherAmount: String(value.OTH_AMT ?? line.otherAmount),
    rate: String(value.ITM_RATE ?? line.rate),
    amount: String(value.ITM_AMT ?? line.amount),
    mrp: String(value.ITM_MRP ?? line.mrp),
    discountPct: String(value.DISC_PRC ?? line.discountPct),
    discountAmount: String(value.DISC_AMT ?? line.discountAmount),
    netAmount: String(
      approvalNetAmount({
        ...line,
        amount: String(value.ITM_AMT ?? line.amount),
        labourAmount: String(value.LBR_AMT ?? line.labourAmount),
        otherAmount: String(value.OTH_AMT ?? line.otherAmount),
        mrp: String(value.ITM_MRP ?? line.mrp),
        discountPct: String(value.DISC_PRC ?? line.discountPct),
        discountAmount: String(value.DISC_AMT ?? line.discountAmount),
      }),
    ),
    karigarNetWt: String(value.KR_NET_WT ?? line.karigarNetWt),
    // "0.00", as the desktop writes the cell (:5121).
    karigarLessWt: String(round(Number(value.KR_OTH_WT ?? 0) || 0, 2)),
    karigarTouch: String(value.KR_TOUCH ?? line.karigarTouch),
    karigarWestPct: String(value.KR_WEST_PRC ?? line.karigarWestPct),
    karigarFine: String(value.KR_FINE ?? line.karigarFine),
    karigarName: String(value.KR_NAME ?? line.karigarName),
    rateType: String(value.RATE_TYPE ?? line.rateType),
    itType: String(value.IT_TYPE ?? line.itType),
    prCode: String(value.PR_CODE ?? line.prCode),
    designImageId: String(value.DESIGN_IMG_ID ?? line.designImageId),
    itName: String(value.IT_NAME ?? line.itName),
  };
}

/** GET /tour/design-help (apps/api approvalEntry.ts), the F1 list of the Design cell (:4410-4433). */
export interface ApprovalDesignRow {
  designNo: string;
  bookName: string;
  product: string;
  size: string;
  karigar: string;
  grossWt: number;
  touch: number;
  westPct: number;
  labourPct: number;
  labourRate: number;
  imageId: string;
}

const DESIGN_COLUMNS: Array<ApprovalHelpColumn<ApprovalDesignRow>> = [
  { key: 'design', label: 'Design', value: (r) => r.designNo },
  { key: 'book', label: 'Book Name', value: (r) => r.bookName },
  { key: 'product', label: 'Product', value: (r) => r.product },
  { key: 'size', label: 'Size', value: (r) => r.size },
  { key: 'kr', label: 'Kr Name', value: (r) => r.karigar },
  { key: 'gr', label: 'Gr Wt', value: (r) => r.grossWt.toFixed(3), numeric: true },
  { key: 'touch', label: 'Touch', value: (r) => r.touch.toFixed(2), numeric: true },
  { key: 'west', label: 'West Prc', value: (r) => r.westPct.toFixed(2), numeric: true },
  { key: 'lbrPrc', label: 'Lbr Prc', value: (r) => r.labourPct.toFixed(2), numeric: true },
  { key: 'lbrRate', label: 'Lbr Rate', value: (r) => r.labourRate.toFixed(2), numeric: true },
];

/** Puts the cursor in a cell by its name, once it is drawn. */
export function focusCell(name: string): boolean {
  const box = document.querySelector<HTMLInputElement>(`[aria-label="${name}"]`);
  if (!box) return false;
  box.focus();
  box.select();
  return true;
}

const TAG_WIDTH = APPROVAL_COLUMNS[0]!.width;
const REMOVE_QUESTION = 'This Row Record will Removed permantley ?';

export function ApprovalGrid({
  kind,
  lines,
  setLines,
  full,
  setFull,
  sub,
  disabled,
  columnSetup,
  stoneColumnSetup,
  tagHelpPath = APPROVAL_TAG_PATH,
  designHelp,
  onScanTag,
  onNotice,
  onEscape,
  priceTag,
  image,
}: {
  kind: 'issue' | 'return';
  /** The company's column setup: COL_MAST book APR_DETL (:3287-3311) and TAG_IDTL for the stones (:2505-2523). */
  columnSetup: readonly GridColumnSetup[];
  stoneColumnSetup: readonly GridColumnSetup[];
  /** The TagNo help of the issue; Design first when DESIGN_HELP is Y (:4946-4954). */
  tagHelpPath?: string;
  /** F1 in the Design cell: the designs of the row item's product (:4403-4433). */
  designHelp?: (itCode: string) => Promise<ApprovalDesignRow[]>;
  /** Approval Rtn: Enter in Tag No looks the tag up among the party's open issue lines (TR_APR_ISU.cs:4741). */
  onScanTag?: (row: number, tag: string) => void;
  /** A desktop MsgBox (`Duplicate Tag No`, TR_APR_ISU.cs:4823, :5005). */
  onNotice?: (message: string, kind?: 'ok' | 'err') => void;
  /** Esc in a row cell moves to Employee (TR_APR_ISU.cs:7467). */
  onEscape?: () => void;
  /** B249: Approval Isu prices a picked tag from the rate master (TR_APR_ISU.cs:5073-5111, GET /tour/tag-rate). */
  priceTag?: (
    tag: { tagNo: string; vchSrno: string },
    prior: { rateType: string; mrp: string },
  ) => Promise<ApprovalTagRate>;
  /** The tag's picture, right of the stones as on the desktop (PicImage 992,361 beside MSG_IDTL 12,363, :2102-2112). */
  image?: ReactNode;
  lines: ApprovalLine[];
  setLines: React.Dispatch<React.SetStateAction<ApprovalLine[]>>;
  full: boolean;
  setFull: React.Dispatch<React.SetStateAction<boolean>>;
  sub: ReturnType<typeof useSubDetail>;
  disabled?: boolean;
}) {
  const companyValues = useCompanySettings();
  const rowSettings = useMemo(() => approvalRowSettings(companyValues), [companyValues]);
  const columns = useMemo(
    () => gridColumns(approvalColumns(kind), columnSetup),
    [kind, columnSetup],
  );
  const stoneColumns = useMemo(
    () =>
      gridColumns(
        APPROVAL_STONE_COLUMNS.map((field) => ({
          field,
          caption: SUB_DETAIL_COLUMNS[field].label,
        })),
        stoneColumnSetup,
      ),
    [stoneColumnSetup],
  );
  const [designs, setDesigns] = useState<{ row: number; rows: ApprovalDesignRow[] } | null>(null);
  const stoneBox = useRef<HTMLDivElement>(null);
  /** The stones as the last key left them: a pick changes a cell and leaves it before the grid is drawn again. */
  const freshStones = useRef<{ line: number; rows: SubDetailRow[] } | null>(null);
  useEffect(() => {
    freshStones.current = null;
  });

  // A new row's L Type is the company setting `MsLbrType` (CommPassAdd, TR_APR_ISU.cs:3413), on both menus.
  useEffect(() => {
    setLines((current) =>
      current.some((line) => !line.labourType && !line.itCode && !line.oldSrNo)
        ? current.map((line) =>
            !line.labourType && !line.itCode && !line.oldSrNo
              ? { ...line, labourType: rowSettings.companyLabourType }
              : line,
          )
        : current,
    );
  }, [lines.length, rowSettings.companyLabourType, setLines]);
  /** CommPassTotal over a changed row (TR_APR_ISU.cs:3724-4314). */
  const work = (next: ApprovalLine, previous: ApprovalLine) =>
    withNetAmount(workApprovalRow(next, previous, rowSettings));
  const change = (row: number, update: (line: ApprovalLine) => ApprovalLine) =>
    setLines((current) => current.map((line, index) => (index === row ? update(line) : line)));
  const set = (row: number, field: keyof ApprovalLine, value: string) =>
    change(row, (line) => {
      let next = { ...line, [field]: value };
      if (field === 'itCode') next.itName = '';
      // Leaving LsWt works the stones again, so their weight stands over a typed one (:3701-3706).
      if (field === 'lessWt') next = applyApprovalStones(next, sub.rowsFor(row), 'weights');
      // CommPassTotal runs on every cell left (:3724-4314), on the issue and the return alike.
      if (APPROVAL_WORK_FIELDS.has(field)) return work(next, line);
      return NET_AMOUNT_FIELDS.has(field) ? withNetAmount(next) : next;
    });
  const add = () => {
    setLines((current) => approvalLinesWithStableIds([...current, blankApprovalLine()]));
    sub.appendLine();
  };
  /** Ctrl+D (:4357-4399): asks, empties the row with its stones, and says that the save makes it so. */
  const remove = (row: number) => {
    const line = lines[row];
    const filled = !!line && approvalRowFilled(line);
    if (filled && !window.confirm(REMOVE_QUESTION)) return;
    setLines((current) =>
      current.length === 1 ? [blankApprovalLine()] : current.filter((_, i) => i !== row),
    );
    sub.removeLine(row);
    if (filled) onNotice?.('Please Save This Voucher Then Effect....', 'ok');
  };
  const keyboard = useGridKeyboard({
    rowCount: lines.length,
    onAppendRow: add,
    onRemoveRow: (row) => {
      remove(row);
      return true;
    },
    onEscape: () => onEscape?.(),
  });

  /** The stones of a row, and what they make of its LsWt, NetWt, KrNwt and OthAmt (:2954-2988). */
  const putStones = (row: number, stones: SubDetailRow[]) => {
    sub.setRowsFor(row, stones);
    change(row, (line) => work(applyApprovalStones(line, stones), line));
  };
  const stonesNow = (): SubDetailRow[] =>
    freshStones.current?.line === sub.activeLine
      ? freshStones.current.rows
      : sub.rowsFor(sub.activeLine);
  const typeStones = (rows: SubDetailRow[]) => {
    freshStones.current = { line: sub.activeLine, rows };
    sub.setRowsFor(sub.activeLine, rows);
  };
  /** A stone item gives its type, a diamond its name and, on an empty rate, its sale rate (:2683-2684, :2719-2724). */
  const pickStoneCode = (index: number, field: SubDetailField, picked: LookupRow) =>
    typeStones(
      stonesNow().map((stone, i) => {
        if (i !== index) return stone;
        if (field === 'itCode')
          return { ...stone, itCode: String(picked.code), itType: String(picked.IT_TYPE ?? '') };
        const rate = Number(stone.rate || 0) || Number(picked.SL_RATE || 0);
        return {
          ...stone,
          dmCode: String(picked.code),
          dmName: String(picked.name ?? ''),
          rate: rate ? String(rate) : '',
        };
      }),
    );

  const fillTag = (row: number, value: Record<string, unknown>) => {
    const picked = String(value.code ?? '');
    if (
      picked &&
      picked !== 'N' &&
      lines.some((line, index) => index !== row && line.tagNo === picked)
    ) {
      onNotice?.('Duplicate Tag No');
      change(row, (line) => ({ ...line, tagNo: '' }));
      return false;
    }
    const tagStones = Array.isArray(value.stones)
      ? value.stones.map((stone) => stoneRowFromApi(stone as Record<string, unknown>))
      : [];
    // The pick fills the row and its stones, the stones pass their sums up, then CommPassTotal works the row
    // (TR_APR_ISU.cs:4795-5005, :5113-5215, :6985-7028).
    const stones = approvalTagStones(tagStones);
    sub.setRowsFor(row, stones.length ? stones : [{}]);
    change(row, (line) => {
      const filled = lineFromTag(line, value);
      return work(applyApprovalStones(filled, stones), filled);
    });
    // B249: the desktop checks the rate master with the row's Mrp and RATE_TYPE as they were before the pick
    // (cols 30 and 58 are written after it, TR_APR_ISU.cs:5113, :5132), then works ItAmt / NetAmt from the rate. The
    // party's own stone rates (TOUCH_MAST) come in the same answer and price the stones again (:5172-5194).
    // The desktop has both answers before the operator can type, so what was typed while they were on the way stands.
    const prior = lines[row];
    if (priceTag && prior && picked && picked !== 'N') {
      const vchSrno = String(value.VCH_SRNO ?? '');
      const filled = lineFromTag(prior, value);
      const pickedOther = Number(applyApprovalStones(filled, stones).otherAmount || 0);
      void priceTag({ tagNo: picked, vchSrno }, { rateType: prior.rateType, mrp: prior.mrp })
        .then((answer) => {
          if (!answer) return;
          const same = (line: ApprovalLine | undefined) =>
            line?.tagNo === picked && line.vchSrno === vchSrno;
          if (!same(latest.current[row])) return;
          const now =
            freshStones.current?.line === row
              ? freshStones.current.rows
              : latestSub.current.rowsFor(row);
          const priced = answer.stoneRates
            ? repriceTagStones(now, stones, answer.stoneRates)
            : undefined;
          if (!answer.fill && !priced) return;
          if (priced) sub.setRowsFor(row, priced);
          change(row, (line) => {
            if (!same(line)) return line;
            const next = { ...line };
            if (answer.fill && line.rate === filled.rate)
              next.rate = answer.rate == null ? '' : String(answer.rate);
            const other = priced ? stonesOtherAmount(priced) : 0;
            const typedOther = ![pickedOther, stonesOtherAmount(now)].includes(
              Number(line.otherAmount || 0),
            );
            if (other !== 0 && !typedOther) next.otherAmount = other.toFixed(2);
            return work(next, line);
          });
        })
        .catch(() => {
          // The cell keeps the tag's own rate, as when the desktop's conditions do not hold.
        });
    }
    return true;
  };
  const latest = useRef(lines);
  latest.current = lines;
  const latestSub = useRef(sub);
  latestSub.current = sub;
  /**
   * U285: after a tag on the last row the desktop adds a row and puts the cursor in its TagNo (TR_APR_ISU.cs:5208-5223);
   * on an earlier row it walks on to the next cell (`break`, then MSG.Col += 1, :5340-5342).
   */
  const afterTag = (row: number, input: HTMLElement | null) => {
    if (row === lines.length - 1) {
      add();
      focusNextTagNo(row);
    } else if (input) focusNext(input);
  };

  const openDesignHelp = (row: number) => {
    if (!designHelp) return;
    void designHelp(lines[row]?.itCode.trim() ?? '')
      .then((rows) => setDesigns({ row, rows }))
      .catch((error: unknown) =>
        onNotice?.(error instanceof Error ? error.message : 'The design help could not be read'),
      );
  };
  /** The picked design (:4435-4463): its size, karigar and picture; a row not read back also its weight, purity and labour. */
  const fillDesign = (row: number, design: ApprovalDesignRow) =>
    change(row, (line) => {
      const next: ApprovalLine = {
        ...line,
        designNo: design.designNo,
        itmSize: design.size,
        karigarName: design.karigar,
        designImageId: design.imageId,
      };
      if (line.reopened !== 'E') {
        if (design.grossWt) next.grossWt = String(design.grossWt);
        if (design.touch) next.touch = String(design.touch);
        if (design.westPct) next.westPct = String(design.westPct);
        if (design.labourPct) next.labourPct = String(design.labourPct);
        else if (design.labourRate) next.labourRate = String(design.labourRate);
      }
      return work(next, line);
    });

  const stop = (event: KeyboardEvent) => {
    event.preventDefault();
    event.stopPropagation();
  };
  const plainEnter = (event: KeyboardEvent) =>
    event.key === 'Enter' &&
    !event.defaultPrevented &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.altKey &&
    !event.shiftKey;
  /** The cells where Enter does not simply walk on (TEXT_ENTRY_KeyDown, :4403, :5300-5340). */
  const cellKey = (event: KeyboardEvent, row: number, field: keyof ApprovalLine) => {
    if (field === 'designNo' && event.key === 'F1' && !event.ctrlKey && !event.metaKey) {
      stop(event);
      openDesignHelp(row);
      return;
    }
    if (!plainEnter(event)) return;
    if (field === 'grossWt') {
      // GrWt must be above 0, then the cursor goes to the stones (:5300-5313).
      stop(event);
      if (Number(lines[row]?.grossWt || 0) === 0) return;
      const boxes = stoneBox.current?.querySelectorAll<HTMLInputElement>(
        'input[aria-label^="ItCode row "]',
      );
      boxes?.[boxes.length - 1]?.focus();
    } else if (field === 'netAmount' || field === 'karigarName') {
      // The last cells: a new row after the last one, else the next row's TagNo (:5316-5338).
      stop(event);
      if (row === lines.length - 1) add();
      focusNextTagNo(row);
    }
  };
  /** Enter on an empty stone ItCode goes back to the item row, to the cell after GrWt (:2640-2649). */
  const stoneKey = (event: KeyboardEvent) => {
    const box = event.target as HTMLElement;
    if (!plainEnter(event) || !(box instanceof HTMLInputElement)) return;
    if (!box.ariaLabel?.startsWith('ItCode row ') || box.value.trim()) return;
    const after = columns.slice(columns.findIndex((column) => column.field === 'grossWt') + 1);
    stop(event);
    after.some((column) => focusCell(`${column.caption} line ${sub.activeLine + 1}`));
  };

  const locked = (line: ApprovalLine, column: ApprovalColumn): boolean => {
    if (disabled || column.readOnly) return true;
    const tagged = !!line.tagNo.trim() && line.tagNo.trim() !== 'N';
    // A tag row's ItCode, Counter and Pcs are locked (:3513-3577); a row from an issue keeps the issue's item.
    if (column.field === 'itCode') return tagged || (kind === 'return' && !!line.isuNo.trim());
    return tagged && (column.field === 'tblCode' || column.field === 'pcs');
  };

  const tagCell = (line: ApprovalLine, row: number) =>
    kind === 'issue' ? (
      <span
        onKeyDown={(event) => {
          // U285: Enter again on a tag the row already holds (e.g. after a help pick, which leaves the cursor
          // in the cell, TR_APR_ISU.cs:4987) goes on as the found tag does.
          if (!plainEnter(event) || !line.tagNo.trim() || !line.itCode.trim()) return;
          stop(event);
          afterTag(row, event.target as HTMLElement);
        }}
      >
        <LookupPicker
          entity="available-tags"
          searchPath={tagHelpPath}
          value={line.tagNo}
          onChange={(v) => set(row, 'tagNo', v)}
          // U285: a tag found by Enter fills the row and jumps to the next TagNo (:5208-5223); a help pick
          // fills it and leaves the cursor in the cell (:4987).
          onPick={(value) => {
            const input = document.querySelector<HTMLInputElement>(
              `[aria-label="TagNo line ${row + 1}"]`,
            );
            if (fillTag(row, value) && document.activeElement === input) afterTag(row, input);
          }}
          onHelpPick={(value) => void fillTag(row, value)}
          advanceOnPick={false}
          ariaLabel={`TagNo line ${row + 1}`}
          required
          style={{ width: TAG_WIDTH }}
        />
      </span>
    ) : (
      <input
        aria-label={`TagNo line ${row + 1}`}
        value={line.tagNo}
        readOnly={disabled || !onScanTag}
        style={{ width: TAG_WIDTH }}
        onChange={(event) => set(row, 'tagNo', event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || !onScanTag) return;
          stop(event);
          onScanTag(row, event.currentTarget.value);
        }}
      />
    );

  const cell = (line: ApprovalLine, row: number, column: ApprovalColumn) => {
    const { field } = column;
    const name = `${column.caption} line ${row + 1}`;
    const lock = locked(line, column);
    if (field === 'tagNo') return tagCell(line, row);
    if (field === 'itCode' && !lock)
      return (
        <LookupPicker
          entity="items"
          value={line.itCode}
          onChange={(v) => set(row, 'itCode', v)}
          // The found item gives the row its type, product, rate type and name (:5256-5262).
          onPick={(item) =>
            change(row, (current) =>
              work(
                {
                  ...current,
                  itCode: String(item.code),
                  itType: String(item.IT_TYPE ?? ''),
                  prCode: String(item.PR_CODE ?? ''),
                  rateType: String(item.RATE_TYPE ?? ''),
                  itName: String(item.name ?? ''),
                },
                current,
              ),
            )
          }
          ariaLabel={name}
          required
          style={{ width: column.width }}
        />
      );
    if (field === 'tblCode' && !lock)
      return (
        // A counter TABLE_MAST does not have opens the counter help; an empty one passes (:5271-5298).
        <LookupPicker
          entity="counters"
          value={line.tblCode}
          onChange={(v) => set(row, 'tblCode', v)}
          ariaLabel={name}
          resolveTypedCode
          placeholder=" "
          style={{ width: column.width }}
        />
      );
    return (
      <input
        aria-label={name}
        value={line[field]}
        readOnly={lock}
        maxLength={column.maxLength}
        onChange={(event) =>
          set(
            row,
            field,
            field === 'labourType' ? event.target.value.toUpperCase() : event.target.value,
          )
        }
        onKeyDown={(event) => cellKey(event, row, field)}
        style={{ width: column.width, ...(column.numeric ? { textAlign: 'right' } : {}) }}
      />
    );
  };

  const active = lines[sub.activeLine];
  return (
    <div
      className="panel"
      // U02: the item rows scroll inside their own box (desk-items below), as the desktop's grid does.
      style={{ overflow: 'auto' }}
    >
      <div className="toolbar">
        <h2>{kind === 'issue' ? 'Items issued on approval' : 'Items returned'}</h2>
        <span className="spacer" />
        <GridModeToggle
          full={full}
          setFull={setFull}
          extendedCount={APPROVAL_EXTRA_FIELDS.length}
          skipTab
          testId={`approval-${kind}-grid-mode`}
        />
      </div>
      {/* U02: in the desktop layout the rows scroll in a fixed box (TR_APR_ISU MSG, 1158x235 :2124), so added rows never move the form. */}
      <div className="desk-items tall">
        <table className="grid tight" onKeyDown={keyboard}>
          <thead>
            <tr>
              {kind === 'return' && <th>Orig Sr</th>}
              {columns.map((column) => (
                <th key={column.field} className={column.numeric ? 'num' : undefined}>
                  {column.title}
                </th>
              ))}
              <ExtendedHeaderCells full={full} fields={APPROVAL_EXTRA_FIELDS} />
              <th></th>
            </tr>
          </thead>
          <tbody>
            {lines.map((line, row) => (
              <tr
                key={row}
                onFocus={() => {
                  sub.setActiveLine(row);
                  // MSG_RowColChange works the row the cursor enters (TR_APR_ISU.cs:6932-7028).
                  if (line.netAsImported) change(row, withNetAmount);
                }}
              >
                {kind === 'return' && (
                  <td>
                    {/* U285: a shown column the cursor never enters; Party goes straight to TagNo (TR_APR_ISU.cs:7441-7445). */}
                    <input
                      aria-label={`Orig Sr line ${row + 1}`}
                      value={line.origSrNo}
                      readOnly
                      tabIndex={-1}
                      style={{ width: 40 }}
                    />
                  </td>
                )}
                {columns.map((column) => (
                  <td key={column.field} className={column.numeric ? 'num' : undefined}>
                    {cell(line, row, column)}
                  </td>
                ))}
                <ExtendedBodyCells
                  full={full}
                  fields={APPROVAL_EXTRA_FIELDS}
                  line={line}
                  row={row}
                  baseColumns={columns.length + (kind === 'return' ? 1 : 0)}
                  setValue={set}
                  readOnlyFields={
                    kind === 'return' ? APPROVAL_EXTRA_FIELDS.map(([field]) => field) : undefined
                  }
                />
                <td>
                  <button
                    type="button"
                    className="danger"
                    aria-label={`Remove line ${row + 1}`}
                    onClick={() => remove(row)}
                    disabled={disabled}
                  >
                    ×
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
          {/* MSG_TOT (:3359-3396): the total line under the rows. */}
          <tfoot>
            <tr>
              {kind === 'return' && <td />}
              {columns.map((column) => (
                <td
                  key={column.field}
                  className={column.numeric ? 'num' : undefined}
                  data-testid={
                    column.total === undefined
                      ? undefined
                      : `approval-${kind}-total-${column.field}`
                  }
                >
                  {column.total === undefined
                    ? column.field === 'designNo' && 'Total :'
                    : round(approvalColumnTotal(lines, column.field), column.total).toFixed(
                        column.total,
                      )}
                </td>
              ))}
              {full && <td colSpan={APPROVAL_EXTRA_FIELDS.length} />}
              <td />
            </tr>
          </tfoot>
        </table>
      </div>
      <div className="toolbar" style={{ margin: 0 }}>
        <button type="button" className="ghost" onClick={add} disabled={disabled}>
          + Add line
        </button>
        {/* lblItem (:6949): the item name of the row the cursor is in. */}
        <span className="muted" data-testid={`approval-${kind}-item-name`}>
          {active?.itName ? `${active.itName} : It Name` : ''}
        </span>
      </div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
        <div ref={stoneBox} onKeyDownCapture={stoneKey} style={{ flex: 1, minWidth: 0 }}>
          <SubDetailGrid
            rows={sub.rowsFor(sub.activeLine)}
            onRowsChange={typeStones}
            // MSG_IDTL_LeaveCell -> CommPassTotal_Idtl (:2902-2988).
            onCellCommit={(index) =>
              putStones(
                sub.activeLine,
                stonesNow().map((stone, i) => (i === index ? workApprovalStone(stone) : stone)),
              )
            }
            onCodePick={pickStoneCode}
            confirmRemove={(proceed) => {
              if (window.confirm(REMOVE_QUESTION)) proceed();
            }}
            onRowRemoved={(rows) => {
              putStones(sub.activeLine, rows);
              onNotice?.('Record is Deleted....', 'ok');
            }}
            columns={stoneColumns.map((column) => column.field)}
            titles={Object.fromEntries(stoneColumns.map((column) => [column.field, column.title]))}
            parentLabel={`line ${sub.activeLine + 1}`}
            desktopSource="TR_APR_ISU / MSG_IDTL"
            disabled={disabled}
            testId={`approval-${kind}-stones`}
          />
        </div>
        {image}
      </div>
      {designs && (
        <ApprovalHelpDialog
          title="Design"
          testId={`approval-${kind}-design-help`}
          rows={designs.rows}
          rowKey={(row) => `${row.bookName}/${row.designNo}`}
          onClose={() => {
            focusCell(`Design line ${designs.row + 1}`);
            setDesigns(null);
          }}
          onPick={(design) => {
            fillDesign(designs.row, design);
            focusCell(`Design line ${designs.row + 1}`);
            setDesigns(null);
          }}
          columns={DESIGN_COLUMNS}
        />
      )}
    </div>
  );
}
