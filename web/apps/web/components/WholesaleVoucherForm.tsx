'use client';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from 'react';
import type { WholesaleLineResult } from '@datacare/core';
import { ApiError, get } from '../lib/api';
import { useScreenApi } from '../lib/screenApi';
import { useIdempotencyKey } from '../lib/idempotencyKey';
import { useFormRights } from '../lib/formRights';
import { NO_DELETE_FACTS, confirmVoucherDelete, deleteFactsOf } from '../lib/voucherRefusal';
import { useNumberAfterSave } from '../lib/useNumberAfterSave';
import { companySettingsSaveBlock, useCompanySettingsState } from '../lib/companySettings';
import { CompanySettingsAlert } from './CompanySettingsAlert';
import {
  WHOLESALE_WORKFLOWS,
  blankLine,
  blankVoucher,
  editLine,
  isActiveLine,
  money,
  previewVoucher,
  carryWestPct,
  seededWestPct,
  voucherFromSaved,
  voucherPayload,
  weight,
  wholesaleSettings,
  withEditedDetails,
  detailFromSaved,
  type GridPreview,
  type LineField,
  type SavedVoucher,
  type VoucherHeader,
  type VoucherLine,
  type VoucherState,
  type WholesaleWorkflow,
} from '../lib/wholesaleVoucher';
import {
  itemRatePlaces,
  lineFromTag,
  lineWithItem,
  pickedTagLine,
  spareLine,
  withOthWtLess,
  withTypedFine,
  withTypedItemAmount,
} from '../lib/wholesalePicks';
import {
  ISSUE_BASE,
  ISSUE_EXTENDED,
  LABOUR_OPTIONS,
  RATE_OPTIONS,
  RECEIVE_BASE,
  RECEIVE_EXTENDED,
  TOUR_SALE_ONLY,
  WH_SALE_ONLY,
  cellLength,
  columnName,
  columnTitle,
  columnSet,
  repeatedFields,
  liteSetup,
  shownColumns,
  whSaleColumns,
  type Column,
  type GridSetupRow,
  type Side,
} from '../lib/wholesaleColumns';
import { companyFlag, companySetting } from '../lib/companySettings';
import { CommitCell } from './CommitCell';
import { WholesaleSettlement } from './WholesaleSettlement';
import { WholesaleWestField } from './WholesaleWestField';
import {
  TourAddressBoxes,
  WholesaleBookLabel,
  WholesaleLotCell,
  WholesaleOthWtLess,
  WholesaleVoucherNo,
  lastRowEntered,
  useWholesaleAddress,
} from './WholesaleHeaderBoxes';
import { VoucherDayTime } from './VoucherDayTime';
import { useFormEscape } from './useFormEscape';
import { WholesalePartyBalance } from './WholesalePartyBalance';
import { useWholesaleRowInfo } from './WholesaleRowInfo';
import { RowPicture } from './RowPicture';
import { EmployeeName } from './EmployeeName';
import { BookSelect } from './BookSelect';
import { flushSync } from 'react-dom';
import { focusNext } from './focus';
import { WholesaleDetailPanel } from './WholesaleDetailPanel';
import { WholesalePrintArea } from './WholesalePrintArea';
import { useBusinessScope } from './BusinessScope';
import { ActionBar } from './ActionBar';
import { useRouter } from 'next/navigation';
import { GridModeToggle } from './ExtendedGrid';
import { useGridKeyboard } from './GridKeyboard';
import { LookupPicker, type LookupRow } from './LookupPicker';
import { VoucherHelp } from './VoucherHelp';
import { ContraStepButtons } from './ContraStepButtons';
import { VoucherList } from './VoucherList';
import { useVoucherNumberKeys, VoucherNumberNote } from './VoucherNumberKeys';
import { useWholesaleLinks, WholesaleLinkFields } from './WholesaleLinks';
import { useWholesalePartyNav } from './useWholesalePartyNav';
import { DesktopDateInput } from './DesktopDateInput';
import { isMissingVoucher, useSaleNextNumber } from '../lib/useSaleNextNumber';

/**
 * TR_WH_SALE on the web: one form for "Wh Sales" and "Rate Cut" (lib/wholesaleVoucher.ts explains the split).
 *
 * Layout follows the desktop form: the party header; the issue grid (`MSG`, what leaves the shop — tags or loose
 * metal); the receive grid (`MSG_PR`, metal the party brings in); the rate-cut band (Fine Rate, Convrt Rate,
 * Conv %, Ac Amt / Ac Fine Dr and Cr, Tot Fine Dr / Cr, Os Fine); and the settlement band `MSG2_TOTAL` with its
 * "Payment" (PR_*) and "Received" (SL_*) columns and rows Net / Cheque / Card / Cash / Kasar / Os
 * (TR_WH_SALE.cs:14904-14914). Every computed cell is the `@datacare/core` arithmetic the API posts with.
 */

interface GridSetups {
  issue: GridSetupRow[];
  receive: GridSetupRow[];
  detail: GridSetupRow[];
}
const NO_SETUP: GridSetups = { issue: [], receive: [], detail: [] };
/** `entry-helps?acCode=&tagNo=`: what a party or a tag brings (apps/api wholesaleTagPick.ts). */
interface TagPick {
  partyRates: Record<string, number>;
  crDays: number;
  details: Array<Record<string, unknown>>;
  clearsOthAmt: boolean;
}
const filled = (value: string) => value.trim() !== '';
const nonZero = (value: string) => Number(value.trim() || 0) !== 0;
const computedStyle: CSSProperties = {
  width: 88,
  textAlign: 'right',
  background: '#f4f6f9',
  border: '1px solid transparent',
};

const message = (caught: unknown, fallback: string): string =>
  caught instanceof ApiError
    ? String(caught.body?.message || caught.body?.error || caught.message)
    : fallback;

export function WholesaleVoucherForm({ workflow }: { workflow: WholesaleWorkflow }) {
  const { del, post, postCommand, put } = useScreenApi();
  const cfg = WHOLESALE_WORKFLOWS[workflow];
  const command = useIdempotencyKey();
  // TR_WH_SALE reads USER_SET under the caption it was opened with (MDI_FORM.cs:8149-8156: Wh Quotation).
  const rights = useFormRights(
    workflow === 'wholesale-quotation' ? 'Sales/Wholesale Quotation' : 'Sales/Wholesale Sale',
  );
  /** Item-detail rows and fine kasar are Wh Sales (and its quotation document); Rate Cut and Tour Sales keep their form. */
  const residual = workflow === 'wholesale-sale' || workflow === 'wholesale-quotation';
  /** The forms that are TR_WH_SALE; Tour Sales is TR_TOUR_SALE. */
  const whForm = workflow !== 'tour-sale';
  /** The Lite menu: its rows and columns as on the desktop alone, without ✕ and "All columns" (C10). */
  const whSale = workflow === 'wholesale-sale';
  const router = useRouter();
  const { lcCode, coYear } = useBusinessScope();
  const settingsState = useCompanySettingsState(); // B407: a failed read is said, and Save waits
  const companyValues = settingsState.values;
  const settings = useMemo(() => {
    const base = wholesaleSettings(companyValues);
    // B148: TR_WH_SALE prices a row with an Mrp at it (NextDm :9823-9845); Tour Sales is its own form.
    return workflow === 'tour-sale' ? base : { ...base, line: { ...base.line, mrpPricing: true } };
  }, [companyValues, workflow]);
  const setting = (column: string) => whForm && companyFlag(companyValues, column);
  const lotStock = setting('ITM_WITH_LOT_STK');
  const [itemImage, setItemImage] = useState(false); // chkItmImage, WH_BILL_IMG (:11830; WHS-051)
  const [othWtLess, setOthWtLess] = useState(false); // chkOthItmWtRemove, OTH_ITM_WT_REMOVE (:11834; WHS-049)
  const [newPrint, setNewPrint] = useState(false); // tNewPrint (:17308; WHS-055)
  const [hiddenNo, setHiddenNo] = useState('');
  const hasPrintFiles = workflow === 'wholesale-sale' || workflow === 'rate-cut';
  /** `MsItmRateRof` (MS_OPNCOMP.cs): CO_SET.ITM_RATE_ROF, 0 when it is out of range. */
  const ratePlaces = itemRatePlaces(
    companySetting(companyValues, 'ITM_RATE_ROF'),
    companyFlag(companyValues, 'ALL_ROF_REMOVE'),
  );
  const [coBook, setCoBook] = useState('');
  const [voucher, setVoucher] = useState<VoucherState>(() => blankVoucher());
  const [voucherNo, setVoucherNo] = useState('');
  const [loadedVoucherNo, setLoadedVoucherNo] = useState('');
  /** B393: the loaded voucher's Lock Date and own USER_DELETE (the Wh Sales read returns them). */
  const [loadedFacts, setLoadedFacts] = useState<ReturnType<typeof deleteFactsOf>>(NO_DELETE_FACTS);
  const [fullIssue, setFullIssue] = useState(false);
  const [fullReceive, setFullReceive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  /** The voucher the last save wrote, while the Print Menu is open for it (BtnPrint_Click, TR_WH_SALE.cs:13439; U350). */
  const [savedNo, setSavedNo] = useState('');
  /** The issue line whose item-detail panel is open (0-based), or null. */
  const [detailLine, setDetailLine] = useState<number | null>(null);
  // B248: the issue columns the company's COL_MAST 'WH_ISU' hides (entry-helps; TR_WH_SALE.cs:8228-8245).
  const [issueHidden, setIssueHidden] = useState<ReadonlySet<string>>(() => new Set());
  const issueHiddenRef = useRef(issueHidden);
  issueHiddenRef.current = issueHidden;
  /** The company's setup of the three grids (COL_MAST) and the item type it opens on, from the entry helps. */
  const [gridSetup, setGridSetup] = useState<GridSetups>(() =>
    whSale ? { issue: liteSetup('issue'), receive: liteSetup('receive'), detail: [] } : NO_SETUP,
  );
  const setupRef = useRef(gridSetup);
  setupRef.current = gridSetup;
  const companyItemType = useRef<'G' | 'S'>('G');
  /** The party's own stone rates (TOUCH_MAST.AC_RATE), for the Detail panel. */
  const [partyRates, setPartyRates] = useState<Record<string, number>>({});
  /** The grid row the cursor is on or was last on: its item and stock show over the grid. */
  const [cursorRow, setCursorRow] = useState<{ side: Side; index: number } | null>(null);
  const rowChange = useRef(false); // B265: CO_SET.SL_ROW_CHANGE is 'Y'
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  // The latest rows, for the tag resolver that runs after an await.
  const latest = useRef(voucher);
  // B265: the issue row whose TagNo takes the cursor once a picked tag has opened it.
  const tagRowToFocus = useRef<number | null>(null);
  useEffect(() => {
    latest.current = voucher;
    if (tagRowToFocus.current != null) focusTag(tagRowToFocus.current);
    tagRowToFocus.current = null;
  }, [voucher]);

  const preview = useMemo(() => previewVoucher(voucher, settings), [voucher, settings]);
  // B38: a new voucher shows the book's next number as Voucher No's value (CLEAR_DATA, TR_WH_SALE.cs). A saved voucher
  // stays open, so the next number is read again when New clears it.
  const next = useSaleNextNumber(coBook, loadedVoucherNo, undefined, setVoucherNo, 'RATE_CUT_DATA');
  // Order tags, approval and quotation imports, and the F1 touch master: Wh Sales only (TR_WH_SALE on WH SALES).
  const links = useWholesaleLinks({
    enabled: workflow === 'wholesale-sale',
    coBook,
    latest,
    setVoucher,
    setError,
    setStatus,
    clear: () => reset(),
    picked: (index, line) => void readTagStones(index, line),
    walk: (line, index) => {
      const last = opensRow(index);
      if (last) tagRowToFocus.current = index + 1;
      return walkedTag(line, last);
    },
  });
  // B265: under SL_ROW_CHANGE 'Y' a tag on the last row opens a new row instead (lib/wholesaleVoucher.ts pickedTagLine).
  const opensRow = (index: number) =>
    rowChange.current && !latest.current.issued.slice(index + 1).some(isActiveLine);
  const focusTag = (index: number) =>
    document
      .querySelector<HTMLElement>(`input[aria-label="TagNo Issue line ${index + 1}"]`)
      ?.focus();
  const walkedTag = (line: VoucherLine, last: boolean) =>
    pickedTagLine(
      line,
      { hidden: issueHiddenRef.current, rowChange: rowChange.current, last },
      settingsRef.current,
    );
  // TR_WH_SALE.cs:12176: the form opens with the cursor in Voucher No.
  const voucherNoRef = useRef<HTMLInputElement>(null);
  const backToNumber = useNumberAfterSave(voucherNoRef, busy || !!savedNo);
  // U237: the header's Enter order — Date → Item Type → West % → Bill No → Party (the designer TabIndex).
  const itemTypeRef = useRef<HTMLSelectElement>(null);
  const westRef = useRef<HTMLInputElement>(null);
  const billRef = useRef<HTMLInputElement>(null);
  const party = useWholesalePartyNav(cfg.testId, setVoucher); // the cursor from Party and Party name (U221)
  useEffect(() => {
    const active = document.activeElement;
    if (!active || active === document.body || active.closest('nav, aside'))
      voucherNoRef.current?.focus();
  }, []);

  // ---- B219: the Employee a new voucher opens with --------------------------------------------
  // CLEAR_DATA fills tEmpCode with '001', blank when the company's employee is mandatory, and the logged-in
  // user's employee when employee-as-user is on (TR_WH_SALE.cs:12013-12020, :12146-12150). Those come from the
  // session's company settings, so the entry helps resolve them server-side, as the Purchase screen's do
  // (G01). Rate Cut and Wh Quotation are the same form on their own books (MDI_FORM.cs:8112, :8242) and Tour Sales'
  // CLEAR_DATA proposes "001" too (TR_TOUR_SALE.cs:9926-9934, no employee-as-user), each under its own right.
  const fresh = !loadedVoucherNo;
  // CLEAR_DATA runs for every new voucher, also when the operator clears one that was never saved, so the
  // proposal repeats on each reset (`freshKey`), not only when a voucher was opened or saved in between.
  const [freshKey, setFreshKey] = useState(0);
  useEffect(() => {
    if (!fresh) return;
    let cancelled = false;
    void get<{
      employee: { empCode: string } | null;
      issueHiddenColumns?: string[];
      rowChange?: boolean;
      columns?: GridSetups;
      itemType?: 'G' | 'S';
    }>(`${cfg.endpoint}/entry-helps`)
      .then((answer) => {
        // The column setup is the company's, whatever voucher is open by now.
        rowChange.current = answer?.rowChange === true;
        if (Array.isArray(answer?.issueHiddenColumns))
          setIssueHidden(new Set(answer.issueHiddenColumns.map((name) => name.toUpperCase())));
        if (answer?.columns) setGridSetup(answer.columns);
        // The Item Type a new voucher opens on (CLEAR_DATA, TR_WH_SALE.cs:12102-12108), until a line or the box is used.
        if (answer?.itemType) {
          const before = companyItemType.current;
          const itType = (companyItemType.current = answer.itemType);
          if (!cancelled)
            setVoucher((v) =>
              v.header.itType === before && !v.issued.some(isActiveLine)
                ? { ...v, header: { ...v.header, itType } }
                : v,
            );
        }
        // A default, never an override: the operator may have typed a code while the answer was on its way.
        if (cancelled || !answer?.employee) return;
        setVoucher((v) =>
          v.header.empCode.trim()
            ? v
            : { ...v, header: { ...v.header, empCode: answer.employee!.empCode } },
        );
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [fresh, freshKey, cfg.endpoint]);
  const h = voucher.header;
  const id = (name: string) => `${cfg.testId}-${name}`;

  // ---- state updates ---------------------------------------------------------------------------
  const setHeader = (field: keyof VoucherHeader, value: string) =>
    setVoucher((v) => ({ ...v, header: { ...v.header, [field]: value } }));
  const linesKey = (side: Side) => (side === 'issue' ? 'issued' : 'received');
  const rowInfo = useWholesaleRowInfo({
    endpoint: cfg.endpoint,
    line:
      cursorRow && workflow !== 'tour-sale'
        ? voucher[linesKey(cursorRow.side)][cursorRow.index]
        : undefined,
    received: cursorRow?.side === 'receive',
    date: h.vchDate,
    testId: cfg.testId,
  });
  /** The bag weight of a silver company comes off the net: as OthWt, or as BagTot where that column shows (:9196-9222). */
  const bagInto = () =>
    companyItemType.current !== 'S' || workflow === 'tour-sale' || !isShown('issue', 'BAGWT')
      ? null
      : isShown('issue', 'BAGTOT')
        ? ('bagTot' as const)
        : ('othWt' as const);
  const isShown = (side: Side, name: string) =>
    !setupRef.current[side].find((row) => row.name === name)?.hidden;
  const address = useWholesaleAddress(h, setHeader, party.focusIssueLine);
  /** A spare issue row takes the header West % (CommPassAdd, TR_WH_SALE.cs:8372-8374) and either grid's repeated columns. */
  const newRow = (side: Side, v: VoucherState): VoucherLine =>
    spareLine(
      v[linesKey(side)].at(-1),
      repeatedFields(
        side === 'issue'
          ? [...ISSUE_BASE, ...ISSUE_EXTENDED]
          : [...RECEIVE_BASE, ...RECEIVE_EXTENDED],
        setupRef.current[side],
      ),
      side === 'issue' ? seededWestPct(v.header.westPct) : '',
    );
  const updateLine = (side: Side, index: number, change: (line: VoucherLine) => VoucherLine) =>
    setVoucher((v) => {
      const key = linesKey(side);
      const lines = v[key].map((line, i) => (i === index ? change(line) : line));
      const next = { ...v, [key]: lines };
      // The desktop grid always keeps a spare row under the last one typed.
      if (isActiveLine(lines[lines.length - 1]!)) lines.push(newRow(side, next));
      return next;
    });
  const setLine = (side: Side, index: number, field: LineField, value: string) =>
    updateLine(side, index, (line) => editLine(line, field, value, { side, bagInto: bagInto() }));
  const appendLine = (side: Side) =>
    setVoucher((v) => ({ ...v, [linesKey(side)]: [...v[linesKey(side)], newRow(side, v)] }));
  const mayDeleteRow = () => {
    // TR_WH_SALE.cs:6389,7326,10224: the delete right applies in edit mode.
    if (workflow === 'wholesale-sale' && loadedVoucherNo && !rights.canDelete) {
      setError('You Have No Rights.....');
      return false;
    }
    return true;
  };
  const removeLine = (side: Side, index: number): boolean => {
    if (!mayDeleteRow()) return false;
    // TR_WH_SALE.cs:10161-10275 (receive :6380-6405): the question comes on both grids; a row nobody typed in just goes.
    const row = latest.current[linesKey(side)][index];
    if (row && isActiveLine(row) && !window.confirm('This Row Record will Removed permantley ?'))
      return false;
    setDetailLine(null);
    setVoucher((v) => {
      const key = linesKey(side);
      // The row stays as an empty numbered one (:10240-10256; WHS-140), so the rows below keep their numbers.
      if (whForm)
        return { ...v, [key]: v[key].map((line, i) => (i === index ? blankLine() : line)) };
      const lines = v[key].filter((_, i) => i !== index);
      return { ...v, [key]: lines.length ? lines : [blankLine()] };
    });
    // :10256, receive :6402.
    if (whForm && row && isActiveLine(row))
      setStatus(
        side === 'issue' ? 'Please Save This Voucher Then Effect....' : 'Record is Deleted....',
      );
    return true;
  };
  // B248, B148: a hidden cell is blank on the walked desktop row (:8423-8449), with the desktop's effect on the amounts.
  const tagLine = (row: LookupRow, line: VoucherLine, last: boolean) =>
    walkedTag(lineFromTag(row, line, latest.current.header.westPct), last);
  const pickTag = (index: number, row: LookupRow, last: boolean) => {
    if (refusedAsDuplicate(index, String(row.code ?? ''))) return;
    const picked = tagLine(row, latest.current.issued[index] ?? blankLine(), last);
    updateLine('issue', index, () => picked);
    void readTagStones(index, picked);
  };
  /** TR_WH_SALE.cs:9990-9998: a tag already on another row is refused and the cell is emptied. */
  const refusedAsDuplicate = (index: number, tagNo: string): boolean => {
    const typed = tagNo.trim().toUpperCase();
    const clash =
      typed !== '' &&
      typed !== 'N' &&
      latest.current.issued.some((l, i) => i !== index && l.tagNo.trim().toUpperCase() === typed);
    if (!clash) return false;
    setError('Duplicate Tag No');
    updateLine('issue', index, (line) => ({ ...line, tagNo: '' }));
    return true;
  };
  /**
   * The stones the pick loads with the tag (:10862-10985). They are shown under Detail and stay the server's until someone
   * types over them; a tag whose only stone is marked to go loses its OthAmt (:10943-10946).
   */
  async function readTagStones(index: number, picked: VoucherLine) {
    const tagNo = picked.tagNo.trim();
    if (!residual || !tagNo || picked.detailsCopied) return;
    const query = new URLSearchParams({
      acCode: latest.current.header.acCode.trim(),
      tagNo,
      vchSrno: picked.vchSrno,
      ...(othWtLess ? { othWtLess: '1' } : {}),
    });
    try {
      const answer = await get<TagPick>(`${cfg.endpoint}/entry-helps?${query}`);
      if (!answer?.details?.length) return;
      updateLine('issue', index, (line) =>
        line.tagNo.trim() !== tagNo || line.details.length
          ? line
          : othWtLess
            ? withOthWtLess(line, answer.details.map(detailFromSaved))
            : {
                ...line,
                details: answer.details.map(detailFromSaved),
                ...(answer.clearsOthAmt ? { othAmt: '' } : {}),
              },
      );
    } catch {
      // The save reads the tag's stones itself.
    }
  }
  /** The party, and on a new voucher its AC_CR_DAYS in Cr Days (TR_WH_SALE.cs:14578-14583). */
  const pickParty = (row: LookupRow) => {
    const code = String(row.code ?? '');
    const another = code !== party.oldCode();
    party.onPick(row);
    if (!another || loadedVoucherNo || workflow === 'tour-sale') return;
    void get<TagPick>(`${cfg.endpoint}/entry-helps?acCode=${encodeURIComponent(code)}`)
      .then((answer) =>
        setVoucher((v) =>
          v.header.acCode.trim() === code.trim()
            ? { ...v, header: { ...v.header, crDays: String(answer?.crDays || 0) } }
            : v,
        ),
      )
      .catch(() => {});
  };
  const pickItem = (side: Side, index: number, row: LookupRow) =>
    updateLine(side, index, (line) =>
      lineWithItem(line, row, {
        side,
        last: !latest.current[linesKey(side)].slice(index + 1).some(isActiveLine),
        shown: (name) => workflow !== 'tour-sale' && isShown(side, name),
      }),
    );

  /**
   * A tag number typed without choosing from the list resolves on leaving the cell, as the desktop resolves it on
   * Enter — when it names exactly one available tag. Two live instances stay for the operator to choose.
   */
  async function resolveTypedTag(index: number) {
    const line = latest.current.issued[index];
    const typed = line?.tagNo.trim() ?? '';
    if (!line || !typed || typed.toUpperCase() === 'N' || line.explicit) return;
    if (refusedAsDuplicate(index, typed)) return;
    try {
      const rows = await get<LookupRow[]>(
        `/lookup/available-tags?q=${encodeURIComponent(typed)}&limit=5`,
      );
      const exact = (rows ?? []).filter(
        (row) =>
          String(row.code ?? '')
            .trim()
            .toUpperCase() === typed.toUpperCase(),
      );
      if (exact.length !== 1) return;
      const current = latest.current.issued[index];
      if (!current || current.explicit || current.tagNo.trim() !== typed) return;
      const picked = tagLine(exact[0]!, current, opensRow(index));
      updateLine('issue', index, () => picked);
      void readTagStones(index, picked);
    } catch {
      // The save resolves the tag server-side and reports a tag that is not in stock.
    }
  }

  // ---- voucher lifecycle -----------------------------------------------------------------------
  function reset() {
    command.renew();
    setFreshKey((key) => key + 1);
    const blank = blankVoucher();
    const fresh = { ...blank, header: { ...blank.header, itType: companyItemType.current } };
    setVoucher((v) => carryWestPct(fresh, v.header.westPct));
    party.setOldCode('');
    address.reset();
    setOthWtLess(false); // :12009
    setHiddenNo('');
    setDetailLine(null);
    // CLEAR_DATA writes the book's next number into Voucher No (TR_WH_SALE.cs:12151-12176); B244.
    next.reset(loadedVoucherNo ? '' : next.nextNo);
    setLoadedVoucherNo('');
    setLoadedFacts(NO_DELETE_FACTS);
    setError('');
    setStatus('');
    links.reset();
  }

  async function open(no: string): Promise<SavedVoucher> {
    const view = await get<SavedVoucher>(
      `${cfg.endpoint}/${encodeURIComponent(no)}?coBook=${encodeURIComponent(coBook)}`,
    );
    const stored = voucherFromSaved(view);
    party.setOldCode(stored.header.acCode); // TR_WH_SALE.cs:12200
    setVoucher((v) => carryWestPct(stored, v.header.westPct));
    setVoucherNo(view.voucherNo);
    setLoadedVoucherNo(view.voucherNo);
    setLoadedFacts(deleteFactsOf(view));
    setHiddenNo(String(view.hiddenVoucherNo ?? ''));
    address.reset();
    setDetailLine(null);
    return view;
  }

  async function load() {
    if (!coBook || !voucherNo.trim()) return;
    if (next.isNext(voucherNo)) return; // Load on the book's next number is the new entry (B38)
    setBusy(true);
    setError('');
    setStatus('');
    try {
      const view = await open(voucherNo.trim());
      setStatus(`Loaded voucher ${view.voucherNo}`);
    } catch (caught) {
      setError(message(caught, `${cfg.title} load failed`));
    } finally {
      setBusy(false);
    }
  }

  // The voucher number box's F1, Up, Down and Enter (tVchNo_KeyDown, TR_WH_SALE.cs:14393-14418).
  async function openFromKeys(no: string): Promise<boolean> {
    if (next.isNext(no)) return true;
    setBusy(true);
    setError('');
    setStatus('');
    try {
      const view = await open(no);
      setStatus(`Loaded voucher ${view.voucherNo}`);
      return true;
    } catch (caught) {
      if (whForm && isMissingVoucher(caught)) {
        // An unused number is a new voucher, without a message; what was typed stays (:12688-12693).
        if (loadedVoucherNo) reset();
        else next.reset(next.nextNo);
        return true;
      }
      setError(message(caught, `${cfg.title} load failed`));
      return false;
    } finally {
      setBusy(false);
    }
  }
  const numberKeys = useVoucherNumberKeys({
    table: 'RATE_CUT_DATA',
    book: coBook,
    value: voucherNo,
    open: openFromKeys,
    fresh: reset,
    zoom: setCoBook, // the Ledger Report's zoom: RP_LEDR.cs:10774, TR_WH_SALE.cs:13894-13903
  });

  /** FormVchNo (:13421-13425; WHS-400): the form a report opened closes after the save, without printing. */
  const fromReport = useRef(false);
  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    fromReport.current = whForm && !!query.get('vchNo') && !!query.get('coBook');
  }, [whForm]);

  /** The desktop's own words where the server only says "forbidden" (:12822-12826, :13508-13520; WHS-253, WHS-386). */
  const refusalOf = (caught: unknown, fallback: string) =>
    whForm && caught instanceof ApiError && caught.body?.error === 'forbidden'
      ? 'You Have No Rights.....'
      : message(caught, fallback);

  async function save() {
    // B407: Save waits while the settings load and after a failed read (lib/companySettings).
    const settingsBlock = companySettingsSaveBlock(settingsState);
    if (settingsBlock) return setError(settingsBlock);
    setBusy(true);
    setError('');
    setStatus('');
    try {
      const body = {
        ...voucherPayload(voucher, { coBook, coYear, lcCode }),
        ...(loadedVoucherNo && voucher.version ? { expectedVersion: voucher.version } : {}),
        // The quotation this new bill was imported from is consumed by the save (TR_WH_SALE.cs:13360-13365).
        ...(!loadedVoucherNo && links.quotation ? { quotation: links.quotation } : {}),
      };
      const verb = loadedVoucherNo ? 'Updated' : 'Saved';
      const result = loadedVoucherNo
        ? await put<{ vchNo: number }>(
            `${cfg.endpoint}/${encodeURIComponent(loadedVoucherNo)}`,
            body,
          )
        : workflow === 'wholesale-sale'
          ? await postCommand<{ vchNo: number }>(cfg.endpoint, body, command.key)
          : await post<{ vchNo: number }>(cfg.endpoint, body);
      if (!loadedVoucherNo) command.renew();
      // B244: the desktop clears the form at once after a save (CLEAR_DATA, TR_WH_SALE.cs:13467-13482) and the
      // box shows the book's next number; the saved voucher opens again with Load on its number.
      const saved = String(result.vchNo);
      const shown = next.nextNo;
      const added = !loadedVoucherNo;
      reset();
      next.clear(Number(saved));
      setStatus(`${verb} voucher ${saved.padStart(5, '0')}`);
      // Another user took the number this voucher showed (:12887; WHS-393).
      if (whForm && added && shown && Number(shown) !== Number(saved))
        window.alert(
          `Current Voucher No has been changd New Voucher No is  '${saved.padStart(5, '0')}'`,
        );
      if (fromReport.current) return router.back();
      // B147: then BtnPrint_Click on the saved voucher (CurPrnVch, TR_WH_SALE.cs:13427, :13438-13439): the print right
      // (:13614-13618), then the Print Menu (:13623). Tour Sales has no print (TR_TOUR_SALE).
      if (workflow === 'tour-sale') return;
      // B378: CLEAR_DATA, then Vch No once the Print Menu closes (Esc or Exit), as on Sales (lib/useNumberAfterSave).
      backToNumber();
      if (rights.canPrint) setSavedNo(saved.padStart(5, '0'));
      else setError('You Have No Print Rights.....');
    } catch (caught) {
      const refusal = refusalOf(caught, `${cfg.title} save failed`);
      setError(refusal);
      // tAcCode.Focus() after the party refusal (TR_WH_SALE.cs:12854-12858).
      if (refusal === 'Please Insert Party and try') document.getElementById(id('party'))?.focus();
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!loadedVoucherNo) return;
    // B377: on Wh Sales and its quotation (the forms whose right `rights` reads) the delete right refuses before the
    // question (TR_WH_SALE.cs:13515-13523); then TR_WH_SALE.cs:13567 (and TR_TOUR_SALE): the desktop's own question.
    // B393: the voucher's own USER_DELETE stands in for the right; with the rights unknown the route decides.
    const facts = {
      canDelete: residual ? rights.canDelete : true,
      rightsKnown: rights.known,
      vchDate: voucher.header.vchDate,
      ...loadedFacts,
    };
    if (!confirmVoucherDelete(facts, setError)) return;
    setBusy(true);
    setError('');
    try {
      await del(
        `${cfg.endpoint}/${encodeURIComponent(loadedVoucherNo)}?coBook=${encodeURIComponent(coBook)}${
          voucher.version ? `&expectedVersion=${encodeURIComponent(voucher.version)}` : ''
        }`,
      );
      const deleted = loadedVoucherNo;
      reset();
      setStatus(whForm ? 'Delete Success.' : `Deleted voucher ${deleted}`); // :13548
    } catch (caught) {
      setError(refusalOf(caught, `${cfg.title} delete failed`));
    } finally {
      setBusy(false);
    }
  }

  // The desktop Save is always live; the writer refuses with its own box (TR_WH_SALE.cs:12854, U100).
  const canSave = !!coBook && !busy;

  // ---- grids -----------------------------------------------------------------------------------
  // Esc steps on: the issue grid to the first receive row, that grid to Ac Amt Dr, the totals to the Employee
  // (:13552-13605; WHS-143). Anywhere else it closes the form while its figures are those it opened with (:8345, :13603).
  const focusLabel = (label: string) => {
    setError('');
    document.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)?.focus();
  };
  const formEscape = useFormEscape({
    figures: [...preview.issued.lines, ...preview.received.lines].flatMap((line) =>
      line ? [line.netWt, line.otherAmount, line.labourAmount, line.netAmount] : [],
    ),
    voucher: loadedVoucherNo,
    close: () => router.back(),
  });
  /** Enter on the last cell of the last issue row (:11305-11323; WHS-137), before the grid opens the next row. */
  const touchAutoSave = (event: KeyboardEvent<HTMLElement>) => {
    const line = setting('TOUCH_AUTO_SAVE') ? lastRowEntered(event, voucher.issued) : null;
    if (!line) return;
    const basis = line.lbrTypeFromCompany ? settings.line.companyLabourType : line.lbrType;
    links.saveTouchRow(line, basis);
  };
  const issueKeys = useGridKeyboard({
    rowCount: voucher.issued.length,
    onAppendRow: () => appendLine('issue'),
    onRemoveRow: (row) => removeLine('issue', row),
    onEscape: () => focusLabel('ItCode Receive line 1'),
  });
  const receiveKeys = useGridKeyboard({
    rowCount: voucher.received.length,
    onAppendRow: () => appendLine('receive'),
    onRemoveRow: (row) => removeLine('receive', row),
    onEscape: () => document.getElementById(id('settleDrAmt'))?.focus(),
  });

  /**
   * Enter on GrWt (TR_WH_SALE.cs:11259-11286): a zero weight keeps the cursor there unless the item is priced by the piece;
   * any other goes into the item-detail grid, whose blank ItCode comes back to the row (:7408).
   */
  function grossEnter(event: KeyboardEvent<HTMLInputElement>, side: Side, index: number) {
    if (side !== 'issue' || workflow === 'tour-sale') return;
    const line = latest.current.issued[index];
    if (!line || !isActiveLine(line)) return;
    const zero = !nonZero(event.currentTarget.value);
    if (zero && line.rateType !== 'P') {
      event.preventDefault();
      event.currentTarget.select();
      return;
    }
    if (!residual) return;
    event.preventDefault();
    openDetail(index);
  }
  function openDetail(index: number) {
    setDetailLine(index);
    const acCode = latest.current.header.acCode.trim();
    if (!acCode) return setPartyRates({});
    void get<TagPick>(`${cfg.endpoint}/entry-helps?acCode=${encodeURIComponent(acCode)}`)
      .then((answer) => setPartyRates(answer?.partyRates ?? {}))
      .catch(() => {});
  }
  /** Back from the item-detail grid: the cell after GrWt of its row (:7408-7416). */
  function closeDetail(returns: boolean) {
    const index = detailLine;
    setDetailLine(null);
    if (index == null || !returns) return;
    const cell = document.querySelector<HTMLElement>(
      `input[aria-label="GrWt Issue line ${index + 1}"]`,
    );
    if (cell) focusNext(cell);
  }

  function renderCell(
    column: Column,
    side: Side,
    line: VoucherLine,
    result: WholesaleLineResult | null,
    index: number,
    position: number,
  ) {
    const where = `${side === 'issue' ? 'Issue' : 'Receive'} line ${index + 1}`;
    const computed = (label: string, value: string, testId: string) => (
      <td key={position} className="num">
        <input
          readOnly
          tabIndex={-1}
          aria-label={`${label} ${where}`}
          data-testid={id(`${side}-${testId}-${index}`)}
          value={value}
          style={computedStyle}
        />
      </td>
    );
    const typed = (field: LineField, label: string, width = 78, text = false) => (
      <td key={position} className={text ? undefined : 'num'}>
        <input
          aria-label={`${label} ${where}`}
          value={line[field]}
          inputMode={text ? undefined : 'decimal'}
          maxLength={cellLength(side, field, text)}
          onChange={(event) => setLine(side, index, field, event.target.value)}
          onKeyDown={(event) => {
            if (field === 'grossWt' && event.key === 'Enter')
              return void grossEnter(event, side, index);
            // F1 on Touch / West % / Lbr Rate: the party-item default (TR_WH_SALE.cs:10345-10382, receive :6410-6443).
            if (event.key !== 'F1' || !links.enabled) return;
            event.preventDefault();
            void links.touchMaster(field, line);
          }}
          style={{ width, textAlign: text ? 'left' : 'right' }}
        />
      </td>
    );
    switch (column.kind) {
      case 'index':
        return <td key={position}>{index + 1}</td>;
      case 'tag':
        return (
          <td
            key={position}
            onBlur={() => void resolveTypedTag(index)}
            onKeyDownCapture={(event) => {
              // F1: the party's order tags, or the approval's tags while Apr No is set (TR_WH_SALE.cs:10287-10343).
              if (event.key !== 'F1' || !links.enabled) return;
              event.preventDefault();
              event.stopPropagation();
              void links.tagHelp(index);
            }}
          >
            <LookupPicker
              entity="available-tags"
              // DESIGN_HELP = Y lists by design, design first (:10500-10538; WHS-061).
              searchPath={`/lookup/available-tags?itType=${h.itType}${setting('DESIGN_HELP') ? '&first=design' : ''}`}
              value={line.tagNo}
              onChange={(value) => setLine('issue', index, 'tagNo', value)}
              advanceOnPick={false}
              onPick={(row) => {
                // U258: the filled row swaps its ItCode box for a read-only one; the focus moves on to the next cell of the
                // row after that render (TR_WH_SALE TEXT_ENTRY_KeyDown), not from the box that is about to be replaced.
                const box = document.activeElement as HTMLElement | null;
                const last = opensRow(index);
                flushSync(() => pickTag(index, row, last));
                const tag = document.querySelector<HTMLElement>(
                  `input[aria-label="TagNo ${where}"]`,
                );
                if (last) focusTag(index + 1);
                else if (box && box.getAttribute('aria-label') === `TagNo ${where}` && tag)
                  focusNext(tag);
              }}
              maxLength={15} // :8488-8490
              placeholder="tag… (F1)"
              ariaLabel={`TagNo ${where}`}
              style={{ minWidth: 130 }}
            />
          </td>
        );
      case 'item':
        // A tag decides its own item; the save resolves the tag by it.
        if (side === 'issue' && line.explicit && filled(line.tagNo)) {
          return (
            <td key={position}>
              <input
                readOnly
                aria-label={`ItCode ${where}`}
                value={line.itCode}
                title={line.itemName}
                style={{ width: 90, background: '#f4f6f9' }}
              />
            </td>
          );
        }
        return (
          <td key={position}>
            <LookupPicker
              entity="items"
              // The item help lists the voucher's item type; the issue row leaves out items kept from bulk sale (:11088).
              searchPath={`/lookup/items?${side === 'issue' ? 'form=sale&' : ''}itType=${h.itType}`}
              value={line.itCode}
              onChange={(value) => setLine(side, index, 'itCode', value)}
              onPick={(row) => pickItem(side, index, row)}
              maxLength={5}
              required={whForm} // a blank code opens the help too (:11058-11087, receive :6491-6540)
              placeholder="item… (F1)"
              ariaLabel={`ItCode ${where}`}
              style={{ minWidth: 110 }}
            />
          </td>
        );
      case 'input':
        if (column.field === 'tblCode')
          // Counter with its help and check against the counter master (:11234-11258).
          return (
            <td key={position}>
              <LookupPicker
                entity="counters"
                value={line.tblCode}
                onChange={(value) => setLine(side, index, 'tblCode', value)}
                resolveTypedCode
                maxLength={3}
                placeholder="counter… (F1)"
                ariaLabel={`Counter ${where}`}
                style={{ width: column.width }}
              />
            </td>
          );
        if (column.field === 'itemLot' && side === 'issue' && lotStock)
          return (
            <WholesaleLotCell
              key={position}
              ariaLabel={`ItmLot ${where}`}
              endpoint={cfg.endpoint}
              itType={h.itType}
              value={line.itemLot}
              tagged={filled(line.tagNo)}
              onType={(value) => setLine('issue', index, 'itemLot', value)}
              onLot={(lot) =>
                updateLine('issue', index, (current) => ({
                  ...editLine(current, 'grossWt', lot.grossWt, { side, bagInto: null }),
                  itemLot: lot.itemLot,
                  netWt: lot.grossWt,
                  ...(lot.itCode ? { itCode: lot.itCode } : {}),
                }))
              }
              onError={setError}
            />
          );
        return typed(column.field, column.label, column.width, column.text);
      case 'computed':
        return computed(column.label, result ? column.value(result) : '', column.testId);
      case 'fine':
      case 'itemAmount': {
        const isFine = column.kind === 'fine';
        const name = isFine ? 'Fine' : 'ItAmt';
        const testId = isFine ? 'fine' : 'item-amount';
        const shown = result ? (isFine ? weight(result.fine) : money(result.itemAmount)) : '';
        // SL_NWT_LOCK and ITM_FINE_LOCK 'Y' make the fine read-only (TR_WH_SALE.cs:8601-8608, :6776-6783).
        const locked =
          isFine &&
          (companyFlag(companyValues, 'SL_NWT_LOCK') ||
            companyFlag(companyValues, 'ITM_FINE_LOCK'));
        if (!result || locked) return computed(name, shown, testId);
        return (
          <td key={position} className="num">
            <CommitCell
              ariaLabel={`${name} ${where}`}
              testId={id(`${side}-${testId}-${index}`)}
              value={shown}
              onCommit={(text) =>
                updateLine(side, index, (current) =>
                  isFine
                    ? withTypedFine(current, text, side, result)
                    : withTypedItemAmount(current, text, side, result, settings, ratePlaces),
                )
              }
            />
          </td>
        );
      }
      case 'rate':
        // A line conversion decides the rate (cols 29/30 → 31).
        return nonZero(line.convRate)
          ? computed(column.label, result ? money(result.rate) : '', 'rate')
          : typed('rate', column.label, 88);
      case 'rateType':
        return (
          <td key={position}>
            <select
              aria-label={`Rate per ${where}`}
              value={line.rateType}
              onChange={(event) => setLine(side, index, 'rateType', event.target.value)}
            >
              {RATE_OPTIONS.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </td>
        );
      case 'lbrType':
        return (
          <td key={position}>
            <select
              aria-label={`${column.label} ${where}`}
              value={line.lbrTypeFromCompany ? settings.line.companyLabourType : line.lbrType}
              onChange={(event) => setLine(side, index, 'lbrType', event.target.value)}
            >
              {LABOUR_OPTIONS.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </td>
        );
      case 'labour':
        // With a labour rate the amount is computed from its basis; without one it is typed.
        return nonZero(line.lbrRate)
          ? computed(column.label, result ? money(result.labourAmount) : '', 'labour')
          : typed('lbrAmt', column.label, 88);
      case 'otherFine':
        return nonZero(line.otherRate) && nonZero(line.othAmt)
          ? computed('OFine', result ? weight(result.otherFine) : '', 'other-fine')
          : typed('otherFine', 'OFine');
      case 'ghat':
        return filled(line.ghtPct)
          ? computed('GhtWt', result ? weight(result.ghtWt) : '', 'ghat')
          : typed('ghtWt', 'GhtWt');
      case 'detail': {
        // The item-detail grid of the row, a tagged row's stones included (:7109-7277).
        return (
          <td key={position}>
            <button
              type="button"
              className="ghost"
              aria-label={`Item detail ${where}`}
              aria-expanded={detailLine === index}
              onClick={() => (detailLine === index ? setDetailLine(null) : openDetail(index))}
            >
              Detail{line.details.length ? ` (${line.details.length})` : ''}
            </button>
          </td>
        );
      }
      case 'remove':
        return (
          <td key={position}>
            <button
              type="button"
              className="ghost"
              aria-label={`Remove ${where}`}
              onClick={() => removeLine(side, index)}
            >
              ✕
            </button>
          </td>
        );
    }
  }

  const header = (side: Side) => (column: Column, position: number) => {
    const numeric = column.kind === 'input' ? !column.text : column.kind !== 'index';
    return (
      <th key={position} scope="col" className={numeric ? 'num' : undefined}>
        {columnTitle(column, gridSetup[side])}
      </th>
    );
  };

  function grid(side: Side, lines: VoucherLine[], view: GridPreview, full: boolean) {
    const offered = columnSet(side, whForm, lotStock);
    // B248, B129: the columns the company hides are not in the grid (:8237-8240; receive :6266-6274).
    const columns = whSale
      ? whSaleColumns(side, lotStock, gridSetup[side])
      : shownColumns(
          [...offered[0]!, ...(full ? offered[1]! : []), { kind: 'remove' }],
          gridSetup[side],
        ).filter(
          (column) =>
            (column.kind !== 'detail' || residual) &&
            (side !== 'issue' ||
              !(workflow === 'tour-sale' ? WH_SALE_ONLY : TOUR_SALE_ONLY).has(columnName(column))),
        );
    const results = view.lines;
    const sum = (pick: (line: VoucherLine, result: WholesaleLineResult) => number) =>
      lines.reduce((total, line, i) => (results[i] ? total + pick(line, results[i]!) : total), 0);
    const totalsTestId = (name: string) => id(`${side}-total-${name}`);
    return (
      <>
        {/* U02: the grid scrolls in its own box (TR_WH_SALE MSG / MSG_PR); in the desktop layout (desk-items) a lookup
            list opens fixed over it, so the room below for the list is not needed there. */}
        <div
          className="desk-items short"
          style={{ overflowX: 'auto', paddingBottom: 180, marginBottom: -172 }}
          onFocusCapture={(event) => {
            const row = (event.target as HTMLElement).closest('tr');
            const index = row ? [...(row.parentElement?.children ?? [])].indexOf(row) : -1;
            if (index >= 0 && (cursorRow?.side !== side || cursorRow.index !== index))
              setCursorRow({ side, index });
          }}
        >
          <table
            ref={side === 'issue' ? party.issueTable : undefined}
            className="grid"
            aria-label={side === 'issue' ? 'Issue lines' : 'Receive lines'}
            onKeyDown={(event) => {
              if (side === 'issue') touchAutoSave(event);
              (side === 'issue' ? issueKeys : receiveKeys)(event);
            }}
          >
            <thead>
              <tr>{columns.map(header(side))}</tr>
            </thead>
            <tbody>
              {lines.map((line, index) => (
                <tr key={index}>
                  {columns.map((column, position) =>
                    renderCell(column, side, line, results[index] ?? null, index, position),
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted" style={{ marginTop: 8 }}>
          {cursorRow?.side === side ? rowInfo.stock : null}
          Pcs <b data-testid={totalsTestId('pcs')}>{sum((l) => Number(l.pcs || 0))}</b> · GrWt{' '}
          <b data-testid={totalsTestId('gross')}>{weight(sum((l) => Number(l.grossWt || 0)))}</b> ·
          NetWt <b data-testid={totalsTestId('net-wt')}>{weight(sum((_, r) => r.netWt))}</b> · Fine{' '}
          <b data-testid={totalsTestId('fine')}>{weight(view.totals.handledFine)}</b> · ItAmt{' '}
          <b data-testid={totalsTestId('item-amount')}>{money(view.totals.itemAmount)}</b> · Lbr{' '}
          <b data-testid={totalsTestId('labour')}>{money(view.totals.labourAmount)}</b> · Oth{' '}
          <b data-testid={totalsTestId('other')}>{money(view.totals.otherAmount)}</b> · NetAmt{' '}
          <b data-testid={totalsTestId('net-amount')}>{money(view.totals.netAmount)}</b>
        </p>
      </>
    );
  }

  return (
    <div
      className="desk-form"
      ref={formEscape.ref}
      onKeyDown={whForm ? formEscape.onKeyDown : undefined}
      onDoubleClick={(event) => {
        if ((event.target as HTMLElement).closest('input, select, button, label, table, span'))
          return;
        if (hasPrintFiles) setNewPrint(true);
      }}
    >
      {address.question}
      <h1>{cfg.title}</h1>
      <CompanySettingsAlert status={settingsState.status} />
      <div className="panel">
        <div className="row">
          <div className="field">
            <label>
              {whForm ? <WholesaleBookLabel hiddenNo={hiddenNo} /> : 'Book'}
              <BookSelect
                value={coBook}
                disabled={!!loadedVoucherNo}
                onChange={setCoBook}
                mainBooks={[cfg.mainBook]}
              />
            </label>
          </div>
          <div className="field">
            <label htmlFor={id('voucher-no')}>Vch No</label>
            <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
              <WholesaleVoucherNo
                id={id('voucher-no')}
                inputRef={voucherNoRef}
                value={voucherNo}
                onType={setVoucherNo}
                keys={numberKeys}
              />
              <button
                type="button"
                className="ghost"
                onClick={() => void load()}
                disabled={busy || !coBook || !voucherNo.trim()}
              >
                Load
              </button>
              <ContraStepButtons numberBox={voucherNoRef} disabled={busy} list />
              <VoucherNumberNote note={numberKeys.note} />
            </div>
          </div>
          <div className="field">
            {/* Enter on the date moves on to Item Type (SetDate then SendKeys {TAB}, TR_WH_SALE.cs:14440-14449; U237). */}
            <label htmlFor={id('date')}>Vch Date</label>
            <DesktopDateInput
              id={id('date')}
              label="Date"
              bare
              value={h.vchDate}
              coYear={coYear}
              inputRef={numberKeys.dateRef}
              onChange={(iso) => setHeader('vchDate', iso)}
              onAdvance={() => itemTypeRef.current?.focus()}
            />
            {workflow === 'tour-sale' ? null : (
              // The time the blank form opened, or the saved one (:11984; WHS-012).
              <VoucherDayTime
                key={freshKey}
                date={h.vchDate}
                savedTime={voucher.vchTime}
                voucher={loadedVoucherNo}
                testId={cfg.testId}
              />
            )}
          </div>
          <div className="field">
            <label htmlFor={id('item-type')}>Item Type</label>
            <select
              id={id('item-type')}
              ref={itemTypeRef}
              value={h.itType}
              onChange={(event) => setHeader('itType', event.target.value)}
              onKeyDown={(event) => {
                // Enter on Item Type goes to the header West % (cboItemTyp_KeyDown, TR_WH_SALE.cs:16145-16157).
                if (event.key !== 'Enter') return;
                event.preventDefault();
                westRef.current?.focus();
              }}
            >
              <option value="G">Gold</option>
              <option value="S">Silver</option>
            </select>
          </div>
          <div className="field">
            <WholesaleWestField
              id={id('header-west')}
              inputRef={westRef}
              value={h.westPct}
              editing={!!loadedVoucherNo}
              latest={latest}
              setVoucher={setVoucher}
              onDone={() => billRef.current?.focus()}
            />
          </div>
          <div className="field">
            <label htmlFor={id('bill-no')}>Ref No</label>
            <input
              aria-label="Bill No"
              id={id('bill-no')}
              ref={billRef}
              value={h.billNo}
              onChange={(event) => setHeader('billNo', event.target.value)}
              onKeyDown={(event) => {
                // Enter on Ref No sends {TAB} to Ac Code (tBillNo_KeyDown, TR_WH_SALE.cs:15764-15772).
                if (event.key !== 'Enter') return;
                event.preventDefault();
                document.getElementById(id('party'))?.focus();
              }}
            />
          </div>
          <WholesaleLinkFields
            links={links}
            canImportQuotation={!loadedVoucherNo && !busy}
            testId={cfg.testId}
          />
        </div>
        <div className="row">
          <div className="field">
            <label htmlFor={id('party')}>Ac Code</label>
            {/* tAcCode_KeyDown (TR_WH_SALE.cs:14559-14719): a code AC_MAST does not have, blank included, opens the party help (B141). */}
            <LookupPicker
              id={id('party')}
              entity="accounts"
              newAccountGroup="20" // TR_WH_SALE.cs:14555-14561
              value={h.acCode}
              onChange={(value) => setHeader('acCode', value)}
              onPick={pickParty}
              advanceOnPick={false}
              resolveTypedCode
              required
              placeholder="search accounts… (F1)"
              ariaLabel="Party"
            />
          </div>
          <div className="field">
            <label htmlFor={id('party-name')}>Party name</label>
            <input
              className="wh-name"
              id={id('party-name')}
              value={h.acName}
              readOnly={party.nameLocked(h.acCode)}
              onChange={(event) => setHeader('acName', event.target.value)}
              onKeyDown={(event) => party.onNameKeyDown(event, whForm ? address.ask : undefined)}
            />
          </div>
          {whForm ? null : (
            <TourAddressBoxes id={id} header={h} set={setHeader} fields={['mobile', 'city']} />
          )}
          {setting('OTH_ITM_WT_REMOVE') ? (
            <WholesaleOthWtLess
              id={id('oth-wt-less')}
              checked={othWtLess}
              onChange={setOthWtLess}
              onDone={party.focusIssueLine}
            />
          ) : null}
        </div>
        {address.panel}
        {whForm ? null : (
          <div className="row">
            <TourAddressBoxes
              id={id}
              header={h}
              set={setHeader}
              fields={['add1', 'add2', 'add3']}
            />
          </div>
        )}
      </div>

      <div className="panel">
        <div className="toolbar row-head" style={{ justifyContent: 'space-between' }}>
          <h2 style={{ margin: 0 }}>Issue</h2>
          {/* V17-04: over the grid, where the desktop has LOpAmt (TR_WH_SALE.cs:5434), so a long line has room. */}
          <WholesalePartyBalance
            acCode={h.acCode}
            date={h.vchDate}
            time={voucher.vchTime}
            itemType={h.itType}
            band={preview.band}
            id={id}
          />
          {cursorRow?.side === 'issue' ? rowInfo.name : null}
          {whSale ? null : (
            <GridModeToggle
              full={fullIssue}
              setFull={setFullIssue}
              extendedCount={columnSet('issue', whForm, lotStock)[1].length}
              testId={id('issue-grid-mode')}
            />
          )}
        </div>
        {grid('issue', voucher.issued, preview.issued, fullIssue)}
        {detailLine !== null && voucher.issued[detailLine] ? (
          <WholesaleDetailPanel
            mayDelete={mayDeleteRow}
            lineNo={detailLine + 1}
            rows={voucher.issued[detailLine]!.details}
            onChange={(rows) =>
              updateLine('issue', detailLine, (line) => withEditedDetails(line, rows))
            }
            onClose={() => closeDetail(true)}
            columns={gridSetup.detail}
            itemRates={partyRates}
            tagColumn={isShown('issue', 'TAGNO')}
          />
        ) : null}
      </div>

      <div className="panel">
        <div className="toolbar row-head" style={{ justifyContent: 'space-between' }}>
          <h2 style={{ margin: 0 }}>Receive</h2>
          {cursorRow?.side === 'receive' ? rowInfo.name : null}
          {whSale ? null : (
            <GridModeToggle
              full={fullReceive}
              setFull={setFullReceive}
              extendedCount={columnSet('receive', whForm, lotStock)[1].length}
              testId={id('receive-grid-mode')}
            />
          )}
        </div>
        {grid('receive', voucher.received, preview.received, fullReceive)}
      </div>

      <WholesaleSettlement
        id={id}
        voucher={voucher}
        setVoucher={setVoucher}
        preview={preview}
        settings={settings}
        kasarBoxes={residual}
        // tEmpCode, nCrDays and tVchDesc stand between the rate cut and the totals grid (U483).
        entry={
          <>
            <div className="field">
              <label>Employee</label>
              {/* tEmpCode_KeyDown (TR_WH_SALE.cs:14753-14788): a code EMP_MAST does not have, blank included, opens the employee help (B141). */}
              <LookupPicker
                entity="employees"
                value={h.empCode}
                onChange={(value) => setHeader('empCode', value)}
                placeholder="employee… (F1)"
                ariaLabel="Employee"
                required
              />
              <EmployeeName code={h.empCode} />
            </div>
            {workflow === 'tour-sale' ? null : (
              <div className="field">
                <label htmlFor={id('cr-days')}>Cr Days</label>
                <input
                  id={id('cr-days')}
                  inputMode="numeric"
                  maxLength={3}
                  value={h.crDays}
                  onChange={(event) => setHeader('crDays', event.target.value)}
                  onKeyDown={(event) => {
                    // nCrDays_KeyDown (TR_WH_SALE.cs:16072-16080): "0", then the next box.
                    if (event.key !== 'Enter') return;
                    event.preventDefault();
                    setHeader('crDays', String(Math.trunc(Number(event.currentTarget.value) || 0)));
                    focusNext(event.currentTarget);
                  }}
                  style={{ width: 56, textAlign: 'center' }}
                />
              </div>
            )}
            <div className="field">
              <label htmlFor={id('vch-desc')}>Vch Desc</label>
              <input
                id={id('vch-desc')}
                value={h.vchDesc}
                onChange={(event) => setHeader('vchDesc', event.target.value)}
                onKeyDown={(event) => {
                  // Enter on Vch Desc goes to Save (tVchDesc_KeyDown, TR_WH_SALE.cs:14795-14803).
                  if (event.key !== 'Enter') return;
                  event.preventDefault();
                  document.querySelector<HTMLElement>('[data-mnemonic="save"]')?.focus();
                }}
              />
            </div>
          </>
        }
        onLast={() =>
          document.querySelector<HTMLInputElement>('input[aria-label="Employee"]')?.focus()
        }
      />

      {error ? (
        <p className="msg err" role="alert">
          {error}
        </p>
      ) : null}
      <ActionBar
        // U287 (Win(2) round 6, V13-01): the green Saved / Loaded line sits in the fixed action bar, left of the
        // buttons, instead of a line under the form that made the work area scroll 726/724 at 1366x768 (the desktop's
        // form never grows after a save: the print opens over it, NextDm TR_WH_SALE.cs:13427, :13438-13439).
        lead={
          status ? (
            <span
              className="msg ok bar-status"
              role="status"
              data-testid={id('status')}
              title={status}
            >
              {status}
            </span>
          ) : undefined
        }
        print={
          <WholesalePrintArea
            workflow={workflow}
            endpoint={cfg.endpoint}
            coBook={coBook}
            vchNo={loadedVoucherNo}
            savedNo={savedNo}
            onSavedDone={() => setSavedNo('')}
            canPrint={rights.canPrint}
            busy={busy}
            newPrint={newPrint}
            pictures={
              setting('WH_BILL_IMG') ? { on: itemImage, set: (on) => setItemImage(on) } : null
            }
            onMessage={(text, failed) => (failed ? setError(text) : setStatus(text))}
          />
        }
        busy={busy}
        saving={busy}
        saveDisabled={!canSave}
        onSave={() => void save()}
        saveLabel={loadedVoucherNo ? 'Update' : 'Save'}
        onCancel={reset}
        onDelete={() => void remove()}
        deleteDisabled={!loadedVoucherNo}
        onExit={() => router.back()}
      />
      {workflow !== 'tour-sale' && cursorRow?.side === 'issue' ? (
        <RowPicture
          endpoint={`${cfg.endpoint}/entry-helps`}
          tagNo={voucher.issued[cursorRow.index]?.tagNo ?? ''}
          vchSrno={voucher.issued[cursorRow.index]?.vchSrno ?? ''}
          designNo={voucher.issued[cursorRow.index]?.designNo ?? ''}
          designImageId={voucher.issued[cursorRow.index]?.designImgId ?? ''}
          testId={id('row-picture')}
        />
      ) : null}
      <VoucherHelp
        layout="wholesale"
        table="RATE_CUT_DATA"
        book={coBook}
        openKey={numberKeys.listKey}
        onOpen={(vchNo) =>
          void openFromKeys(vchNo).then((ok) => ok && numberKeys.dateRef.current?.focus())
        }
        onClose={() => voucherNoRef.current?.focus()}
        onError={setError}
      />
      <VoucherList
        table="RATE_CUT_DATA"
        book={coBook}
        onLoad={(vchNo) => void openFromKeys(vchNo)}
        printHref={
          workflow !== 'tour-sale' && rights.canPrint
            ? (vchNo) =>
                `/api${cfg.endpoint}/${encodeURIComponent(vchNo)}/print?coBook=${encodeURIComponent(coBook)}&format=html`
            : undefined
        }
        reloadKey={loadedVoucherNo || status}
      />
    </div>
  );
}
