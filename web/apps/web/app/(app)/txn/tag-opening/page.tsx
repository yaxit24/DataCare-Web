'use client';

import { keptScreen } from '../../../../components/KeptScreens';
import { closeToHome } from '../../../../lib/keptScreens';
import { PurchaseTagHuIds, type HuIdKey } from '../../../../components/PurchaseTagHuIds';
import { useScaleCapture } from '../../../../components/ScaleCapture';
import { EntityImagePanel } from '../../../../components/EntityImagePanel';

import { useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useRouter } from 'next/navigation';
import { desktopGlobalFormKeyActions, FormKeyHints } from '../../../../components/FormKeys';
import { get, ApiError } from '../../../../lib/api';
import { useScreenApi } from '../../../../lib/screenApi';
import { useIdempotencyKey } from '../../../../lib/idempotencyKey';
import { LookupPicker, type LookupRow } from '../../../../components/LookupPicker';
import { TagRowCells } from './TagRowCells';
import { useStoneRowRemoval } from '../../../../components/StoneRowRemoval';
import { useStoneHandOff } from './useStoneHandOff';
import { VoucherHelp } from '../../../../components/VoucherHelp';
import { VoucherList } from '../../../../components/VoucherList';
import { useSaleNextNumber } from '../../../../lib/useSaleNextNumber';
import { useVoucherNumberKeys, VoucherNumberNote } from '../../../../components/VoucherNumberKeys';
import { BookSelect } from '../../../../components/BookSelect';
import { useBusinessScope } from '../../../../components/BusinessScope';
import { focusAfterRender, useGridKeyboard } from '../../../../components/GridKeyboard';
import { ParityContainmentFieldset } from '../../../../components/ParityContainmentNotice';
import { parityContainmentMessage, parityContainmentRule } from '@datacare/core/containment';
import { todayLocal } from '../../../../lib/localDate';
import { closeZoomed, openedByZoom, useVoucherZoom } from '../../../../lib/voucherZoom';
import SubDetailGrid, {
  blankSubDetailRow,
  type SubDetailField,
  type SubDetailRow,
} from '../../../../components/SubDetailGrid';
import {
  labourAmount,
  labourPickCells,
  tagStoneItem,
  weight3,
  applyStones,
} from './tagOpeningGrid';
import { cellCount, TAG_COLUMNS, visibleTagColumns, type ColumnSetting } from './tagOpeningColumns';
import {
  blank,
  fromSaved,
  HUID_FIELDS,
  lineInput,
  newRow,
  withGrossApplied,
  type Line,
} from './tagOpeningLine';
import {
  columnTotal,
  editCell,
  ITEM_GROUP_CHANGE,
  leaveCell,
  leavesGroup,
  rowFine,
  withCompanyLabour,
  withItem,
  type ItemFacts,
  type WorkContext,
} from './tagOpeningWork';
import { CELL_HELPS, withHelpPick, type CellHelpKind, type HelpRow } from './tagCellHelp';
import { HelpDialog } from '../../../../components/HelpDialog';
import { gridArrow } from '../../../../lib/gridArrow';
import { voucherDeleteRefusal } from '../../../../lib/voucherRefusal';
import { tagStoneColumns, vbVal } from '@datacare/core';
import { DesktopDateInput } from '../../../../components/DesktopDateInput';
import { TagRenumber } from './TagRenumber';
import { openDocument } from '../../../../lib/openDocument';
import { ActionBar } from '../../../../components/ActionBar';
import { SaleReturnPrintMenu } from '../../../../components/SaleReturnPrintMenu';
import { useFormRights } from '../../../../lib/formRights';
import { companyFlag } from '../../../../lib/companySettings';
import { companySettingsSaveBlock, useCompanySettingsState } from '../../../../lib/companySettings';
import { CompanySettingsAlert } from '../../../../components/CompanySettingsAlert';
import { labelPrinterRequest, readLabelPrinter } from '../../../../lib/labelPrinter';

/** The stone grid's shown columns in the desktop's order (MSG_IDTL, TR_TAG_OPBL.cs:3995-4145; outside MsSoftType 'E'
 *  Lite hides DmCode to DmSfNo, MotiPs / MotiWt and ConWt / KrConWt, :4020-4058, :4146-4149). COL_MAST TAG_IDTL rows with YES_NO 'N' hide
 *  more (:4161-4179). */
const TAG_STONE_COLUMNS: ReadonlyArray<readonly [SubDetailField, string]> = [
  ['itCode', 'ItCode'],
  ['itName', 'ItName'],
  ['pcs', 'Pcs'],
  ['pcsWt', 'PcsWt'],
  ['karigarActWt', 'KrAWt'],
  ['karigarActPct', 'KrA%'],
  ['karigarWt', 'KrWt'],
  ['karigarLessPct', 'KrLs%'],
  ['karigarLessWt', 'KrLsWt'],
  ['grossWt', 'Weight'],
  ['conPct', 'Con%'],
  ['rateType', 'P/W'],
  ['rate', 'Rate'],
  ['amount', 'ItAmt'],
  ['discPct', 'Disc%'],
  ['discAmt', 'DiscAmt'],
  ['karigarConPct', 'KrCon%'],
  ['karigarRateType', 'KrP/W'],
  ['karigarRate', 'PRate'],
  ['karigarAmount', 'PAmt'],
  ['karigarLabourRate', 'KrLRate'],
  ['karigarLabourAmount', 'KrLAmt'],
  ['lbrRate', 'LbrRate'],
  ['lbrAmount', 'LbrAmt'],
  ['netAmount', 'NetAmt'],
];

/** Tag Opening and Only Tag Entry (TR_TAG_OPBL): load opening barcoded stock. Tag No auto-generates (SRNO_MAST.TAG_SRNO)
 *  when left blank. Rich per-tag fields → BAR_DETL (Counter/Design/Size/LsWt/Lbr%/LbrRate/OthAmt).
 *  The two menus share the form and differ by book family (MDI_FORM.cs:7700-7710 CurBookHelp("OPSTK"), :8574-8584
 *  CurBookHelp("TAG GEN")): Only Tag Entry (`?mode=TAG GEN`) makes the tags out of a loose stock item, which it asks for.
 *  WP-32 residuals: the Print / Lable Skip / label-file / Set controls (BtnPrint_Click :11477-11551, BtnTagSet_Click
 *  :12345-12364), the lot header that fills a blank-touch row's karigar block at save (:10990-10996), the COL_MAST
 *  grid captions (:5395-5402), the MsUserKrTouchHide karigar hiding (:5156-5172) and the Enter-at-last-cell auto
 *  save / row print (:9108-9114). */
const DELETE_CONFIRM = 'Are You Sure To Delete This Voucher now?'; // TR_TAG_OPBL.cs:11387
const DELETE_DONE = 'Delete Success.'; // :11431
/** Ctrl+D on a grid row (TR_TAG_OPBL.cs:7671-7730). */
const ROW_REMOVE_CONFIRM = 'This Row Record will Removed permantley ?';
const ROW_REMOVED = 'Please Save This Voucher Then Effect....';
const NO_RIGHTS = 'You Have No Rights.....';
/** BtnTagSet_Click, TR_TAG_OPBL.cs:12362. */
const DEFAULT_SET = 'Tag Print Report Default Set';
/** TR_TAG_OPBL.cs:10801 — the counter rule's refusal; the row's counter cell takes focus, as MSG.Col = 6 does. */
const COUNTER_REQUIRED = 'Please Insert Counter Code and Try Because It is Mandatory...';
/** The extended fields a non-admin never sees when USER_KR_TOUCH_HIDE is Y (TR_TAG_OPBL.cs:5156-5172). */
const KARIGAR_COLUMNS = ['KrTouch', 'KrWst%', 'KrFine'];
/** Delete of a voucher one of whose tags went out (BtnDelete_Click, NextDm TR_TAG_OPBL.cs:11183-11192). */
const DELETE_SOLD = 'You Cant Delete This Voucher Because  Tag Use in Sales Transection....';
/** What Delete checks before it asks, as the voucher read answers it. */
const NO_FACTS = { lockDate: '', userDelete: false, sold: false };
interface LotView {
  lotNo: string;
  itCode: string;
  itName: string;
  pcs: number;
  grossWt: number;
  netWt: number;
  source: { touch: number; westPct: number; karigar: string } | null;
}
interface Setup {
  labelFiles: string[];
  defaultLabelFile: string;
  qr: boolean;
  hideKarigarTouch: boolean;
  autoSave: boolean;
  autoRowPrint: boolean;
  lbrType: string;
  lbrWithGht: boolean;
  metalType: 'G' | 'S';
  columns: Record<'TAG_DETL' | 'TAG_IDTL', ColumnSetting[]>;
  /** CO_SET_NEW.PURC_LOT: Only Tag Entry has a lot box (:10133-10136). */
  purchaseLot: boolean;
  /** The user's own employee when Employee as User is on (CLEAR_DATA, :10164-10168). */
  employee: { empCode: string; empName: string } | null;
}
interface SavedOpening {
  vchNo: number;
  tags: number;
  tagNos: string[];
  version: string;
  notice?: string;
}
const n = (v: string) => vbVal(v); // Val(cell.Text), B338
const currentDate = () => todayLocal();
const gridCell = (row: number, column: number) => ({
  'data-grid-row': row,
  'data-grid-column': column,
});

function TagOpeningPage() {
  const { del, post, postCommand, put } = useScreenApi();
  const router = useRouter();
  const formKeys = desktopGlobalFormKeyActions((href) => router.push(href));
  const { coYear, lcCode } = useBusinessScope();
  const [coBook, setCoBook] = useState('');
  const [vchDate, setVchDate] = useState(currentDate);
  const [voucherLookup, setVoucherLookup] = useState('');
  const [loadedVchNo, setLoadedVchNo] = useState('');
  const [version, setVersion] = useState('');
  const [lines, setLines] = useState<Line[]>([blank()]);
  const [res, setRes] = useState<{ vchNo: number; tags: number; tagNos: string[] } | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  // P3: The loose-stock item code the opened tag draws its metal from.
  const [stockItCode, setStockItCode] = useState('');
  // G34: the employee box and the narration (tEmpCode, tVchDesc: TR_TAG_OPBL.cs:10893-10894).
  const [empCode, setEmpCode] = useState('');
  const [vchDesc, setVchDesc] = useState('');
  // U21: cboItType (TR_TAG_OPBL.cs:10137-10146) narrows the item help to Gold, Silver or All items.
  const [itemType, setItemType] = useState<'G' | 'S' | ''>('G');
  const itemTypeChosen = useRef(false);
  // U17: the stock item's name and balance (TR_TAG_OPBL.cs:12418-12432).
  const [stockItem, setStockItem] = useState<{
    itName: string;
    pcs: number;
    grossWt: number;
    netWt: number;
  } | null>(null);
  const [lotNo, setLotNo] = useState('');
  /** What stands beside the stock item: its balance (null), the lot's balance, or only its name. */
  const [stockShown, setStockShown] = useState<LotView | 'name' | null>(null);
  const [facts, setFacts] = useState(NO_FACTS);
  const [help, setHelp] = useState<{ kind: CellHelpKind; row: number; rows: HelpRow[] } | null>(
    null,
  );
  const [counters, setCounters] = useState<HelpRow[]>([]);
  /** Item names by code, for the line under the grid (lblItem, :8155). */
  const [itemNames, setItemNames] = useState<Record<string, string>>({});
  const [lotTouch, setLotTouch] = useState('');
  const [lotWestPrc, setLotWestPrc] = useState('');
  const loadedRef = useRef('');
  loadedRef.current = loadedVchNo;
  const [setup, setSetup] = useState<Setup | null>(null);
  const [labelFile, setLabelFile] = useState('');
  const [labelSkip, setLabelSkip] = useState('0');
  // U265: the saved voucher's number while the print choice (MS_PRINT) is up: BtnSave_Click keeps CurPrnVch, runs
  // CLEAR_DATA and calls BtnPrint_Click (TR_TAG_OPBL.cs:11133-11138), which checks the print right (:11281-11285) and opens
  // MS_PRINT (:11330). The label report prints once, whichever copies are ticked.
  const [printMenu, setPrintMenu] = useState<string | null>(null);
  const printedFor = useRef('');
  const { canPrint, canDelete, known: rightsKnown } = useFormRights('Inventory/Tag Opening');
  const settingsState = useCompanySettingsState(); // B407: a failed read is said, and Save waits
  const companyValues = settingsState.values;
  // The menu decides the book family: Tag Opening lists OPSTK books, Only Tag Entry (?mode=TAG GEN) TAG GEN books.
  const [tagGen, setTagGen] = useState(false);
  useEffect(() => {
    setTagGen(new URLSearchParams(window.location.search).get('mode')?.toUpperCase() === 'TAG GEN');
  }, []);
  const [notice, setNotice] = useState('');
  const command = useIdempotencyKey();
  const submitRef = useRef<HTMLButtonElement>(null);
  // TOP-037: the desktop reads the scale only while the gross weight cell is current (`if (MSG.Col != 14) continue;`, column
  // 14 is GrWt), so the row that owns the cursor is tracked and a reading is discarded elsewhere.
  const [scaleRow, setScaleRow] = useState<number | null>(null);
  // The desktop's image buttons act on the CURRENT grid row (TR_TAG_OPBL.cs:11941-12190), so the row that
  // last held focus owns the photograph. It sticks after blur so clicking the panel's own buttons does not
  // clear the selection.
  const [imageRow, setImageRow] = useState(0);
  const stoneRemoval = useStoneRowRemoval('tag-opening-stone-box');
  // The desktop opens the port on F1 in GrWt (WeightScal, :7714-7722) and reads from then on.
  const scaleAsked = useRef(false);
  const scale = useScaleCapture((text) => {
    if (scaleRow == null || !scaleAsked.current) return;
    setLine(scaleRow, 'grossWt', text);
  });

  /** F1 in GrWt: the scale, or for a company without one the sum of the hallmark weights (:7714-7728). */
  function readScale(i: number) {
    if (scale.settings?.enabled) {
      scaleAsked.current = true;
      if (scale.status !== 'reading') void scale.connect();
      return;
    }
    const line = lines[i];
    const sum =
      n(line?.hallmarkIdWt ?? '') +
      n(line?.hallmarkId2Wt ?? '') +
      n(line?.hallmarkId3Wt ?? '') +
      n(line?.hallmarkId4Wt ?? '');
    if (n(line?.hallmarkIdWt ?? '') !== 0) setLine(i, 'grossWt', weight3(sum));
  }
  const [cameraRequest, setCameraRequest] = useState(0);

  // Desktop parity: TR_TAG_OPBL's grid types every tag attribute inline.
  // MsUserKrTouchHide takes the karigar touch columns away from a non-admin (TR_TAG_OPBL.cs:5156-5172).
  const columnSettings = useMemo(() => {
    const settings = setup?.columns?.TAG_DETL ?? [];
    if (!setup?.hideKarigarTouch) return settings;
    return [
      ...settings.filter((column) => !KARIGAR_COLUMNS.includes(column.name)),
      ...KARIGAR_COLUMNS.map((name) => ({ name, newName: name, visible: false })),
    ];
  }, [setup]);
  // U227: the main row's columns as the company shows them, in the desktop's order (TR_TAG_OPBL.cs:5060-5230, :5385-5400).
  const columns = useMemo(() => visibleTagColumns(columnSettings), [columnSettings]);
  const work = useMemo<WorkContext>(() => {
    const hides = (name: string) =>
      columnSettings.some((column) => column.name === name && !column.visible);
    return {
      lbrWithGht: setup?.lbrWithGht ?? true,
      hiddenPurity: [
        ...(hides('Touch') ? (['touch'] as const) : []),
        ...(hides('West%') ? (['westPct'] as const) : []),
      ],
      mainMrpShown: columns.some((column) => column.key === 'mainMrp'),
    };
  }, [setup, columns, columnSettings]);
  const baseColumns = cellCount(columns);
  const cellOf = (key: string) => columns.find((column) => column.key === key)?.cell ?? -1;
  // A new row (CommPassAdd, :5452-5530): the company's labour type, the lot's touch, and the marked cells of the row above.
  const fresh = (above?: Line) =>
    newRow(setup?.lbrType || 'G', above, columns, { touch: lotTouch, westPct: lotWestPrc });
  // Enter after the last cell also puts the item of the row above in the new row's item box (:5504-5508).
  const appendRow = (withItemOfRowAbove: boolean) =>
    setLines((current) => {
      const above = current[current.length - 1];
      const row = fresh(above);
      return [...current, withItemOfRowAbove && above ? { ...row, itCode: above.itCode } : row];
    });
  // U227: Enter on GrWt hands the cursor to the stone grid and Esc gives it back (TR_TAG_OPBL.cs:8909-8990, :11440-11463).
  const { stoneRef, enterStoneGrid, onStoneKeyDown } = useStoneHandOff({
    imageRow,
    setImageRow,
    grossCell: cellOf('grossWt'),
    cellCount: baseColumns,
    fallback: () => submitRef.current?.focus(),
  });
  const handleGridKey = useGridKeyboard({
    rowCount: lines.length,
    columnCount: baseColumns,
    onAppendRow: () => appendRow(true),
    onRemoveRow: (row) => {
      void removeTagRow(row);
      return false;
    },
    // Esc in the grid goes to the employee box (TR_TAG_OPBL_KeyDown, :11248-11256).
    onEscape: () => leaveForm() || focusLabel('Employee Code'),
  });
  // U18: Enter on the last cell of the last row saves the voucher when the settings say so (MsTagVchAutoSave,
  // TempSave) and prints that row's label (MsTagRowAutoPrint, TagLastRowPrint): TR_TAG_OPBL.cs:9105-9114.
  const lastColumn = baseColumns - 1;
  const onGridKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
    // Enter on a weight in GrWt hands the cursor to the stone grid of the row (TR_TAG_OPBL.cs:8909-8990).
    if (event.key === 'Enter' && !event.shiftKey && !event.ctrlKey && !event.altKey) {
      const cell = (event.target as HTMLElement).closest('[data-grid-row]');
      const row = Number(cell?.getAttribute('data-grid-row'));
      if (cell && Number(cell.getAttribute('data-grid-column')) === cellOf('grossWt')) {
        // A GrWt of 0 keeps the cursor, unless the item is sold by the piece (:8781-8785).
        if (n(lines[row]?.grossWt ?? '') === 0 && lines[row]?.rateType !== 'P') {
          event.preventDefault();
          (event.target as HTMLInputElement).select();
          return;
        }
        if (enterStoneGrid(row)) {
          event.preventDefault();
          return;
        }
      }
      // Enter on a HuId goes to its weight box under the grid (:8773-8779).
      if (
        cell &&
        Number(cell.getAttribute('data-grid-column')) === cellOf('hallmarkId') &&
        lines[row]?.hallmarkId.trim()
      ) {
        event.preventDefault();
        focusLabel('Tag HuWt');
        return;
      }
    }
    if (event.key === 'Enter' && setup && (setup.autoSave || setup.autoRowPrint)) {
      const cell = (event.target as HTMLElement).closest('[data-grid-row]');
      const row = Number(cell?.getAttribute('data-grid-row'));
      const column = Number(cell?.getAttribute('data-grid-column'));
      if (cell && row === lines.length - 1 && column === lastColumn && lines[row]?.itCode) {
        event.preventDefault();
        void (async () => {
          const saved = setup.autoSave ? await submit(undefined, 'keep') : null;
          if (setup.autoRowPrint) {
            const vchNo = saved ? String(saved.vchNo).padStart(5, '0') : loadedVchNo;
            if (vchNo) await printVoucher(row + 1, vchNo);
          }
        })();
        return;
      }
    }
    handleGridKey(event);
    gridArrow(event); // TOP-049: the arrows go from cell to cell (:7876-7984).
  };
  /** TOP-085: Esc closes the form while the grid is as it was opened (:11247-11250); true when it did. */
  const openedLines = useRef('');
  /** The header as the voucher was opened: Tag Re Number works on the saved voucher and opens it again. */
  const openedHeader = useRef('');
  const headerText = (values: string[]) => JSON.stringify(values.map((value) => value.trim()));
  function leaveForm(): boolean {
    const now = lines.filter((line) => line.itCode.trim()).map(lineInput);
    if (now.length && JSON.stringify(now) !== openedLines.current) return false;
    closeToHome(router);
    return true;
  }
  /** Exel (BtnExel_Click, :12633-12981; TOP-087): the grid as it stands, every column with its caption. */
  async function exportSheet() {
    try {
      const value = (line: Line, key: (typeof TAG_COLUMNS)[number]['key'], numeric: boolean) => {
        const text = key === 'fine' ? weight3(rowFine(line)) : String(line[key] ?? '');
        return numeric && text.trim() ? Number(text) : text;
      };
      const sheet = await post<{ fileName: string; contentType: string; data: string }>(
        '/stock/tag-opening/excel',
        {
          headers: ['SrNo', ...TAG_COLUMNS.map((column) => column.desktopName)],
          rows: lines
            .filter((line) => line.itCode.trim())
            .map((line, i) => [
              i + 1,
              ...TAG_COLUMNS.map((column) => value(line, column.key, column.numeric)),
            ]),
        },
      );
      const bytes = Uint8Array.from(atob(sheet.data), (char) => char.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([bytes], { type: sheet.contentType }));
      const link = document.createElement('a');
      link.href = url;
      link.download = sheet.fileName;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      setErr(errorText(error));
    }
  }
  const updateLine = (i: number, change: (line: Line, lines: Line[]) => Line) =>
    setLines((ls) => ls.map((l, j) => (j === i ? change(l, ls) : l)));
  const setLine = (i: number, k: keyof Line, v: string) =>
    updateLine(i, (l) => editCell(l, k, v, work));
  const itemFacts = (code: string) =>
    get<ItemFacts | null>(
      `/stock/tag-opening/items?${scopeQuery}&itCode=${encodeURIComponent(code)}`,
    );
  // B33, TOP-024, TOP-026: the item entered in a row (TR_TAG_OPBL.cs:8015-8140): a saved tag stays in its item group; a new
  // one takes its number at once and the master's labour, touch and wastage in its blank cells.
  async function takeItem(i: number, code: string) {
    if (!code) return;
    const line = lines[i];
    if (line && leavesGroup(line, code)) {
      updateLine(i, (l) => ({ ...l, itCode: l.savedItCode }));
      setErr(ITEM_GROUP_CHANGE);
      focusLabel(`Item code row ${i + 1}`);
      return;
    }
    try {
      const item = await itemFacts(code);
      if (!item) return;
      setItemNames((names) => ({ ...names, [item.itCode]: item.itName }));
      updateLine(i, (l, all) =>
        l.itCode === item.itCode
          ? withItem(all, i, item, setup?.lbrType || 'G', columns, work, line)
          : l,
      );
    } catch {
      // The proposal is a convenience; a failed read leaves the row as typed.
    }
  }
  // U227: a labour code picked in LCode fills the cell its category names and works the row out (TR_TAG_OPBL.cs:8993-9062).
  const pickLabourCode = (i: number, picked: LookupRow) =>
    setLines((ls) =>
      ls.map((l, j) =>
        j === i ? { ...l, ...labourPickCells(l, picked, setup?.lbrWithGht ?? true) } : l,
      ),
    );
  // G103: the stone grid's columns and the branches they decide (CommPassTotal_Idtl, TR_TAG_OPBL.cs:4704-4957).
  const stoneSettings = useMemo(() => setup?.columns?.TAG_IDTL ?? [], [setup]);
  const stoneBranches = useMemo(() => tagStoneColumns(stoneSettings), [stoneSettings]);
  const stoneFields = useMemo(() => {
    const hidden = new Set(stoneSettings.filter((c) => !c.visible).map((c) => c.name));
    return TAG_STONE_COLUMNS.filter(([, name]) => !hidden.has(name)).map(([field]) => field);
  }, [stoneSettings]);
  /** The tag row after its stones changed: stone row `index` worked out, the totals carried, then the tag's own
   *  fine and labour follow the new weights (CommPassTotal after CommPassTotal_Idtl, :4920-4957, :8978). */
  const withStones = (l: Line, index: number): Line => {
    const next = applyStones(withGrossApplied(l), index, stoneBranches);
    if (next.netWt === l.netWt && next.karigarNetWt === l.karigarNetWt) return next;
    const amount = labourAmount(next, setup?.lbrWithGht ?? true);
    return {
      ...next,
      fineWt: '',
      karigarFine: '',
      ...(amount !== undefined ? { lbrAmt: amount } : {}),
    };
  };
  const updateStones = (i: number, index: number, stones?: SubDetailRow[]) =>
    setLines((ls) =>
      ls.map((l, j) => (j === i ? withStones(stones ? { ...l, stones } : l, index) : l)),
    );
  // Leaving a cell works the row out (CommPassTotal, TR_TAG_OPBL.cs:6290-7040). Leaving LsWt or KrOthWt first lets the
  // stone totals stand over them (:5917-5921).
  const leaveRow = (i: number, field?: keyof Line) =>
    updateLine(i, (l) =>
      leaveCell(
        (field === 'lessWt' || field === 'karigarOthWt') && l.stones?.length ? withStones(l, 0) : l,
        work,
      ),
    );
  const scopeQuery = `coBook=${encodeURIComponent(coBook)}&coYear=${encodeURIComponent(coYear)}&lcCode=${encodeURIComponent(lcCode)}`;
  // B18: Ctrl+D on a row (TR_TAG_OPBL.cs:7671-7730): the desktop asks first, then, for a saved tag, refuses an
  // operator without the delete right ("You Have No Rights.....") and a tag another voucher issued; otherwise the row
  // goes with its stones and the desktop says to save. The row stays when refused. The desktop empties the row and keeps the
  // cursor in its cell (:7596-7615); the row below moves up here, so the cursor stands in that cell of it.
  async function removeTagRow(row: number) {
    const line = lines[row];
    const cell = document.activeElement?.closest<HTMLElement>('[data-grid-column]');
    const grid = cell?.closest<HTMLElement>('tbody');
    if (!line || !window.confirm(ROW_REMOVE_CONFIRM)) return;
    setErr('');
    if (loadedVchNo) {
      try {
        const use = await get<{ used: boolean; message?: string }>(
          `/stock/tag-opening/${encodeURIComponent(loadedVchNo)}/tag-use?${scopeQuery}&tagNo=${encodeURIComponent(line.tagNo)}&vchSrno=${line.vchSrno}`,
        );
        if (use.used) {
          setErr(use.message ?? '');
          return;
        }
      } catch (error) {
        setErr(error instanceof ApiError && error.status === 403 ? NO_RIGHTS : errorText(error));
        return;
      }
    }
    // The row is gone from the page before the cursor is put in the next one.
    flushSync(() =>
      setLines((current) =>
        current.length > 1 ? current.filter((_, index) => index !== row) : [fresh()],
      ),
    );
    setNotice(ROW_REMOVED);
    if (grid)
      focusAfterRender(
        grid,
        Math.min(row, Math.max(0, lines.length - 2)),
        Number(cell?.dataset.gridColumn),
      );
  }
  useEffect(() => {
    if (!coBook || !coYear || !lcCode) return;
    let live = true;
    get<Setup>(`/stock/tag-opening/setup?${scopeQuery}`)
      .then((value) => {
        if (!live) return;
        setSetup(value);
        setEmpCode((code) => code || (loadedRef.current ? '' : (value.employee?.empCode ?? '')));
        setLines((ls) => withCompanyLabour(ls, value.lbrType));
        // The company's metal opens the combo (TR_TAG_OPBL.cs:10140-10147) unless the operator already chose.
        if (!itemTypeChosen.current) setItemType(value.metalType === 'S' ? 'S' : 'G');
        setLabelFile(value.defaultLabelFile || value.labelFiles?.[0] || '');
      })
      .catch((error) => live && setErr(errorText(error)));
    return () => {
      live = false;
    };
  }, [coBook, coYear, lcCode, scopeQuery]);
  // The counters of the location: Enter on a code that is not one of them opens their help (:8748-8771).
  useEffect(() => {
    if (!coBook) return;
    let live = true;
    get<HelpRow[]>(`/stock/tag-opening/items?${scopeQuery}&kind=counter`)
      .then((found) => live && setCounters(found))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [coBook, scopeQuery]);
  // TOP-012: the name of the item under the cursor, also for a voucher read back.
  const currentItem = lines[imageRow]?.itCode ?? '';
  useEffect(() => {
    if (!currentItem || itemNames[currentItem] !== undefined || !coBook) return;
    let live = true;
    const timer = setTimeout(() => {
      itemFacts(currentItem)
        .then((item) => {
          if (live) setItemNames((names) => ({ ...names, [currentItem]: item?.itName ?? '' }));
        })
        .catch(() => {});
    }, 300);
    return () => {
      live = false;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentItem, coBook, scopeQuery]);
  /** Opens a cell's help (MS_HELP) over its rows. */
  async function openCellHelp(kind: CellHelpKind, row: number) {
    try {
      const itCode = encodeURIComponent(lines[row]?.itCode ?? '');
      setHelp({
        kind,
        row,
        rows: await get<HelpRow[]>(
          `/stock/tag-opening/items?${scopeQuery}&kind=${kind}&itCode=${itCode}`,
        ),
      });
    } catch (error) {
      setErr(errorText(error));
    }
  }
  function endCellHelp(picked?: HelpRow) {
    if (!help) return;
    const { kind, row } = help;
    setHelp(null);
    if (picked && kind === 'lot') {
      // :13028-13035: the lot, its stock item and its balance; the next Enter brings its touch.
      setLotNo(String(picked.code));
      setStockItCode(String(picked.itCode));
    } else if (picked) updateLine(row, (l) => withHelpPick(l, kind, picked, work));
    const cell = { counter: 'tblCode', karigar: 'karigarName', design: 'designNo', order: 'ordNo' };
    setTimeout(
      () => focusLabel(kind === 'lot' ? 'Lot No' : `Tag opening ${cell[kind]} row ${row + 1}`),
      0,
    );
  }
  /** Enter in the lot box (tLotNo_KeyDown, :12983-13082; TOP-011, OTE-008). */
  async function enterLot() {
    if (!lotNo.trim()) return focusLabel('Lot Touch');
    try {
      const lot = await get<LotView | null>(
        `/stock/tag-opening/items?${scopeQuery}&lot=${encodeURIComponent(lotNo.trim())}`,
      );
      if (!lot) return void openCellHelp('lot', 0);
      setStockItem({
        itName: lot.itName || (stockItem?.itName ?? ''),
        pcs: lot.pcs,
        grossWt: lot.grossWt,
        netWt: lot.netWt,
      });
      if (!lot.itCode) return;
      setStockShown(lot);
      setStockItCode(lot.itCode);
      if (lot.source) {
        const touch = lot.source.touch.toFixed(2);
        const west = lot.source.westPct.toFixed(2);
        const { karigar } = lot.source;
        setLotTouch(touch);
        setLotWestPrc(west);
        // Row 1 of a new voucher takes them with the karigar's short name (:13057-13062).
        updateLine(0, (l) =>
          l.vchSrno
            ? l
            : {
                ...l,
                karigarTouch: touch,
                karigarWestPct: west,
                karigarFine: '',
                karigarName: karigar,
              },
        );
      }
      focusFirstItemCode();
    } catch (error) {
      setErr(errorText(error));
    }
  }
  // U17: tItName, nPcs, nitGwt and nItNwt follow the stock item code (TR_TAG_OPBL.cs:12384-12432).
  useEffect(() => {
    const code = stockItCode.trim();
    if (!tagGen || !code || !coBook || !coYear || !lcCode) {
      setStockItem(null);
      return;
    }
    let live = true;
    get<typeof stockItem>(
      `/stock/tag-opening/items?${scopeQuery}&itCode=${encodeURIComponent(code)}&vchDate=${encodeURIComponent(vchDate)}`,
    )
      .then((value) => live && setStockItem(value))
      .catch(() => live && setStockItem(null));
    return () => {
      live = false;
    };
  }, [tagGen, stockItCode, vchDate, coBook, coYear, lcCode, scopeQuery]);
  const balance =
    stockShown === 'name'
      ? null
      : stockShown && stockShown.itCode === stockItCode.trim()
        ? stockShown
        : stockItem;
  const errorText = (error: unknown) =>
    error instanceof ApiError
      ? error.body?.detail || error.body?.message || error.body?.error || error.message
      : 'failed';

  const focusLabel = (label: string) => {
    const box = document.querySelector<HTMLInputElement>(`[aria-label="${label}"]`);
    box?.focus();
    box?.select?.();
  };

  /** U284: grid row 1 ItCode, where an accepted Stock Item Code sends the cursor (NextDm TR_TAG_OPBL.cs:12212-12221). */
  const focusFirstItemCode = () =>
    document.querySelector<HTMLInputElement>('[aria-label="Item code row 1"]')?.focus();

  function newVoucher() {
    setLoadedVchNo('');
    setVersion('');
    next.reset(loadedVchNo ? '' : next.nextNo); // CLEAR_DATA writes the next number again
    setVchDate(currentDate());
    setLines([blank(setup?.lbrType || 'G')]);
    setFacts(NO_FACTS);
    setImageRow(0);
    setStockItCode('');
    setStockShown(null);
    // CLEAR_DATA fills the user's own employee again (:10164-10168; TOP-009).
    setEmpCode(setup?.employee?.empCode ?? '');
    setVchDesc('');
    setLotNo('');
    setLotTouch('');
    setLotWestPrc('');
    setRes(null);
    setErr('');
    setNotice('');
  }

  async function openVoucher(requested: string): Promise<boolean> {
    const vchNo = requested.trim();
    if (!vchNo) return false;
    setBusy(true);
    setErr('');
    setNotice('');
    try {
      const view = await get<any>(`/stock/tag-opening/${encodeURIComponent(vchNo)}?${scopeQuery}`);
      setLoadedVchNo(String(view.voucherNo));
      setVersion(String(view.version ?? ''));
      setVoucherLookup(String(view.voucherNo));
      setVchDate(String(view.vchDate));
      // TR_TAG_OPBL.cs:10398 reloads the stock item (BAR_DATA.STK_IT_CODE) with the voucher.
      setStockItCode(String(view.stockItCode ?? ''));
      setEmpCode(String(view.empCode ?? ''));
      setVchDesc(String(view.vchDesc ?? ''));
      setFacts({
        lockDate: String(view.lockDate ?? ''),
        userDelete: view.userDelete === true,
        sold: view.sold === true,
      });
      // :10211-10218: the lot, and the touch and wastage it was received with.
      setLotNo(String(view.lotNo ?? ''));
      // Beside a saved voucher the stock item shows by name alone (:10219-10225; OTE-007).
      setStockShown('name');
      const openedTouch = view.lotSource ? Number(view.lotSource.touch).toFixed(2) : '';
      const openedWest = view.lotSource ? Number(view.lotSource.westPct).toFixed(2) : '';
      setLotTouch(openedTouch);
      setLotWestPrc(openedWest);
      // Every field the API returns goes back into the row (G214): copying only the 15 visible columns made an
      // unchanged save blank the other 50 (hallmark ids, karigar costing, JDT weights, order and mfg links).
      const loaded = (view.lines ?? []).map((line: any): Line => fromSaved(line));
      openedHeader.current = headerText([
        String(view.vchDate),
        String(view.empCode ?? ''),
        String(view.vchDesc ?? ''),
        String(view.stockItCode ?? ''),
        String(view.lotNo ?? ''),
        openedTouch,
        openedWest,
      ]);
      openedLines.current = JSON.stringify(
        loaded.filter((line: Line) => line.itCode.trim()).map(lineInput),
      );
      setLines(loaded.length ? loaded : [blank(setup?.lbrType || 'G')]);
      setImageRow(0);
      setRes(null);
      return true;
    } catch (error) {
      setErr(errorText(error));
      return false;
    } finally {
      setBusy(false);
    }
  }

  useVoucherZoom({
    ready: !!coBook,
    book: coBook,
    setBook: setCoBook,
    load: (vchNo) => openVoucher(vchNo),
  });

  async function loadVoucher() {
    if (next.isNext(voucherLookup)) return; // the book's next number is the new entry (B38)
    await openVoucher(voucherLookup);
  }

  // B38: a new voucher shows the book's next number as Voucher No's value (CLEAR_DATA, TR_TAG_OPBL.cs). A saved voucher stays
  // open to show its generated tag numbers (B34), so the next number is read again when New or Delete clears it.
  const next = useSaleNextNumber(coBook, loadedVchNo, res?.vchNo, setVoucherLookup, 'BAR_DATA');
  // N172 (G179): the voucher number box's F1, Up, Down and Enter (tVchNo_KeyDown, TR_TAG_OPBL.cs:11879).
  const numberKeys = useVoucherNumberKeys({
    table: 'BAR_DATA',
    book: coBook,
    value: voucherLookup,
    open: (vchNo) => (next.isNext(vchNo) ? Promise.resolve(true) : openVoucher(vchNo)),
    fresh: newVoucher,
  });

  async function removeVoucher() {
    if (!loadedVchNo) return;
    // TOP-083: the Lock Date, the right and a sold tag are said before the question (:11171-11194).
    const refused =
      // B394: rights not known (a lost /me answer): the right is not checked, the route decides (lib/voucherRefusal).
      voucherDeleteRefusal({ ...facts, vchDate, canDelete, rightsKnown }) ??
      (facts.sold ? DELETE_SOLD : null);
    if (refused) return setErr(refused);
    if (!window.confirm(DELETE_CONFIRM)) return;
    setBusy(true);
    setErr('');
    try {
      await del(
        `/stock/tag-opening/${encodeURIComponent(loadedVchNo)}?${scopeQuery}&expectedVersion=${encodeURIComponent(version)}`,
      );
      newVoucher();
      setNotice(DELETE_DONE);
    } catch (error) {
      setErr(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  /**
   * Save. `after` is what follows a good save: `clear` is BtnSave_Click (TR_TAG_OPBL.cs:11133-11138: CLEAR_DATA, the next
   * number, then the print choice; U265); `keep` is the row auto-save of U18 (TempSave), which keeps the voucher open.
   */
  async function submit(
    e?: React.FormEvent,
    after: 'clear' | 'keep' = 'clear',
  ): Promise<SavedOpening | null> {
    e?.preventDefault();
    const settingsBlock = companySettingsSaveBlock(settingsState); // B407: Save waits on the settings
    if (settingsBlock) setErr(settingsBlock);
    if (settingsBlock) return null;
    setErr('');
    setRes(null);
    setBusy(true);
    try {
      const body = {
        expectedVersion: loadedVchNo ? version : undefined,
        stockItCode: tagGen ? stockItCode.trim() || undefined : undefined,
        // G35: a new voucher is saved under the typed Vch No (TR_TAG_OPBL.cs:10748, :10887).
        vchNo: loadedVchNo ? undefined : voucherLookup.trim() || undefined,
        empCode: empCode.trim() || undefined,
        vchDesc: vchDesc.trim() || undefined,
        // Sent blank too: a lot left out keeps the voucher's (OTE-013).
        lotNo: lotNo.trim(),
        lotTouch: n(lotTouch),
        lotWestPrc: n(lotWestPrc),
        coBook: coBook || undefined,
        coYear,
        lcCode,
        vchDate,
        lines: lines.filter((line) => line.itCode).map(lineInput),
      };
      const saved = loadedVchNo
        ? await put<SavedOpening>(`/stock/tag-opening/${encodeURIComponent(loadedVchNo)}`, body)
        : await postCommand<SavedOpening>('/stock/tag-opening', body, command.key);
      const savedNo = String(saved.vchNo).padStart(5, '0');
      if (!loadedVchNo) command.renew();
      if (after === 'clear') {
        // TOP-078: a voucher a report opened closes with its save (:11129-11134).
        if (openedByZoom()) {
          closeZoomed(router);
          return saved;
        }
        // U265: CLEAR_DATA (next Vch No, the date back to today, an empty grid), then BtnPrint_Click for the saved voucher
        // (TR_TAG_OPBL.cs:11133-11138). The web names the saved voucher and its tag numbers under the form (B34).
        newVoucher();
        // B38: the box holds the next number at once, not blank until the book is read again (TR_TAG_OPBL CLEAR_DATA).
        next.clear(saved.vchNo);
        setRes(saved);
        if (saved.notice) setNotice(saved.notice);
        if (canPrint) {
          printedFor.current = '';
          setPrintMenu(savedNo);
        } else setErr('You Have No Print Rights.....'); // TR_TAG_OPBL.cs:11281-11285
        return saved;
      }
      setLoadedVchNo(savedNo);
      setVoucherLookup(savedNo);
      setVersion(saved.version);
      // B34: the generated tag numbers show in the grid after the auto-save, so the voucher is read back; the grid then
      // carries the numbers and their tag ids.
      await openVoucher(savedNo);
      setRes(saved);
      // The number another voucher took is replaced with the desktop's message (TR_TAG_OPBL.cs:10833).
      if (saved.notice) setNotice(saved.notice);
      return saved;
    } catch (error) {
      const message = errorText(error);
      setErr(message);
      if (message === COUNTER_REQUIRED) {
        const row = lines.findIndex((line) => line.itCode && !line.tblCode.trim());
        if (row >= 0)
          document
            .querySelector<HTMLInputElement>(`[aria-label="Tag opening tblCode row ${row + 1}"]`)
            ?.focus();
      }
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function setDefaultLabelFile() {
    if (!labelFile) return;
    setBusy(true);
    setErr('');
    try {
      await post(`/stock/tag-opening/default-file?${scopeQuery}`, { file: labelFile });
      setNotice(DEFAULT_SET);
    } catch (error) {
      setErr(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  async function printVoucher(srNo?: number, vchNo: string = loadedVchNo) {
    if (!vchNo) return;
    setBusy(true);
    setErr('');
    try {
      const rendered = await post<any>(
        `/stock/tag-opening/${encodeURIComponent(vchNo)}/print?${scopeQuery}`,
        { labelSkip, labelFile, srNo, printer: labelPrinterRequest(readLabelPrinter()) },
      );
      const html = typeof rendered === 'string' ? rendered : String(rendered?.error ?? '');
      const previewUrl = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
      window.open(previewUrl, '_blank', 'noopener,noreferrer');
      window.setTimeout(() => URL.revokeObjectURL(previewUrl), 60_000);
    } catch (error) {
      setErr(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="desk-form desk-tagop">
      <FormKeyHints actions={formKeys} />
      <h1>{tagGen ? 'Only Tag Entry' : 'Tag Opening'}</h1>
      <CompanySettingsAlert status={settingsState.status} />
      {notice && (
        <div className="msg ok" role="status">
          {notice}
        </div>
      )}
      {/* U265: the print choice sits at the top, where it is seen at 1366x768. */}
      {printMenu && (
        <SaleReturnPrintMenu
          duplicate={companyFlag(companyValues, 'DUP_PRINT', 'N')}
          onPrint={() => {
            // One label run per menu: the label report has no copy caption (TR_TAG_OPBL.cs:11336-11372).
            if (printedFor.current === printMenu) return;
            printedFor.current = printMenu;
            void printVoucher(undefined, printMenu);
          }}
          onExit={() => {
            setPrintMenu(null);
            // CLEAR_DATA leaves the cursor in Vch No with the next number selected (Q-tagop-after-desk.png).
            const box = document.querySelector<HTMLInputElement>('[aria-label="Voucher No"]');
            box?.focus();
            box?.select();
          }}
        />
      )}
      <form
        onSubmit={submit}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && !event.defaultPrevented && leaveForm())
            event.preventDefault();
        }}
      >
        <div className="panel">
          <div className="row tagop-type">
            <div className="field">
              <label>It Type</label>
              <select
                aria-label="Item Type"
                value={itemType}
                onChange={(e) => {
                  itemTypeChosen.current = true;
                  setItemType(e.target.value as 'G' | 'S' | '');
                }}
                onKeyDown={(e) => {
                  // U265, cboItType_KeyDown (TR_TAG_OPBL.cs:12561-12597): Only Tag Entry tabs on to the stock item code
                  // (tItCode, TabIndex 4); Tag Opening enters grid row 1 at ItCode (MSG.Col = 2, MSG_EnterCell).
                  if (e.key !== 'Enter' || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
                  e.preventDefault();
                  document
                    .querySelector<HTMLInputElement>(
                      `[aria-label="${tagGen ? 'Stock Item Code' : 'Item code row 1'}"]`,
                    )
                    ?.focus();
                }}
              >
                <option value="G">Gold</option>
                <option value="S">Silver</option>
                <option value="">All</option>
              </select>
            </div>
            {tagGen && (
              <>
                <div
                  className="field"
                  onKeyDown={(e) => {
                    // U284: Enter on a code already accepted (the box shows its stock item) goes to grid row 1 ItCode.
                    if (e.key !== 'Enter' || e.defaultPrevented || e.ctrlKey || e.metaKey) return;
                    if (!stockItCode.trim() || !stockItem) return;
                    e.preventDefault();
                    e.stopPropagation();
                    focusFirstItemCode();
                  }}
                >
                  <label>Stock Item Code</label>
                  {/* tItCode_KeyDown (TR_TAG_OPBL.cs:12375-12435): a code ITEM_MAST does not have, blank included, opens the item help (B141).
                      U284: a code found moves to grid row 1 ItCode (MSG.Col = 2, MSG.Row = 1, MSG_EnterCell; NextDm
                      TR_TAG_OPBL.cs:12212-12221); a pick from the help leaves the cursor in the box (tItCode.Focus(), :12200). */}
                  <LookupPicker
                    entity="items"
                    searchPath={`/stock/tag-opening/items?${scopeQuery}&itType=${itemType}`}
                    ariaLabel="Stock Item Code"
                    value={stockItCode}
                    onChange={(code) => {
                      setStockShown(null);
                      setStockItCode(code);
                    }}
                    onPick={() => focusFirstItemCode()}
                    onHelpPick={() => {}}
                    advanceOnPick={false}
                    style={{ width: 120 }}
                    required
                  />
                </div>
                {stockItem && (
                  // tItName, nPcs, nitGwt and nItNwt (TR_TAG_OPBL.cs:10124-10132): shown for this book, never typed.
                  <div className="field" data-testid="tag-opening-stock-item">
                    <label>Stock Item</label>
                    <div style={{ display: 'flex', gap: 4 }}>
                      {(
                        [
                          ['Stock Item Name', stockItem.itName, 200],
                          ['Stock Item Pcs', String(balance?.pcs ?? ''), 47],
                          ['Stock Item GrWt', balance?.grossWt.toFixed(3) ?? '', 76],
                          ['Stock Item NetWt', balance?.netWt.toFixed(3) ?? '', 74],
                        ] as const
                      ).map(([name, value, width], at) => (
                        <input
                          key={name}
                          aria-label={name}
                          title={name}
                          value={value}
                          readOnly
                          tabIndex={-1}
                          style={{ width, textAlign: at ? 'right' : undefined }}
                        />
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
          <div className="row tagop-vch">
            <div className="field">
              <label>Vch No</label>
              <input
                aria-label="Voucher No"
                value={voucherLookup}
                onChange={(e) => next.type(e.target.value)}
                onKeyDown={numberKeys.onKeyDown}
              />
            </div>
            <button type="button" className="ghost" disabled={busy} onClick={loadVoucher}>
              Load
            </button>
            <VoucherNumberNote note={numberKeys.note} />
            {loadedVchNo && (
              <span className="msg ok" data-testid="tag-opening-loaded">
                Loaded #{loadedVchNo}
              </span>
            )}
            <div className="field">
              <label htmlFor="tag-opening-vch-date">Vch Date</label>
              <DesktopDateInput
                bare
                id="tag-opening-vch-date"
                label="Date"
                value={vchDate}
                coYear={coYear}
                inputRef={numberKeys.dateRef}
                onChange={setVchDate}
                // U265: mVchDate_KeyDown sends Tab after a good date (TR_TAG_OPBL.cs:11928-11935), to It Type (cboItType,
                // TabIndex 2 after mVchDate's 1).
                onAdvance={() =>
                  document.querySelector<HTMLSelectElement>('[aria-label="Item Type"]')?.focus()
                }
              />
            </div>
            <div className="field">
              <label>Book</label>
              {/* B123: Enter on the book moves on to the next box and never submits the form (the desktop's header boxes
                  send Tab on Enter, TR_TAG_OPBL.cs:11928-11935). */}
              <span
                onKeyDown={(e) => {
                  if (e.key !== 'Enter') return;
                  e.preventDefault();
                  e.stopPropagation();
                  focusLabel(
                    ['Lot No', 'Lot Touch'].find((label) =>
                      document.querySelector(`[aria-label="${label}"]`),
                    ) ?? 'Employee Code',
                  );
                }}
              >
                <BookSelect
                  value={coBook}
                  disabled={!!loadedVchNo}
                  onChange={setCoBook}
                  preferred={tagGen ? 'TGN' : 'TOP'}
                  mainBooks={tagGen ? ['TAG GEN'] : ['OPSTK', 'TAG OPENING']}
                />
              </span>
            </div>
            {/* TOP-010: the lot box is Only Tag Entry's, for a company that keeps purchase lots (:10133-10136); its touch
                and wastage stand on both menus unless the karigar touch is hidden from the user (:9955-9966). */}
            {tagGen && setup?.purchaseLot && (
              <div className="field">
                <label>Lot No</label>
                <input
                  aria-label="Lot No"
                  value={lotNo}
                  maxLength={10} // tLotNo, TR_TAG_OPBL.cs:3712
                  onChange={(e) => setLotNo(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
                    if (e.key !== 'Enter' && e.key !== 'F1') return;
                    e.preventDefault();
                    e.stopPropagation();
                    if (e.key === 'F1') void openCellHelp('lot', 0);
                    else void enterLot();
                  }}
                />
              </div>
            )}
            {!setup?.hideKarigarTouch && (
              <>
                <div className="field">
                  <label>Lot Touch</label>
                  <input
                    aria-label="Lot Touch"
                    value={lotTouch}
                    onChange={(e) => setLotTouch(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label>Lot Wastage %</label>
                  <input
                    aria-label="Lot Wastage %"
                    value={lotWestPrc}
                    onChange={(e) => setLotWestPrc(e.target.value)}
                  />
                </div>
              </>
            )}
          </div>
          <div className="row tagop-foot">
            <div className="field">
              <label>Employee</label>
              <LookupPicker
                entity="employees"
                ariaLabel="Employee Code"
                value={empCode}
                onChange={setEmpCode}
                style={{ width: 80 }}
                required
              />
            </div>
            <div className="field" style={{ flex: 1 }}>
              <label>Vch Desc</label>
              <input
                aria-label="Narration"
                value={vchDesc}
                maxLength={100} // tVchDesc, TR_TAG_OPBL.cs:3492
                onChange={(e) => setVchDesc(e.target.value)}
                style={{ width: '100%' }}
              />
            </div>
          </div>
          <div className="row tagop-print">
            <div className="field">
              <label>Print file Name</label>
              <select
                aria-label="Print file Name"
                value={labelFile}
                onChange={(e) => setLabelFile(e.target.value)}
              >
                {(setup?.labelFiles ?? []).map((file) => (
                  <option key={file} value={file}>
                    {file}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>Lable Skip</label>
              <input
                aria-label="Lable Skip"
                value={labelSkip}
                onChange={(e) => setLabelSkip(e.target.value)}
              />
            </div>
            <button type="button" disabled={busy || !labelFile} onClick={setDefaultLabelFile}>
              Set
            </button>
            <button
              type="button"
              disabled={busy || !loadedVchNo}
              onClick={() => void printVoucher()}
            >
              Print
            </button>
          </div>
        </div>
        <fieldset
          className="panel"
          aria-label="Opening tag details"
          // U02: the form fits 1366x768. What does not fit above the Employee line scrolls in this box.
          style={{
            overflow: 'auto',
            minWidth: 0,
            border: 0,
            padding: 0,
            margin: 0,
            maxHeight: 'max(180px, calc(100vh - 250px))',
          }}
        >
          <div className="toolbar" style={{ marginBottom: 6 }}>
            <h2 style={{ margin: 0 }}>Opening Tags</h2>
            <span className="spacer" />
            {/* Weighing scale, replicating TR_TAG_OPBL's reader. Never fabricates a reading: when the
                port is off, the browser lacks WebSerial, or no port is granted, the operator types the
                weight exactly as they would with an unplugged scale. */}
            <span className="muted" style={{ marginLeft: 12 }} data-testid="scale-status">
              Scale: {scale.status}
              {scale.lastReading ? ` · ${scale.lastReading}` : ''}
            </span>
            {scale.status === 'reading' ? (
              <button type="button" className="ghost" onClick={() => void scale.disconnect()}>
                Disconnect scale
              </button>
            ) : (
              <button
                type="button"
                className="ghost"
                data-testid="scale-connect"
                disabled={scale.status === 'disabled' || scale.status === 'unsupported'}
                title={scale.message || 'Connect a CH340 weighing scale over WebSerial'}
                onClick={() => void scale.connect()}
              >
                Connect scale
              </button>
            )}
          </div>
          {/* B448: the tags scroll in a box as high as the desktop's grid (MSG 1158x220, TR_TAG_OPBL.cs:3320), so the
              tags entered before stay in sight; its captions and its total line (MSG_TOT) stay too. */}
          <div
            data-testid="tag-opening-box"
            style={{
              overflow: 'auto',
              maxHeight: 'max(220px, calc(100vh - 548px))',
              ...{ scrollPaddingTop: 28, scrollPaddingBottom: 28 },
            }}
          >
            <table className="grid tight">
              <thead>
                <tr>
                  <th className="sr">Sr</th>
                  {columns.map((column) => (
                    <th key={column.key} className={column.numeric ? 'num' : undefined}>
                      {column.caption}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody data-testid="tag-opening-grid" onKeyDown={onGridKeyDown}>
                {lines.map((line, i) => (
                  <tr key={`${line.vchSrno ?? 'new'}-${i}`}>
                    <td className="sr muted">{i + 1}</td>
                    <TagRowCells
                      columns={columns}
                      line={line}
                      row={i}
                      fine={weight3(rowFine(line))}
                      itemSearchPath={`/stock/tag-opening/items?${scopeQuery}&itType=${itemType}`}
                      gridCell={gridCell}
                      onChange={(key, value) => setLine(i, key, value)}
                      onItemPick={(picked) => void takeItem(i, String(picked.code ?? ''))}
                      onLabourPick={(picked) => pickLabourCode(i, picked)}
                      onFocusCell={(key) => {
                        // TR_TAG_OPBL reads the scale only while the gross-weight cell is current; the image and stone
                        // panels follow the row the cursor is on.
                        if (key === 'grossWt') setScaleRow(i);
                        setImageRow(i);
                      }}
                      onBlurCell={(key) => {
                        if (key === 'grossWt')
                          setScaleRow((current) => (current === i ? null : current));
                        leaveRow(i, key);
                      }}
                      onReadScale={() => readScale(i)}
                      onCamera={() => {
                        setImageRow(i);
                        setCameraRequest((request) => request + 1);
                      }}
                      onHelp={(kind) => void openCellHelp(kind, i)}
                      knownCounter={(code) =>
                        !counters.length || counters.some((counter) => counter.code === code.trim())
                      }
                    />
                  </tr>
                ))}
              </tbody>
              {/* TOP-052: MSG_TOT, the total line under the grid (:5406-5448). */}
              <tfoot
                data-testid="tag-opening-totals"
                style={{ position: 'sticky', bottom: 0, background: '#fff' }}
              >
                <tr>
                  <td />
                  {columns.map((column) => (
                    <td key={column.key} className={column.numeric ? 'num' : undefined}>
                      {column.key === 'itCode' ? 'Total :' : columnTotal(lines, column.key)}
                    </td>
                  ))}
                </tr>
              </tfoot>
            </table>
          </div>
          {/* TOP-012: lblItem, the item name of the current row (:8155). */}
          <div className="muted" data-testid="tag-opening-item-name">
            {itemNames[currentItem] ? `${itemNames[currentItem]} : It Name` : ''}
          </div>

          {/* TOP-015: the HuId weights and HuId2 to HuId4 of the current row (TR_TAG_OPBL.cs:3599-3670). */}
          {lines[imageRow] && (
            <PurchaseTagHuIds
              testId="tag-opening-huids"
              zeroMovesOn
              row={
                Object.fromEntries(
                  Object.entries(HUID_FIELDS).map(([box, field]) => [box, lines[imageRow]![field]]),
                ) as Record<HuIdKey, string>
              }
              onChange={(cells) =>
                Object.entries(cells).forEach(([box, value]) =>
                  setLine(imageRow, HUID_FIELDS[box as HuIdKey], value),
                )
              }
              onDone={() => focusLabel(`Tag opening pcs row ${imageRow + 1}`)}
            />
          )}

          {/* G103: the stone/component grid of the current tag row (MSG_IDTL, TR_TAG_OPBL.cs:3303-3308), saved to
              BAR_IDTL; rows with no Pcs, Weight, KrWt or NetAmt are not written (:11206). */}
          {stoneRemoval.boxes}
          <div ref={stoneRef} data-testid="tag-opening-stones" onKeyDownCapture={onStoneKeyDown}>
            <SubDetailGrid
              rows={
                lines[imageRow]?.stones?.length ? lines[imageRow]!.stones! : [blankSubDetailRow()]
              }
              onRowsChange={(stones) =>
                setLines((ls) => ls.map((l, j) => (j === imageRow ? { ...l, stones } : l)))
              }
              // Ctrl+D (:4216-4249): the delete right on a saved voucher, the question, then the grid worked out again
              // (:4278) and "Record is Deleted....".
              confirmRemove={(proceed) =>
                loadedVchNo && !canDelete ? setErr(NO_RIGHTS) : stoneRemoval.ask(proceed)
              }
              onRowRemoved={(stones) => {
                updateStones(imageRow, 0, stones);
                stoneRemoval.done();
              }}
              onCellCommit={(stoneIndex) => updateStones(imageRow, stoneIndex)}
              onCodePick={(stoneIndex, field, picked) => {
                if (field !== 'itCode') return;
                const line = lines[imageRow];
                const stones = (line?.stones?.length ? line.stones : [blankSubDetailRow()]).map(
                  (stone, at) =>
                    at === stoneIndex ? tagStoneItem(stone, picked, !line?.savedItCode) : stone,
                );
                updateStones(imageRow, stoneIndex, stones);
              }}
              columns={stoneFields}
              nameFromMaster
              keysOnly
              parentLabel={`tag row ${imageRow + 1}${lines[imageRow]?.tagNo ? ` — ${lines[imageRow]!.tagNo}` : ''}`}
              testId="tag-opening-stone"
            />
          </div>
          {/* Desktop BtnImgS / BtnImgC / BtnImgD act on the current grid row, so the panel follows focus. */}
          <EntityImagePanel
            entityType="TAG"
            entityKey={lines[imageRow]?.tagNo ?? ''}
            instance={lines[imageRow]?.vchSrno ?? imageRow + 1}
            label="Tag image"
            cameraRequest={cameraRequest}
            testId="tag-opening-image"
          />
          <ActionBar
            lead={
              <>
                <button
                  type="button"
                  className="ghost"
                  onClick={() =>
                    canPrint ? void exportSheet() : setErr('You Have No Print Rights.....')
                  }
                >
                  Exel
                </button>
                <TagRenumber
                  vchNo={loadedVchNo}
                  vchDate={vchDate}
                  lines={lines}
                  canPrint={canPrint}
                  request={() =>
                    post(`/stock/tag-opening/${encodeURIComponent(loadedVchNo)}/renumber`, {
                      expectedVersion: version,
                      coBook: coBook || undefined,
                      coYear,
                      lcCode,
                    })
                  }
                  print={() =>
                    openDocument(
                      `/api/stock/tag-opening/${encodeURIComponent(loadedVchNo)}/renumber/print?${new URLSearchParams({ coBook, coYear, lcCode, format: 'html' })}`,
                    )
                  }
                  changed={() =>
                    headerText([
                      vchDate,
                      empCode,
                      vchDesc,
                      stockItCode,
                      lotNo,
                      lotTouch,
                      lotWestPrc,
                    ]) !== openedHeader.current ||
                    JSON.stringify(lines.filter((line) => line.itCode.trim()).map(lineInput)) !==
                      openedLines.current
                  }
                  reopen={() => openVoucher(loadedVchNo)}
                  say={setErr}
                  fail={(error) => setErr(errorText(error))}
                />
              </>
            }
            busy={busy}
            saving={busy}
            saveRef={submitRef}
            onCancel={newVoucher}
            onDelete={loadedVchNo ? removeVoucher : undefined}
            onExit={() => router.back()}
          />
        </fieldset>
      </form>
      {help && (
        <HelpDialog<HelpRow>
          label={CELL_HELPS[help.kind].label}
          columns={CELL_HELPS[help.kind].columns}
          rows={help.rows}
          startAtLast={help.kind === 'order'}
          rowKey={(row) => String(row.code)}
          onPick={(row) => endCellHelp(row)}
          onClose={() => endCellHelp()}
        />
      )}
      {err && (
        <div className="msg err" role="alert">
          {err}
        </div>
      )}
      {res && (
        <div className="panel">
          <div className="msg ok">
            Saved — voucher #{res.vchNo} · {res.tags} tag(s)
          </div>
          {res.tagNos?.length ? (
            <div className="muted" style={{ marginTop: 6 }}>
              Barcodes: <code>{res.tagNos.join(', ')}</code>
            </div>
          ) : null}
        </div>
      )}
      <VoucherHelp
        layout="tag-opening"
        table="BAR_DATA"
        book={coBook}
        openKey={numberKeys.listKey}
        onOpen={(vchNo) =>
          void openVoucher(vchNo).then((ok) => ok && numberKeys.dateRef.current?.focus())
        }
        onClose={() => focusLabel('Voucher No')}
        onError={setErr}
      />
      <VoucherList
        table="BAR_DATA"
        book={coBook}
        onLoad={(vchNo) => void openVoucher(vchNo)}
        reloadKey={res?.vchNo}
      />
    </div>
  );
}

export default keptScreen(
  (search) =>
    search.get('mode')?.toUpperCase() === 'TAG GEN'
      ? {
          href: '/txn/tag-opening?mode=TAG%20GEN',
          label: 'Only Tag Entry',
          api: '/stock/tag-opening',
        }
      : { href: '/txn/tag-opening', label: 'Tag Opening', api: '/stock/tag-opening' },
  TagOpeningPage,
);
