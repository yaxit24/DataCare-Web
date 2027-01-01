'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { get, downloadPdf, ApiError } from '../../../../lib/api';
import { openDocument } from '../../../../lib/openDocument';
import { NO_SEARCH, type LedgerSearch } from './ledgerSearch';
import { ledgerReturn } from './ledgerReturn';
import type {
  AccountLedgerResult,
  AccountLedgerView,
  DetailRow,
  LedgerDefaults,
  LedgerFilters,
  LedgerZoomTarget,
} from './types';

/**
 * Account Ledger controller (desktop RP_LEDR). Owns the filters, the last successful result, busy/error
 * state, and builds the API query ONCE so the screen, Print, Excel and CSV can never disagree. A stale
 * response (the operator changed the filters while a request was in flight) is discarded.
 */
export interface UseAccountLedger {
  filters: LedgerFilters;
  setFilters: (patch: Partial<LedgerFilters>) => void;
  /** What the company decides on open: the metal type and the City, Area and State lists (RP_LEDR_Load). */
  defaults: LedgerDefaults | null;
  /**
   * Whether those defaults have arrived. The screen cannot run a report before they do (the dates and the company's
   * settings are not known yet); a failed answer stays visible with a retry instead of an empty filter box.
   */
  defaultsState: DefaultsState;
  retryDefaults: () => void;
  result: AccountLedgerResult | null;
  error: string;
  busy: boolean;
  message: string;
  /** The view the displayed result belongs to (pinned so exports match the screen, not pending edits). */
  ranQuery: string | null;
  run: (overrides?: Partial<LedgerFilters>) => Promise<void>;
  openVoucherDetail: (acCode: string) => Promise<void>;
  /**
   * DGV_DoubleClick on a Ledger Detail or Voucher Summary row (RP_LEDR.cs:10624-11119): the address of the screen
   * that opens the row's voucher, or null when nothing opens (the Op Balance row, a family whose screen cannot open a
   * voucher by number, or a user without the target menu's View right: then the desktop text is shown as the error).
   */
  zoomAddress: (row: DetailRow) => Promise<string | null>;
  /** CLEAR_DATA (RP_LEDR.cs:4601-4650, Cancel): every selector back to its default and the grids cleared. */
  cancel: () => void;
  /** The search box typed in last; Print, Excel and CSV write the rows it leaves (RP_LEDR.cs:6129-6163, :3876-3900). */
  found: LedgerSearch;
  setFound: (search: LedgerSearch) => void;
  /** Main of a drill-down: the accounts of its Main Account, as a print (BtnCancel_Click, RP_LEDR.cs:11648-11718). */
  mainPrint: () => Promise<void>;
  print: () => void;
  excel: () => void;
  csv: () => void;
  pdf: () => Promise<void>;
  /** The drill-down fine prints (desktop JmaUdr, Gold, Silver buttons), each a server-built PDF. */
  finePrint: (kind: FinePrintKind) => Promise<void>;
}

export type FinePrintKind = 'jama-udhar' | 'gold-fine' | 'silver-fine' | 'in-out' | 'ac-purc';

export type DefaultsState = 'loading' | 'ready' | 'failed';

/** The Yes/No layout question the desktop asks before the Gold and Silver prints; Yes picks the Hz layout. */
export const FINE_PRINT_QUESTION: Partial<Record<FinePrintKind, string>> = {
  // RP_LEDR.cs:8382 {{Hz Jama Udhar Gold Report}}
  'gold-fine': 'Hz Jama Udhar Gold Report',
  // RP_LEDR.cs:9013 {{Hz Jama Udhar Silver Report}}
  'silver-fine': 'Hz Jama Udhar Silver Report',
};

/** The Yes/No questions of the voucher-wise summaries ("Vch Summ" ticked): Yes picks the summary layout. */
export const SUMM_PRINT_QUESTION: Partial<Record<FinePrintKind, string>> = {
  // RP_LEDR.cs:8626 {{Hz Jama Udhar Gold Voucher Wise Summ Report}}
  'gold-fine': 'Hz Jama Udhar Gold Voucher Wise Summ Report',
  // RP_LEDR.cs:8851 {{Silver Report Summery}}
  'silver-fine': 'Silver Report Summery',
};

/** The Print question of a drill-down (RP_LEDR.cs:6226): Yes prints the gold and silver columns (AcWithWt*). */
export const WITH_WT_QUESTION = 'Hz Repor With Gold and Silver....';

/** The desktop text of a refused zoom (RP_LEDR.cs:10650). */
export const NO_RIGHTS_ZOOM = 'You Have No Rights...';

/**
 * Every selector at its default except the two dates, which the server answers (RP_LEDR.cs:4595-4596: From = the
 * year's opening date, To = today). The type and the six text selectors start blank (:4572, CLEAR_DATA :4611-4616).
 */
const DEFAULTS: LedgerFilters = {
  view: 'summary',
  acCode: '',
  fromDate: '',
  toDate: '',
  withZero: false,
  fineType: 'G',
  accountType: '',
  accountGroup: '',
  khataNo: '',
  refAccount: '',
  city: '',
  area: '',
  state: '',
  openingOnly: false,
  vchSummary: false,
  goldCol: false,
};

/** Build the canonical query string from filters. Business scope is added by the server from the session. */
export function buildQuery(f: LedgerFilters): string {
  const p = new URLSearchParams();
  p.set('view', f.view);
  if (f.acCode.trim()) p.set('acCode', f.acCode.trim());
  if (f.fromDate) p.set('fromDate', f.fromDate);
  if (f.toDate) p.set('toDate', f.toDate);
  if (f.view === 'ageing') p.set('fineType', f.fineType);
  // The summary is the screen the account selectors and the two balance boxes act on (AcSumm, RP_LEDR.cs:6403-6436).
  if (f.view === 'summary') {
    if (f.withZero) p.set('withZero', 'true');
    if (f.openingOnly) p.set('openingOnly', 'true');
    const text: Array<[string, string]> = [
      ['accountType', f.accountType],
      ['accountGroup', f.accountGroup],
      ['khataNo', f.khataNo],
      ['refAccount', f.refAccount],
      ['city', f.city],
      ['area', f.area],
      ['state', f.state],
    ];
    for (const [name, value] of text) if (value.trim()) p.set(name, value.trim());
  }
  return p.toString();
}

/**
 * The address that opens a zoomed voucher: `?vchNo=&coBook=` (lib/voucherZoom.ts), which every zoom-capable entry
 * screen reads; Fine Jv reads `?vch=&book=` (txn/fine-jv/page.tsx:163-171).
 */
export function zoomAddressOf(target: LedgerZoomTarget): string {
  const q =
    target.path === '/txn/fine-jv'
      ? new URLSearchParams({ vch: target.vchNo, book: target.coBook })
      : new URLSearchParams({ ...target.query, vchNo: target.vchNo, coBook: target.coBook });
  return `${target.path}?${q.toString()}`;
}

/** The search in force as query fields: only the summary grid has the boxes. */
function searchTail(view: AccountLedgerView | undefined, found: LedgerSearch): string {
  return view === 'summary' && found.search ? `&${new URLSearchParams({ ...found })}` : '';
}

/** A view that needs an account before it can run (RP_LEDR detail/voucher drill-down). */
function needsAccount(view: AccountLedgerView): boolean {
  return view === 'detail' || view === 'voucher-summary';
}

export function useAccountLedger(): UseAccountLedger {
  // U342: back from a voucher it opened, the report shows what it showed then.
  const [back] = useState(ledgerReturn);
  const [filters, setFiltersState] = useState<LedgerFilters>(back?.filters ?? DEFAULTS);
  const [defaults, setDefaults] = useState<LedgerDefaults | null>(null);
  const [result, setResult] = useState<AccountLedgerResult | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [ranQuery, setRanQuery] = useState<string | null>(null);
  const [found, setFound] = useState<LedgerSearch>(back?.found ?? NO_SEARCH);
  const seq = useRef(0);

  const filtersRef = useRef(filters);
  filtersRef.current = filters;
  const setFilters = useCallback((patch: Partial<LedgerFilters>) => {
    setFiltersState((prev) => ({ ...prev, ...patch }));
  }, []);

  /** Runs the report for these exact filters; the screen, Run, Cancel and the first fill all come through here. */
  // `drill`: a double click on a summary row (B149): the server moves From to LAST_DATE or the year's opening
  // (RP_LEDR.cs:6691-6724) and the From box takes what it answers.
  const execute = useCallback(async (f: LedgerFilters, drill = false) => {
    setError('');
    setMessage('');
    if (needsAccount(f.view) && !f.acCode.trim()) {
      setResult(null);
      setRanQuery(null);
      setError('Select an account for this view.');
      return;
    }
    const query = buildQuery(f);
    const ticket = ++seq.current;
    setBusy(true);
    try {
      const data = await get<AccountLedgerResult>(
        `/reports/account-ledger?${query}${drill ? '&drill=1' : ''}`,
      );
      if (ticket !== seq.current) return; // a newer request superseded this one
      setResult(data);
      if (drill && data.period.fromDate && data.period.fromDate !== f.fromDate) {
        const moved = { ...f, fromDate: data.period.fromDate };
        filtersRef.current = moved;
        setFiltersState(moved);
        setRanQuery(buildQuery(moved));
      } else setRanQuery(query);
      if (data.rows.length === 0) setMessage('No ledger entries for the selected filters.');
    } catch (e) {
      if (ticket !== seq.current) return;
      setResult(null);
      setRanQuery(null);
      setError(e instanceof ApiError ? e.body?.message || e.body?.error || e.message : 'failed');
    } finally {
      if (ticket === seq.current) setBusy(false);
    }
  }, []);

  // RP_LEDR_Load: From = the year's opening date, To = today, "Vch Summ" ticked when the company setting says so. An
  // answer that arrives after a newer request, or after the screen closed, is dropped.
  const [defaultsState, setDefaultsState] = useState<DefaultsState>('loading');
  const defaultsTicket = useRef(0);
  const loadDefaults = useCallback(() => {
    defaultsTicket.current += 1;
    const ticket = defaultsTicket.current;
    setDefaultsState('loading');
    get<LedgerDefaults>('/reports/account-ledger/defaults')
      .then((d) => {
        if (ticket !== defaultsTicket.current) return;
        setDefaults(d);
        const f: LedgerFilters = {
          ...filtersRef.current,
          fromDate: filtersRef.current.fromDate || d.fromDate,
          toDate: filtersRef.current.toDate || d.toDate,
          vchSummary: back ? back.filters.vchSummary : d.voucherSummary,
        };
        filtersRef.current = f;
        setFiltersState(f);
        setDefaultsState('ready');
        // RP_LEDR_Activated runs AcSumm() whenever the form shows the summary (RP_LEDR.cs:6381-6401): the screen opens
        // on the Account Summary without Run (G203).
        if (f.view === 'summary' || back) void execute(f);
      })
      .catch(() => {
        if (ticket === defaultsTicket.current) setDefaultsState('failed');
      });
  }, [execute, back]);
  useEffect(() => {
    loadDefaults();
    return () => {
      defaultsTicket.current += 1;
    };
  }, [loadDefaults]);

  const run = useCallback(
    async (overrides?: Partial<LedgerFilters>) => {
      // Nothing runs before the defaults are in: the dates and the metal type of the company are not known yet.
      if (defaultsState !== 'ready') return;
      const f = { ...filters, ...overrides };
      if (overrides) setFiltersState(f);
      await execute(f);
    },
    [filters, defaultsState, execute],
  );

  // Double-click / Enter on a summary row drills into that account: the Voucher Summary when "Vch Summ" is ticked,
  // else the Ledger Detail (RP_LEDR DGV_AC double-click, :6724-6736).
  const openVoucherDetail = useCallback(
    async (acCode: string) => {
      if (defaultsState !== 'ready') return;
      const f: LedgerFilters = {
        ...filters,
        view: filters.vchSummary ? 'voucher-summary' : 'detail',
        acCode,
      };
      setFiltersState(f);
      await execute(f, true);
    },
    [filters, defaultsState, execute],
  );

  const zoomAddress = useCallback(async (row: DetailRow): Promise<string | null> => {
    // The Op Balance row carries no voucher; a row without a book or number has nothing to open.
    const book = String(row.book ?? '');
    const vchNo = String(row.vchNo ?? '');
    if (row.isOpening || !book || !vchNo) return null;
    setError('');
    try {
      const target = await get<LedgerZoomTarget>(
        `/reports/account-ledger/zoom?bookCode=${encodeURIComponent(book)}&vchNo=${encodeURIComponent(vchNo)}`,
      );
      return zoomAddressOf(target);
    } catch (e) {
      // RP_LEDR.cs:10647-10651: a View = N right answers the desktop text; any other refusal opens nothing.
      if (e instanceof ApiError && e.status === 403) setError(NO_RIGHTS_ZOOM);
      else if (!(e instanceof ApiError && e.status === 404)) setError('failed');
      return null;
    }
  }, []);

  // CLEAR_DATA (RP_LEDR.cs:4601-4650) clears the form's own TextBoxes, With Zero, Search, Ac Group, City, Area and State
  // and fills the summary again (AcSumm). Khata and Ref by sit in PnlAcSumm (:2648-2665), so the loop over the form's
  // controls never reaches them; Type, Opning Balance and Vch Summ are not touched (U145).
  const cancel = useCallback(() => {
    seq.current++;
    const kept = filtersRef.current;
    const f: LedgerFilters = {
      ...DEFAULTS,
      fromDate: defaults?.fromDate ?? '',
      toDate: defaults?.toDate ?? '',
      khataNo: kept.khataNo,
      refAccount: kept.refAccount,
      accountType: kept.accountType,
      openingOnly: kept.openingOnly,
      vchSummary: kept.vchSummary,
    };
    setFiltersState(f);
    setResult(null);
    setRanQuery(null);
    setFound(NO_SEARCH);
    setError('');
    setMessage('');
    setBusy(false);
    if (defaultsState === 'ready') void execute(f);
  }, [defaults, defaultsState, execute]);

  const exportPath = useCallback(
    (ext: 'xlsx' | 'csv' | 'pdf'): string | null => {
      if (!ranQuery) return null;
      return `/reports/account-ledger/export.${ext}?${ranQuery}${searchTail(result?.view, found)}`;
    },
    [ranQuery, result, found],
  );

  // The prints of a drill-down take the period in the boxes, run or not (RP_LEDR.cs:6231-6239, :8327-8343).
  const print = useCallback(() => {
    // BtnPrint inside a drill-down asks "Hz Repor With Gold and Silver...." (RP_LEDR.cs:6226); Yes prints AcWithWtSumm
    // ("Vch Summ" ticked) or AcWithWtGold, No the plain ledger.
    const acCode = result?.account?.acCode;
    if (result && acCode && (result.view === 'detail' || result.view === 'voucher-summary')) {
      if (window.confirm(WITH_WT_QUESTION)) {
        const p = new URLSearchParams({ acCode });
        const fromDate = filters.fromDate || result.period.fromDate;
        const toDate = filters.toDate || result.period.toDate;
        if (fromDate) p.set('fromDate', fromDate);
        if (toDate) p.set('toDate', toDate);
        if (filters.vchSummary) p.set('vchSumm', 'Y');
        setError('');
        downloadPdf(
          `/reports/account-ledger/with-wt/export.pdf?${p}`,
          `ledger-with-wt-${acCode}`,
        ).then(setMessage, (e) =>
          setError(
            e instanceof ApiError ? e.body?.message || e.body?.error || e.message : 'failed',
          ),
        );
        return;
      }
    }
    // No (or the summary grid): the Crystal layouts of BtnPrint_Click, AcLedger in a drill-down (RP_LEDR.cs:6301-6362)
    // and AcSummLdr over the summary grid (:6123-6214), G117.
    if (result && acCode && (result.view === 'detail' || result.view === 'voucher-summary')) {
      const p = new URLSearchParams({ acCode });
      const fromDate = filters.fromDate || result.period.fromDate;
      const toDate = filters.toDate || result.period.toDate;
      if (fromDate) p.set('fromDate', fromDate);
      if (toDate) p.set('toDate', toDate);
      openDocument(`/api/reports/account-ledger/ac-ledger/export.pdf?${p}`);
      return;
    }
    if (result?.view === 'summary' && ranQuery) {
      const tail = searchTail('summary', found);
      openDocument(`/api/reports/account-ledger/ac-summ-ldr/export.pdf?${ranQuery}${tail}`);
      return;
    }
    const path = exportPath('pdf');
    if (path) openDocument(`/api${path}`);
  }, [exportPath, ranQuery, result, found, filters.fromDate, filters.toDate, filters.vchSummary]);

  const excel = useCallback(() => {
    const path = exportPath('xlsx');
    if (path) openDocument(`/api${path}`);
  }, [exportPath]);

  const csv = useCallback(() => {
    const path = exportPath('csv');
    if (path) openDocument(`/api${path}`);
  }, [exportPath]);

  const pdf = useCallback(async () => {
    const path = exportPath('pdf');
    if (path) setMessage(await downloadPdf(path, `account-ledger-${filters.view}`));
  }, [exportPath, filters.view]);

  const finePrint = useCallback(
    async (kind: FinePrintKind) => {
      const acCode = result?.account?.acCode;
      if (!result || !acCode || (result.view !== 'detail' && result.view !== 'voucher-summary'))
        return;
      setError('');
      const p = new URLSearchParams({ acCode });
      const fromDate = filters.fromDate || result.period.fromDate;
      const toDate = filters.toDate || result.period.toDate;
      if (fromDate) p.set('fromDate', fromDate);
      if (toDate) p.set('toDate', toDate);
      // "Vch Summ" ticked: Gold and Silver walk the voucher grid (Gold_Summ :8252, Silver_Summ :8896)
      const summ = filters.vchSummary && (kind === 'gold-fine' || kind === 'silver-fine');
      const question = summ ? SUMM_PRINT_QUESTION[kind] : FINE_PRINT_QUESTION[kind];
      if (question) p.set('hz', window.confirm(question) ? 'Y' : 'N');
      const route = summ ? (kind === 'gold-fine' ? 'gold-summ' : 'silver-summ') : kind;
      try {
        setMessage(
          await downloadPdf(
            `/reports/account-ledger/${route}/export.pdf?${p}`,
            `ledger-${route}-${acCode}`,
          ),
        );
      } catch (e) {
        // The server sends the desktop text, e.g. "You Have No Print Rights....." (RP_LEDR.cs:8236).
        setError(e instanceof ApiError ? e.body?.message || e.body?.error || e.message : 'failed');
      }
    },
    [result, filters.fromDate, filters.toDate, filters.vchSummary],
  );

  const mainPrint = useCallback(async () => {
    const acCode = result?.account?.acCode;
    if (!acCode) return;
    setError('');
    const p = new URLSearchParams({ acCode });
    const toDate = filters.toDate || result?.period.toDate;
    for (const [name, value] of [
      ['toDate', toDate],
      ['refAccount', filters.refAccount],
      ['city', filters.city],
      ['area', filters.area],
      ['state', filters.state],
    ] as const)
      if (value?.trim()) p.set(name, value.trim());
    try {
      setMessage(
        await downloadPdf(
          `/reports/account-ledger/main-ac-summ/export.pdf?${p}`,
          `ledger-main-account-${acCode}`,
        ),
      );
    } catch (e) {
      setError(e instanceof ApiError ? e.body?.message || e.body?.error || e.message : 'failed');
    }
  }, [result, filters]);

  return {
    found,
    setFound,
    mainPrint,
    filters,
    setFilters,
    defaults,
    defaultsState,
    retryDefaults: loadDefaults,
    result,
    error,
    busy,
    message,
    ranQuery,
    run,
    openVoucherDetail,
    zoomAddress,
    cancel,
    print,
    excel,
    csv,
    pdf,
    finePrint,
  };
}
