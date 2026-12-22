'use client';
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { WholesaleLineResult } from '@datacare/core';
import { ApiError, del, get, getDownload, post, postCommand, put } from '../lib/api';
import { useIdempotencyKey } from '../lib/idempotencyKey';
import { useFormRights } from '../lib/formRights';
import { SavedOverForm } from './SavedOverForm';
import { useCompanySettings } from '../lib/companySettings';
import {
  WHOLESALE_WORKFLOWS,
  blankLine,
  blankVoucher,
  editLine,
  fineRateCaption,
  formatKasar,
  isActiveLine,
  lineFromTag,
  pickedTagLine,
  lineWithItem,
  money,
  previewVoucher,
  seededWestPct,
  adjustAllWestage,
  voucherFromSaved,
  voucherPayload,
  weight,
  wholesaleSettings,
  withRollup,
  ISSUE_HIDDEN_CELLS,
  ISSUE_KEPT_HIDDEN_CELLS,
  type GridPreview,
  type LineField,
  type SavedVoucher,
  type VoucherHeader,
  type VoucherLine,
  type VoucherState,
  type VoucherTender,
  type WholesaleWorkflow,
} from '../lib/wholesaleVoucher';
import { BookSelect } from './BookSelect';
import { flushSync } from 'react-dom';
import { focusNext } from './focus';
import { WholesaleDetailPanel } from './WholesaleDetailPanel';
import { WholesalePrintBar } from './WholesalePrintBar';
import { useBusinessScope } from './BusinessScope';
import { ActionBar } from './ActionBar';
import { useRouter } from 'next/navigation';
import { GridModeToggle } from './ExtendedGrid';
import { useGridKeyboard } from './GridKeyboard';
import { LookupPicker, type LookupRow } from './LookupPicker';
import { openDocument } from '../lib/openDocument';
import { VoucherList } from './VoucherList';
import { useVoucherNumberKeys, VoucherNumberNote } from './VoucherNumberKeys';
import { useWholesaleLinks, WholesaleLinkFields } from './WholesaleLinks';
import { useWholesalePartyNav } from './useWholesalePartyNav';
import { DesktopDateInput } from './DesktopDateInput';
import { useSaleNextNumber } from '../lib/useSaleNextNumber';

/**
 * TR_WH_SALE on the web: one form for "Wh Sales" and "Rate Cut" (lib/wholesaleVoucher.ts explains the split).
 *
 * Layout follows the desktop form: the party header; the issue grid (`MSG`, what leaves the shop — tags or loose
 * metal); the receive grid (`MSG_PR`, metal the party brings in); the rate-cut band (Fine Rate, Convrt Rate,
 * Conv %, Ac Amt / Ac Fine Dr and Cr, Tot Fine Dr / Cr, Os Fine); and the settlement band `MSG2_TOTAL` with its
 * "Payment" (PR_*) and "Received" (SL_*) columns and rows Net / Cheque / Card / Cash / Kasar / Os
 * (TR_WH_SALE.cs:14904-14914). Every computed cell is the `@datacare/core` arithmetic the API posts with.
 */

type Side = 'issue' | 'receive';

type Column =
  | { kind: 'index' }
  | { kind: 'tag' }
  | { kind: 'item' }
  | { kind: 'input'; field: LineField; label: string; width?: number; text?: boolean }
  | {
      kind: 'computed';
      label: string;
      testId: string;
      value: (result: WholesaleLineResult) => string;
    }
  | { kind: 'rate'; label: string }
  | { kind: 'rateType' }
  | { kind: 'lbrType'; label: string }
  | { kind: 'labour'; label: string }
  | { kind: 'otherFine' }
  | { kind: 'ghat' }
  | { kind: 'detail' }
  | { kind: 'remove' };

const num = (field: LineField, label: string, width = 78): Column => ({
  kind: 'input',
  field,
  label,
  width,
});
const txt = (field: LineField, label: string, width = 96): Column => ({
  kind: 'input',
  field,
  label,
  width,
  text: true,
});
const fineCell: Column = {
  kind: 'computed',
  label: 'Fine',
  testId: 'fine',
  value: (r) => weight(r.fine),
};
const itemAmountCell: Column = {
  kind: 'computed',
  label: 'ItAmt',
  testId: 'item-amount',
  value: (r) => money(r.itemAmount),
};
const netAmountCell: Column = {
  kind: 'computed',
  label: 'NetAmt',
  testId: 'net-amount',
  value: (r) => money(r.netAmount),
};

/** Issue grid `MSG`, in the desktop's column order (TR_WH_SALE.cs:7987-8182). */
const ISSUE_BASE: Column[] = [
  { kind: 'index' },
  { kind: 'tag' },
  { kind: 'item' },
  num('pcs', 'Pcs', 56),
  num('grossWt', 'GrWt'),
  num('othWt', 'OthWt'),
  num('netWt', 'NetWt'),
  num('touch', 'Touch', 64),
  num('westPct', 'West%', 64),
  fineCell,
  { kind: 'rate', label: 'ItRate' },
  { kind: 'rateType' },
  itemAmountCell,
  { kind: 'lbrType', label: 'LType' },
  num('lbrRate', 'LbrRate'),
  { kind: 'labour', label: 'LbrAmt' },
  num('othAmt', 'OthAmt'),
  netAmountCell,
  { kind: 'detail' },
];
const ISSUE_EXTENDED: Column[] = [
  txt('itemName', 'ItName', 140),
  txt('itemLot', 'ItmLot'),
  txt('lotNo', 'LotNo'),
  txt('tblCode', 'Counter', 64),
  txt('designNo', 'Design'),
  txt('itemSize', 'Size', 56),
  txt('hallmarkId', 'HuId'),
  txt('karigarName', 'KrName', 64),
  txt('prCode', 'PrCode', 64),
  num('ghtPct', 'Ght%', 64),
  { kind: 'ghat' },
  num('lessWt', 'LessWt'),
  num('hallmarkFine', 'HmFine'),
  num('convRate', 'ConRate'),
  num('convPct', 'Con%', 64),
  num('otherRate', 'ORate'),
  { kind: 'otherFine' },
  num('mrp', 'Mrp'),
  num('tagCost', 'TagCost'),
  num('taxPct', 'Tax%', 56),
  num('silverFine', 'SlvrFine'),
  num('tagGrossWt', 'TagGwt'),
  num('tagNetWt', 'TagNwt'),
  num('mcxRate', 'McxRate'),
  num('adjustWt', 'AdjWt'),
  txt('issueLcCode', 'IsuLc', 48),
  txt('issueYear', 'IsuYear'),
  txt('issueBook', 'IsuBook', 64),
  txt('issueNo', 'OrdNo', 72),
  num('issueSrno', 'IsuSr', 56),
];

/** Receive grid `MSG_PR` (TR_WH_SALE.cs:6154-6253): no tags, and the ghat is a typed weight. */
const RECEIVE_BASE: Column[] = [
  { kind: 'index' },
  { kind: 'item' },
  num('pcs', 'Pcs', 56),
  num('grossWt', 'GrWt'),
  num('othWt', 'OthWt'),
  num('netWt', 'NetWt'),
  num('ghtWt', 'GhtWt'),
  num('touch', 'Touch', 64),
  num('westPct', 'West%', 64),
  num('lessTouch', 'LTouch', 64),
  fineCell,
  { kind: 'rate', label: 'Rate' },
  { kind: 'rateType' },
  itemAmountCell,
  { kind: 'lbrType', label: 'Ltype' },
  num('lbrRate', 'LRate'),
  { kind: 'labour', label: 'LAmt' },
  num('othAmt', 'OthAmt'),
  netAmountCell,
];
const RECEIVE_EXTENDED: Column[] = [
  txt('itemName', 'ItName', 140),
  txt('itemLot', 'ItmLot'),
  txt('lotNo', 'LotNo'),
  txt('designNo', 'Design'),
  txt('prCode', 'PrCode', 64),
  num('convRate', 'ConRate'),
  num('convPct', 'Con%', 64),
  num('otherRate', 'ORate'),
  { kind: 'otherFine' },
  num('mrp', 'Mrp'),
  num('taxPct', 'TaxPrc', 56),
  num('silverFine', 'SlvFine'),
  num('tagCost', 'TagCost'),
  num('tagNetWt', 'TagNwt'),
  num('mcxRate', 'McxRate'),
  num('adjustWt', 'AdjWt'),
  txt('issueLcCode', 'IsuLc', 48),
  txt('issueYear', 'IsuYear'),
  txt('issueBook', 'IsuBook', 64),
  txt('issueNo', 'IsuNo', 72),
  num('issueSrno', 'IsuSr', 56),
];

const LABOUR_OPTIONS: Array<[string, string]> = [
  ['', '—'],
  ['G', 'Gross'],
  ['N', 'Net'],
  ['K', 'Kg'],
  ['P', 'Pcs'],
];
const RATE_OPTIONS: Array<[string, string]> = [
  ['', 'Item'],
  ['G', '1 g'],
  ['1', '10 g'],
  ['K', 'Kg'],
  ['P', 'Pc'],
];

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
  const cfg = WHOLESALE_WORKFLOWS[workflow];
  const command = useIdempotencyKey();
  // TR_WH_SALE reads USER_SET under the caption it was opened with (MDI_FORM.cs:8149-8156: Wh Quotation).
  const rights = useFormRights(
    workflow === 'wholesale-quotation' ? 'Sales/Wholesale Quotation' : 'Sales/Wholesale Sale',
  );
  /** Item-detail rows and fine kasar are Wh Sales (and its quotation document); Rate Cut and Tour Sales keep their form. */
  const residual = workflow === 'wholesale-sale' || workflow === 'wholesale-quotation';
  const router = useRouter();
  const { lcCode, coYear } = useBusinessScope();
  const companyValues = useCompanySettings();
  const settings = useMemo(() => {
    const base = wholesaleSettings(companyValues);
    // B148: TR_WH_SALE prices a row with an Mrp at it (NextDm :9823-9845); Tour Sales is its own form.
    return workflow === 'tour-sale' ? base : { ...base, line: { ...base.line, mrpPricing: true } };
  }, [companyValues, workflow]);
  const [coBook, setCoBook] = useState('');
  const [voucher, setVoucher] = useState<VoucherState>(() => blankVoucher());
  const [voucherNo, setVoucherNo] = useState('');
  const [loadedVoucherNo, setLoadedVoucherNo] = useState('');
  const [fullIssue, setFullIssue] = useState(false);
  const [fullReceive, setFullReceive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  /**
   * B147: the saved voucher's print, shown right after Save (BtnPrint_Click, TR_WH_SALE.cs:13439); U281: over the form.
   */
  const [printDoc, setPrintDoc] = useState('');
  /** U281: a print that answers after Cancel or a voucher opened is dropped (only the latest print request shows). */
  const printSeq = useRef(0);
  const closePrint = () => {
    printSeq.current += 1;
    setPrintDoc('');
  };
  /** The issue line whose item-detail panel is open (0-based), or null. */
  const [detailLine, setDetailLine] = useState<number | null>(null);
  // B248: the issue columns the company's COL_MAST 'WH_ISU' hides (entry-helps; TR_WH_SALE.cs:8228-8245).
  const [issueHidden, setIssueHidden] = useState<ReadonlySet<string>>(() => new Set());
  const issueHiddenRef = useRef(issueHidden);
  issueHiddenRef.current = issueHidden;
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
    }>(`${cfg.endpoint}/entry-helps`)
      .then((answer) => {
        // The column setup is the company's, whatever voucher is open by now.
        rowChange.current = answer?.rowChange === true;
        if (Array.isArray(answer?.issueHiddenColumns))
          setIssueHidden(new Set(answer.issueHiddenColumns.map((name) => name.toUpperCase())));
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
  const { band, settlement } = preview;
  const h = voucher.header;
  const id = (name: string) => `${cfg.testId}-${name}`;

  // ---- state updates ---------------------------------------------------------------------------
  const setHeader = (field: keyof VoucherHeader, value: string) =>
    setVoucher((v) => ({ ...v, header: { ...v.header, [field]: value } }));
  const setTender = (
    column: 'receivedTender' | 'paymentTender',
    row: keyof VoucherTender,
    value: string,
  ) => setVoucher((v) => ({ ...v, [column]: { ...v[column], [row]: value } }));
  const linesKey = (side: Side) => (side === 'issue' ? 'issued' : 'received');
  /** A spare issue row takes the header West % (CommPassAdd, TR_WH_SALE.cs:8372-8374); a receive row takes nothing (:6320-6326). */
  const spareLine = (side: Side, header: VoucherHeader): VoucherLine =>
    side === 'issue' ? { ...blankLine(), westPct: seededWestPct(header.westPct) } : blankLine();
  const updateLine = (side: Side, index: number, change: (line: VoucherLine) => VoucherLine) =>
    setVoucher((v) => {
      const key = linesKey(side);
      const lines = v[key].map((line, i) => (i === index ? change(line) : line));
      // The desktop grid always keeps a spare row under the last one typed.
      if (isActiveLine(lines[lines.length - 1]!)) lines.push(spareLine(side, v.header));
      return { ...v, [key]: lines };
    });
  const setLine = (side: Side, index: number, field: LineField, value: string) =>
    updateLine(side, index, (line) => editLine(line, field, value));
  const appendLine = (side: Side) =>
    setVoucher((v) => ({
      ...v,
      [linesKey(side)]: [...v[linesKey(side)], spareLine(side, v.header)],
    }));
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
    setVoucher((v) => {
      const key = linesKey(side);
      const lines = v[key].filter((_, i) => i !== index);
      return { ...v, [key]: lines.length ? lines : [blankLine()] };
    });
    return true;
  };
  // B248, B148: a hidden cell is blank on the walked desktop row (:8423-8449), with the desktop's effect on the amounts.
  const tagLine = (row: LookupRow, line: VoucherLine, last: boolean) =>
    walkedTag(lineFromTag(row, line, latest.current.header.westPct), last);
  const pickTag = (index: number, row: LookupRow, last: boolean) =>
    updateLine('issue', index, (line) => tagLine(row, line, last));
  const pickItem = (side: Side, index: number, row: LookupRow) =>
    updateLine(side, index, (line) => lineWithItem(line, row));

  /**
   * A tag number typed without choosing from the list resolves on leaving the cell, as the desktop resolves it on
   * Enter — when it names exactly one available tag. Two live instances stay for the operator to choose.
   */
  async function resolveTypedTag(index: number) {
    const line = latest.current.issued[index];
    const typed = line?.tagNo.trim() ?? '';
    if (!line || !typed || line.explicit) return;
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
      const last = opensRow(index);
      updateLine('issue', index, (current) =>
        current.explicit || current.tagNo.trim() !== typed
          ? current
          : tagLine(exact[0]!, current, last),
      );
    } catch {
      // The save resolves the tag server-side and reports a tag that is not in stock.
    }
  }

  // ---- voucher lifecycle -----------------------------------------------------------------------
  function reset() {
    command.renew();
    setFreshKey((key) => key + 1);
    setVoucher(blankVoucher());
    party.setOldCode('');
    setDetailLine(null);
    closePrint(); // U281: Cancel closes the saved voucher's print over the form
    // CLEAR_DATA writes the book's next number into Voucher No (TR_WH_SALE.cs:12151-12176); B244.
    next.reset(loadedVoucherNo ? '' : next.nextNo);
    setLoadedVoucherNo('');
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
    setVoucher(stored);
    setVoucherNo(view.voucherNo);
    setLoadedVoucherNo(view.voucherNo);
    setDetailLine(null);
    closePrint(); // U281: opening a voucher closes the saved voucher's print over the form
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

  /**
   * B147: BtnPrint_Click refuses a user without the print right ("You Have No Print Rights.....", TR_WH_SALE.cs:13614-13618)
   * and otherwise prints the voucher. A window cannot open once the save has answered (popup blockers allow it only inside
   * the click), so the print shows in the page, as the Purchase / Purchase Return save does (B122).
   */
  async function printSaved(vchNo: string) {
    closePrint();
    const seq = printSeq.current;
    if (!rights.canPrint) {
      setError('You Have No Print Rights.....');
      return;
    }
    try {
      const { blob } = await getDownload(
        `${cfg.endpoint}/${encodeURIComponent(vchNo)}/print?coBook=${encodeURIComponent(coBook)}&format=html`,
      );
      const doc = await blob.text();
      if (seq === printSeq.current) setPrintDoc(doc);
    } catch {
      if (seq === printSeq.current) setPrintDoc('');
    }
  }

  async function save() {
    setBusy(true);
    setError('');
    setStatus('');
    closePrint();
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
      reset();
      next.clear(Number(saved));
      setStatus(`${verb} voucher ${saved.padStart(5, '0')}`);
      // B147: then BtnPrint_Click on the saved voucher (CurPrnVch, TR_WH_SALE.cs:13427, :13438-13439 of the NextDm Lite
      // build), as Purchase Return does after its save (B122). Tour Sales has no print (TR_TOUR_SALE).
      if (workflow !== 'tour-sale') void printSaved(saved);
    } catch (caught) {
      const refusal = message(caught, `${cfg.title} save failed`);
      setError(refusal);
      // tAcCode.Focus() after the party refusal (TR_WH_SALE.cs:12854-12858).
      if (refusal === 'Please Insert Party and try') document.getElementById(id('party'))?.focus();
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    // TR_WH_SALE.cs:13567 (and TR_TOUR_SALE): the desktop's own question.
    if (!loadedVoucherNo || !window.confirm('Are You Sure To Delete This Voucher now?')) {
      return;
    }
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
      setStatus(`Deleted voucher ${deleted}`);
    } catch (caught) {
      setError(message(caught, `${cfg.title} delete failed`));
    } finally {
      setBusy(false);
    }
  }

  // The desktop Save is always live; the writer refuses with its own box (TR_WH_SALE.cs:12854, U100).
  const canSave = !!coBook && !busy;

  // ---- grids -----------------------------------------------------------------------------------
  const issueKeys = useGridKeyboard({
    rowCount: voucher.issued.length,
    onAppendRow: () => appendLine('issue'),
    onRemoveRow: (row) => removeLine('issue', row),
    onEscape: () => setError(''),
  });
  const receiveKeys = useGridKeyboard({
    rowCount: voucher.received.length,
    onAppendRow: () => appendLine('receive'),
    onRemoveRow: (row) => removeLine('receive', row),
    onEscape: () => setError(''),
  });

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
          onChange={(event) => setLine(side, index, field, event.target.value)}
          onKeyDown={(event) => {
            // F1 on Touch / West % / Lbr Rate: the party-item default (TR_WH_SALE.cs:10345-10382).
            if (event.key !== 'F1' || side !== 'issue' || !links.enabled) return;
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
              value={line.itCode}
              onChange={(value) => setLine(side, index, 'itCode', value)}
              onPick={(row) => pickItem(side, index, row)}
              placeholder="item… (F1)"
              ariaLabel={`ItCode ${where}`}
              style={{ minWidth: 110 }}
            />
          </td>
        );
      case 'input':
        return typed(column.field, column.label, column.width, column.text);
      case 'computed':
        return computed(column.label, result ? column.value(result) : '', column.testId);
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
        // Loose lines only: a tagged line takes its stones from the tag (wholesaleDetailRows.ts).
        const tagged = filled(line.tagNo) && line.tagNo.trim().toUpperCase() !== 'N';
        return (
          <td key={position}>
            {tagged ? null : (
              <button
                type="button"
                className="ghost"
                aria-label={`Item detail ${where}`}
                aria-expanded={detailLine === index}
                onClick={() => setDetailLine(detailLine === index ? null : index)}
              >
                Detail{line.details.length ? ` (${line.details.length})` : ''}
              </button>
            )}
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

  const header = (column: Column, position: number) => {
    const label =
      column.kind === 'index'
        ? 'Sr'
        : column.kind === 'tag'
          ? 'TagNo'
          : column.kind === 'item'
            ? 'ItCode'
            : column.kind === 'rateType'
              ? 'Per'
              : column.kind === 'otherFine'
                ? 'OFine'
                : column.kind === 'ghat'
                  ? 'GhtWt'
                  : column.kind === 'detail'
                    ? 'Detail'
                    : column.kind === 'remove'
                      ? ''
                      : column.label;
    const numeric = column.kind === 'input' ? !column.text : column.kind !== 'index';
    return (
      <th key={position} scope="col" className={numeric ? 'num' : undefined}>
        {label}
      </th>
    );
  };

  // B248, B148: an issue cell the company hides is not in the grid (TR_WH_SALE.cs:8237-8240, width 0).
  const hiddenIssueCell = (column: Column) => {
    const cells: Record<string, string> = { ...ISSUE_HIDDEN_CELLS, ...ISSUE_KEPT_HIDDEN_CELLS };
    const name =
      column.kind === 'input'
        ? cells[column.field]
        : column.kind === 'lbrType'
          ? ISSUE_HIDDEN_CELLS.lbrType
          : column.kind === 'labour'
            ? ISSUE_HIDDEN_CELLS.lbrAmt
            : column.kind === 'ghat'
              ? ISSUE_HIDDEN_CELLS.ghtWt
              : column.kind === 'otherFine'
                ? ISSUE_HIDDEN_CELLS.otherFine
                : undefined;
    return name != null && issueHidden.has(name);
  };

  function grid(side: Side, lines: VoucherLine[], view: GridPreview, full: boolean) {
    const columns = [
      ...(side === 'issue' ? ISSUE_BASE : RECEIVE_BASE).filter(
        (column) =>
          (column.kind !== 'detail' || residual) && (side !== 'issue' || !hiddenIssueCell(column)),
      ),
      ...(full
        ? side === 'issue'
          ? ISSUE_EXTENDED.filter((column) => !hiddenIssueCell(column))
          : RECEIVE_EXTENDED
        : []),
      { kind: 'remove' } as Column,
    ];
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
        >
          <table
            ref={side === 'issue' ? party.issueTable : undefined}
            className="grid"
            aria-label={side === 'issue' ? 'Issue lines' : 'Receive lines'}
            onKeyDown={side === 'issue' ? issueKeys : receiveKeys}
          >
            <thead>
              <tr>{columns.map(header)}</tr>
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

  // ---- settlement ------------------------------------------------------------------------------
  const settleField = (
    field:
      | 'fineRate'
      | 'convRate'
      | 'convPct'
      | 'settleDrAmt'
      | 'settleCrAmt'
      | 'settleDrFine'
      | 'settleCrFine',
    label: string,
    derived?: number,
    format: (x: number) => string = money,
  ) => (
    <div className="field">
      <label htmlFor={id(field)}>{label}</label>
      <input
        id={id(field)}
        inputMode="decimal"
        value={h[field]}
        placeholder={derived ? format(derived) : ''}
        onChange={(event) => setHeader(field, event.target.value)}
      />
      {!filled(h[field]) && derived ? (
        <span className="muted" data-testid={id(`derived-${field}`)} style={{ fontSize: 11 }}>
          = {format(derived)} (derived)
        </span>
      ) : null}
    </div>
  );

  /** The fine kasar boxes (nFineKsrDr / nFineKsrCr, TR_WH_SALE.cs:5256-5271): Enter formats "0.000" and goes on. */
  const ksrField = (field: 'ksrFineDr' | 'ksrFineCr', label: string) => (
    <div className="field">
      <label htmlFor={id(field)}>{label}</label>
      <input
        id={id(field)}
        inputMode="decimal"
        maxLength={10}
        value={h[field]}
        style={{ textAlign: 'right', background: '#f0fff0' }}
        onChange={(event) => setHeader(field, event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Enter') return;
          event.preventDefault();
          setHeader(field, formatKasar(event.currentTarget.value));
          focusNext(event.currentTarget);
        }}
      />
    </div>
  );

  const readout = (label: string, value: string, testId: string) => (
    <div className="field">
      <label>{label}</label>
      <output
        aria-label={label}
        data-testid={id(testId)}
        style={{ ...computedStyle, width: 'auto', padding: '6px 8px', borderRadius: 4 }}
      >
        {value}
      </output>
    </div>
  );

  const tenderRow = (row: keyof VoucherTender, label: string) => (
    <tr>
      <th scope="row">{label}</th>
      {(['paymentTender', 'receivedTender'] as const).map((column) => (
        <td key={column} className="num">
          <input
            aria-label={`${column === 'paymentTender' ? 'Payment' : 'Received'} ${label}`}
            inputMode="decimal"
            value={voucher[column][row]}
            onChange={(event) => setTender(column, row, event.target.value)}
            style={{ width: 120, textAlign: 'right' }}
          />
        </td>
      ))}
      <td>
        {row === 'cheque' ? (
          <div className="row" style={{ gap: 8 }}>
            <LookupPicker
              entity="accounts"
              value={voucher.bankAc}
              onChange={(value) => setVoucher((v) => ({ ...v, bankAc: value }))}
              placeholder="bank a/c… (F1)"
              ariaLabel="Bank A/c"
              style={{ minWidth: 160 }}
            />
            <input
              aria-label="Cheque No"
              placeholder="cheque no"
              value={voucher.chqNo}
              onChange={(event) => setVoucher((v) => ({ ...v, chqNo: event.target.value }))}
              style={{ width: 120 }}
            />
          </div>
        ) : row === 'card' ? (
          <LookupPicker
            entity="accounts"
            value={voucher.cardAc}
            onChange={(value) => setVoucher((v) => ({ ...v, cardAc: value }))}
            placeholder="card a/c… (F1)"
            ariaLabel="Card A/c"
            style={{ minWidth: 160 }}
          />
        ) : null}
      </td>
    </tr>
  );

  const bandValue = (label: string, value: number, testId: string) => (
    <td className="num">
      <output aria-label={label} data-testid={id(testId)}>
        {money(value)}
      </output>
    </td>
  );

  return (
    <div className="desk-form">
      <h1>{cfg.title}</h1>
      <div className="panel">
        <div className="row">
          <div className="field">
            <label>
              Book
              <BookSelect value={coBook} onChange={setCoBook} mainBooks={[cfg.mainBook]} />
            </label>
          </div>
          <div className="field">
            <label htmlFor={id('voucher-no')}>Voucher No</label>
            <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
              <input
                id={id('voucher-no')}
                ref={voucherNoRef}
                data-initial-focus
                value={voucherNo}
                onChange={(event) => setVoucherNo(event.target.value)}
                onKeyDown={numberKeys.onKeyDown}
                style={{ width: 90 }}
              />
              <button
                type="button"
                className="ghost"
                onClick={() => void load()}
                disabled={busy || !coBook || !voucherNo.trim()}
              >
                Load
              </button>
              <VoucherNumberNote note={numberKeys.note} />
            </div>
          </div>
          <div className="field">
            {/* Enter on the date moves on to Item Type (SetDate then SendKeys {TAB}, TR_WH_SALE.cs:14440-14449; U237). */}
            <DesktopDateInput
              id={id('date')}
              label="Date"
              value={h.vchDate}
              coYear={coYear}
              inputRef={numberKeys.dateRef}
              onChange={(iso) => setHeader('vchDate', iso)}
              onAdvance={() => itemTypeRef.current?.focus()}
            />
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
            <label htmlFor={id('header-west')}>West %</label>
            <input
              id={id('header-west')}
              ref={westRef}
              inputMode="decimal"
              maxLength={6}
              value={h.westPct}
              onChange={(event) => setHeader('westPct', event.target.value)}
              onKeyDown={(event) => {
                // F1 on an opened voucher: "Update All Item Westage Adjust" (TR_WH_SALE.cs:17275-17334).
                if (event.key === 'F1') {
                  event.preventDefault();
                  if (!loadedVoucherNo) return;
                  const box = event.currentTarget.value;
                  if (
                    !window.confirm(
                      'Are You Sure To Update All Item Westage Adjust As Per West % ?',
                    )
                  )
                    return;
                  const { lines, refused } = adjustAllWestage(latest.current.issued, box);
                  for (let i = 0; i < refused; i++)
                    window.alert('You Cant Adjust Negative West % Please Change West %...');
                  setVoucher((v) => ({ ...v, issued: lines }));
                  return;
                }
                // nWestPrc_KeyDown (TR_WH_SALE.cs:17335-17355): Enter formats the box "0.00", copies it into
                // the issue grid's last row and moves to Ref No — in add mode only; an opened voucher just moves.
                if (event.key !== 'Enter') return;
                event.preventDefault();
                const formatted = money(Number(event.currentTarget.value) || 0);
                setHeader('westPct', formatted);
                if (!loadedVoucherNo)
                  setVoucher((v) => {
                    const lines = v.issued.slice();
                    lines[lines.length - 1] = { ...lines[lines.length - 1]!, westPct: formatted };
                    return { ...v, issued: lines };
                  });
                billRef.current?.focus();
              }}
              style={{ width: 64, textAlign: 'right' }}
            />
          </div>
          <div className="field">
            <label htmlFor={id('bill-no')}>Bill No</label>
            <input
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
          <div className="field" style={{ flex: 2 }}>
            <label>Party</label>
            {/* tAcCode_KeyDown (TR_WH_SALE.cs:14559-14719): a code AC_MAST does not have, blank included, opens the party help (B141). */}
            <LookupPicker
              id={id('party')}
              entity="accounts"
              value={h.acCode}
              onChange={(value) => setHeader('acCode', value)}
              onPick={party.onPick}
              advanceOnPick={false}
              resolveTypedCode
              required
              placeholder="search accounts… (F1)"
              ariaLabel="Party"
            />
          </div>
          <div className="field" style={{ flex: 2 }}>
            <label htmlFor={id('party-name')}>Party name</label>
            <input
              id={id('party-name')}
              value={h.acName}
              onChange={(event) => setHeader('acName', event.target.value)}
              onKeyDown={party.onNameKeyDown}
            />
          </div>
          <div className="field">
            <label htmlFor={id('mobile')}>Mobile</label>
            <input
              id={id('mobile')}
              value={h.mobile}
              onChange={(event) => setHeader('mobile', event.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor={id('city')}>City</label>
            <input
              id={id('city')}
              value={h.city}
              onChange={(event) => setHeader('city', event.target.value)}
            />
          </div>
        </div>
        <div className="row">
          {(['add1', 'add2', 'add3'] as const).map((field, i) => (
            <div className="field" key={field}>
              <label htmlFor={id(field)}>Address {i + 1}</label>
              <input
                id={id(field)}
                value={h[field]}
                onChange={(event) => setHeader(field, event.target.value)}
              />
            </div>
          ))}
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
          </div>
          <div className="field" style={{ flex: 2 }}>
            <label htmlFor={id('vch-desc')}>Vch Desc</label>
            <input
              id={id('vch-desc')}
              value={h.vchDesc}
              onChange={(event) => setHeader('vchDesc', event.target.value)}
            />
          </div>
        </div>
      </div>

      <div className="panel">
        <div className="toolbar" style={{ justifyContent: 'space-between' }}>
          <h2 style={{ margin: 0 }}>Issue</h2>
          <GridModeToggle
            full={fullIssue}
            setFull={setFullIssue}
            extendedCount={ISSUE_EXTENDED.length}
            testId={id('issue-grid-mode')}
          />
        </div>
        {grid('issue', voucher.issued, preview.issued, fullIssue)}
        {detailLine !== null && voucher.issued[detailLine] ? (
          <WholesaleDetailPanel
            mayDelete={mayDeleteRow}
            lineNo={detailLine + 1}
            rows={voucher.issued[detailLine]!.details}
            onChange={(rows) =>
              updateLine('issue', detailLine, (line) =>
                // An edited row is a typed row again: the server recomputes and rolls up (CommPassTotal_Idtl).
                withRollup({ ...line, details: rows, detailsCopied: false }),
              )
            }
            onClose={() => setDetailLine(null)}
          />
        ) : null}
      </div>

      <div className="panel">
        <div className="toolbar" style={{ justifyContent: 'space-between' }}>
          <h2 style={{ margin: 0 }}>Receive</h2>
          <GridModeToggle
            full={fullReceive}
            setFull={setFullReceive}
            extendedCount={RECEIVE_EXTENDED.length}
            testId={id('receive-grid-mode')}
          />
        </div>
        {grid('receive', voucher.received, preview.received, fullReceive)}
      </div>

      {/* As on the desktop form, the rate-cut fields sit beside the settlement band (MSG2_TOTAL at 633,398). */}
      <div className="row desk-footer" style={{ alignItems: 'flex-start' }}>
        <div className="panel" style={{ flex: '1 1 460px' }}>
          <h2 style={{ marginTop: 0 }}>Rate cut</h2>
          {/*
            The desktop's two columns (TR_WH_SALE.cs:5217-5539): each money field sits beside the metal it
            settles — Ac Amt Dr with Ac Fine Cr, Ac Amt Cr with Ac Fine Dr. Ksr Fine Dr/Cr (Wh Sales)
            follow Ac Fine Dr and are added into Tot Fine Dr/Cr.
          */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(2, minmax(150px, 1fr))',
              gap: '0 12px',
            }}
          >
            {readout('Tot Fine Cr', weight(band.totFineCr), 'tot-fine-cr')}
            {readout('Tot Fine Dr', weight(band.totFineDr), 'tot-fine-dr')}
            {settleField('settleDrAmt', 'Ac Amt Dr', settlement.drAmt)}
            {settleField('settleCrFine', 'Ac Fine Cr', settlement.crFine, weight)}
            {settleField('settleCrAmt', 'Ac Amt Cr', settlement.crAmt)}
            {settleField('settleDrFine', 'Ac Fine Dr', settlement.drFine, weight)}
            {residual ? ksrField('ksrFineDr', 'Ksr Fine Dr') : null}
            {residual ? ksrField('ksrFineCr', 'Ksr Fine Cr') : null}
            {settleField('convPct', 'Conv %')}
            {settleField('convRate', 'Convrt Rate')}
            {readout('Os Fine', weight(band.osFine), 'os-fine')}
            {settleField('fineRate', fineRateCaption(settings.ratePar), settlement.fineRate)}
          </div>
        </div>

        <div className="panel" style={{ flex: '0 1 auto' }}>
          <table className="grid" aria-label="Settlement" style={{ width: 'auto' }}>
            <thead>
              <tr>
                <th />
                <th scope="col" className="num">
                  Payment
                </th>
                <th scope="col" className="num">
                  Received
                </th>
                <th scope="col">Account</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">Net Amt</th>
                {bandValue('Payment Net Amt', band.paymentNet, 'payment-net')}
                {bandValue('Received Net Amt', band.receivedNet, 'received-net')}
                <td />
              </tr>
              {tenderRow('cheque', 'Cheque Amt')}
              {tenderRow('card', 'Card Amt')}
              {tenderRow('cash', 'Cash Amt')}
              {tenderRow('kasar', 'Kasar Amt')}
              <tr className="totals">
                <th scope="row">Os Amt</th>
                {bandValue('Payment Os Amt', band.paymentOs, 'payment-os')}
                {bandValue('Received Os Amt', band.receivedOs, 'received-os')}
                <td />
              </tr>
            </tbody>
          </table>
          <p>
            Diff Amount{' '}
            <b data-testid={id('diff-amount')}>
              {band.diffSide ? `${money(band.diffAmount)}  ${band.diffSide}` : '.'}
            </b>
          </p>
        </div>
      </div>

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
          <>
            {(workflow === 'wholesale-sale' || workflow === 'rate-cut') && loadedVoucherNo ? (
              // G14: print file choice, Set and the Print Menu (TR_WH_SALE.cs:11929-11990, :13654-13845); Rate Cut is the
              // same form on a RATE CUT book (MDI_FORM.cs:8112-8118), WP-W1.
              <WholesalePrintBar
                endpoint={workflow === 'rate-cut' ? '/rate-cut' : '/wholesale-sales'}
                coBook={coBook}
                vchNo={loadedVoucherNo}
                canPrint={rights.canPrint}
                busy={busy}
                onMessage={(text, failed) => (failed ? setError(text) : setStatus(text))}
              />
            ) : null}
            {workflow === 'wholesale-quotation' && loadedVoucherNo ? (
              <button
                type="button"
                className="ghost"
                onClick={() => {
                  // TR_WH_SALE.cs:13658-13660. Server independently enforces the print right.
                  if (!rights.canPrint) {
                    setError('You Have No Print Rights.....');
                    return;
                  }
                  openDocument(
                    `/api/wholesale-quotations/${encodeURIComponent(loadedVoucherNo)}/print?coBook=${encodeURIComponent(coBook)}&format=html`,
                  );
                }}
                disabled={busy}
              >
                Print
              </button>
            ) : null}
          </>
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
      {/* U281 (Win(2) round 5, V12-01): the saved voucher's print opens over the form, above the action bar, as the
          desktop's print window does after the save (TR_WH_SALE.cs:13427, :13438-13439 of the NextDm build), so the
          form keeps its size; Close, Cancel or opening a voucher takes it away. */}
      {printDoc ? (
        <SavedOverForm testId={id('saved')} onClose={closePrint}>
          <iframe
            title={`${cfg.title} print`}
            data-testid={id('saved-print')}
            srcDoc={printDoc}
            style={{ width: '100%', height: 360, border: '1px solid #ccc' }}
          />
        </SavedOverForm>
      ) : null}
      <VoucherList
        table="RATE_CUT_DATA"
        book={coBook}
        onLoad={(vchNo) => void openFromKeys(vchNo)}
        openKey={numberKeys.listKey}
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
