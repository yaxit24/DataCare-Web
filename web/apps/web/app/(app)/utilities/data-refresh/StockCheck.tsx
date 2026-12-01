'use client';
import { useState } from 'react';
import { ApiError, get } from '../../../../lib/api';

/**
 * Data Refresh > Stock: the check of every voucher's stock rows against the stock the desktop would rebuild from its own
 * lines (docs/handbook/web/data-refresh.md). It only reports, and it is not complete: the screen lists what it does not
 * check, so a result with no difference is never shown as a clean refresh. Each area shows how many of its vouchers
 * match, and the vouchers that do not, a page at a time.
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
    col: string;
    stored: unknown;
    expected: unknown;
    kind?: 'value' | 'blank' | 'entry-time';
  }>;
}
/** What the check does not read, as the API states it with every result. */
export interface StockCoverage {
  builders: { total: number; checked: number; notChecked: number };
  notChecked: Array<{
    title: string;
    reason: 'derived-table' | 'not-built' | 'branch';
    table?: string;
  }>;
  preRefresh: Array<{ id: string; title: string; statements: number; listed: boolean }>;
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
/** The records a step the check does not read would fill, in the operator's words. */
const FILLS: Record<string, string> = {
  LOT_DETL: 'lot records',
  DM_DATA: 'design movement records',
  DM_KR_DATA: 'karigar design movement records',
};
const label = (col: string) => COLUMN_LABEL[col] ?? col.toLowerCase().replace(/_/g, ' ');
const errorText = (error: unknown, fallback: string) =>
  error instanceof ApiError ? error.body?.message || error.body?.error || fallback : fallback;

function differenceText(v: StockVoucher): string {
  const values = v.changed.filter((c) => (c.kind ?? 'value') === 'value');
  const soft = v.changed.filter((c) => c.kind === 'blank' || c.kind === 'entry-time');
  const names = (list: StockVoucher['changed']) => [...new Set(list.map((c) => c.col))].map(label);
  const parts = [
    v.onlyExpected.length ? `${v.onlyExpected.length} stock row(s) missing` : '',
    v.onlyStored.length ? `${v.onlyStored.length} extra stock row(s)` : '',
    values.length
      ? `${new Set(values.map((c) => c.key)).size} row(s) changed (${names(values).join(', ')})`
      : '',
    soft.length ? `only empty cells or the entry time differ (${names(soft).join(', ')})` : '',
    v.reason ?? '',
  ];
  return parts.filter(Boolean).join('; ');
}

function NotChecked({ coverage }: { coverage: StockCoverage }) {
  const { builders, notChecked, preRefresh } = coverage;
  const corrections = preRefresh.reduce((n, g) => n + g.statements, 0);
  return (
    <div aria-labelledby="stock-coverage-heading" role="group" data-testid="stock-coverage">
      <h3 id="stock-coverage-heading">Not checked</h3>
      <p>
        This check is not complete. It reads {builders.checked} of the {builders.total} steps of the
        desktop&apos;s Stock Refresh, and it does not make the {corrections} corrections the desktop
        makes to the voucher lines before it rebuilds the stock. A voucher can match here and still
        change in the desktop.
      </p>
      <details>
        <summary>
          {builders.notChecked} steps are not checked ({notChecked.length} listed)
        </summary>
        <ul>
          {notChecked.map((item, index) => (
            <li key={`${index}-${item.title}`}>
              {item.title}
              {item.reason === 'derived-table' && item.table
                ? `: it builds the ${FILLS[item.table] ?? 'records'}, which this check does not rebuild`
                : ': not built into this check yet'}
            </li>
          ))}
        </ul>
      </details>
      <details>
        <summary>{corrections} corrections the desktop makes first are not applied</summary>
        <ul>
          {preRefresh.map((group) => (
            <li key={group.id}>
              {group.title} ({group.statements})
              {group.listed ? '; the tags it would fix are listed above' : ''}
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
        For each area, compares the stock rows of every voucher with the stock rows the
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
      {coverage && <NotChecked coverage={coverage} />}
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
