'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { nextGridSort, type GridSort } from '@datacare/core';
import { ApiError, get, getDownload, post } from '../../../../lib/api';
import { openDocument } from '../../../../lib/openDocument';
import { openingDay, todayLocal } from '../../../../lib/localDate';
import { isoToDesktop, parseDesktopDate } from './dateText';
import type {
  TagStockAdjusted,
  TagStockCheck,
  TagStockCheckKind,
  TagStockFilters,
  TagStockReport,
  TagStockTab,
  TagStockView,
} from './types';

/** The desktop text when the print right is missing (RP_TAG.cs:3259). */
export const NO_PRINT_RIGHTS = 'You Have No Print Rights.....';

/** The Yes/No question before the Counter print: Yes is the summary template (RP_TAG.cs:3266). */
export const COUNTER_QUESTION = "'Yes' Then Counter Wise Summ Report?";

const blankFilters = (): TagStockFilters => {
  const today = isoToDesktop(openingDay());
  return {
    rptType: 'tag',
    from: today,
    to: today,
    search: '',
    itType: '',
    itCode: '',
    prCode: '',
    grCode: '',
    tagNo: '',
    size: '',
    bookCode: '',
  };
};

/**
 * State and requests of the Tag Stock screen. The desktop runs a query only on a mode button (RP_TAG.cs:3977); a
 * request answered after a newer one was sent is dropped, so the slow Stock answer never replaces the Out grid.
 */
export function useTagStock() {
  const [filters, setFiltersState] = useState<TagStockFilters>(blankFilters);
  const [report, setReport] = useState<TagStockReport | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  /** The result of the data check ticked in the difference panel; it shows instead of the report grid. */
  const [check, setCheck] = useState<TagStockCheck | null>(null);
  const [checkBusy, setCheckBusy] = useState(false);
  /** The clicked column heading of the report grid; a new list starts in the report's own order. */
  const [sort, setSort] = useState<GridSort | null>(null);
  const [adjusted, setAdjusted] = useState<TagStockAdjusted | null>(null);
  const seq = useRef(0);
  /** The latest check request: an answer to an older one, or to one cleared since, is dropped like a stale report. */
  const checkSeq = useRef(0);
  const ran = useRef<string | null>(null);

  /** Set once the operator picks an It Type, so a late defaults answer never overrides the choice. */
  const itTypeTouched = useRef(false);
  const setFilters = useCallback((patch: Partial<TagStockFilters>) => {
    if (patch.itType !== undefined) itTypeTouched.current = true;
    setFiltersState((f) => ({ ...f, ...patch }));
  }, []);

  // The form opens on Gold for a gold company, otherwise Silver (NextDm RP_TAG.cs:3584-3591, MsMetalType).
  useEffect(() => {
    let active = true;
    void get<{ itType: string }>('/reports/tag-stock/defaults')
      .then(({ itType }) => {
        if (active && !itTypeTouched.current) setFiltersState((f) => ({ ...f, itType }));
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  /** The query the report was asked with; null (and a message) when a date is not valid. */
  const queryFor = useCallback(
    (tab: TagStockTab, view: TagStockView, extra: Record<string, string> = {}): string | null => {
      const from = parseDesktopDate(filters.from);
      const to = parseDesktopDate(filters.to);
      for (const d of [from, to]) {
        if ('error' in d) {
          setError(d.error);
          return null;
        }
      }
      if ('error' in from || 'error' in to) return null;
      const q = new URLSearchParams({
        tab,
        view,
        fromDate: from.iso,
        toDate: to.iso,
        sysDate: todayLocal(),
      });
      const f = filters;
      const opt: Array<[string, string]> = [
        ['itType', f.itType],
        ['itCode', f.itCode],
        ['prCode', f.prCode],
        ['grCode', f.grCode],
        ['tagNo', f.tagNo],
        ['size', f.size],
        ['bookCode', f.bookCode],
      ];
      for (const [k, v] of opt) if (v.trim()) q.set(k, v.trim());
      for (const [k, v] of Object.entries(extra)) q.set(k, v);
      return q.toString();
    },
    [filters],
  );

  const run = useCallback(
    async (tab: TagStockTab, view: TagStockView = 'tag') => {
      setError('');
      let query = queryFor(tab, view);
      if (query === null) return;
      const ticket = ++seq.current;
      setBusy(true);
      try {
        let data = await get<TagStockReport>(`/reports/tag-stock?${query}`);
        if (ticket !== seq.current) return; // another button was pressed: no question for this answer
        // RP_TAG.cs:4204: the "Tour Outword Stock Show....?" prompt appears only when employee issues exist.
        if (tab === 'apr' && data.hasEmpIssue && window.confirm('Tour Outword Stock Show....?')) {
          query = queryFor(tab, view, { aprKind: 'employee' }) ?? query;
          data = await get<TagStockReport>(`/reports/tag-stock?${query}`);
        } else if (
          // RP_TAG.cs:4210, :4221: otherwise Apr asks whether to show the other detail items of each tag.
          tab === 'apr' &&
          view === 'tag' &&
          window.confirm('Report With Other Detail Item Name...')
        ) {
          query = queryFor(tab, view, { otherItems: '1' }) ?? query;
          data = await get<TagStockReport>(`/reports/tag-stock?${query}`);
        }
        if (ticket !== seq.current) return;
        setReport(data);
        setSort(null);
        ran.current = query;
      } catch (e) {
        if (ticket !== seq.current) return;
        setReport(null);
        ran.current = null;
        setError(
          e instanceof ApiError ? (e.body?.message ?? e.body?.error ?? e.message) : 'failed',
        );
      } finally {
        if (ticket === seq.current) setBusy(false);
      }
    },
    [queryFor],
  );

  /** DGV_CLEAR: the grid and its footer go away (RP_TAG.cs:3736-3745, :9695). */
  const clearGrid = useCallback(() => {
    seq.current++;
    ran.current = null;
    setReport(null);
    setSort(null);
    setError('');
    setBusy(false);
  }, []);

  /** A check's answer no longer wanted: the ticked box was cleared, or Cancel was pressed. */
  const clearCheck = useCallback(() => {
    checkSeq.current++;
    setCheckBusy(false);
    setCheck(null);
    setAdjusted(null);
  }, []);

  /**
   * Cancel = CLEAR_DATA (NextDm RP_TAG.cs:3668-3692): it blanks only the TextBoxes placed on the form itself (TagNo,
   * PrCode, GrCode, ItCode, Book; :3027-3066) and sets both dates to today. The It Type, Rpt Type and Size combos and
   * the search box (not a TextBox) keep their values.
   */
  const reset = useCallback(() => {
    setFiltersState((f) => ({
      ...blankFilters(),
      itType: f.itType,
      rptType: f.rptType,
      size: f.size,
      search: f.search,
    }));
    clearCheck();
    clearGrid();
  }, [clearCheck, clearGrid]);

  /** Ask for the document first, then open it: a user without the print right sees the desktop text. */
  const openChecked = useCallback(async (path: string): Promise<void> => {
    try {
      await getDownload(path);
    } catch (e) {
      setError(
        e instanceof ApiError && e.status === 403
          ? NO_PRINT_RIGHTS
          : e instanceof ApiError
            ? (e.body?.message ?? e.body?.error ?? e.message)
            : 'failed',
      );
      return;
    }
    setError('');
    openDocument(`/api${path}`);
  }, []);

  /**
   * Excel and CSV download the file; Print and Summ open the print window. Each first asks for the document, so a user
   * without the print right sees the desktop text (RP_TAG.cs:3257-3260 BtnSave_Click) instead of a window holding a
   * JSON error, and the window opens only for a document that exists.
   */
  const exportAs = useCallback(
    async (
      ext: 'csv' | 'xlsx' | 'print' | 'summ-product' | 'summ-item' | 'counter' | 'counter-summ',
      search: string,
    ): Promise<void> => {
      if (!ran.current) return;
      const q = new URLSearchParams(ran.current);
      if (search.trim()) q.set('search', search.trim());
      const file = ext === 'csv' || ext === 'xlsx';
      if (file && sort) {
        q.set('sort', sort.key);
        q.set('dir', sort.dir);
      }
      let path = `/reports/tag-stock.${ext}?${q.toString()}`;
      if (!file) {
        // The rows of the last run, under the dates of the boxes and up to To (RP_TAG.cs:8618-8620, :8692; RTG-041).
        const from = parseDesktopDate(filters.from);
        const to = parseDesktopDate(filters.to);
        if ('error' in from) return setError(from.error);
        if ('error' in to) return setError(to.error);
        q.set('printFrom', from.iso);
        q.set('printTo', to.iso);
        if (ext !== 'print') q.set('kind', ext);
        path = `/reports/tag-stock/print?${q.toString()}`;
      }
      await openChecked(path);
    },
    [openChecked, sort, filters.from, filters.to],
  );

  /** "tag Wt Change" (BtnTagWtChange_Click, NextDm RP_TAG.cs:10188-10241): prints for the form's dates, run or not (U153). */
  const printWtChange = useCallback(async (): Promise<void> => {
    const from = parseDesktopDate(filters.from);
    const to = parseDesktopDate(filters.to);
    if ('error' in from) return setError(from.error);
    if ('error' in to) return setError(to.error);
    const q = new URLSearchParams({ kind: 'wt-change', fromDate: from.iso, toDate: to.iso });
    await openChecked(`/reports/tag-stock/print?${q.toString()}`);
  }, [filters.from, filters.to, openChecked]);

  /**
   * The checks of the difference panel (RP_TAG.cs:3154-3262, :9875-10185): each lists its own grid, built by the server.
   * The weight check, and Duplicat Tag over the Stock or Mrp list, read the list on screen, so they get its query.
   */
  const runCheck = useCallback(
    async (kind: TagStockCheckKind) => {
      setError('');
      setAdjusted(null);
      const list = new URLSearchParams(ran.current ?? '');
      const reads = { 'wt-diff': ['out'], duplicate: ['stock', 'mrp'] }[kind as string] ?? [];
      const overList = list.get('view') === 'tag' && reads.includes(list.get('tab') ?? '');
      const q = overList ? list : new URLSearchParams();
      q.delete('view');
      if (overList && filters.search.trim()) q.set('search', filters.search.trim());
      q.set('check', kind);
      if (filters.prCode.trim()) q.set('prCode', filters.prCode.trim());
      const ticket = ++checkSeq.current;
      setCheckBusy(true);
      try {
        const answer = await get<TagStockCheck>(`/reports/tag-stock/checks?${q.toString()}`);
        if (ticket !== checkSeq.current) return; // a newer selection or a clear superseded this answer
        setCheck(answer);
      } catch (e) {
        if (ticket !== checkSeq.current) return;
        setCheck(null);
        setError(
          e instanceof ApiError ? (e.body?.message ?? e.body?.error ?? e.message) : 'failed',
        );
      } finally {
        if (ticket === checkSeq.current) setCheckBusy(false);
      }
    },
    [filters.prCode, filters.search],
  );

  /** Adjust and F1 in TagNo (RP_TAG.cs:9746-9857, :10669-10692). null when it was refused; the message is shown. */
  const adjust = useCallback(async (what: { check: TagStockCheckKind } | { tagNo: string }) => {
    setError('');
    setCheckBusy(true);
    try {
      const done = await post<TagStockAdjusted>('/reports/tag-stock/adjust', what);
      setAdjusted(done);
      return done;
    } catch (e) {
      setError(
        e instanceof ApiError && e.status === 403
          ? 'You Have No Rights...'
          : e instanceof ApiError
            ? (e.body?.message ?? e.body?.error ?? e.message)
            : 'failed',
      );
      return null;
    } finally {
      setCheckBusy(false);
    }
  }, []);

  return {
    sort,
    sortBy: (key: string) => setSort((current) => nextGridSort(current, key)),
    adjusted,
    adjust,
    filters,
    setFilters,
    report,
    check,
    error,
    setError,
    busy: busy || checkBusy,
    run,
    runCheck,
    clearCheck,
    clearGrid,
    reset,
    exportAs,
    printWtChange,
  };
}
