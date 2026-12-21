'use client';
import { useState } from 'react';
import { ApiError, get } from '../../../../lib/api';
import type { RepairVariant } from './AccountCheck';

/**
 * Data Refresh > Stock: the check of every voucher's stock, stone and lot rows against the rows the desktop would
 * rebuild from its own lines (docs/handbook/web/data-refresh.md). It only reports. It covers the voucher types the Lite
 * edition makes and lists the steps it does not check, so a result with no difference is never shown as a clean refresh
 * of anything else. Each area shows how many of its vouchers match, and the vouchers that do not, a page at a time.
 */
export interface StockVoucher {
  coBook: string;
  vchNo: string;
  vchDate: string | null;
  status: string;
  reason?: string;
  onlyStored: string[];
  onlyExpected: string[];
  changed: Array<{
    key: string;
    table?: string;
    col: string;
    stored: unknown;
    expected: unknown;
    kind?: 'value' | 'blank' | 'entry-time';
  }>;
}
/** What the check covers and what it leaves out, as the API states it with every result. */
export interface StockCoverage {
  builders: { total: number; checked: number; notLite: number };
  notLite: Array<{ title: string }>;
  corrections: {
    total: number;
    effects: Record<string, number>;
    groups: Array<{
      id: string;
      title: string;
      statements: number;
      effects: Partial<Record<string, number>>;
    }>;
  };
}
export interface StockAreaPage {
  area: string;
  title: string;
  summary: Record<string, number>;
  total: number;
  offset: number;
  vouchers: StockVoucher[];
}

const PAGE = 20;
const STATUSES = ['match', 'minor', 'differs', 'missing', 'orphan', 'unverified'] as const;
const STATUS_LABEL: Record<string, string> = {
  match: 'Matches',
  minor: 'Empty cells or entry time only',
  differs: 'Differs',
  missing: 'No stock rows',
  orphan: 'Stock without a voucher',
  unverified: 'Not checked',
};
const COLUMN_LABEL: Record<string, string> = {
  ITM_PCS: 'pieces',
  ITM_GWT: 'gross weight',
  ITM_NWT: 'net weight',
  ITM_TOUCH: 'touch',
  ITM_WEST: 'wastage',
  ITM_FINE: 'fine',
  ITM_RATE: 'rate',
  ITM_AMT: 'amount',
  NET_AMT: 'net amount',
  LBR_AMT: 'labour',
  OTH_AMT: 'other amount',
  TAG_NO: 'tag',
  VCH_SRNO: 'tag serial',
  IT_CODE: 'item',
  AC_CODE: 'party',
  ITM_SIGN: 'in or out',
  TR_TYPE: 'movement type',
  VCH_DATE: 'date',
  KR_NWT: 'karigar net weight',
  KR_FINE: 'karigar fine',
  KR_COST: 'cost',
  DATA_TYPE: 'data type',
  ENTRY_TIME: 'entry time',
};
/** What the check does with a correction the desktop makes first, in the operator's words. */
const EFFECT_LABEL: Record<string, string> = {
  applied: 'made here first',
  unverified: 'the voucher is not checked',
  'no-stock': 'change no stock row',
  'not-lite': 'not for Lite vouchers',
  edition: 'other editions only',
  vendor: 'one customer only',
  'never-run': 'never run by the desktop',
  'unified-only': 'not run by the Lite desktop',
};
/** What the operator calls the rows of each table a voucher can differ in. */
const ROWS: Array<[prefix: string, words: string]> = [
  ['DM_DATA ', 'stone row(s)'],
  ['LOT_DETL ', 'lot row(s)'],
  ['', 'stock row(s)'],
];
const rowsOf = (key: string) => ROWS.find(([prefix]) => key.startsWith(prefix))![1];
const label = (col: string) => COLUMN_LABEL[col] ?? col.toLowerCase().replace(/_/g, ' ');
const errorText = (error: unknown, fallback: string) =>
  error instanceof ApiError ? error.body?.message || error.body?.error || fallback : fallback;

export function differenceText(v: StockVoucher): string {
  const values = v.changed.filter((c) => (c.kind ?? 'value') === 'value');
  const soft = v.changed.filter((c) => c.kind === 'blank' || c.kind === 'entry-time');
  const names = (list: StockVoucher['changed']) => [...new Set(list.map((c) => c.col))].map(label);
  const counted = (keys: string[], what: string) =>
    ROWS.map(([, words]) => {
      const n = keys.filter((k) => rowsOf(k) === words).length;
      return n ? `${n} ${words} ${what}` : '';
    });
  const changedRows = ROWS.map(([, words]) => {
    const rows = values.filter((c) => rowsOf(c.key) === words);
    return rows.length
      ? `${new Set(rows.map((c) => c.key)).size} ${words} changed (${names(rows).join(', ')})`
      : '';
  });
  const parts = [
    ...counted(v.onlyExpected, 'missing'),
    ...counted(v.onlyStored, 'extra'),
    ...changedRows,
    soft.length ? `only empty cells or the entry time differ (${names(soft).join(', ')})` : '',
    v.reason ?? '',
  ];
  return parts.filter(Boolean).join('; ');
}

function Coverage({ coverage }: { coverage: StockCoverage }) {
  const { builders, notLite, corrections } = coverage;
  const effects = (counts: Partial<Record<string, number>>) =>
    Object.entries(counts)
      .filter(([, n]) => n)
      .map(([effect, n]) => `${n} ${EFFECT_LABEL[effect] ?? effect}`)
      .join(', ');
  return (
    <div aria-labelledby="stock-coverage-heading" role="group" data-testid="stock-coverage">
      <h3 id="stock-coverage-heading">What this check covers</h3>
      <p>
        It reads every step of the desktop&apos;s Stock Refresh for the vouchers the Lite edition
        makes ({builders.checked} of its {builders.total} steps), and first makes the corrections
        the desktop makes to their lines. A voucher whose correction depends on other lines is
        listed as not checked, never as a match.
      </p>
      <details>
        <summary>
          {builders.notLite} steps for voucher types the Lite edition does not make are not checked
        </summary>
        <ul>
          {notLite.map((item, index) => (
            <li key={`${index}-${item.title}`}>{item.title}</li>
          ))}
        </ul>
      </details>
      <details>
        <summary>
          {corrections.total} corrections the desktop makes first: {effects(corrections.effects)}
        </summary>
        <ul>
          {corrections.groups.map((group) => (
            <li key={group.id}>
              {group.title} ({group.statements}): {effects(group.effects)}
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}

export function StockCheck({
  areas,
  coverage,
}: {
  areas: StockAreaPage[];
  coverage?: StockCoverage;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const [pages, setPages] = useState<Record<string, StockAreaPage>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const known = (id: string) => pages[id] ?? areas.find((a) => a.area === id) ?? null;
  const page = selected ? known(selected) : null;

  async function turn(area: string, offset: number) {
    setBusy(true);
    setError(null);
    try {
      const next = await get<StockAreaPage>(
        `/utilities/data-refresh/stock/${area}/vouchers?offset=${offset}&limit=${PAGE}`,
      );
      setPages((current) => ({ ...current, [area]: next }));
    } catch (e) {
      setError(errorText(e, 'Could not load the voucher list'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel" aria-labelledby="stock-check-heading" aria-busy={busy}>
      <h3 id="stock-check-heading">Stock check by area</h3>
      <p className="muted">
        For each area, compares the stock, stone and lot rows of every voucher with the rows the
        desktop&apos;s Stock Refresh would build from the voucher&apos;s lines. Nothing is changed.
        Choose an area to see its vouchers that do not match.
      </p>
      <table className="grid" aria-label="Stock check by area">
        <thead>
          <tr>
            <th>Area</th>
            {STATUSES.map((s) => (
              <th key={s} className="num">
                {STATUS_LABEL[s]}
              </th>
            ))}
            <th />
          </tr>
        </thead>
        <tbody>
          {areas.map((a) => (
            <tr key={a.area} data-area={a.area}>
              <td>{a.title}</td>
              {STATUSES.map((s) => (
                <td key={s} className="num" data-status={s}>
                  {a.summary[s] ?? 0}
                </td>
              ))}
              <td>
                <button
                  type="button"
                  aria-label={`Show the ${a.title} vouchers`}
                  disabled={busy || a.total === 0}
                  onClick={() => setSelected(a.area)}
                >
                  Show vouchers
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {coverage && <Coverage coverage={coverage} />}
      {error && (
        <div className="msg err" role="alert">
          {error}
        </div>
      )}
      {page && (
        <>
          <h3 id="stock-check-area">{page.title}: vouchers that need attention</h3>
          <table className="grid" aria-label={`${page.title} vouchers that need attention`}>
            <thead>
              <tr>
                <th>Book</th>
                <th>Voucher</th>
                <th>Date</th>
                <th>Result</th>
                <th>Difference</th>
              </tr>
            </thead>
            <tbody>
              {page.vouchers.map((v) => (
                <tr key={`${v.coBook}/${v.vchNo}`} data-voucher={`${v.coBook}/${v.vchNo}`}>
                  <td>{v.coBook}</td>
                  <td>{v.vchNo}</td>
                  <td>{v.vchDate ?? ''}</td>
                  <td>{STATUS_LABEL[v.status] ?? v.status}</td>
                  <td>{differenceText(v)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {page.total > PAGE && (
            <div className="row">
              <button
                type="button"
                disabled={busy || page.offset === 0}
                onClick={() => turn(page.area, Math.max(0, page.offset - PAGE))}
              >
                Previous vouchers
              </button>
              <button
                type="button"
                disabled={busy || page.offset + page.vouchers.length >= page.total}
                onClick={() => turn(page.area, page.offset + PAGE)}
              >
                Next vouchers
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

/**
 * Stock repair, one area at a time (stockRefreshApply.ts): the same check for one area, then a recorded rebuild of only
 * the vouchers that differ, which can be undone from the history. An area's apply is on only after a check of a real
 * year shows no difference (owner decision D11); until then it checks only.
 */
export const STOCK_VARIANT: RepairVariant = {
  id: 'stock',
  heading: 'Stock repair by area',
  intro:
    "For one area, compares each voucher's stock, stone and lot rows with the rows the desktop's Stock Refresh builds from the voucher's lines, then rebuilds only the vouchers that differ, in one recorded step that keeps the replaced rows. The desktop's corrections of those vouchers' lines are written first, as the desktop does. Vouchers not checked, stock rows without a voucher and vouchers in a locked period are never changed.",
  pickLabel: 'Area',
  statuses: STATUSES,
  pageSize: PAGE,
  pageUrl: (id, offset) =>
    `/utilities/data-refresh/stock/${id}/vouchers?offset=${offset}&limit=${PAGE}`,
  describe: (v: StockVoucher) => differenceText(v),
  rowsWord: 'stock row(s)',
};
