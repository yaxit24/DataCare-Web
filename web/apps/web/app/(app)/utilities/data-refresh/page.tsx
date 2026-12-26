'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ApiError, get, post } from '../../../../lib/api';
import { AccountCheck, type AccountFamily } from './AccountCheck';
import { OldFieldCheck, type OldFieldDetail } from './OldFieldCheck';
import { StockCheck, STOCK_VARIANT, type StockAreaPage, type StockCoverage } from './StockCheck';

const ORDER = [
  'data-refresh-account',
  'data-refresh-stock',
  'data-refresh-field-update',
  'approval-reconcile',
  'data-refresh-image-data',
  'data-refresh-old-field',
] as const;
/**
 * Steps the desktop runs inside a larger button: the clearing dates (Account and Old Field, MS_UPDATE.cs:2349, :21551),
 * the books without a data type (:2347-2348) and the voucher remarks (:2354-2379), both inside Account.
 */
const FOLLOW_UPS = [
  'data-refresh-clearing-date',
  'data-refresh-book-type',
  'data-refresh-remarks',
] as const;
/** Shown by Ctrl+O, as on the desktop (MS_UPDATE.cs:2285-2302; DRF-042, DRF-044); they stay until the screen closes. */
const HIDDEN = ['serial-master', 'active-stock-type'] as const;
type OperationId = (typeof ORDER)[number] | (typeof FOLLOW_UPS)[number] | (typeof HIDDEN)[number];
/**
 * Where each button sits (U162, `C6-refresh-open-desk.png`): Approval Adj alone on top, Account and Stock side by
 * side, a separator, then Field Update, Image Data and Old Field stacked. The buttons stay in the DOM in the desktop's
 * TabIndex order (Account 1153, Stock 1154, Field Update 1155, Approval Adj 1161, Image Data 1162, Old Field 1169,
 * MS_UPDATE.cs:1377-1612), so Tab walks them as the desktop does.
 */
const PLACE: Record<(typeof ORDER)[number], { gridRow: number; gridColumn: string }> = {
  'approval-reconcile': { gridRow: 1, gridColumn: '1 / span 2' },
  'data-refresh-account': { gridRow: 2, gridColumn: '1' },
  'data-refresh-stock': { gridRow: 2, gridColumn: '2' },
  'data-refresh-field-update': { gridRow: 4, gridColumn: '1 / span 2' },
  'data-refresh-image-data': { gridRow: 5, gridColumn: '1 / span 2' },
  'data-refresh-old-field': { gridRow: 6, gridColumn: '1 / span 2' },
};
const CAPTIONS: Record<OperationId, string> = {
  'data-refresh-account': 'Account',
  'data-refresh-stock': 'Stock',
  'data-refresh-field-update': 'Field Update',
  'approval-reconcile': 'Approval Adj',
  'data-refresh-image-data': 'Image Data',
  'data-refresh-old-field': 'Old Field',
  'data-refresh-clearing-date': 'Clearing Dates',
  'data-refresh-book-type': 'Book Types',
  'data-refresh-remarks': 'Remarks',
  'serial-master': 'SrNo Mast Update',
  'active-stock-type': 'A Stock Set',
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
  /** A pure check (Stock, Old Field): read with GET, it records nothing. */
  check?: boolean;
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
  detail?: {
    stock?: { areas: StockAreaPage[]; coverage?: StockCoverage };
    oldField?: OldFieldDetail;
  };
  authority: {
    confirmation: string | null;
    reason: boolean;
    reauthentication: boolean;
    backupReference: boolean;
  };
}
interface UndoAuthority {
  confirmation: string | null;
  reason: boolean;
  reauthentication: boolean;
  backupReference: boolean;
}
interface RunRow {
  run_id: string;
  can_undo?: boolean;
  was_undone?: boolean;
  undo_authority?: UndoAuthority;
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
  DM_DATA: 'Stone rows',
  LOT_DETL: 'Lot rows',
  BAR_DETL: 'Tags',
  SL_DETL_RTN: 'Sales return lines',
  APR_DETL: 'Approval lines',
  AC_MAST: 'Accounts',
  TAG_IMAGE_DATA: 'Tag images',
  BOOK_DATA: 'Books',
  BOOK_DETL: 'Book accounts',
  CASH_DATA: 'Cash and bank vouchers',
  BANK_RECONCILE: 'Bank reconciliation',
  REMARK_DATA: 'Voucher remarks',
  SRNO_MAST: 'Tag serial records',
};
const tableLabel = (table: string) => TABLE_LABELS[table] ?? table;
/** The caption of an action, or `Account: <family>` for one voucher family. */
const operationName = (id: string) =>
  CAPTIONS[id as OperationId] ??
  (id.startsWith('data-refresh-account-')
    ? `Account: ${id.slice('data-refresh-account-'.length).replace(/-/g, ' ')}`
    : id.startsWith('data-refresh-stock-')
      ? `Stock: ${id.slice('data-refresh-stock-'.length).replace(/-/g, ' ')}`
      : id);
const STATE_LABELS: Record<string, string> = {
  previewed: 'Checked',
  applied: 'Applied',
  failed: 'Failed',
  undone: 'Undone',
};
const REASON_MIN_LENGTH = 12;
const total = (diffs: TableDiff[] | null | undefined) =>
  (diffs ?? []).reduce((n, d) => n + d.insert + d.update + d.delete, 0);
const errorText = (error: unknown, fallback: string) =>
  error instanceof ApiError ? error.body?.message || error.body?.error || fallback : fallback;

export default function DataRefreshPage() {
  const router = useRouter();
  // U291 (Win(2) round 6, V13-05): the desktop form opens with the focus inside it, on the bottom bar's Save (PnlBotam
  // TabIndex 5, BtnSave 22, MS_UPDATE.cs:1260, :1311; `Q-refresh-1-desk.png`), a button with no Click handler. The web
  // has no Save on this screen, so the form itself takes the focus on open: a menu click no longer leaves it on the
  // menu link, Esc closes at once (MS_UPDATE_KeyDown, :2302-2305) and Enter starts nothing.
  const formRef = useRef<HTMLElement>(null);
  useEffect(() => {
    formRef.current?.focus({ preventScroll: true });
  }, []);
  const [operations, setOperations] = useState<Operation[]>([]);
  const [accountFamilies, setAccountFamilies] = useState<AccountFamily[]>([]);
  const [stockRepairAreas, setStockRepairAreas] = useState<AccountFamily[]>([]);
  const [runs, setRuns] = useState<RunRow[]>([]);
  const [active, setActive] = useState<Operation | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState<'loading' | 'preview' | 'apply' | null>('loading');
  const [message, setMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [hiddenShown, setHiddenShown] = useState(false);
  const [undoing, setUndoing] = useState<RunRow | null>(null);
  const [undoForm, setUndoForm] = useState({
    reason: '',
    confirmation: '',
    operatorPassword: '',
    backupReference: '',
  });
  const operationRefs = useRef<Partial<Record<OperationId, HTMLButtonElement | null>>>({});
  const previewHeadingRef = useRef<HTMLHeadingElement>(null);
  const restoreFocusRef = useRef<OperationId | null>(null);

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
      get<{
        operations: Operation[];
        accountFamilies?: AccountFamily[];
        stockRepairAreas?: AccountFamily[];
      }>('/utilities/data-refresh/operations'),
      get<{ runs: RunRow[] }>('/utilities/data-refresh/runs').catch(() => ({ runs: [] })),
    ])
      .then(([catalog, history]) => {
        setOperations(catalog.operations);
        setAccountFamilies(catalog.accountFamilies ?? []);
        setStockRepairAreas(catalog.stockRepairAreas ?? []);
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

  const followUps = useMemo(() => {
    const byId = new Map(operations.map((operation) => [operation.id, operation]));
    return [...FOLLOW_UPS, ...(hiddenShown ? HIDDEN : [])].map((id) => ({
      id,
      operation: byId.get(id) ?? null,
      caption: CAPTIONS[id],
    }));
  }, [operations, hiddenShown]);

  async function runPreview(operation: Operation) {
    setBusy('preview');
    setActive(operation);
    setPreview(null);
    setMessage(null);
    try {
      // A pure check is read, not posted: looking at it writes nothing.
      const result = operation.check
        ? await get<Preview>(`/utilities/data-refresh/checks/${operation.id}`)
        : await post<Preview>(`/utilities/data-refresh/${operation.id}/preview`, {});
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
      restoreFocusRef.current = active.id as OperationId;
      setPreview(null);
      setActive(null);
      await loadRuns();
    } catch (error) {
      setMessage({ kind: 'err', text: errorText(error, 'Apply failed') });
    } finally {
      setBusy(null);
    }
  }

  async function runUndo() {
    if (!undoing) return;
    setBusy('apply');
    setMessage(null);
    try {
      await post(`/utilities/data-refresh/runs/${undoing.run_id}/undo`, {
        reason: undoForm.reason,
        confirmation: undoForm.confirmation,
        operatorPassword: undoForm.operatorPassword,
        backupReference: undoForm.backupReference,
      });
      setMessage({
        kind: 'ok',
        text: `The ${operationName(undoing.operation_id)} repair was undone. The earlier records are back.`,
      });
      setUndoing(null);
      setUndoForm({ reason: '', confirmation: '', operatorPassword: '', backupReference: '' });
      await loadRuns();
    } catch (error) {
      setMessage({ kind: 'err', text: errorText(error, 'Undo failed') });
    } finally {
      setBusy(null);
    }
  }
  const need = undoing?.undo_authority;
  const undoBlocked =
    !undoing ||
    Boolean(need?.confirmation && undoForm.confirmation !== need.confirmation) ||
    Boolean(need?.reason && undoForm.reason.trim().length < REASON_MIN_LENGTH) ||
    Boolean(need?.reauthentication && !undoForm.operatorPassword) ||
    Boolean(need?.backupReference && !undoForm.backupReference.trim());

  return (
    // MS_UPDATE_KeyDown: Esc closes the form (MS_UPDATE.cs:2302-2305); the bar's Exit does the same (U162).
    <main
      ref={formRef}
      tabIndex={-1}
      aria-label="Data Refresh"
      data-testid="data-refresh-form"
      style={{ outline: 'none' }}
      aria-busy={busy !== null}
      onKeyDown={(event) => {
        if (event.ctrlKey && !event.altKey && !event.shiftKey && event.code === 'KeyO') {
          event.preventDefault();
          setHiddenShown(true);
          return;
        }
        if (event.key !== 'Escape' || event.defaultPrevented || busy !== null) return;
        if (document.querySelector('[role="dialog"]')) return;
        event.preventDefault();
        router.back();
      }}
    >
      <h1>Data Refresh</h1>
      <p className="muted">
        Each action first shows what it found and changes nothing. Where a repair is possible, you
        review the result and apply it in one recorded step. Every repair, and every undo of one, is
        listed under History. Looking at a check (Stock, Old Field) records nothing.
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
        <div
          role="group"
          aria-label="Data refresh operations"
          data-testid="data-refresh-buttons"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(2, 120px)',
            justifyContent: 'center',
            justifyItems: 'center',
            gap: '12px 24px',
          }}
        >
          <hr
            aria-hidden="true"
            style={{ gridRow: 3, gridColumn: '1 / span 2', width: '100%', margin: '8px 0' }}
          />
          {visible.map(({ id, caption, operation }) => (
            <button
              key={id}
              type="button"
              className="primary"
              style={{ ...PLACE[id], minWidth: 110 }}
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
        <div
          className="row"
          role="group"
          aria-label="Account and Old Field follow-ups"
          style={{ marginTop: 12 }}
        >
          {followUps.map(({ id, caption, operation }) => (
            <button
              key={id}
              type="button"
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
          {[...visible, ...followUps].map(({ id, caption, operation }) => (
            <div key={id} id={`${id}-description`}>
              <b>{caption}</b>: {operation?.description ?? 'Operation metadata unavailable.'}
            </div>
          ))}
        </div>
      </section>

      {active && preview && (
        <section className="panel" aria-labelledby="preview-heading">
          <h2 id="preview-heading" ref={previewHeadingRef} tabIndex={-1} aria-live="polite">
            {CAPTIONS[active.id as OperationId]} preview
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
          ) : active.id === 'data-refresh-stock' ? (
            <p>
              No differences found in the areas checked below. Steps for voucher types the Lite
              edition does not make are not checked: see what this check covers.
            </p>
          ) : active.id === 'data-refresh-old-field' && preview.detail?.oldField ? (
            <p>
              {(preview.detail.oldField.counts.changes ?? 0) > 0
                ? 'Records of your data would change. They are listed below for you to review; nothing was changed.'
                : 'No record of your data would change.'}
            </p>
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
              Apply {CAPTIONS[active.id as OperationId]}
            </button>
          )}
          {active.id === 'data-refresh-stock' && preview.detail?.stock && (
            <StockCheck
              areas={preview.detail.stock.areas}
              coverage={preview.detail.stock.coverage}
            />
          )}
          {active.id === 'data-refresh-stock' && stockRepairAreas.length > 0 && (
            <AccountCheck
              families={stockRepairAreas}
              disabled={busy !== null}
              onRun={loadRuns}
              variant={STOCK_VARIANT}
            />
          )}
          {active.id === 'data-refresh-old-field' && preview.detail?.oldField && (
            <OldFieldCheck detail={preview.detail.oldField} />
          )}
          {active.id === 'data-refresh-account' && accountFamilies.length > 0 && (
            <AccountCheck families={accountFamilies} disabled={busy !== null} onRun={loadRuns} />
          )}
        </section>
      )}

      {undoing && (
        <section className="panel" aria-labelledby="undo-heading">
          <h2 id="undo-heading">Undo the {operationName(undoing.operation_id)} repair</h2>
          <p>
            The records the repair replaced are put back exactly as they were. If anything they
            cover was changed after the repair, nothing is undone.
          </p>
          <div className="row">
            {need?.reason && (
              <div className="field">
                <label htmlFor="undo-reason">
                  Reason (recorded), at least {REASON_MIN_LENGTH} characters
                </label>
                <input
                  id="undo-reason"
                  value={undoForm.reason}
                  onChange={(e) => setUndoForm({ ...undoForm, reason: e.target.value })}
                />
              </div>
            )}
            {need?.confirmation && (
              <div className="field">
                <label htmlFor="undo-confirmation">
                  Type <code>{need.confirmation}</code> to confirm
                </label>
                <input
                  id="undo-confirmation"
                  value={undoForm.confirmation}
                  onChange={(e) => setUndoForm({ ...undoForm, confirmation: e.target.value })}
                />
              </div>
            )}
          </div>
          <div className="row">
            {need?.backupReference && (
              <div className="field">
                <label htmlFor="undo-backup">Backup checksum (last 24 hours)</label>
                <input
                  id="undo-backup"
                  value={undoForm.backupReference}
                  onChange={(e) => setUndoForm({ ...undoForm, backupReference: e.target.value })}
                />
              </div>
            )}
            {need?.reauthentication && (
              <div className="field">
                <label htmlFor="undo-password">Confirm your password</label>
                <input
                  id="undo-password"
                  type="password"
                  autoComplete="current-password"
                  value={undoForm.operatorPassword}
                  onChange={(e) => setUndoForm({ ...undoForm, operatorPassword: e.target.value })}
                />
              </div>
            )}
          </div>
          <div className="row">
            <button
              type="button"
              className="primary"
              disabled={busy !== null || undoBlocked}
              onClick={runUndo}
            >
              Undo this repair
            </button>
            <button type="button" disabled={busy !== null} onClick={() => setUndoing(null)}>
              Cancel
            </button>
          </div>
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
              <th />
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
                <td>
                  {run.can_undo && (
                    <button
                      type="button"
                      disabled={busy !== null}
                      aria-label={`Undo the ${operationName(run.operation_id)} repair of ${new Date(run.created_at).toLocaleString()}`}
                      onClick={() => setUndoing(run)}
                    >
                      Undo
                    </button>
                  )}
                  {run.was_undone && <span className="muted">Undone</span>}
                </td>
              </tr>
            ))}
            {runs.length === 0 && (
              <tr>
                <td colSpan={6}>Nothing has been checked or repaired yet.</td>
              </tr>
            )}
          </tbody>
        </table>
      </section>

      {/* U291: the desktop's bottom bar (PnlBotam) at the foot of the window, so Exit is always in view at 1366x768. */}
      <div
        className="toolbar voucher-actions"
        role="toolbar"
        aria-label="Data Refresh actions"
        style={{ justifyContent: 'flex-end' }}
      >
        <button
          type="button"
          className="ghost"
          data-mnemonic="exit"
          disabled={busy !== null}
          onClick={() => router.back()}
        >
          Exit
        </button>
      </div>
    </main>
  );
}
