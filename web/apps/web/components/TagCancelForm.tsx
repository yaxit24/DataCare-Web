'use client';

import { formatDesktopDate } from '@datacare/core';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from 'react';
import { ApiError } from '../lib/api';
import { useScreenApi } from '../lib/screenApi';
import { renumberNotice } from '../lib/voucherRenumber';
import { useIdempotencyKey } from '../lib/idempotencyKey';
import { useStoneRowRemoval } from './StoneRowRemoval';
import {
  companyFlag,
  companySettingsSaveBlock,
  useCompanySettingsState,
} from '../lib/companySettings';
import { CompanySettingsAlert } from './CompanySettingsAlert';
import { usePrintGate } from '../lib/formRights';
import {
  TAG_CANCEL_MODES,
  blankHeader,
  blankRow,
  changeRow,
  commitCell,
  commitStone,
  duplicateTag,
  gridTotals,
  isActiveRow,
  neighbourVoucher,
  rowFromSaved,
  rowFromLot,
  rowFromSource,
  setCell,
  showCell,
  tagCancelSettings,
  typedText,
  unresolvedTag,
  voucherPayload,
  withSpareRow,
  type GridRow,
  type NumericCell,
  type StockAdjustLotView,
  type StoneDraft,
  type TagCancelMode,
  type TagSourceView,
  type VoucherHeaderDraft,
} from '../lib/tagCancelVoucher';
import {
  CANCEL_COLUMNS,
  ITEM_SIGN_REQUIRED,
  STONE_COLUMNS,
  TRANSFER_COLUMNS,
  adjustColumns,
  applyColumnSettings,
  type ColumnSetting,
  type GridColumn,
} from '../lib/tagCancelColumns';
import { BookSelect } from './BookSelect';
import { focusNext } from './focus';
import { useBusinessScope } from './BusinessScope';
import { ActionBar } from './ActionBar';
import { useRouter } from 'next/navigation';
import { EntityImagePanel } from './EntityImagePanel';
import { useGridKeyboard } from './GridKeyboard';
import { HelpDialog } from './HelpDialog';
import { lookupHelp, TAG_BY_ITEM_PATH, TAG_DESIGN_PATH } from '../lib/lookupHelp';
import { VoucherDayTime } from './VoucherDayTime';
import { LookupPicker, type LookupRow } from './LookupPicker';
import { SaleReturnPrintMenu } from './SaleReturnPrintMenu';
import SubDetailGrid, { type SubDetailRow } from './SubDetailGrid';
import { closeZoomed, openedByZoom, useVoucherZoom } from '../lib/voucherZoom';
import { useVoucherDelete } from '../lib/cashBankDelete';
import { DELETE_QUESTION } from '../lib/cashBankEntry';
import { gridColumns, type GridColumnSetup } from '../lib/gridColumnSetup';
import { useScreenEscape, type ScreenKeyEvent } from '../lib/screenEscape';
import { DesktopDateInput } from './DesktopDateInput';
import type { HelpColumn } from '../lib/msHelp';

/**
 * TR_TAG_CAN — Tag Cancel and Tag Transfer on one form (contract K15), as the desktop opens one form from both
 * menus. The pure half — rows, cell events, payload, reopen — is `lib/tagCancelVoucher.ts`.
 */

/** The voucher help's columns (BtnF1_Click, TR_TAG_CAN.cs:5475-5490): VchNoL 100, VchDateL 120, PartyNameL 300, VchDescL 250, UserL 125. */
const VOUCHER_HELP_COLUMNS: HelpColumn[] = [
  { key: 'vchNo', name: 'VchNoL', width: 100 },
  { key: 'vchDateText', name: 'VchDateL', width: 120 },
  { key: 'partyName', name: 'PartyNameL', width: 300 },
  { key: 'vchDesc', name: 'VchDescL', width: 250 },
  { key: 'mainUser', name: 'UserL', width: 125 },
];

/** The counter help (TR_TAG_CAN.cs:4240-4247): CounterL 400, CodeL 100. */
const COUNTER_HELP_COLUMNS: HelpColumn[] = [
  { key: 'name', name: 'CounterL', width: 400 },
  { key: 'code', name: 'CodeL', width: 100 },
];

const computedStyle: CSSProperties = {
  textAlign: 'right',
  background: '#f4f6f9',
  border: '1px solid transparent',
};

const message = (caught: unknown, fallback: string): string =>
  caught instanceof ApiError
    ? String(caught.body?.message || caught.body?.error || caught.body?.detail || caught.message)
    : fallback;

interface SavedVoucherView {
  voucherNo: string;
  vchDate: string;
  voucherTime: string;
  hiddenVoucherNo: string;
  mainUser: string;
  empCode: string;
  empName: string;
  vchDesc: string;
  lockDate: string;
  userDelete: boolean;
  lines: Array<Record<string, unknown>>;
}

interface VoucherListing {
  columns?: ColumnSetting[];
  stoneColumns?: GridColumnSetup[];
  /** The user's own employee of a new voucher, when EMP_AS_USER is Y (TR_TAG_CAN.cs:4706-4710). */
  employee?: { empCode: string; empName: string } | null;
  nextVoucherNo: string;
  vouchers: Array<{
    vchNo: string;
    vchDate: string;
    partyName: string;
    vchDesc: string;
    mainUser: string;
    lines: number;
  }>;
}

/** `emptied`: an opened voucher was saved with every row taken off and is deleted. */
type SaveAnswer = { vchNo: number; voucherNo: string; emptied?: boolean };

export function TagCancelForm({ mode }: { mode: TagCancelMode }) {
  const { del, get, postCommand, put } = useScreenApi();
  const cfg = TAG_CANCEL_MODES[mode];
  const router = useRouter();
  const { lcCode, coYear } = useBusinessScope();
  const settingsState = useCompanySettingsState(); // B407: a failed read is said, and Save waits
  const companyValues = settingsState.values;
  // DESIGN_HELP = Y lists by design, the design first (TR_TAG_CAN.cs:3875-3879).
  const tagHelpPath = companyFlag(companyValues, 'DESIGN_HELP', 'N') ? TAG_DESIGN_PATH : undefined;
  const settings = useMemo(() => tagCancelSettings(companyValues), [companyValues]);
  const [coBook, setCoBook] = useState('');
  const [listing, setListing] = useState<VoucherListing | null>(null);
  // One array per listing: the help resets its search whenever its rows prop changes.
  const voucherHelpRows = useMemo(
    () =>
      (listing?.vouchers ?? []).map((voucher) => ({
        ...voucher,
        vchDateText: formatDesktopDate(voucher.vchDate),
      })),
    [listing],
  );
  const columns = useMemo(
    () =>
      applyColumnSettings(
        mode === 'cancel'
          ? CANCEL_COLUMNS
          : mode === 'transfer'
            ? TRANSFER_COLUMNS
            : adjustColumns({ tagLot: settings.tagLot, itemLot: settings.itemLot }),
        listing?.columns ?? [],
      ),
    [mode, settings.tagLot, settings.itemLot, listing?.columns],
  );
  const stoneColumns = useMemo(
    () => gridColumns(STONE_COLUMNS, listing?.stoneColumns ?? []),
    [listing?.stoneColumns],
  );
  const stoneTitles = useMemo(
    () =>
      Object.fromEntries(
        stoneColumns.filter((c) => c.title !== c.caption).map((c) => [c.field, c.title]),
      ),
    [stoneColumns],
  );
  // N52: one key per draft; a retried save of the same draft replays instead of posting twice.
  const command = useIdempotencyKey();
  const [header, setHeader] = useState<VoucherHeaderDraft>(() => blankHeader());
  const [rows, setRows] = useState<GridRow[]>(() => [blankRow(settings, mode)]);
  const [voucherNo, setVoucherNo] = useState('');
  /** Counts the times the voucher number was set by the operator or by opening a voucher. */
  const numberTouched = useRef(0);
  const [loaded, setLoaded] = useState<SavedVoucherView | null>(null);
  const [showList, setShowList] = useState(false);
  /** B395: F1 in Vch No before the book's list is in; the help opens when it arrives, if nothing was pressed since. */
  const earlyHelp = useRef(false);
  const [hiddenShown, setHiddenShown] = useState(false);
  /** U231: the modal helps the cells open: stocked tags (:3866-3935) and the location's counters (:4234-4258). */
  const [tagHelp, setTagHelp] = useState<{
    index: number;
    rows: LookupRow[];
    path?: string;
  } | null>(null);
  const [counterHelp, setCounterHelp] = useState<{ index: number; rows: LookupRow[] } | null>(null);
  /** U229: the saved voucher's number while the print choice (MS_PRINT) is up (BtnPrint_Click, :5386-5440). */
  const [printMenu, setPrintMenu] = useState<string | null>(null);
  const rightsForm =
    mode === 'adjust'
      ? 'Inventory/Stock Adjust'
      : mode === 'transfer'
        ? 'Inventory/Tag Transfer'
        : 'Inventory/Tag Cancel';
  const printGate = usePrintGate(rightsForm, (text) => setError(text));
  const deletes = useVoucherDelete(rightsForm, cfg.endpoint, coBook);
  const [active, setActive] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  // The stone-row removal boxes: the question (Yes / No) and then the notice (OK), TR_TAG_CAN.cs:1991, :2014.
  const stoneRemoval = useStoneRowRemoval('tag-cancel-stone-box');
  // The latest rows, for the resolvers that run after an await.
  const latest = useRef(rows);
  useEffect(() => {
    latest.current = rows;
  }, [rows]);
  const id = (name: string) => `${cfg.testId}-${name}`;
  const printUrl = (vchNo: string, copy?: 'O' | 'D' | 'T') =>
    `/api${cfg.endpoint}/${encodeURIComponent(vchNo)}/print?coBook=${encodeURIComponent(coBook)}&format=html${copy ? `&copy=${copy}` : ''}`;
  const current = rows[Math.min(active, rows.length - 1)];
  const totals = useMemo(() => gridTotals(rows), [rows]);
  /** OldValTot / NewValTot (TR_TAG_CAN.cs:2807, :4898): GrWt + NetWt + Mrp + OthAmt + LbrAmt, now and when it opened. */
  const valueTotal = totals.grossWt + totals.netWt + totals.mrp + totals.othAmt + totals.lbrAmt;
  const openedTotal = useRef(0);
  const markOpened = useRef(false);
  useEffect(() => {
    if (!markOpened.current) return;
    markOpened.current = false;
    openedTotal.current = valueTotal;
  });
  // CommPassAdd runs after the company is open, so a new loose row always carries the company labour basis. Rows
  // created before `/settings` answered take it now; tag rows and reopened rows keep their own.
  useEffect(() => {
    setRows((all) =>
      all.map((row) =>
        row.fromTag || row.oldSrNo || row.lbrType === settings.companyLabourType
          ? row
          : { ...row, lbrType: settings.companyLabourType },
      ),
    );
  }, [settings.companyLabourType]);

  // ---- rows ----------------------------------------------------------------------------------------
  const updateRow = (index: number, change: (row: GridRow) => GridRow) =>
    setRows((all) => withSpareRow(changeRow(all, index, change, mode), settings, mode));
  const removeRow = (index: number): boolean => {
    // Ctrl+D: "This Row Record will Removed permantley ?" — the row goes with its stones (TR_TAG_CAN.cs:3712).
    if (!window.confirm('This Row Record will Removed permantley ?')) return false;
    setRows((all) => {
      const left = all.filter((_, i) => i !== index);
      return left.length ? withSpareRow(left, settings, mode) : [blankRow(settings, mode)];
    });
    setActive((position) => Math.max(0, Math.min(position, rows.length - 2)));
    setStatus('Please Save This Voucher Then Effect....');
    return true;
  };
  const gridKeys = useGridKeyboard({
    rowCount: rows.length,
    onAppendRow: () => setRows((all) => [...all, blankRow(settings, mode, all[all.length - 1])]),
    onRemoveRow: removeRow,
    onEscape: () => setError(''),
  });
  /** Esc in the grid belongs to the screen (:5364-5382); the grid's own Esc would swallow it. */
  const onGridKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === 'Escape') setError('');
    else gridKeys(event);
  };

  // ---- tag entry (TR_TAG_CAN.cs:3859-4090) ----------------------------------------------------------
  // Rows whose tag fill is in flight. Picking from the list also moves focus out of the cell, and the typed-number
  // resolution that leaving the cell starts must not race the pick (it would report an ambiguous number the operator
  // has just disambiguated).
  const filling = useRef(new Set<number>());
  // V11-02: the tag fills and typed-tag resolutions in flight. Leaving the cell for the Save / Update button starts a
  // resolution; the save waits for it (and resolves any row still typed) before it writes, so one click saves, as the
  // desktop's BtnSave_Click does on the committed cell (TR_TAG_CAN.cs:4942, :4994-5017).
  const inFlight = useRef(new Set<Promise<unknown>>());
  const track = (work: Promise<unknown>) => {
    inFlight.current.add(work);
    const done = () => inFlight.current.delete(work);
    work.then(done, done);
  };
  // U266: rows whose tag number was left with Enter; the fill that follows moves the cursor on, as the desktop does.
  const enteredTag = useRef(new Set<number>());
  /**
   * Fill row `index` from the live tag. `advance` (an Enter, a pick from the list or the help) moves the cursor as
   * TEXT_ENTRY_KeyDown col 1 does after the fill (TR_TAG_CAN.cs:4029-4050): on the last row a new row is added and the
   * cursor goes to its TagNo; on another row it goes on to the next cell.
   */
  async function fillTag(index: number, tagNo: string, vchSrno?: number, advance = false) {
    const wanted = typedText(tagNo).trim();
    if (!wanted) return;
    if (duplicateTag(latest.current, index, wanted)) {
      // TR_TAG_CAN.cs:3933: the box "Duplicate Tag No"; the cursor stays in the cell.
      setError('Duplicate Tag No');
      if (advance) focusCell(`TagNo line ${index + 1}`);
      return;
    }
    filling.current.add(index);
    const before = latest.current[index]?.tagNo.trim();
    let retyped = false;
    try {
      const query = new URLSearchParams({ coBook, tagNo: wanted });
      if (vchSrno) query.set('vchSrno', String(vchSrno));
      const source = await get<TagSourceView>(`${cfg.endpoint}/source?${query}`);
      // The operator typed another number in the cell while this one was read: theirs stays and is looked up instead.
      const now = latest.current[index]?.tagNo.trim();
      if (now !== before && now !== wanted) {
        retyped = true;
        return;
      }
      // The same number on another row may have been filled while this one was read (TR_TAG_CAN.cs:3907-3915).
      if (duplicateTag(latest.current, index, wanted)) {
        setError('Duplicate Tag No');
        if (advance) focusCell(`TagNo line ${index + 1}`);
        return;
      }
      const after = latest.current[index + 1];
      const wasLast = !after || !isActiveRow(after);
      // The filled rows are also kept in `latest` at once, so a save waiting on this fill writes them (V11-02).
      latest.current = withSpareRow(
        changeRow(latest.current, index, (row) => rowFromSource(source, row, settings, mode), mode),
        settings,
        mode,
      );
      updateRow(index, (row) => rowFromSource(source, row, settings, mode));
      setActive(index);
      setError('');
      if (advance && mode !== 'transfer') {
        if (wasLast) focusCell(`TagNo line ${index + 2}`);
        else setTimeout(() => focusNextCell(`TagNo line ${index + 1}`), 0);
      }
    } catch (caught) {
      setError(message(caught, 'tag lookup failed'));
    } finally {
      filling.current.delete(index);
      const cell = document.querySelector(`input[aria-label="TagNo line ${index + 1}"]`);
      if (retyped && document.activeElement !== cell) track(resolveTypedTag(index));
    }
  }

  // The typed numbers being looked up, by row: leaving the cell twice asks once, so one help opens for one number.
  const resolving = useRef(new Map<number, string>());
  /** A number typed without choosing from the list resolves on leaving the cell when it names one live instance. */
  async function resolveTypedTag(index: number, onSave = false) {
    const row = latest.current[index];
    if (filling.current.has(index) || !row || !unresolvedTag(row)) return;
    const typed = row.tagNo.trim();
    if (resolving.current.get(index) === typed) return;
    resolving.current.set(index, typed);
    try {
      const found = await get<LookupRow[]>(
        `/lookup/available-tags?q=${encodeURIComponent(typed)}&limit=10`,
      );
      // A pick made while the lookup ran has settled the row already.
      const now = latest.current[index];
      if (filling.current.has(index) || !now || !unresolvedTag(now) || now.tagNo.trim() !== typed) {
        return;
      }
      const exact = (found ?? []).filter(
        (candidate) =>
          String(candidate.code ?? '')
            .trim()
            .toUpperCase() === typed,
      );
      if (exact.length === 1) {
        await fillTag(
          index,
          typed,
          Number(exact[0]!.VCH_SRNO) || undefined,
          // A save's own resolution does not move the cursor (V11-02); an Enter does (U266).
          enteredTag.current.delete(index) && !onSave,
        );
      } else if (onSave) {
        // The save names the row itself (the desktop's save-time check, TR_TAG_CAN.cs:5000-5003).
        return;
      } else if (exact.length > 1) {
        // TR_TAG_CAN.cs:3939-3970: a number that is in stock more than once opens the list of its own instances.
        setTagHelp({ index, rows: exact, path: TAG_BY_ITEM_PATH });
      } else {
        // U231, TR_TAG_CAN.cs:3866-3935: a typed tag with no stock opens the modal stocked-tag help, no message.
        await openTagHelp(index, typed);
      }
    } catch (caught) {
      setError(message(caught, 'tag lookup failed'));
    } finally {
      if (resolving.current.get(index) === typed) resolving.current.delete(index);
    }
  }

  /** The cursor into a cell; a row that was only just added may need a moment to be drawn. */
  const focusCell = (label: string, tries = 10) =>
    setTimeout(() => {
      const input = document.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`);
      if (!input && tries > 0) return void focusCell(label, tries - 1);
      input?.focus();
      input?.select();
    }, 0);

  /** The stocked-tag help (MS_HELP over every tag in stock, :3877-3905), opened by an unknown typed tag. */
  async function openTagHelp(index: number, typed: string) {
    try {
      const all = (await get<LookupRow[]>('/lookup/available-tags?q=&help=Y')) ?? [];
      const { rows } = lookupHelp('available-tags', tagHelpPath, all);
      // Another number was typed while the rows were on their way: a help for the old one would take its keys.
      if (latest.current[index]?.tagNo.trim() !== typed) return;
      setTagHelp({ index, rows, path: tagHelpPath });
    } catch (caught) {
      setError(message(caught, 'tag lookup failed'));
    }
  }

  /** TEXT_ENTRY_KeyDown col 5 (:4229-4258): a counter not in TABLE_MAST opens the location's counter help. */
  async function resolveCounter(index: number, typed: string) {
    try {
      const found =
        (await get<LookupRow[]>(`/lookup/counters?q=${encodeURIComponent(typed)}&limit=20`)) ?? [];
      const exact = found.find(
        (row) =>
          String(row.code ?? '')
            .trim()
            .toUpperCase() === typed.toUpperCase(),
      );
      if (exact) {
        updateRow(index, (r) => setCell(r, 'tblCode', String(exact.code)));
        focusNextCell(`Counter line ${index + 1}`);
        return;
      }
      await openCounterHelp(index);
    } catch (caught) {
      setError(message(caught, 'counter lookup failed'));
    }
  }

  /** The location's counter help (TR_TAG_CAN.cs:4238-4253): TABLE_NAME / TABLE_CODE ordered by name. */
  async function openCounterHelp(index: number) {
    try {
      const rows = (await get<LookupRow[]>('/lookup/counters?q=&help=Y')) ?? [];
      setCounterHelp({ index, rows });
    } catch (caught) {
      setError(message(caught, 'counter lookup failed'));
    }
  }

  /** Move to the cell after `label`'s, as Enter does (the grid's own move was stopped while the lookup ran). */
  function focusNextCell(label: string) {
    const input = document.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`);
    if (!input) return;
    focusNext(input);
  }

  async function resolveTransferItem(index: number) {
    const row = latest.current[index];
    const code = row?.trfrItCode.trim() ?? '';
    if (!row || !code || row.trfrItName) return;
    try {
      const found = await get<LookupRow[]>(`/lookup/items?q=${encodeURIComponent(code)}&limit=10`);
      const exact = (found ?? []).find(
        (candidate) =>
          String(candidate.code ?? '')
            .trim()
            .toUpperCase() === code,
      );
      // Only the code that was looked up is named: a pick made meanwhile has named its own item.
      const settled = (r: GridRow | undefined) =>
        !r || r.trfrItCode.trim() !== code || !!r.trfrItName;
      if (settled(latest.current[index])) return;
      updateRow(index, (r) =>
        settled(r) ? r : { ...r, trfrItName: exact ? String(exact.name ?? '') : '' },
      );
      if (!exact) setError(`transfer item ${code} not found`);
    } catch {
      // The save checks the transfer item and names it if it does not exist.
    }
  }

  // ---- voucher lifecycle ----------------------------------------------------------------------------
  const refreshListing = useCallback(
    async (book: string): Promise<VoucherListing | null> => {
      if (!book) return null;
      try {
        const view = await get<VoucherListing>(
          `${cfg.endpoint}?coBook=${encodeURIComponent(book)}`,
        );
        setListing(view);
        return view;
      } catch (caught) {
        setError(message(caught, `${cfg.title} list failed`));
        return null;
      }
    },
    [cfg.endpoint, cfg.title, get],
  );

  /** A new voucher's header: the user's own employee when the company asks for it (:4706-4710). */
  const newHeader = (view?: VoucherListing | null): VoucherHeaderDraft => ({
    ...blankHeader(),
    ...(view?.employee ?? {}),
  });

  function clearScreen(next?: VoucherListing | null) {
    setHeader(newHeader(next ?? listing));
    openedTotal.current = 0;
    setRows([blankRow(settings, mode)]);
    setLoaded(null);
    setActive(0);
    setVoucherNo((next ?? listing)?.nextVoucherNo ?? '');
  }

  // B395: the help asked for before the list was in opens with it only while the cursor is still in Vch No and no key
  // was pressed there since; a key in between is the operator's next step, not a search in a help that was not there.
  useEffect(() => {
    if (!listing || !earlyHelp.current) return;
    earlyHelp.current = false;
    if (document.activeElement?.id === id('vch-no')) setShowList(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only the list's arrival opens it
  }, [listing]);

  const bookShown = useRef('');
  useEffect(() => {
    // CLEAR_DATA on a new book: the next number is MAX(VCH_NO) + 1 of the book. The first book only arrives late (the
    // desktop has it before the form shows), so it keeps what was typed while it was on its way.
    const firstBook = bookShown.current === '';
    bookShown.current = coBook;
    if (!firstBook) {
      setLoaded(null);
      setRows([blankRow(settings, mode)]);
      setHeader(blankHeader());
      setActive(0);
    }
    setError('');
    setStatus('');
    // A number the operator typed (or a voucher opened) while the list was still on its way is theirs: the late
    // next-number answer must not replace it.
    const touched = numberTouched.current;
    openedTotal.current = 0;
    void refreshListing(coBook).then((view) => {
      if (numberTouched.current === touched) setVoucherNo(view?.nextVoucherNo ?? '');
      if (numberTouched.current === touched && view?.employee)
        setHeader((h) => (h.empCode ? h : { ...h, ...(view.employee as Partial<typeof h>) }));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coBook]);

  async function open(no: string): Promise<SavedVoucherView> {
    const view = await get<SavedVoucherView>(
      `${cfg.endpoint}/${encodeURIComponent(no)}?coBook=${encodeURIComponent(coBook)}`,
    );
    setLoaded(view);
    numberTouched.current += 1;
    setVoucherNo(view.voucherNo);
    setHeader({
      vchDate: view.vchDate,
      empCode: view.empCode,
      empName: view.empName,
      vchDesc: view.vchDesc,
    });
    setRows(
      withSpareRow(
        view.lines.map((line) => rowFromSaved(line, settings, mode)),
        settings,
        mode,
      ),
    );
    setActive(0);
    markOpened.current = true;
    return view;
  }

  async function load(no = voucherNo) {
    if (!coBook || !no.trim()) return;
    setBusy(true);
    setError('');
    setStatus('');
    try {
      const view = await open(no.trim());
      setStatus(`Loaded voucher ${view.voucherNo}`);
    } catch (caught) {
      setError(message(caught, `${cfg.title} load failed`));
    } finally {
      setBusy(false);
    }
  }

  useVoucherZoom({
    ready: !!coBook,
    book: coBook,
    setBook: setCoBook,
    load: (vchNo) => load(vchNo),
  });

  async function step(direction: 'previous' | 'next') {
    const numbers = (listing?.vouchers ?? []).map((voucher) => voucher.vchNo);
    const target = neighbourVoucher(numbers, loaded?.voucherNo ?? voucherNo, direction);
    if (!target) {
      // The desktop says nothing at the first voucher (TR_TAG_CAN.cs:5726-5783).
      setStatus(direction === 'next' ? 'Last Record...' : '');
      return;
    }
    await load(target);
  }

  const focusById = (name: string) =>
    setTimeout(() => document.getElementById(id(name))?.focus(), 0);

  /**
   * Enter in the Vch No box runs DISPLAY_DATA (TR_TAG_CAN.cs:5667-5688): a number with a voucher shows it; a number with
   * none goes quietly to Vch Date (:4906-4910). The vouchers of the book are already listed, so no request goes out
   * for a number the book does not have.
   */
  async function enterVoucherNo() {
    const typed = voucherNo.trim();
    const known = !!typed && (listing?.vouchers ?? []).some((voucher) => voucher.vchNo === typed);
    if (known) await load(typed);
    focusById('vch-date');
  }

  async function save() {
    // B407: Save waits while the settings load and after a failed read (lib/companySettings).
    const settingsBlock = companySettingsSaveBlock(settingsState);
    if (settingsBlock) return setError(settingsBlock);
    // V11-02: a tag typed in a row and not yet resolved (the click on Update left the cell, so its resolution is
    // only starting) is resolved first and the voucher then saved in the same click: BtnSave_Click reads the
    // committed grid (TR_TAG_CAN.cs:4994-5017; a new voucher's typed tag takes its VCH_SRNO from MAIN_STOCK there).
    setBusy(true);
    try {
      while (inFlight.current.size) await Promise.all([...inFlight.current]);
      for (let index = 0; index < latest.current.length; index++) {
        if (unresolvedTag(latest.current[index]!)) await resolveTypedTag(index, true);
      }
      while (inFlight.current.size) await Promise.all([...inFlight.current]);
    } finally {
      setBusy(false);
    }
    const rows = latest.current;
    const pending = rows.findIndex(unresolvedTag);
    if (pending >= 0) {
      const typed = rows[pending]!.tagNo.trim();
      // TR_TAG_CAN.cs:5000-5003: a saved voucher whose tag was typed in again, not picked, is refused with this text
      // and the cursor goes back to the tag cell. A new voucher has no such box (the desktop looks the tag id up).
      setError(
        loaded
          ? ` ${typed}  This TagNo Has No Tag Id Please Re Enter This Tag and Try...`
          : `Row ${pending + 1}: resolve tag ${typed} before saving`,
      );
      if (loaded) focusCell(`TagNo line ${pending + 1}`);
      return;
    }
    setBusy(true);
    setError('');
    setStatus('');
    try {
      const body = voucherPayload(header, rows, mode, { coBook, coYear, lcCode });
      const verb = loaded ? 'Updated' : 'Saved';
      // The number this screen showed for a new voucher. The server numbers a create at save, under the book's lock;
      // when that is not the number shown, the desktop's save-time notice says so (TR_TAG_CAN.cs:5046 {{New Voucher No: }}).
      const shown = loaded ? '' : voucherNo;
      const result = loaded
        ? await put<SaveAnswer>(`${cfg.endpoint}/${encodeURIComponent(loaded.voucherNo)}`, body)
        : await postCommand<SaveAnswer>(cfg.endpoint, body, command.key);
      if (!loaded) command.renew();
      const saved = result.voucherNo ?? String(result.vchNo).padStart(5, '0');
      const notice = renumberNotice(shown, saved, 'tag-cancel');
      // U229, BtnSave_Click (TR_TAG_CAN.cs:5296-5306): after a save or an update the desktop clears the form to the next
      // voucher (CLEAR_DATA: next Vch No, date back to today, empty grid) and opens the print choice (BtnPrint_Click,
      // :5386-5440). It shows no message; the web names the saved voucher at the top of the form, where it is seen.
      // Opened from a report, the form closes instead (:5298-5302).
      if (openedByZoom()) return closeZoomed(router);
      const view = await refreshListing(coBook);
      clearScreen(view);
      if (result.emptied) {
        setStatus(`Voucher ${saved} was saved without rows and is deleted`);
        return;
      }
      setStatus(notice ?? `${verb} voucher ${saved}`);
      // The Save button is at the foot of the page; the saved line and the print choice are at the top, so bring them
      // into view once they are drawn (U229: seen at 1366x768).
      setTimeout(
        () =>
          document
            .querySelector(`[data-testid="${id('status')}"]`)
            ?.scrollIntoView?.({ block: 'start' }),
        0,
      );
      // Tag Transfer has no bill (its menu prints nothing); the other two menus print TagCanBill.
      if (mode !== 'transfer') {
        if (printGate.canPrint) setPrintMenu(saved);
        else setError('You Have No Print Rights.....'); // TR_TAG_CAN.cs:5390-5393
      }
    } catch (caught) {
      setError(message(caught, `${cfg.title} save failed`));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!loaded) return;
    // The lock date and the right come before the question (TR_TAG_CAN.cs:5338-5345); the route decides again.
    const refused = deletes.refusal({
      lockDate: loaded.lockDate,
      vchDate: header.vchDate,
      userDelete: loaded.userDelete,
    });
    if (refused) return setError(refused);
    if (!window.confirm(DELETE_QUESTION)) return;
    setBusy(true);
    setError('');
    try {
      await del(
        `${cfg.endpoint}/${encodeURIComponent(loaded.voucherNo)}?coBook=${encodeURIComponent(coBook)}`,
      );
      const deleted = loaded.voucherNo;
      const view = await refreshListing(coBook);
      clearScreen(view);
      setStatus(`Delete Success. Voucher ${deleted}`);
    } catch (caught) {
      setError(deletes.errorText(caught));
    } finally {
      setBusy(false);
    }
  }

  const hasLines = rows.some((row) => row.fromTag || row.itCode.trim());
  // An opened voucher whose rows were all taken off can be saved: that deletes it (TR_TAG_CAN.cs:5050-5096).
  const canSave = !!coBook && (hasLines || !!loaded) && !busy;

  /** TR_TAG_CAN_KeyDown (:5364-5382): Esc closes a form whose totals did not change; else it leaves the grid for Employee. */
  const onScreenKeyDown = (event: ScreenKeyEvent) => {
    if (event.key !== 'Escape' || event.defaultPrevented || event.ctrlKey) return;
    if (document.querySelector('[role="dialog"],[data-lookup-open],dialog[open]')) return;
    if (valueTotal === openedTotal.current) {
      event.preventDefault();
      router.back();
    } else if ((event.target as HTMLElement).closest?.('table')) {
      event.preventDefault();
      // At once, not on a timer: a cursor moved later leaves the cell the operator has gone back to and typed in.
      document.querySelector<HTMLInputElement>('input[aria-label="Employee"]')?.focus();
    }
  };
  const screenRef = useScreenEscape<HTMLDivElement>(onScreenKeyDown);

  // ---- cells ---------------------------------------------------------------------------------------
  /**
   * Enter on a blank help cell that may stay blank (a Stock Adjust tag or lot) moves to the next cell instead of
   * choosing from the list the cell opened on focus.
   */
  function passBlankEnter(event: KeyboardEvent<HTMLTableCellElement>, value: string) {
    if (event.key !== 'Enter' || event.altKey || event.ctrlKey || String(value ?? '').trim())
      return;
    event.preventDefault();
    event.stopPropagation();
    let next = event.currentTarget.nextElementSibling;
    while (next) {
      const input = next.querySelector<HTMLInputElement>('input:not([readonly]):not([disabled])');
      if (input) {
        input.focus();
        return;
      }
      next = next.nextElementSibling;
    }
  }

  function renderCell(column: GridColumn, row: GridRow, index: number, position: number) {
    // "line N", never "row N": the stone grid under this one labels its own cells "ItCode row N", "Pcs row N", ….
    const where = `line ${index + 1}`;
    const locked = column.tagLocked && row.fromTag;
    const field = column.field as keyof GridRow;
    switch (column.kind) {
      case 'index':
        return (
          <td key={position} className="muted">
            {index + 1}
          </td>
        );
      case 'tag':
        return (
          <td
            key={position}
            // The box itself was left, for another control: the picker's own help is inside this cell, and a second help
            // over it would take the cursor back and forth without end.
            onBlur={(event) => {
              const inside = event.currentTarget.querySelector('input');
              if (
                (event.target as Node) !== inside ||
                event.currentTarget.contains(event.relatedTarget)
              )
                return;
              track(resolveTypedTag(index));
            }}
            // TR_TAG_CAN.cs:3866: a Stock Adjust line may have no tag; Enter on a blank tag moves to ItCode.
            onKeyDownCapture={(event) => {
              // U266: a typed tag left with Enter moves the cursor on once it is filled (fillTag).
              if (event.key === 'Enter' && !event.altKey && !event.ctrlKey && row.tagNo.trim())
                enteredTag.current.add(index);
              if (mode === 'adjust') passBlankEnter(event, row.tagNo);
              // U384: in Tag Cancel the same Enter opens the stocked-tag help (:3866-3892).
              else if (
                event.key === 'Enter' &&
                !event.altKey &&
                !event.ctrlKey &&
                !row.tagNo.trim()
              ) {
                event.preventDefault();
                event.stopPropagation();
                track(openTagHelp(index, ''));
              }
            }}
          >
            <LookupPicker
              entity="available-tags"
              searchPath={tagHelpPath}
              value={row.tagNo}
              onChange={(value) => updateRow(index, (r) => setCell(r, 'tagNo', value))}
              onPick={(picked) => {
                enteredTag.current.delete(index);
                track(
                  fillTag(
                    index,
                    String(picked.code ?? ''),
                    Number(picked.VCH_SRNO) || undefined,
                    true,
                  ),
                );
              }}
              placeholder="tag… (F1)"
              ariaLabel={`TagNo ${where}`}
              style={{ minWidth: column.width }}
            />
          </td>
        );
      case 'item':
        if (locked) {
          return (
            <td key={position}>
              <input
                readOnly
                aria-label={`ItCode ${where}`}
                value={row.itCode}
                title={row.itName}
                style={{ width: column.width, background: '#f4f6f9' }}
              />
            </td>
          );
        }
        return (
          <td key={position}>
            <LookupPicker
              entity="items"
              value={row.itCode}
              onChange={(value) => updateRow(index, (r) => setCell(r, 'itCode', value))}
              onPick={(picked) =>
                updateRow(index, (r) => ({
                  ...r,
                  itCode: String(picked.code ?? ''),
                  itName: String(picked.name ?? ''),
                  itType: String(picked.IT_TYPE ?? r.itType),
                  rateType: String(picked.RATE_TYPE ?? r.rateType),
                }))
              }
              placeholder="item… (F1)"
              ariaLabel={`ItCode ${where}`}
              style={{ minWidth: column.width }}
              // U231, TEXT_ENTRY_KeyDown col 4 (TR_TAG_CAN.cs:4191-4228): a blank or unknown ItCode opens the item help.
              required
            />
          </td>
        );
      case 'text':
        return (
          <td key={position}>
            <input
              aria-label={`${column.label} ${where}`}
              value={String(row[field] ?? '')}
              readOnly={locked}
              maxLength={column.maxLength}
              onChange={(event) =>
                updateRow(index, (r) => setCell(r, field as never, event.target.value))
              }
              onKeyDown={(event) => {
                // U231, TEXT_ENTRY_KeyDown col 5 (TR_TAG_CAN.cs:4229-4258): a typed counter that is not in TABLE_MAST
                // opens the counter help of the location, and the cursor stays.
                // B251: on the running Lite desktop, Enter in the blank Counter of a tag-less line whose item was just
                // picked opens the same help (CounterL / CodeL, MAIN STOCK 001; final QA Q4-05 Q-stockadj-5-desk.png,
                // also C4-sa2-rowdone-desk.png), and the line saves the picked TBL_CODE (:5133, Ac_Stock.cs:48-58
                // copies A.TBL_CODE). A blank counter on a line without an item still moves on.
                if (column.label !== 'Counter' || locked || event.key !== 'Enter') return;
                const typed = event.currentTarget.value.trim();
                if (!typed) {
                  if (row.tagNo.trim() || !row.itCode.trim()) return;
                  event.preventDefault();
                  void openCounterHelp(index);
                  return;
                }
                event.preventDefault();
                void resolveCounter(index, typed);
              }}
              style={{
                width: column.width,
                textTransform: 'uppercase',
                ...(locked ? { background: '#f4f6f9' } : {}),
              }}
            />
          </td>
        );
      case 'number': {
        const cell = field as NumericCell;
        return (
          <td key={position} className="num">
            <input
              aria-label={`${column.label} ${where}`}
              data-testid={id(`${cell}-${index}`)}
              value={String(row[cell] ?? '')}
              readOnly={locked}
              inputMode="decimal"
              onChange={(event) => updateRow(index, (r) => setCell(r, cell, event.target.value))}
              onFocus={() => setActive(index)}
              onKeyDown={(event) => {
                // TEXT_ENTRY_KeyDown col 11 (TR_TAG_CAN.cs:4265-4279): GrWt must not be 0, and Enter goes to the last row of
                // the stone grid. A line without a tag has no stones here, so it goes on to LsWt.
                if (cell !== 'grossWt' || event.key !== 'Enter') return;
                if (!(Number(event.currentTarget.value) || 0)) {
                  event.preventDefault();
                  event.currentTarget.select();
                } else if (row.fromTag) {
                  event.preventDefault();
                  focusCell(`ItCode row ${Math.max(1, row.stones.length)}`);
                }
              }}
              onBlur={() => {
                if (locked) return;
                updateRow(index, (r) => commitCell(r, cell, settings));
              }}
              style={{
                width: column.width,
                textAlign: 'right',
                ...(locked ? { background: '#f4f6f9' } : {}),
              }}
            />
          </td>
        );
      }
      case 'transferItem':
        return (
          <td key={position} onBlur={() => void resolveTransferItem(index)}>
            <LookupPicker
              entity="items"
              value={row.trfrItCode}
              onChange={(value) =>
                updateRow(index, (r) => ({ ...setCell(r, 'trfrItCode', value), trfrItName: '' }))
              }
              onPick={(picked) =>
                updateRow(index, (r) => ({
                  ...r,
                  trfrItCode: String(picked.code ?? ''),
                  trfrItName: String(picked.name ?? ''),
                }))
              }
              placeholder="item… (F1)"
              ariaLabel={`TrfrItm ${where}`}
              style={{ minWidth: column.width }}
            />
          </td>
        );
      case 'transferName':
        return (
          <td key={position}>
            <input
              readOnly
              tabIndex={-1}
              aria-label={`TrfrItmName ${where}`}
              value={row.trfrItName}
              style={{ width: column.width, background: '#f4f6f9' }}
            />
          </td>
        );
      case 'lot': {
        const lotField = field as 'lotNo' | 'itmLot';
        return (
          <td
            key={position}
            // A blank lot is allowed: Enter moves on (TR_TAG_CAN.cs:4089-4092, :4140-4143).
            onKeyDownCapture={(event) => passBlankEnter(event, row[lotField])}
          >
            <LookupPicker
              entity="stock-adjust-lots"
              searchPath={`${cfg.endpoint}/lots?kind=${lotField === 'lotNo' ? 'tag' : 'item'}`}
              value={row[lotField]}
              onChange={(value) => updateRow(index, (r) => setCell(r, lotField, value))}
              onPick={(picked) =>
                updateRow(index, (r) =>
                  rowFromLot(r, lotField, picked as unknown as StockAdjustLotView, settings),
                )
              }
              placeholder="lot… (F1)"
              ariaLabel={`${column.label} ${where}`}
              style={{ minWidth: column.width }}
              // MSG_EnterCell cols 2 and 3 (TR_TAG_CAN.cs:2969-2987): the lots of a saved voucher are read-only.
              readOnly={!!loaded}
            />
          </td>
        );
      }
      case 'sign':
        return (
          <td key={position}>
            <input
              aria-label={`Sign ${where}`}
              value={row.itmSign}
              maxLength={1}
              onChange={(event) =>
                updateRow(index, (r) => setCell(r, 'itmSign', event.target.value))
              }
              onFocus={() => setActive(index)}
              onKeyDown={(event) => {
                if (event.key !== 'Enter') return;
                // TEXT_ENTRY_KeyDown col 8 (TR_TAG_CAN.cs:4259-4263): only + or - moves on.
                const sign = event.currentTarget.value.trim();
                if (sign !== '+' && sign !== '-') {
                  event.preventDefault();
                  setError(ITEM_SIGN_REQUIRED);
                } else setError('');
              }}
              style={{ width: column.width, textAlign: 'center' }}
            />
          </td>
        );
    }
  }

  /** Enter on an empty stone ItCode goes back to the line, to the cell after GrWt (TEXT_IDTL_KeyDown, TR_TAG_CAN.cs:2061-2069). */
  const onStoneKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const box = event.target as HTMLElement;
    if (event.key !== 'Enter' || event.altKey || event.ctrlKey || event.shiftKey) return;
    if (!(box instanceof HTMLInputElement) || box.value.trim()) return;
    if (!box.getAttribute('aria-label')?.startsWith('ItCode row ')) return;
    const next = columns[columns.findIndex((column) => column.label === 'GrWt') + 1];
    if (!next) return;
    event.preventDefault();
    event.stopPropagation();
    focusCell(`${next.label} line ${Math.min(active, rows.length - 1) + 1}`);
  };

  const totalCell = (column: GridColumn): string => {
    switch (column.field) {
      case 'pcs':
        return String(totals.pcs);
      case 'bagWt':
        return showCell(String(totals.bagWt), 3);
      case 'grossWt':
        return showCell(String(totals.grossWt), 3);
      case 'lessWt':
        return showCell(String(totals.lessWt), 3);
      case 'netWt':
        return showCell(String(totals.netWt), 3);
      case 'ghtWt':
        return showCell(String(totals.ghtWt), 3);
      case 'fine':
        return showCell(String(totals.fine), 3);
      case 'lbrAmt':
        return showCell(String(totals.lbrAmt), 2);
      case 'othAmt':
        return showCell(String(totals.othAmt), 2);
      case 'mrp':
        return showCell(String(totals.mrp), 2);
      default:
        return '';
    }
  };

  // The "Total :" label sits over Design, the desktop's column 7 (MSG_TOT); another column when Design is hidden.
  const totalLabelAt = Math.max(
    0,
    columns.findIndex((column) => column.label === 'Design'),
  );
  const stoneRows = (current?.stones ?? []) as SubDetailRow[];
  const activeIndex = Math.min(active, rows.length - 1);

  return (
    <div
      className="desk-form desk-tagcan"
      data-testid={id('form')}
      ref={screenRef}
      onKeyDown={onScreenKeyDown}
    >
      <h1>{cfg.title}</h1>
      <CompanySettingsAlert status={settingsState.status} />
      {/* U231, U229: the refusal and the saved line sit under the title, where they are seen at 1366x768 (the desktop
          shows a refusal as a MsgBox in front of the form). */}
      {error && (
        <div className="msg err" role="alert" data-testid={id('error')}>
          {error}
        </div>
      )}
      {status && (
        <div className="msg ok" data-testid={id('status')}>
          {status}
        </div>
      )}
      {stoneRemoval.boxes}
      {printMenu && (
        <SaleReturnPrintMenu
          duplicate={companyFlag(companyValues, 'DUP_PRINT', 'N')}
          onPrint={(copy) => printGate.open(printUrl(printMenu, copy))}
          onExit={() => {
            setPrintMenu(null);
            focusById('vch-no');
          }}
        />
      )}
      <div className="panel">
        <div className="row" style={{ flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <div className="field">
            {/* lblBook_DoubleClick (TR_TAG_CAN.cs:5944-5947): the hidden number shows. */}
            <label onDoubleClick={() => setHiddenShown(true)}>Book</label>
            <BookSelect value={coBook} onChange={setCoBook} mainBooks={[cfg.mainBook]} />
          </div>
          <div className="field" style={{ flex: '0 0 auto' }}>
            <label htmlFor={id('vch-no')}>Vch No</label>
            <div className="toolbar" style={{ gap: 4, flexWrap: 'nowrap', marginBottom: 0 }}>
              <button
                type="button"
                className="ghost"
                title="Previous voucher (↓)"
                aria-label="Previous voucher"
                disabled={!coBook || busy}
                onClick={() => void step('previous')}
              >
                &lt;
              </button>
              <input
                id={id('vch-no')}
                data-testid={id('vch-no')}
                data-initial-focus
                value={voucherNo}
                // TR_TAG_CAN.cs:1509, :4676: the box is read-only; F1, Up/Down and Enter are the ways to a voucher.
                readOnly
                style={{ width: 80 }}
                onKeyDown={(event) => {
                  if (event.key !== 'F1') earlyHelp.current = false;
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    void enterVoucherNo();
                  } else if (event.key === 'F1') {
                    event.preventDefault();
                    if (listing) setShowList(true);
                    else earlyHelp.current = true;
                  } else if (event.key === 'ArrowUp') {
                    event.preventDefault();
                    void step('next');
                  } else if (event.key === 'ArrowDown') {
                    event.preventDefault();
                    void step('previous');
                  }
                }}
              />
              <button
                type="button"
                className="ghost"
                title="Next voucher (↑)"
                aria-label="Next voucher"
                disabled={!coBook || busy}
                onClick={() => void step('next')}
              >
                &gt;
              </button>
              <button
                type="button"
                className="ghost"
                data-testid={id('load')}
                disabled={!coBook || !voucherNo || busy}
                onClick={() => void load()}
              >
                Load
              </button>
              <button
                type="button"
                className="ghost"
                data-testid={id('list-toggle')}
                disabled={!coBook}
                onClick={() => setShowList(true)}
              >
                F1 List
              </button>
            </div>
          </div>
          <div className="field">
            {/* mVchDate_KeyDown (TR_TAG_CAN.cs:5707-5719): a good date sends the cursor to TagNo of row 1. */}
            <DesktopDateInput
              id={id('vch-date')}
              label="Vch Date"
              value={header.vchDate}
              coYear={coYear}
              onChange={(iso) => setHeader((h) => ({ ...h, vchDate: iso }))}
              onAdvance={() => focusCell('TagNo line 1')}
            />
            {/* mTime, beside the date (:1521-1529). */}
            <VoucherDayTime
              date={header.vchDate}
              savedTime={loaded?.voucherTime ?? ''}
              voucher={loaded ? voucherNo : ''}
              testId={id('voucher')}
            />
          </div>
        </div>
        <div className="row tagcan-foot">
          <div className="field">
            <label>Employee</label>
            <LookupPicker
              entity="employees"
              value={header.empCode}
              onChange={(value) =>
                setHeader((h) => ({ ...h, empCode: typedText(value).slice(0, 3), empName: '' }))
              }
              onPick={(picked) =>
                setHeader((h) => ({
                  ...h,
                  empCode: String(picked.code ?? ''),
                  empName: String(picked.name ?? ''),
                }))
              }
              placeholder="employee… (F1)"
              ariaLabel="Employee"
              style={{ width: 150 }}
              required
            />
            {header.empName ? <span className="muted">{header.empName}</span> : null}
          </div>
          <div className="field" style={{ flex: 1, minWidth: 220 }}>
            <label htmlFor={id('vch-desc')}>Vch Desc</label>
            <input
              id={id('vch-desc')}
              data-testid={id('vch-desc')}
              value={header.vchDesc}
              maxLength={100} // tVchDesc, TR_TAG_CAN.cs:1813
              style={{ textTransform: 'uppercase' }}
              onChange={(event) =>
                setHeader((h) => ({ ...h, vchDesc: typedText(event.target.value) }))
              }
            />
          </div>
          {loaded && hiddenShown ? (
            <div className="field">
              <label>Hidden No</label>
              <span className="muted" data-testid={id('hidden-no')}>
                {loaded.hiddenVoucherNo}
              </span>
            </div>
          ) : null}
        </div>
        {showList && listing ? (
          // BtnF1_Click (TR_TAG_CAN.cs:5475-5504): MS_HELP over VchNo, VchDate, PartyName, VchDesc and User (widths 100, 120,
          // 300, 250, 125); a choice loads the voucher and puts the cursor on Vch Date.
          <HelpDialog
            label="Voucher help"
            testId={id('voucher-list')}
            startAtLast
            columns={VOUCHER_HELP_COLUMNS}
            rows={voucherHelpRows}
            rowKey={(row) => row.vchNo}
            onPick={(row) => {
              setShowList(false);
              void load(row.vchNo).then(() => focusById('vch-date'));
            }}
            onClose={() => {
              setShowList(false);
              focusById('vch-no');
            }}
          />
        ) : null}
      </div>

      <div className="panel" style={{ overflow: 'auto' }}>
        <table className="grid dense" onKeyDown={onGridKeyDown} data-testid={id('grid')}>
          <thead>
            <tr>
              {columns.map((column) => (
                <th key={column.label} className={column.kind === 'number' ? 'num' : undefined}>
                  {column.caption ?? column.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr
                key={row.id}
                data-testid={id(`row-${index}`)}
                onClick={() => setActive(index)}
                style={index === activeIndex ? { outline: '1px solid var(--accent)' } : undefined}
              >
                {columns.map((column, position) => renderCell(column, row, index, position))}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr data-testid={id('totals')}>
              {columns.map((column, position) => (
                <td key={position} className="num">
                  {position === totalLabelAt ? (
                    <b>Total :</b>
                  ) : (
                    <span data-testid={id(`total-${column.field ?? position}`)}>
                      {totalCell(column)}
                    </span>
                  )}
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
        <div className="toolbar" style={{ marginTop: 6 }}>
          <span className="muted" data-testid={id('item-name')}>
            {current?.itName ? `${current.itName} : It Name` : 'Item Name'}
          </span>
        </div>
      </div>

      {/* The stone grid needs ~1100px for its 11 columns; the photograph sits beside it where the screen allows and
          wraps below it otherwise, so the stones never scroll sideways to make room for the picture. */}
      <div className="row" style={{ alignItems: 'flex-start', flexWrap: 'wrap' }}>
        <div style={{ flex: '1 1 1100px', minWidth: 0 }} onKeyDownCapture={onStoneKeyDown}>
          <SubDetailGrid
            rows={stoneRows.length ? stoneRows : [{}]}
            onRowsChange={(stones) =>
              updateRow(activeIndex, (r) => ({
                ...r,
                stones: stones as StoneDraft[],
                stonesEdited: true,
              }))
            }
            // TR_TAG_CAN.cs:1991: Ctrl+D asks "This Row Record will Removed permantley ?" (Yes / No) first.
            confirmRemove={stoneRemoval.ask}
            onRowRemoved={(stones) => {
              // TR_TAG_CAN.cs:1996-2018: only removing a stone row answers "Record is Deleted...." (a modal, :2014).
              updateRow(activeIndex, (r) => ({
                ...r,
                stones: stones as StoneDraft[],
                stonesEdited: true,
              }));
              stoneRemoval.done();
            }}
            onCellCommit={(stoneIndex) => updateRow(activeIndex, (r) => commitStone(r, stoneIndex))}
            columns={stoneColumns.map((c) => c.field)}
            titles={stoneTitles}
            parentLabel={`line ${activeIndex + 1}${current?.tagNo ? ` — ${current.tagNo}` : ''}`}
            disabled={!current?.fromTag}
            testId={id('stone')}
            nameFromMaster
            keysOnly={mode !== 'transfer'} // Tag Transfer is outside Lite
          />
        </div>
        <div style={{ flex: '0 1 360px', minWidth: 260 }}>
          {current?.fromTag && current.filledTag ? (
            <EntityImagePanel
              entityType="TAG"
              entityKey={current.filledTag}
              instance={Number(current.vchSrno) || 0}
              label="Tag image"
              viewOnly // the desktop only shows the picture here (TR_TAG_CAN.cs:5545-5634, U385)
              testId={id('image')}
            />
          ) : (
            <div className="panel muted">Tag image — choose a tag line</div>
          )}
        </div>
      </div>

      {tagHelp && (
        // TR_TAG_CAN.cs:3866-3935: the stocked-tag help (TagNoL 120, DesignNoL 120, ItNameL 300, ItCodeL 100, GrWtW, NetWtW, MrpR).
        <HelpDialog
          label="TagNo help"
          testId={id('tag-help')}
          columns={lookupHelp('available-tags', tagHelp.path, tagHelp.rows).columns}
          rows={tagHelp.rows}
          rowKey={(row) => `${String(row.code)}/${String(row.VCH_SRNO ?? '')}`}
          onPick={(row) => {
            const at = tagHelp.index;
            setTagHelp(null);
            enteredTag.current.delete(at);
            focusCell(`TagNo line ${at + 1}`);
            // The help's pick runs on into the fill and its cursor move (TR_TAG_CAN.cs:3958-4050; U266).
            track(fillTag(at, String(row.code ?? ''), Number(row.VCH_SRNO) || undefined, true));
          }}
          onClose={() => {
            const at = tagHelp.index;
            setTagHelp(null);
            focusCell(`TagNo line ${at + 1}`);
          }}
        />
      )}
      {counterHelp && (
        <HelpDialog
          label="Counter help"
          testId={id('counter-help')}
          columns={COUNTER_HELP_COLUMNS}
          rows={counterHelp.rows}
          rowKey={(row) => String(row.code)}
          onPick={(row) => {
            const at = counterHelp.index;
            setCounterHelp(null);
            updateRow(at, (r) => setCell(r, 'tblCode', String(row.code ?? '')));
            focusCell(`Counter line ${at + 1}`);
          }}
          onClose={() => {
            const at = counterHelp.index;
            setCounterHelp(null);
            focusCell(`Counter line ${at + 1}`);
          }}
        />
      )}
      <ActionBar
        print={
          <>
            {mode !== 'transfer' && loaded && (
              // TagCanBill (TR_TAG_CAN.cs:5386-5440), the same bill for both menus; the server checks print rights.
              <a
                className="btn"
                data-testid={id('print')}
                href={`/api${cfg.endpoint}/${encodeURIComponent(loaded.voucherNo)}/print?coBook=${encodeURIComponent(coBook)}&format=html`}
                target="_blank"
                rel="noreferrer"
              >
                Print
              </a>
            )}
          </>
        }
        busy={busy}
        saving={busy}
        saveDisabled={!canSave}
        onSave={() => void save()}
        saveLabel={loaded ? 'Update' : 'Save'}
        saveTestId={id('save')}
        onCancel={() => {
          clearScreen();
          setError('');
          setStatus('');
        }}
        cancelTestId={id('new')}
        onDelete={() => void remove()}
        deleteDisabled={!loaded}
        deleteTestId={id('delete')}
        onExit={() => router.back()}
      />
    </div>
  );
}
