import { createHash } from 'node:crypto';
import { assertPeriodOpen } from '../posting/posting.js';
import { quoteIdent } from '../security/sql.js';
import { withTxBudget } from '../shared/txBudget.js';
import { ACCOUNT_REFRESH_TABLES } from './accountRefresh.js';
import {
  diff,
  getRepair,
  isDestructive,
  registerUndoAdapter,
  RepairError,
  requireBackupReference,
  requireReason,
  requireReauthentication,
  undoAdapterFor,
  type RepairScope,
  type RepairTableDiff,
} from './dataRepair.js';

/**
 * Undo of an applied Data Refresh run (WP-D3, G48). The desktop's refresh has no undo; the web's repairs keep the rows
 * they replaced on the run record (`before_rows`), so an applied run can be put back.
 *
 * Safety: an undo restores a voucher only if it still carries what the repair wrote. The apply fingerprints those rows
 * in its own transaction (`after_marks`); a voucher saved, edited or reconciled since no longer matches, and then the
 * whole undo is refused rather than overwriting newer work. An undo is a new run (state `undone`, linked by
 * `undoes_run_id`), so the applied run stays on the ledger untouched, and a run can be undone once.
 *
 * Which runs: the Account repairs (a voucher's ledger, day book and GST rows), Approval Adj (two flags) and Field Update
 * (two account columns), A Stock Set (the tag's stock type) and SrNo Mast Update (the records it added). Image Data writes no row, so it has nothing to undo. Each of the others has an undo adapter here,
 * so the framework refuses (and rolls back) an apply of any of them that changed rows and left no before-image.
 *
 * Scope: a run belongs to the company, location and year it was applied in. The undo looks the run up by the SESSION's
 * company, location and year, so a run of any other is simply not found, as one of another tenant is.
 */

const sha = (value: unknown): string =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex');

// ---- Account families: a voucher's posting rows ---------------------------------------------------------------------

interface OpeningUnit {
  acCode: string;
  dataType: string;
}
interface VoucherBefore {
  coBook: string;
  vchNo: string;
  rows: Record<string, Array<Record<string, unknown>>>;
  /** Party Opening: every opening is book '000' voucher '00000', so the party and data type name its legs. */
  unit?: OpeningUnit;
  /** Cleared legs as they were before an Account apply that carries clearing by leg (accountRefresh.ts). */
  clearing?: Array<{ key: string; reconciled: boolean }>;
}
interface VoucherMark {
  coBook: string;
  vchNo: string;
  hashes: Record<string, string>;
}
type VoucherRef = Pick<VoucherBefore, 'coBook' | 'vchNo' | 'unit'>;

const POSTING_WHERE = `tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4 AND "CO_BOOK"=$5`;
const voucherWhere = (v: VoucherRef) =>
  v.unit
    ? `${POSTING_WHERE} AND "AC_CODE"=$6 AND coalesce(nullif(btrim("DATA_TYPE"),''),'A')=$7`
    : `${POSTING_WHERE} AND "VCH_NO"=$6`;
/** The posting tables a voucher has; an opening has ledger legs only. */
const tablesOf = (v: VoucherRef) =>
  v.unit ? ACCOUNT_REFRESH_TABLES.filter((t) => t.table === 'AC_DATA') : ACCOUNT_REFRESH_TABLES;
const voucherParams = (scope: RepairScope, v: VoucherRef) => [
  scope.tenantId,
  scope.coCode,
  scope.lcCode,
  scope.coYear,
  v.coBook,
  ...(v.unit ? [v.unit.acCode, v.unit.dataType] : [v.vchNo]),
];

async function currentRowsTx(
  tx: any,
  table: string,
  scope: RepairScope,
  v: VoucherRef,
  lock = false,
): Promise<Array<Record<string, unknown>>> {
  const rows: Array<{ r: Record<string, unknown> }> = await tx.$queryRawUnsafe(
    `SELECT to_jsonb(t) AS r FROM ${quoteIdent(table)} t WHERE ${voucherWhere(v)} ORDER BY to_jsonb(t)::text${lock ? ' FOR UPDATE' : ''}`,
    ...voucherParams(scope, v),
  );
  return rows.map((row) => row.r);
}

const vouchersOf = (beforeRows: unknown): VoucherBefore[] =>
  Array.isArray(beforeRows) ? (beforeRows as VoucherBefore[]) : [];

registerUndoAdapter({
  handles: (operationId) => operationId.startsWith('data-refresh-account-'),
  async capture(tx, scope, beforeRows) {
    const marks: VoucherMark[] = [];
    for (const v of vouchersOf(beforeRows)) {
      const hashes: Record<string, string> = {};
      for (const { table } of tablesOf(v))
        hashes[table] = sha(await currentRowsTx(tx, table, scope, v));
      marks.push({ coBook: v.coBook, vchNo: v.vchNo, hashes });
    }
    return { kind: 'voucher-postings', marks };
  },
  async restore(tx, scope, run) {
    const before = vouchersOf(run.beforeRows);
    const marks = ((run.afterMarks as { marks?: VoucherMark[] } | null)?.marks ??
      []) as VoucherMark[];
    // One Account repair per company at a time, as the apply takes it.
    await tx.$executeRawUnsafe(
      'SELECT pg_advisory_xact_lock(hashtext($1))',
      `account-refresh:${scope.tenantId}:${scope.coCode}`,
    );
    const changed: string[] = [];
    for (const v of before) {
      const mark = marks.find((m) => m.coBook === v.coBook && m.vchNo === v.vchNo);
      let same = Boolean(mark);
      for (const { table } of tablesOf(v)) {
        const rows = await currentRowsTx(tx, table, scope, v, true);
        if (!mark || sha(rows) !== mark.hashes[table]) same = false;
      }
      if (!same) changed.push(`${v.coBook}/${v.vchNo}`);
    }
    if (changed.length)
      throw new RepairError(
        'changed-since',
        `These vouchers were changed after the repair, so it cannot be undone: ${changed.slice(0, 10).join(', ')}${changed.length > 10 ? ` and ${changed.length - 10} more` : ''}.`,
      );
    const counts = new Map<string, RepairTableDiff>();
    for (const v of before) {
      const date = tablesOf(v)
        .map((t) => v.rows[t.table]?.[0]?.VCH_DATE)
        .find(Boolean);
      if (date)
        await assertPeriodOpen(tx, scope.tenantId, {
          ledger: { table: 'AC_DATA', lines: [{ CO_CODE: scope.coCode, VCH_DATE: date }] },
        });
      for (const { table } of tablesOf(v)) {
        const removed: number = await tx.$executeRawUnsafe(
          `DELETE FROM ${quoteIdent(table)} WHERE ${voucherWhere(v)}`,
          ...voucherParams(scope, v),
        );
        const rows = v.rows[table] ?? [];
        if (rows.length)
          await tx.$executeRawUnsafe(
            `INSERT INTO ${quoteIdent(table)} SELECT * FROM jsonb_populate_recordset(NULL::${quoteIdent(table)}, $1::jsonb)`,
            JSON.stringify(rows),
          );
        const d = counts.get(table) ?? diff(table, {});
        d.delete += removed;
        d.insert += rows.length;
        counts.set(table, d);
      }
      // A repair that re-keyed a reconciled leg moved its BANK_RECONCILE row to the new key (accountRefresh.ts,
      // restoreSaleClearingTx); the restored rows carry the old key again, so the row moves back with them.
      for (const leg of v.clearing ?? []) {
        if (!leg.reconciled) continue;
        const restored = (v.rows.AC_DATA ?? []).some((r) => String(r.LEDR_KEY) === leg.key);
        if (!restored) continue;
        await tx.$executeRawUnsafe(
          `UPDATE "BANK_RECONCILE" r SET "LEDR_KEY"=$3
            WHERE r.tenant_id=$1 AND r."CO_CODE"=$2 AND r."LEDR_KEY"<>$3
              AND NOT EXISTS (SELECT 1 FROM "AC_DATA" a WHERE a.tenant_id=r.tenant_id AND a."LEDR_KEY"=r."LEDR_KEY")
              AND NOT EXISTS (SELECT 1 FROM "BANK_RECONCILE" o WHERE o.tenant_id=r.tenant_id AND o."LEDR_KEY"=$3)
              AND r."LEDR_KEY" LIKE $4 || '%'`,
          scope.tenantId,
          scope.coCode,
          leg.key,
          `${scope.coCode}${scope.lcCode ?? ''}${scope.coYear ?? ''}${v.coBook}${v.vchNo}`,
        );
      }
    }
    return [...counts.values()];
  },
});

// ---- Approval Adj and Field Update: the value of one column per row --------------------------------------------------

export interface ValueImage {
  kind: 'columns';
  table: string;
  column: string;
  /** Row id, the value before the repair, and the value the repair wrote. */
  rows: Array<{ id: string; was: string | null; now: string | null }>;
}

/** The only columns a value image may name: the tables and columns these repairs write. */
const IMAGE_COLUMNS: Readonly<Record<string, readonly string[]>> = {
  APR_DETL: ['ISU_REC'],
  BAR_DETL: ['APR_ISU', 'DATA_TYPE'],
  AC_MAST: ['AC_MAIN_GR', 'DEFAULTER_AC'],
};
const IMAGE_OPERATIONS = new Set([
  'approval-reconcile',
  'data-refresh-field-update',
  'active-stock-type',
]);

registerUndoAdapter({
  handles: (operationId) => IMAGE_OPERATIONS.has(operationId),
  async capture() {
    return { kind: 'columns' };
  },
  async restore(tx, _scope, run) {
    const images = (Array.isArray(run.beforeRows) ? run.beforeRows : []) as ValueImage[];
    const rowsByTable = new Map<string, Set<string>>();
    for (const image of images) {
      if (!IMAGE_COLUMNS[image.table]?.includes(image.column))
        throw new RepairError(
          'not-undoable',
          'The record of this run is not in a form that can be undone.',
        );
      if (!image.rows.length) continue;
      // Only a row that still holds the value the repair wrote is put back; any other row changed since. A value that
      // was NULL before the repair is put back as NULL.
      const restored: number = await tx.$executeRawUnsafe(
        `UPDATE ${quoteIdent(image.table)} t SET ${quoteIdent(image.column)}=CASE WHEN x.was_null THEN NULL ELSE x.was END
           FROM (SELECT unnest($1::bigint[]) AS id, unnest($2::text[]) AS was, unnest($3::boolean[]) AS was_null,
                        unnest($4::text[]) AS now) x
          WHERE t.tenant_id=current_setting('app.tenant_id',true) AND t.row_id=x.id
            AND coalesce(t.${quoteIdent(image.column)},'') = coalesce(x.now,'')`,
        image.rows.map((r) => r.id),
        image.rows.map((r) => r.was ?? ''),
        image.rows.map((r) => r.was == null),
        image.rows.map((r) => r.now ?? ''),
      );
      if (restored !== image.rows.length)
        throw new RepairError(
          'changed-since',
          `${image.rows.length - restored} record(s) were changed after the repair, so it cannot be undone.`,
        );
      const ids = rowsByTable.get(image.table) ?? new Set<string>();
      for (const row of image.rows) ids.add(row.id);
      rowsByTable.set(image.table, ids);
    }
    // A row whose two columns were both repaired is one record, counted once.
    return [...rowsByTable].map(([table, ids]) => diff(table, { update: ids.size }));
  },
});

// ---- SrNo Mast Update: the serial records it added --------------------------------------------------------------------

async function addedSerialsTx(tx: any, beforeRows: unknown, lock = false) {
  const ids = ((beforeRows as { ids?: string[] } | null)?.ids ?? []).map(String);
  const rows: Array<{ r: Record<string, unknown> }> = await tx.$queryRawUnsafe(
    `SELECT to_jsonb(t) AS r FROM "SRNO_MAST" t
      WHERE t.tenant_id=current_setting('app.tenant_id',true) AND t.row_id=ANY($1::bigint[])
      ORDER BY t.row_id${lock ? ' FOR UPDATE' : ''}`,
    ids,
  );
  return { ids, hash: sha(rows.map((row) => row.r)) };
}

registerUndoAdapter({
  handles: (operationId) => operationId === 'serial-master',
  async capture(tx, _scope, beforeRows) {
    return { kind: 'added', hash: (await addedSerialsTx(tx, beforeRows)).hash };
  },
  async restore(tx, _scope, run) {
    const { ids, hash } = await addedSerialsTx(tx, run.beforeRows, true);
    if (hash !== (run.afterMarks as { hash?: string } | null)?.hash)
      throw new RepairError(
        'changed-since',
        'The serial records were changed after the repair, so it cannot be undone.',
      );
    const removed: number = await tx.$executeRawUnsafe(
      `DELETE FROM "SRNO_MAST" WHERE tenant_id=current_setting('app.tenant_id',true) AND row_id=ANY($1::bigint[])`,
      ids,
    );
    return [diff('SRNO_MAST', { delete: removed })];
  },
});

// ---- The undo --------------------------------------------------------------------------------------------------------

export interface UndoCommand {
  operator: string;
  loginCoCode?: string;
  reason?: string;
  confirmation?: string;
  operatorPassword?: string;
  backupReference?: string;
}

export interface UndoResult {
  runId: string;
  undoRunId: string;
  operationId: string;
  restored: RepairTableDiff[];
}

/**
 * What undoing a run demands: the authority of a destructive apply (the typed confirmation worded as an undo, a reason,
 * the operator's password, a recent backup) for a high-risk repair, nothing for a low-risk one. It follows the repair's
 * risk, not whether Apply is on today: a family switched back to preview-only must not make the undo of an old,
 * destructive run easier than its apply was.
 */
export function undoAuthorityFor(operationId: string, scope: RepairScope) {
  const op = getRepair(operationId);
  const destructive = isDestructive(op);
  return {
    confirmation: destructive ? `undo ${op.id} ${scope.coCode}` : null,
    reason: destructive,
    reauthentication: destructive,
    backupReference: destructive,
  };
}

/** Undo one applied run of the session's company. All of it or none of it, in one transaction. */
export async function undoRun(
  prisma: any,
  runId: string,
  sessionScope: RepairScope,
  input: UndoCommand,
): Promise<UndoResult> {
  if (!/^[0-9]{1,18}$/.test(runId)) throw new RepairError('run-not-found', 'No such run.');
  return withTxBudget(prisma, sessionScope.tenantId, 'heavy', async (tx: any) => {
    // The run must belong to the session's own company, location and year (a missing one matches only a missing one).
    const runs: any[] = await tx.$queryRawUnsafe(
      `SELECT row_id::text AS id, operation_id, state, preview_hash, before_rows, after_marks
         FROM "data_repair_run"
        WHERE tenant_id=$1 AND row_id=$2::bigint AND co_code=$3
          AND lc_code IS NOT DISTINCT FROM $4::text AND co_year IS NOT DISTINCT FROM $5::text`,
      sessionScope.tenantId,
      runId,
      sessionScope.coCode,
      sessionScope.lcCode ?? null,
      sessionScope.coYear ?? null,
    );
    const run = runs[0];
    if (!run) throw new RepairError('run-not-found', 'No such run.');
    if (run.state !== 'applied' || run.before_rows == null || run.after_marks == null)
      throw new RepairError('not-undoable', 'This run cannot be undone.');
    const operationId = String(run.operation_id);
    const adapter = undoAdapterFor(operationId);
    if (!adapter) throw new RepairError('not-undoable', 'This run cannot be undone.');
    // The repair wrote in exactly the session's scope: that is what the lookup above matched.
    const scope: RepairScope = sessionScope;
    const authority = undoAuthorityFor(operationId, scope);
    if (authority.confirmation && input.confirmation !== authority.confirmation)
      throw new RepairError(
        'confirmation-required',
        `Type "${authority.confirmation}" to confirm the undo.`,
      );
    const reason = authority.reason ? requireReason(input.reason) : (input.reason ?? '').trim();
    // Authority first: an unauthorised caller must not hold the operation lock.
    const applyInput = { previewHash: '', ...input };
    if (authority.reauthentication) await requireReauthentication(tx, scope, applyInput);
    if (authority.backupReference) await requireBackupReference(tx, scope, applyInput);
    await tx.$executeRawUnsafe(
      'SELECT pg_advisory_xact_lock(hashtext($1))',
      `repair:${scope.tenantId}:${operationId}`,
    );
    const done: any[] = await tx.$queryRawUnsafe(
      `SELECT 1 FROM "data_repair_run" WHERE tenant_id=$1 AND undoes_run_id=$2::bigint AND state='undone' LIMIT 1`,
      scope.tenantId,
      runId,
    );
    if (done.length) throw new RepairError('already-undone', 'This run has already been undone.');
    const restored = await adapter.restore(tx, scope, {
      beforeRows: run.before_rows,
      afterMarks: run.after_marks,
    });
    const inserted: Array<{ id: string }> = await tx.$queryRawUnsafe(
      `INSERT INTO "data_repair_run"
         (tenant_id,operation_id,co_code,lc_code,co_year,state,preview_hash,counts,applied_counts,samples,
          operator,reason,backup_reference,reauthenticated_at,applied_at,undoes_run_id)
       VALUES ($1,$2,$3,$4,$5,'undone',$6,$7::jsonb,$7::jsonb,$8::jsonb,$9,$10,$11,$12,now(),$13::bigint)
       RETURNING row_id::text AS id`,
      scope.tenantId,
      operationId,
      scope.coCode,
      scope.lcCode ?? null,
      scope.coYear ?? null,
      run.preview_hash,
      JSON.stringify(restored),
      JSON.stringify([`Undid run ${runId}`]),
      input.operator.slice(0, 64),
      reason || null,
      (input.backupReference ?? '').trim() || null,
      authority.reauthentication ? new Date() : null,
      runId,
    );
    return { runId, undoRunId: inserted[0]!.id, operationId, restored };
  });
}
