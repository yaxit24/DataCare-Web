'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, get, getDownload } from '../../../../lib/api';
import {
  EMPTY_FILTERS,
  type Column,
  type Defaults,
  type Dimension,
  type Filters,
  type MovementResult,
  type MovementRow,
  type StockResult,
  type StockRow,
  type ZoomAnswer,
} from './types';

/** The desktop's exact refusal texts (RP_STOCK.cs:4024 / :3237). */
export const NO_PRINT_RIGHTS = 'You Have No Print Rights.....';

/** MDI_FORM.cs:7047: the menu refuses a user without the View right with this text and the screen stays closed. */
export const NO_RIGHTS = 'You Have No Rights.....';

const ITEM_OPENING_REFUSAL = 'This Is a Item Wise Opening Stock Voucher You Cant Zoom ....';
const BASE = '/reports/stock-report';

/** The query one run was made with; the drill-down and the exports repeat it so every view agrees. */
function queryOf(f: Filters, dimension: Dimension): URLSearchParams {
  const q = new URLSearchParams({ dimension, fromDate: f.fromDate, toDate: f.toDate });
  q.set('weight', f.gross ? 'gross' : 'net');
  if (f.itemType) q.set('itemType', f.itemType);
  if (f.stockType !== 'all') q.set('stockType', f.stockType);
  const text: Array<[keyof Filters, string]> = [
    ['grCode', 'grCode'],
    ['prCode', 'prCode'],
    ['itCode', 'itCode'],
    ['designNo', 'designNo'],
    ['safe', 'safe'],
    ['tblCode', 'tblCode'],
    ['tagNo', 'tagNo'],
    ['acCode', 'acCode'],
  ];
  for (const [key, name] of text) {
    const v = String(f[key] ?? '').trim();
    if (v) q.set(name, v);
  }
  return q;
}

const messageOf = (e: unknown): string =>
  e instanceof ApiError ? String(e.body?.message || e.body?.error || e.message) : 'failed';

export function useStockReport() {
  const [filters, setFiltersState] = useState<Filters>(EMPTY_FILTERS);
  const [ready, setReady] = useState(false);
  const [result, setResult] = useState<StockResult | null>(null);
  const [movements, setMovements] = useState<{
    title: string;
    data: MovementResult;
    row: StockRow;
    column: Column;
  } | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [noRights, setNoRights] = useState(false);
  const [itemLot, setItemLot] = useState(false);
  const merged = useRef(false);
  const [futureWarning, setFutureWarning] = useState('');
  /** U146: the Safe and Counter drop-downs of the form load (RP_STOCK.cs:3641-3677). */
  const [safes, setSafes] = useState<string[]>([]);
  const [counters, setCounters] = useState<Array<{ code: string; name: string }>>([]);
  /** The form as it stands, for Print with no run (U148). */
  const current = useRef<Filters>(EMPTY_FILTERS);
  /** The filters of the run on screen. */
  const ran = useRef<{ filters: Filters; dimension: Dimension } | null>(null);
  /**
   * The latest question, a run or a drill-down. The desktop queries in the button's click handler, so a key pressed
   * meanwhile waits and runs after it (RP_STOCK.cs:5139-6088); here the newer one runs at once and an answer to an older
   * one is dropped. The buttons therefore stay usable while a report loads.
   */
  const seq = useRef(0);
  const drilling = useRef(false);
  const cancelDrill = useCallback(() => {
    if (drilling.current) {
      drilling.current = false;
      seq.current++;
      setBusy(false);
    }
    setMovements(null);
  }, []);

  const setFilters = useCallback((patch: Partial<Filters>) => {
    setFiltersState((prev) => ({ ...prev, ...patch }));
  }, []);
  current.current = filters;

  useEffect(() => {
    let live = true;
    void get<Defaults>(`${BASE}/defaults`)
      .then((d) => {
        if (!live) return;
        setFiltersState((prev) => ({
          ...prev,
          fromDate: d.fromDate,
          toDate: d.toDate,
          itemType: d.itemType,
          gross: d.grossWeight,
        }));
        setFutureWarning(d.futureVoucher?.message ?? '');
        setItemLot(Boolean(d.itemLot));
        setSafes(d.safes ?? []);
        setCounters(d.counters ?? []);
        merged.current = Boolean(d.companyMerge);
        setReady(true);
      })
      .catch((e) => {
        if (!live) return;
        if (e instanceof ApiError && e.status === 403) setNoRights(true);
        else setError(messageOf(e));
      });
    return () => {
      live = false;
    };
  }, []);

  const run = useCallback(
    async (dimension: Dimension) => {
      const ticket = ++seq.current;
      drilling.current = false;
      setBusy(true);
      setError('');
      setMessage('');
      setMovements(null);
      try {
        const snapshot = { ...filters };
        const res = await get<StockResult>(`${BASE}?${queryOf(snapshot, dimension).toString()}`);
        if (ticket !== seq.current) return;
        ran.current = { filters: snapshot, dimension };
        setResult(res);
      } catch (e) {
        if (ticket === seq.current) setError(messageOf(e));
      } finally {
        if (ticket === seq.current) setBusy(false);
      }
    },
    [filters],
  );

  const drill = useCallback(async (row: StockRow, column: Column) => {
    const r = ran.current;
    if (!r) return;
    const ticket = ++seq.current;
    drilling.current = true;
    setBusy(true);
    setError('');
    try {
      const q = queryOf(r.filters, r.dimension);
      q.set('key', row.code);
      q.set('rowType', row.itType);
      q.set('column', column);
      const data = await get<MovementResult>(`${BASE}/movements?${q.toString()}`);
      if (ticket !== seq.current) return;
      setMovements({ title: `${row.name} ${column}`, data, row, column });
    } catch (e) {
      if (ticket === seq.current) setError(messageOf(e));
    } finally {
      if (ticket === seq.current) {
        drilling.current = false;
        setBusy(false);
      }
    }
  }, []);

  const back = cancelDrill;

  /** Double click on a movement row: the screen to open, or the desktop's refusal (RP_STOCK.cs:5218-5263). */
  const zoom = useCallback(async (row: MovementRow): Promise<ZoomAnswer | null> => {
    // Nothing opens while the companies' stock is merged (RP_STOCK.cs:5225).
    if (merged.current) return { action: 'none' };
    setMessage('');
    // The server answers in the desktop's order: unknown book, then View right, then the Item Opening refusal
    // (RP_STOCK.cs:5228-5263). The web's Item Opening rows carry the placeholder book '000', which has no BOOK_DATA
    // row (the desktop's own item-opening book has one), so a short voucher number there answers the Item Opening
    // text here; any real book goes to the server first.
    if ((row.vchNo ?? '').trim().length < 3 && (!row.coBook || row.coBook === '000')) {
      setMessage(ITEM_OPENING_REFUSAL);
      return { action: 'refuse', message: ITEM_OPENING_REFUSAL };
    }
    if (!row.coBook) return null;
    try {
      const answer = await get<ZoomAnswer>(
        `${BASE}/zoom?coBook=${encodeURIComponent(row.coBook)}&vchNo=${encodeURIComponent(row.vchNo ?? '')}`,
      );
      if (answer.action === 'refuse') setMessage(answer.message);
      return answer;
    } catch (e) {
      setError(messageOf(e));
      return null;
    }
  }, []);

  /** Ticking Gross Wise Weight clears an open drill-down but does NOT refresh the summary (RP_STOCK.cs:5710). */
  const setGross = useCallback(
    (gross: boolean) => {
      setFilters({ gross });
      cancelDrill();
    },
    [cancelDrill, setFilters],
  );

  /**
   * Cancel = CLEAR_DATA (NextDm RP_STOCK.cs:3709-3751): the form's TextBoxes are blanked, the dates and Item Type go
   * back to their defaults and the grids are cleared; the combos (Stock Type, Safe, Counter) and the Gross Wise Weight
   * box are not TextBoxes and keep their values (U150).
   */
  const clear = useCallback(async () => {
    seq.current++;
    drilling.current = false;
    setBusy(false);
    setResult(null);
    setMovements(null);
    setError('');
    setMessage('');
    ran.current = null;
    try {
      const d = await get<Defaults>(`${BASE}/defaults`);
      setFiltersState((prev) => ({
        ...EMPTY_FILTERS,
        fromDate: d.fromDate,
        toDate: d.systemDate,
        itemType: d.itemType,
        stockType: prev.stockType,
        gross: prev.gross,
        safe: prev.safe,
        tblCode: prev.tblCode,
      }));
    } catch (e) {
      setError(messageOf(e));
    }
  }, []);

  /** The query of the run on screen, for the documents that repeat it (the InOut ledger uses its dates). */
  const ranFilters = useCallback(() => ran.current?.filters ?? null, []);

  /**
   * The printed document: the button run last (StkType) over the boxes as they stand now, whether or not the grid was run
   * again (BtnPrint_Click builds its selection and title from the boxes, NextDm RP_STOCK.cs:4107-4155, :4180). With no run
   * StkType is blank and its `default` prints ItemStkRpt "Item Wise Stock From Date" (U148, :4012-4034). `dates` are the
   * two dates as the date boxes accepted them. Excel writes the grid, so it repeats the run on screen.
   */
  const target = (): { filters: Filters; dimension: Dimension } =>
    ran.current ?? { filters: current.current, dimension: 'item' };
  const printUrl = useCallback((dates: Pick<Filters, 'fromDate' | 'toDate'>): string => {
    const boxes = { ...current.current, ...dates };
    return `/api${BASE}/export.pdf?${queryOf(boxes, target().dimension).toString()}`;
  }, []);

  /**
   * Print and Excel need the Print right: the API answers 403 and the screen shows the desktop text. `grid` names the grid
   * the Excel button writes (RP_STOCK.cs:3247-3297): the open drill-down's cell, or the text of the name search.
   */
  const exportFile = useCallback(
    async (kind: 'csv' | 'xlsx', grid: Record<string, string> = {}): Promise<Blob | null> => {
      const r = target();
      setMessage('');
      try {
        // Excel with no run writes the empty grid: "Sheet 1 content" in A1 (U148, RP_STOCK.cs:3232-3245).
        const query = queryOf(r.filters, r.dimension);
        for (const [name, value] of Object.entries(grid)) query.set(name, value);
        const file = await getDownload(
          `${BASE}/export.${kind}?${kind === 'xlsx' && !ran.current ? 'blank=1' : query.toString()}`,
        );
        return file.blob;
      } catch (e) {
        if (e instanceof ApiError && e.status === 403) setMessage(NO_PRINT_RIGHTS);
        else setError(messageOf(e));
        return null;
      }
    },
    [],
  );

  return {
    filters,
    setFilters,
    setGross,
    ready,
    result,
    movements,
    error,
    message,
    busy,
    noRights,
    itemLot,
    futureWarning,
    safes,
    counters,
    run,
    drill,
    zoom,
    notify: setMessage,
    back,
    clear,
    exportFile,
    printUrl,
    ranFilters,
    dimension: ran.current?.dimension ?? null,
  };
}
