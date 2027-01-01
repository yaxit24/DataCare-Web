'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, downloadPdf, get } from '../../../../lib/api';
import { openingDay } from '../../../../lib/localDate';
import { openDocument } from '../../../../lib/openDocument';
import type { PurchaseFilters, PurchaseMode, PurchaseOptions, PurchaseResult } from './types';

/**
 * Purchase Rpt controller (desktop RP_ALL, "Purchase Rpt"). Owns the selectors, the last successful result and the
 * busy/error state, and builds the API query ONCE so the screen, Print, PDF, Excel and CSV can never disagree. A
 * stale response (the operator ran again while a request was in flight) is discarded. The grid shows what the
 * server returned: nothing is re-derived here.
 */
export interface UsePurchaseReport {
  filters: PurchaseFilters;
  setFilters: (patch: Partial<PurchaseFilters>) => void;
  options: PurchaseOptions;
  result: PurchaseResult | null;
  error: string;
  busy: boolean;
  /** The query the displayed result belongs to (pinned so exports match the screen, not pending edits). */
  ranQuery: string | null;
  /** What the screen says after Download PDF of the shown report. */
  saved: string;
  /** Run one PanelPurc button's report (the last one when omitted). */
  run: (mode?: PurchaseMode) => Promise<void>;
  clear: () => void;
  print: () => void;
  pdf: () => Promise<void>;
  excel: () => void;
  csv: () => void;
}

/** The canonical query of a run. Business scope is added by the server from the session. */
export function buildQuery(f: PurchaseFilters, sessionLcCode: string): string {
  const p = new URLSearchParams();
  p.set('mode', f.mode);
  p.set('fromDate', f.fromDate);
  p.set('toDate', f.toDate);
  // The lc box is locked outside head office (RP_ALL.cs:6660-6671): that session sends its own location. At
  // head office the box is editable and its value ('' = every location, or a branch code) travels as
  // reportLcCode, never as the session scope's lcCode, which the request-scope guard refuses to change.
  if (sessionLcCode === '00') p.set('reportLcCode', f.lcCode.trim());
  else p.set('lcCode', sessionLcCode);
  const text: Array<[string, string]> = [
    ['coBook', f.coBook],
    ['prCode', f.prCode],
    ['grCode', f.grCode],
    ['acCode', f.acCode],
    ['city', f.city],
    ['area', f.area],
    ['itemType', f.itemType],
  ];
  for (const [key, value] of text) if (value.trim()) p.set(key, value.trim());
  return p.toString();
}

export function usePurchaseReport(sessionLcCode: string): UsePurchaseReport {
  // The day the screen opened: the To box's default, and the From box's until the year's opening date arrives.
  const [opened] = useState(() => openingDay());
  const [filters, setFiltersState] = useState<PurchaseFilters>(() => ({
    mode: 'report',
    fromDate: opened,
    toDate: opened,
    lcCode: sessionLcCode,
    coBook: '',
    prCode: '',
    grCode: '',
    acCode: '',
    city: '',
    area: '',
    itemType: '',
  }));
  const [options, setOptions] = useState<PurchaseOptions>({ cities: [], areas: [] });
  const [result, setResult] = useState<PurchaseResult | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [ranQuery, setRanQuery] = useState<string | null>(null);
  // The last PDF saved of the shown report.
  const [saved, setSaved] = useState({ of: '', line: '' });
  const seq = useRef(0);

  useEffect(() => {
    let live = true;
    get<PurchaseOptions>('/reports/purchase-report/options')
      .then((o) => {
        if (!live) return;
        setOptions(o);
        // RP_ALL_Load: Purchase Rpt opens From = MOp_dt, the year's opening date, To = MsSysDate (RP_ALL.cs:7199-7203).
        // A date the operator already typed is kept.
        const opening = o.fromDate;
        if (opening)
          setFiltersState((prev) =>
            prev.fromDate === opened ? { ...prev, fromDate: opening } : prev,
          );
      })
      .catch(() => {
        // The drop-downs stay empty; the report itself still runs.
      });
    return () => {
      live = false;
    };
  }, [opened]);

  const setFilters = useCallback((patch: Partial<PurchaseFilters>) => {
    setFiltersState((prev) => ({ ...prev, ...patch }));
  }, []);

  const run = useCallback(
    async (mode?: PurchaseMode) => {
      setError('');
      // RP_ALL has no From > To check (the purchase handlers build the formula from both boxes, RP_ALL.cs:7946-8187):
      // a reversed range runs and selects nothing.
      const chosen = mode ?? filters.mode;
      // SetDate completes a blank date mask with the workstation's today (DC_Main.cs:1561-1570): after Cancel the
      // boxes are blank, and the run that follows fills them, as the desktop does.
      const dates = {
        fromDate: filters.fromDate || openingDay(),
        toDate: filters.toDate || openingDay(),
      };
      setFiltersState((prev) => ({ ...prev, ...dates, mode: chosen }));
      const query = buildQuery({ ...filters, ...dates, mode: chosen }, sessionLcCode);
      const ticket = ++seq.current;
      setBusy(true);
      try {
        const data = await get<PurchaseResult>(`/reports/purchase-report?${query}`);
        if (ticket !== seq.current) return;
        setResult(data);
        setRanQuery(query);
      } catch (e) {
        if (ticket !== seq.current) return;
        setResult(null);
        setRanQuery(null);
        setError(e instanceof ApiError ? e.body?.message || e.body?.error || e.message : 'failed');
      } finally {
        if (ticket === seq.current) setBusy(false);
      }
    },
    [filters, sessionLcCode],
  );

  /**
   * Cancel (BtnCancel → CLEAR_DATA, RP_ALL.cs:7271-7274, :7208-7225): every TextBox goes blank and every MaskedTextBox
   * back to the empty mask MMask, so From and To (mFromDt/mToDt, :6568, :6583) and the lc Code box (tLcCode, :6585) are
   * cleared too; the combo boxes (City, Area, Item Type) keep their selection. A run with a blank date uses today, as
   * SetDate completes a blank mask with today's date (DC_Main.cs:1561-1570). Outside head office the lc box stays the
   * session's: the desktop's cleared, disabled box would drop the location predicate (RP_ALL.cs:7951) and widen the
   * report past the session's location, which the web never allows (desktop-adaptations.md).
   */
  const clear = useCallback(() => {
    seq.current += 1;
    setFiltersState((prev) => ({
      ...prev,
      fromDate: '',
      toDate: '',
      lcCode: sessionLcCode === '00' ? '' : sessionLcCode,
      coBook: '',
      prCode: '',
      grCode: '',
      acCode: '',
    }));
    setResult(null);
    setRanQuery(null);
    setError('');
    setBusy(false);
  }, [sessionLcCode]);

  const exportPath = useCallback(
    (ext: 'pdf' | 'xlsx' | 'csv'): string | null =>
      ranQuery ? `/reports/purchase-report/export.${ext}?${ranQuery}` : null,
    [ranQuery],
  );
  const open = useCallback(
    (ext: 'pdf' | 'xlsx' | 'csv') => {
      const path = exportPath(ext);
      if (path) openDocument(`/api${path}`);
    },
    [exportPath],
  );
  const pdf = useCallback(async () => {
    const path = exportPath('pdf');
    if (!path || !ranQuery) return;
    const line = await downloadPdf(path, `purchase-report-${result?.mode ?? filters.mode}`);
    setSaved({ of: ranQuery, line });
  }, [exportPath, ranQuery, result?.mode, filters.mode]);

  return {
    filters,
    setFilters,
    options,
    result,
    error,
    busy,
    ranQuery,
    saved: saved.of === ranQuery ? saved.line : '',
    run,
    clear,
    print: () => open('pdf'),
    pdf,
    excel: () => open('xlsx'),
    csv: () => open('csv'),
  };
}
