'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ApiError, get, post } from '../../../../lib/api';
import { AccountCheck, type AccountFamily } from './AccountCheck';
import { StockCheck, type StockAreaPage } from './StockCheck';

const ORDER = [
  'data-refresh-account',
  'data-refresh-stock',
  'data-refresh-field-update',
  'approval-reconcile',
  'data-refresh-image-data',
  'data-refresh-old-field',
] as const;
const CAPTIONS: Record<(typeof ORDER)[number], string> = {
  'data-refresh-account': 'Account',
  'data-refresh-stock': 'Stock',
  'data-refresh-field-update': 'Field Update',
  'approval-reconcile': 'Approval Adj',
  'data-refresh-image-data': 'Image Data',
  'data-refresh-old-field': 'Old Field',
};

interface Operation {
  id: string;
  title: string;
  description: string;
  desktopSource: string;
  risk: 'low' | 'medium' | 'high' | 'danger';
  tables: string[];
  applyAvailable: boolean;
  blockedReason: string | null;
  completionText: string | null;
}
interface TableDiff {
  table: string;
  insert: number;
  update: number;
  delete: number;
}
interface Preview {
  operationId: string;
  previewHash: string;
  applyAvailable: boolean;
  blockedReason: string | null;
  completionText: string | null;
  diffs: TableDiff[];
  samples: string[];
  clean: boolean;
  detail?: { stock?: { areas: StockAreaPage[] } };
  authority: {
    confirmation: string | null;
    reason: boolean;
    reauthentication: boolean;
    backupReference: boolean;
  };
}
interface RunRow {
  operation_id: string;
  state: string;
  counts: TableDiff[] | null;
  applied_counts: TableDiff[] | null;
  operator: string;
  created_at: string;
}

/** What the operator calls the tables a run reports on. */
const TABLE_LABELS: Record<string, string> = {
  AC_DATA: 'Ledger postings',
  ROJ_MEL_DATA: 'Day book',
  TAX_DATA: 'GST register',
  MAIN_STOCK: 'Stock rows',
  BAR_DETL: 'Tags',
  SL_DETL_RTN: 'Sales return lines',
  APR_DETL: 'Approval lines',
  AC_MAST: 'Accounts',
  TAG_IMAGE_DATA: 'Tag images',
  BOOK_DATA: 'Books',
  BOOK_DETL: 'Book accounts',
  CASH_DATA: 'Cash and bank vouchers',
  BANK_RECONCILE: 'Bank reconciliation',
};
const tableLabel = (table: string) => TABLE_LABELS[table] ?? table;
/** The caption of an action, or `Account: <family>` for one voucher family. */
const operationName = (id: string) =>
  CAPTIONS[id as (typeof ORDER)[number]] ??
  (id.startsWith('data-refresh-account-')
    ? `Account: ${id.slice('data-refresh-account-'.length).replace(/-/g, ' ')}`
    : id);
const STATE_LABELS: Record<string, string> = {
  previewed: 'Checked',
  applied: 'Applied',
  failed: 'Failed',
  undone: 'Undone',
};
const total = (diffs: TableDiff[] | null | undefined) =>
  (diffs ?? []).reduce((n, d) => n + d.insert + d.update + d.delete, 0);
const errorText = (error: unknown, fallback: string) =>
  error instanceof ApiError ? error.body?.message || error.body?.error || fallback : fallback;

export default function DataRefreshPage() {
  const [operations, setOperations] = useState<Operation[]>([]);
  const [accountFamilies, setAccountFamilies] = useState<AccountFamily[]>([]);
  const [runs, setRuns] = useState<RunRow[]>([]);
  const [active, setActive] = useState<Operation | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState<'loading' | 'preview' | 'apply' | null>('loading');
  const [message, setMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const operationRefs = useRef<Partial<Record<(typeof ORDER)[number], HTMLButtonElement | null>>>(
    {},
  );
  const previewHeadingRef = useRef<HTMLHeadingElement>(null);
  const restoreFocusRef = useRef<(typeof ORDER)[number] | null>(null);

  const loadRuns = useCallback(async () => {
    try {
      const result = await get<{ runs: RunRow[] }>('/utilities/data-refresh/runs');
      setRuns(result.runs);
    } catch {
      // History is useful evidence, but a history display failure must not change operation behavior.
    }
  }, []);

  useEffect(() => {
    Promise.all([
      get<{ operations: Operation[]; accountFamilies?: AccountFamily[] }>(
        '/utilities/data-refresh/operations',
      ),
      get<{ runs: RunRow[] }>('/utilities/data-refresh/runs').catch(() => ({ runs: [] })),
    ])
      .then(([catalog, history]) => {
        setOperations(catalog.operations);
        setAccountFamilies(catalog.accountFamilies ?? []);
        setRuns(history.runs);
      })
      .catch((error) =>
        setMessage({ kind: 'err', text: errorText(error, 'Failed to load Data Refresh') }),
      )
      .finally(() => setBusy(null));
  }, []);

  useEffect(() => {
    if (busy === null && preview) previewHeadingRef.current?.focus();
  }, [busy, preview]);

  useEffect(() => {
    if (busy !== null || !restoreFocusRef.current) return;
    const operationId = restoreFocusRef.current;
    restoreFocusRef.current = null;
    operationRefs.current[operationId]?.focus();
  }, [busy]);

  const visible = useMemo(() => {
    const byId = new Map(operations.map((operation) => [operation.id, operation]));
    return ORDER.map((id) => ({
      id,
      operation: byId.get(id) ?? null,
      caption: CAPTIONS[id],
    }));
  }, [operations]);

  async function runPreview(operation: Operation) {
    setBusy('preview');
    setActive(operation);
    setPreview(null);
    setMessage(null);
    try {
      const result = await post<Preview>(`/utilities/data-refresh/${operation.id}/preview`, {});
      setPreview(result);
      if (result.applyAvailable && result.clean) {
        setMessage({ kind: 'ok', text: 'No records need adjustment.' });
      }
      await loadRuns();
    } catch (error) {
      setMessage({ kind: 'err', text: errorText(error, 'Preview failed') });
    } finally {
      setBusy(null);
    }
  }

  async function runApply() {
    if (!active || !preview || !preview.applyAvailable) return;
    setBusy('apply');
    setMessage(null);
    try {
      const result = await post<{ applied: TableDiff[]; deduplicated: boolean }>(
        `/utilities/data-refresh/${active.id}/apply`,
        { previewHash: preview.previewHash },
      );
      setMessage({
        kind: 'ok',
        text: result.deduplicated
          ? 'This repair had already been applied; nothing was repeated.'
          : preview.completionText || `Repaired ${total(result.applied)} record(s).`,
      });
      restoreFocusRef.current = active.id as (typeof ORDER)[number];
      setPreview(null);
      setActive(null);
      await loadRuns();
    } catch (error) {
      setMessage({ kind: 'err', text: errorText(error, 'Apply failed') });
    } finally {
      setBusy(null);
    }
  }

  return (
    <main aria-busy={busy !== null}>
      <h1>Data Refresh</h1>
      <p className="muted">
        Each action first shows what it found and changes nothing. Where a repair is possible, you
        review the result and apply it in one recorded step. Every check and repair is listed under
        History.
      </p>
      <p className="muted">
        All six actions need the Print right of the Data Refresh menu. Without it the screen says
        &quot;You Have No Print Rights.....&quot;.
      </p>

      {busy && (
        <div className="panel" aria-live="polite">
          <progress aria-label="Data Refresh progress" />{' '}
          {busy === 'loading' ? 'Loading…' : busy === 'preview' ? 'Previewing…' : 'Applying…'}
        </div>
      )}
      {message && (
        <div className={`msg ${message.kind}`} role={message.kind === 'err' ? 'alert' : 'status'}>
          {message.text}
        </div>
      )}

      <section className="panel" aria-labelledby="operations-heading">
        <h2 id="operations-heading">Actions</h2>
        <div className="row" role="group" aria-label="Data refresh operations">
          {visible.map(({ id, caption, operation }) => (
            <button
              key={id}
              type="button"
              className="primary"
              disabled={busy !== null || !operation}
              aria-describedby={`${id}-description`}
              ref={(element) => {
                operationRefs.current[id] = element;
              }}
              onClick={() => operation && runPreview(operation)}
            >
              {caption}
            </button>
          ))}
        </div>
        <div className="grid" style={{ marginTop: 16 }}>
          {visible.map(({ id, caption, operation }) => (
            <div key={id} id={`${id}-description`}>
              <b>{caption}</b>: {operation?.description ?? 'Operation metadata unavailable.'}
            </div>
          ))}
        </div>
      </section>

      {active && preview && (
        <section className="panel" aria-labelledby="preview-heading">
          <h2 id="preview-heading" ref={previewHeadingRef} tabIndex={-1} aria-live="polite">
            {CAPTIONS[active.id as (typeof ORDER)[number]]} preview
          </h2>
          {preview.diffs.length > 0 ? (
            <table className="grid">
              <caption>What would change</caption>
              <thead>
                <tr>
                  <th>Records</th>
                  <th className="num">Insert</th>
                  <th className="num">Update</th>
                  <th className="num">Delete</th>
                </tr>
              </thead>
              <tbody>
                {preview.diffs.map((item, index) => (
                  <tr key={`${item.table}-${index}`}>
                    <td>{tableLabel(item.table)}</td>
                    <td className="num">{item.insert}</td>
                    <td className="num">{item.update}</td>
                    <td className="num">{item.delete}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p>Nothing needs to change.</p>
          )}
          {preview.samples.length > 0 && (
            <>
              <h3>What was found</h3>
              <ul>
                {preview.samples.slice(0, 20).map((sample, index) => (
                  <li key={`${index}-${sample}`}>{sample}</li>
                ))}
              </ul>
            </>
          )}
          {!preview.applyAvailable && (
            <div className="msg err" role="status">
              Preview only: {preview.blockedReason}
            </div>
          )}
          {preview.applyAvailable && !preview.clean && (
            <button type="button" className="primary" disabled={busy !== null} onClick={runApply}>
              Apply {CAPTIONS[active.id as (typeof ORDER)[number]]}
            </button>
          )}
          {active.id === 'data-refresh-stock' && preview.detail?.stock && (
            <StockCheck areas={preview.detail.stock.areas} />
          )}
          {active.id === 'data-refresh-account' && accountFamilies.length > 0 && (
            <AccountCheck families={accountFamilies} disabled={busy !== null} onRun={loadRuns} />
          )}
        </section>
      )}

      <section className="panel" aria-labelledby="history-heading">
        <h2 id="history-heading">History</h2>
        <table className="grid">
          <thead>
            <tr>
              <th>When</th>
              <th>Action</th>
              <th>Result</th>
              <th className="num">Records</th>
              <th>Operator</th>
            </tr>
          </thead>
          <tbody>
            {runs.slice(0, 20).map((run, index) => (
              <tr key={`${run.operation_id}-${run.created_at}-${index}`}>
                <td>{new Date(run.created_at).toLocaleString()}</td>
                <td>{operationName(run.operation_id)}</td>
                <td>{STATE_LABELS[run.state] ?? run.state}</td>
                <td className="num">
                  {total(run.state === 'applied' ? run.applied_counts : run.counts)}
                </td>
                <td>{run.operator}</td>
              </tr>
            ))}
            {runs.length === 0 && (
              <tr>
                <td colSpan={5}>Nothing has been checked or repaired yet.</td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
    </main>
  );
}
