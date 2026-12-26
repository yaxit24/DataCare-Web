'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, get, getDownload } from '../../../../lib/api';
import { openDocument } from '../../../../lib/openDocument';
import type { LedgerZoomTarget } from '../account-ledger/types';
import { NO_RIGHTS_ZOOM, zoomAddressOf } from '../account-ledger/useAccountLedger';
import type { CashBankFilters, CashBankResult, CashBankRow } from './types';

/** RP_CASH_BANK.cs:2389 and :2540: Excel needs the Print right and refuses with this text. */
export const NO_PRINT_RIGHTS = 'You Have No Print Rights.....';
const BASE = '/reports/cash-book';

const EMPTY: CashBankFilters = {
  fromDate: '',
  toDate: '',
  acCode: '',
  acName: '',
  bookCode: '',
  bookName: '',
};

/**
 * The query one run was made with. Blank parts are left out, so the server's start state applies to them. The Party Code
 * goes as `partyCode`: `acCode` is the shared report filter's name, which this report refuses.
 */
export function cashBankQuery(f: Partial<CashBankFilters>): string {
  const q = new URLSearchParams();
  if (f.acCode?.trim()) q.set('partyCode', f.acCode.trim());
  if (f.fromDate) q.set('fromDate', f.fromDate);
  if (f.toDate) q.set('toDate', f.toDate);
  if (f.bookCode?.trim()) q.set('bookCode', f.bookCode.trim());
  return q.toString();
}

/** What the operator reads when the server refuses a run . */
export const cashBankMessage = (error: unknown): string => {
  if (!(error instanceof ApiError)) return 'Unable to run the Cash Bank report.';
  if (error.status >= 500) return 'Unable to run the Cash Bank report.';
  const code = String(error.body?.error ?? '');
  if (code === 'account-not-found') return 'Party Code not found.';
  if (code === 'book-not-found') return 'Book not found.';
  if (code === 'invalid-date') return 'Date Not Valid...';
  return String(error.body?.message || code || error.message);
};

function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * The Cash Bank screen's state (desktop RP_CASH_BANK, "Cash Bank" mode). Every run asks the server, which owns the
 * start state (today's date, the CASH ON HAND account) and the figures; the boxes then show what the server answered.
 */
export function useCashBank() {
  const [filters, setFiltersState] = useState<CashBankFilters>(EMPTY);
  const [result, setResult] = useState<CashBankResult | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  /** The filters of the last answered run: Excel and CSV write the grid, so they repeat them. */
  const ran = useRef<CashBankFilters | null>(null);
  const sequence = useRef(0);
  const current = useRef(filters);
  current.current = filters;

  const setFilters = useCallback((patch: Partial<CashBankFilters>) => {
    setFiltersState((now) => ({ ...now, ...patch }));
  }, []);

  /** RP_CASH_BANK.cs:3134 DGV_DETL_FILL: read the grid for the form's boxes, with `patch` laid over them. */
  const run = useCallback(async (patch: Partial<CashBankFilters> = {}, fresh = false) => {
    const wanted = { ...(fresh ? EMPTY : current.current), ...patch };
    const ticket = ++sequence.current;
    const shown = current.current;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const answer = await get<CashBankResult>(`${BASE}?${cashBankQuery(wanted)}`);
      if (ticket !== sequence.current) return;
      const next: CashBankFilters = {
        fromDate: answer.period.fromDate,
        toDate: answer.period.toDate,
        acCode: answer.account?.acCode ?? '',
        acName: answer.account?.acName ?? '',
        bookCode: answer.book?.coBook ?? '',
        bookName: answer.book?.bookName ?? '',
      };
      ran.current = next;
      // A box typed in while the answer was on its way keeps what was typed.
      const boxes = { ...next };
      for (const box of Object.keys(boxes) as Array<keyof CashBankFilters>)
        if (current.current[box] !== shown[box]) boxes[box] = current.current[box];
      current.current = boxes;
      setFiltersState(boxes);
      setResult(answer);
    } catch (cause) {
      if (ticket !== sequence.current) return;
      setError(cashBankMessage(cause));
    } finally {
      if (ticket === sequence.current) setBusy(false);
    }
  }, []);

  /** The form's first fill: the server's start state (RP_CASH_BANK.cs:3103-3123). */
  useEffect(() => {
    void run({}, true);
  }, [run]);

  /** Cancel (BtnCancel_Click :3592 calls CLEAR_DATA): back to the start state. */
  const reset = useCallback(() => run({}, true), [run]);

  /** Print reads the boxes as they stand, not the grid (BtnPrint_Click, RP_CASH_BANK.cs:3541-3571). */
  const print = useCallback((dates: Pick<CashBankFilters, 'fromDate' | 'toDate'>) => {
    if (ran.current)
      openDocument(`/api${BASE}/print?${cashBankQuery({ ...current.current, ...dates })}`);
  }, []);

  /** Excel and CSV read the Print right first: a refusal shows the desktop text and no file is written. */
  const exportFile = useCallback(async (kind: 'xlsx' | 'csv') => {
    if (!ran.current) return;
    setError('');
    setMessage('');
    try {
      const file = await getDownload(`${BASE}/export.${kind}?${cashBankQuery(ran.current)}`);
      saveBlob(file.blob, file.filename);
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 403) setMessage(NO_PRINT_RIGHTS);
      else setError(cashBankMessage(cause));
    }
  }, []);

  /**
   * DGV_DETL_DoubleClick (RP_CASH_BANK.cs:3697-4132): the row's book and voucher number name the form that opens, the
   * same MAIN_BOOK dispatch as the Ledger Report's. The Op Balance row has no voucher; a refused View right answers
   * the desktop text (:3703 ff.).
   */
  const zoomAddress = useCallback(async (row: CashBankRow): Promise<string | null> => {
    if (row.kind === 'opening' || !row.coBook || !row.vchNo) return null;
    setError('');
    try {
      const target = await get<LedgerZoomTarget>(
        `${BASE}/zoom?bookCode=${encodeURIComponent(row.coBook)}&vchNo=${encodeURIComponent(row.vchNo)}`,
      );
      return zoomAddressOf(target);
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 403) setError(NO_RIGHTS_ZOOM);
      else if (!(cause instanceof ApiError && cause.status === 404))
        setError(cashBankMessage(cause));
      return null;
    }
  }, []);

  return {
    filters,
    setFilters,
    result,
    error,
    message,
    busy,
    run,
    reset,
    print,
    exportFile,
    zoomAddress,
  };
}
