'use client';
import { useCallback, useMemo, useRef, useState } from 'react';
import { ApiError, downloadPdf, get } from '../../../../lib/api';
import { todayLocal } from '../../../../lib/localDate';
import { openDocument } from '../../../../lib/openDocument';
import type { GstFilters, GstReportResult, GstView } from './types';

const fiscalBounds = (coYear: string): { start: string; end: string } => {
  const match = /^(\d{4})-(\d{4})$/.exec(coYear);
  if (!match) return { start: '', end: '' };
  return { start: `${match[1]}-04-01`, end: `${match[2]}-03-31` };
};

const defaultTo = (coYear: string): string => {
  const { start, end } = fiscalBounds(coYear);
  const today = todayLocal();
  if (!start || !end) return today;
  if (today < start) return start;
  if (today > end) return end;
  return today;
};

export function gstQuery(view: GstView, filters: GstFilters): string {
  const query = new URLSearchParams({
    view,
    fromDate: filters.fromDate,
    toDate: filters.toDate,
  });
  if (view !== 'gstr3b' && filters.section) query.set('section', filters.section);
  if (filters.bookCode.trim()) query.set('bookCode', filters.bookCode.trim());
  if (filters.partyCode.trim()) query.set('partyCode', filters.partyCode.trim());
  return query.toString();
}

export type GstPrintDoc = 'gstr1' | 'gstr2' | 'gstr3';

/** The desktop's report names for the three statutory prints (RP_GST.cs:1773, :2012, :2171). */
const PRINT_FILE: Record<GstPrintDoc, string> = {
  gstr1: 'Gstr_1',
  gstr2: 'Gstr_2',
  gstr3: 'GSTR_3',
};

/**
 * The query of a statutory print: the screen's dates, Book and Party, and for Gstr 1 the Section Type box, which picks the
 * heading and the records of the print (RP_GST.cs:2025-2130). Gstr 2 and Gstr 3 ignore the section.
 */
export function gstPrintQuery(doc: GstPrintDoc, filters: GstFilters): string {
  const query = new URLSearchParams({ doc, fromDate: filters.fromDate, toDate: filters.toDate });
  if (doc === 'gstr1' && filters.section) query.set('section', filters.section);
  if (filters.bookCode.trim()) query.set('bookCode', filters.bookCode.trim());
  if (filters.partyCode.trim()) query.set('partyCode', filters.partyCode.trim());
  return query.toString();
}

const messageOf = (error: unknown): string => {
  if (!(error instanceof ApiError)) return 'Unable to run the GST report.';
  // A server or database failure carries internal text; the operator gets one plain message (nothing was written).
  if (error.status >= 500) return 'Unable to run the GST report.';
  const code = String(error.body?.error ?? '');
  if (code === 'missing-section') return 'Please Select Section Type And Try...';
  if (code === 'date-outside-year') return 'Date must be inside the selected financial year.';
  if (code === 'invalid-date-range') return 'From Date must not be after To Date.';
  if (code === 'section-not-supported')
    return `The ${String(error.body?.section ?? 'selected')} section is not settled by the desktop source.`;
  if (code === 'csv-not-settled') return EXP_CSV_BLOCKED;
  return error.body?.message || code || error.message;
};

/** WP-19 decision Q9: the EXP.csv bytes wait for a Windows desktop run; the web writes no invented file. */
const EXP_CSV_BLOCKED =
  'EXP.csv is not produced: its desktop byte layout is not yet confirmed on Windows.';

export function useGstReport(coYear: string) {
  const bounds = useMemo(() => fiscalBounds(coYear), [coYear]);
  const [filters, setFiltersState] = useState<GstFilters>(() => ({
    section: '',
    fromDate: fiscalBounds(coYear).start,
    toDate: defaultTo(coYear),
    bookCode: '',
    partyCode: '',
  }));
  const [report, setReport] = useState<GstReportResult | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busyView, setBusyView] = useState<GstView | null>(null);
  const [printing, setPrinting] = useState<GstPrintDoc | null>(null);
  const [ranQuery, setRanQuery] = useState<string | null>(null);
  const sequence = useRef(0);

  const setFilters = useCallback((patch: Partial<GstFilters>) => {
    setFiltersState((current) => ({ ...current, ...patch }));
  }, []);

  const run = useCallback(
    async (view: GstView, dates: Partial<Pick<GstFilters, 'fromDate' | 'toDate'>> = {}) => {
      setError('');
      setMessage('');
      const current = { ...filters, ...dates };
      if (view !== 'gstr3b' && !current.section) {
        setReport(null);
        setRanQuery(null);
        setError('Please Select Section Type And Try...');
        return;
      }
      const query = gstQuery(view, current);
      const ticket = ++sequence.current;
      setBusyView(view);
      try {
        const result = await get<GstReportResult>(`/reports/gst-report?${query}`);
        if (ticket !== sequence.current) return;
        setReport(result);
        setRanQuery(query);
        // EXP and EXEMP return before their query and DOCS has none (RP_GST.cs:2700-2723): no message.
        if (result.rows.length === 0 && !result.metadata.headerOnly)
          setMessage('No Record Found....');
      } catch (cause) {
        if (ticket !== sequence.current) return;
        setReport(null);
        setRanQuery(null);
        setError(messageOf(cause));
      } finally {
        if (ticket === sequence.current) setBusyView(null);
      }
    },
    [filters],
  );

  /** Cancel (CLEAR_DATA, RP_GST.cs:1626-1662): blank boxes and section, the opening dates, no grid. */
  const clear = useCallback(() => {
    sequence.current += 1;
    setFiltersState({
      section: '',
      fromDate: fiscalBounds(coYear).start,
      toDate: defaultTo(coYear),
      bookCode: '',
      partyCode: '',
    });
    setReport(null);
    setRanQuery(null);
    setError('');
    setMessage('');
    setBusyView(null);
  }, [coYear]);

  const exportPath = useCallback(
    (extension: 'csv' | 'xlsx' | 'pdf'): string | null =>
      ranQuery ? `/reports/gst-report/export.${extension}?${ranQuery}` : null,
    [ranQuery],
  );
  const csv = useCallback(() => {
    // BtnCsvFile_Click (RP_GST.cs:3077-3110) writes nothing and says nothing for EXEMP (`case 9: break;`) and DOCS.
    if (report?.section === 'EXEMP' || report?.section === 'DOCS') return;
    if (report?.section === 'EXP') {
      setError(EXP_CSV_BLOCKED);
      return;
    }
    const path = exportPath('csv');
    if (path) openDocument(`/api${path}`);
  }, [exportPath, report?.section]);
  /** "Gsrt1 Csv" (btnGstrCsv_Click, RP_GST.cs:3819-3943): every section B2B..HSN for the screen's filters. */
  const workbook = useCallback(
    (dates: Partial<Pick<GstFilters, 'fromDate' | 'toDate'>> = {}) => {
      const current = { ...filters, ...dates };
      const query = new URLSearchParams({ fromDate: current.fromDate, toDate: current.toDate });
      if (current.bookCode.trim()) query.set('bookCode', current.bookCode.trim());
      if (current.partyCode.trim()) query.set('partyCode', current.partyCode.trim());
      openDocument(`/api/reports/gst-report/workbook.xlsx?${query.toString()}`);
    },
    [filters],
  );
  /**
   * "Gstr 1", "Gstr 2" and "Gstr 3" of the desktop's Lite edition print the Crystal forms (RP_GST.cs:2640-2653,
   * :3148-3181, :3479-3485). The screen's own buttons keep the grids, so the prints have their own: the form for the
   * dates, Book, Party and (Gstr 1) Section Type on the screen, saved as a PDF.
   */
  const printDoc = useCallback(
    async (doc: GstPrintDoc, dates: Partial<Pick<GstFilters, 'fromDate' | 'toDate'>> = {}) => {
      setError('');
      setMessage('');
      setPrinting(doc);
      try {
        const current = { ...filters, ...dates };
        await downloadPdf(
          `/reports/gst-report/print?${gstPrintQuery(doc, current)}`,
          `${PRINT_FILE[doc]}-${current.fromDate}-${current.toDate}`,
        );
      } catch (cause) {
        // A refused print keeps the shown grid and says why, as the grid's own refusals do.
        setError(messageOf(cause));
      } finally {
        setPrinting(null);
      }
    },
    [filters],
  );
  const pdf = useCallback(async () => {
    const path = exportPath('pdf');
    if (!path) return;
    setError('');
    try {
      await downloadPdf(path, report?.fileName || 'gst-report');
    } catch (cause) {
      // A failed print keeps the shown grid and says so instead of failing silently.
      setError(messageOf(cause));
    }
  }, [exportPath, report?.fileName]);

  return {
    bounds,
    filters,
    setFilters,
    report,
    error,
    message,
    busyView,
    printing,
    printDoc,
    ranQuery,
    run,
    clear,
    csv,
    workbook,
    pdf,
  };
}
