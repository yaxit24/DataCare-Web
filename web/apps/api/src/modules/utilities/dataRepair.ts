import { createHash } from 'node:crypto';
import { withTxBudget } from '../shared/txBudget.js';
import { verifyWithMigration } from '../auth/password.js';

/**
 * Data-repair framework — the safety protocol shared by every operation in the desktop's `MS_UPDATE`
 * maintenance console.
 *
 * WHY A FRAMEWORK RATHER THAN 18 SCRIPTS
 * --------------------------------------
 * The desktop runs these repairs immediately on a button press, with no preview, no record, and in several
 * cases a wholesale `DELETE` followed by a rebuild (`MS_UPDATE.cs:2334-2671` clears `AC_DATA`, `AD_OS`,
 * `BANK_RECONCILE`, `DHRN_DATA`, `ROJ_MEL_DATA` and `SL_ORD_ADJ` before regenerating them). Reproducing that
 * shape on a multi-tenant web server would be indefensible: one mis-scoped statement destroys a shop's
 * ledger with nothing to show what happened.
 *
 * Every operation therefore goes through the same three steps:
 *
 *   1. PREVIEW  — compute the expected state, diff it against what is stored, return exact
 *                 insert/update/delete counts plus a bounded sample, and append an audit row. It writes
 *                 no business data, but it is deliberately not literally read-only because it is audited.
 *                 A pure check (`recordPreview: false`: the Stock check, the Old Field report) has no apply
 *                 to bind a hash to, so it writes nothing at all, the audit row included.
 *   2. REVIEW   — the operator sees those counts. A destructive operation additionally requires a typed
 *                 confirmation and, where marked, a backup reference.
 *   3. APPLY    — re-derive the candidate set inside ONE transaction under an advisory lock, refuse if the
 *                 recomputed `previewHash` no longer matches what was reviewed, then apply ONLY the diff.
 *
 * Applying only the diff is what makes these operations safe to re-run: a healthy row is not rewritten, so
 * a second apply reports zero changes and leaves `updated_at`-style columns untouched. That property is
 * asserted for every operation rather than assumed.
 *
 * AUTHORITY FOR A DESTRUCTIVE APPLY
 * --------------------------------
 * A preview-hash check answers "is this the change set that was reviewed". It does not answer "is this
 * person allowed to rewrite a shop's ledger right now". Route policy answers the first half by making the
 * console admin-only; this module answers the rest, because a requirement that lives in a route handler is
 * one refactor away from being forgotten:
 *
 *   * a written REASON, so the run ledger says why history was rewritten;
 *   * RE-AUTHENTICATION with the operator's own password, so an unattended session cannot be used;
 *   * a verified BACKUP REFERENCE naming a real, recent `company_backup_run` row for the same company, so
 *     the operation is recoverable rather than merely recorded.
 *
 * These attach to `high` and `danger` operations — the same threshold that already demands a typed
 * confirmation — and are derived from the operation's own risk, never from the caller's request.
 */

export type RepairRisk = 'low' | 'medium' | 'high' | 'danger';

export interface RepairScope {
  tenantId: string;
  coCode: string;
  lcCode?: string;
  coYear?: string;
}

/** One table's proposed change set. Counts are separated so a delete can never hide inside a total. */
export interface RepairTableDiff {
  table: string;
  insert: number;
  update: number;
  delete: number;
}

export interface RepairPreview {
  operationId: string;
  /** Binds a later apply to exactly this candidate set. */
  previewHash: string;
  /** False means the operation is an audited classification and the server will refuse apply. */
  applyAvailable: boolean;
  /** Source-backed reason an apply is unavailable. */
  blockedReason: string | null;
  /** True when the operation can be applied elsewhere but not to this data; `blockedReason` then says why. */
  refused: boolean;
  /** Exact desktop success text, shown only after a successful apply. */
  completionText: string | null;
  diffs: RepairTableDiff[];
  /** Bounded, human-readable business keys so the operator can spot a wrong scope before committing. */
  samples: string[];
  /** True when nothing needs repairing — apply becomes a no-op. */
  clean: boolean;
  risk: RepairRisk;
  requiresConfirmation: string | null;
  /** Everything the apply will demand, so the console can ask for it up front rather than by trial. */
  authority: RepairAuthority;
  /** Operation-specific detail for the screen (e.g. Account check-and-repair's per-voucher list); not hashed. */
  detail?: unknown;
}

/** What a given operation's apply will require, derived from its risk rather than from the request. */
export interface RepairAuthority {
  /** Typed confirmation string, or null when the operation is not destructive. */
  confirmation: string | null;
  /** A written reason of at least `REPAIR_REASON_MIN_LENGTH` characters. */
  reason: boolean;
  /** The operator's own password, re-entered. */
  reauthentication: boolean;
  /** A `company_backup_run` checksum for this company, no older than `REPAIR_BACKUP_MAX_AGE_MS`. */
  backupReference: boolean;
}

export interface RepairApplied {
  operationId: string;
  previewHash: string;
  applied: RepairTableDiff[];
  /** True when the apply resolved to an existing run rather than repeating the work. */
  deduplicated: boolean;
}

export interface RepairOperation {
  id: string;
  title: string;
  /** What the operator gets, in business language. */
  description: string;
  /** Exact desktop evidence, e.g. `MS_UPDATE.cs:32561-32596`. */
  desktopSource: string;
  risk: RepairRisk;
  /** Defaults to true. False marks an audited preview-only classification. */
  applyAvailable?: boolean;
  /** Required when applyAvailable is false. */
  blockedReason?: string;
  /**
   * Defaults to true: a preview appends an audit row. False marks a pure check, which can never be applied: its preview
   * writes no row at all, so looking at it changes nothing (WP-D3). Never false for an operation that can apply, because
   * an apply is bound to the preview that was reviewed.
   */
  recordPreview?: boolean;
  /** Exact desktop success text. It is never shown for a refused preview-only apply. */
  completionText?: string;
  /** Tables the operation may write. Used for the cleanup contract in tests and for the audit record. */
  tables: readonly string[];
  /**
   * Compute the diff WITHOUT writing business data. The framework itself records an audited preview.
   * `candidateFingerprint` may bind the hash to the complete candidate set while `samples` stays bounded.
   */
  preview: (
    tx: any,
    scope: RepairScope,
  ) => Promise<{
    diffs: RepairTableDiff[];
    samples: string[];
    candidateFingerprint?: string;
    detail?: unknown;
    /** Why this data must not be repaired, though the operation can be applied elsewhere: `applyRepair` refuses it. */
    refusal?: string;
  }>;
  /**
   * Apply only the diff. Runs inside the framework's transaction and advisory lock. An operation that replaces
   * rows returns the rows it replaced as `beforeRows`; they are kept on the run record so the change can be undone.
   */
  apply: (
    tx: any,
    scope: RepairScope,
  ) => Promise<RepairTableDiff[] | { applied: RepairTableDiff[]; beforeRows: unknown }>;
}

export class RepairError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'RepairError';
    this.code = code;
  }
}

/**
 * What an applied run needs so it can be undone later (WP-D3, G48). An operation that replaces rows returns them as
 * `beforeRows`; the adapter that handles it fingerprints what the apply wrote (`capture`, inside the apply's own
 * transaction) and later puts the replaced rows back (`restore`), refusing if anything it would overwrite has changed
 * since. The adapters live in dataRefreshUndo.ts; this registry keeps the framework free of their tables.
 */
export interface UndoAdapter {
  handles: (operationId: string) => boolean;
  capture: (tx: any, scope: RepairScope, beforeRows: unknown) => Promise<unknown>;
  restore: (
    tx: any,
    scope: RepairScope,
    run: { beforeRows: unknown; afterMarks: unknown },
  ) => Promise<RepairTableDiff[]>;
}

const UNDO_ADAPTERS: UndoAdapter[] = [];

export function registerUndoAdapter(adapter: UndoAdapter): void {
  UNDO_ADAPTERS.push(adapter);
}

export function undoAdapterFor(operationId: string): UndoAdapter | undefined {
  return UNDO_ADAPTERS.find((adapter) => adapter.handles(operationId));
}

const REGISTRY = new Map<string, RepairOperation>();

export function registerRepair(op: RepairOperation): void {
  if (REGISTRY.has(op.id)) throw new Error(`duplicate repair operation ${op.id}`);
  // A preview that is not recorded cannot be the preview an apply is bound to.
  if (op.recordPreview === false && op.applyAvailable !== false)
    throw new Error(`repair operation ${op.id} records no preview, so it cannot apply`);
  REGISTRY.set(op.id, op);
}

export function listRepairs(): RepairOperation[] {
  return [...REGISTRY.values()].sort((a, b) => a.id.localeCompare(b.id));
}

export function getRepair(id: string): RepairOperation {
  const op = REGISTRY.get(id);
  if (!op) throw new RepairError('unknown-operation', `unknown repair operation: ${id}`);
  return op;
}

/** Typed confirmation a destructive, applicable operation demands before it will run. */
export function confirmationFor(op: RepairOperation, scope: RepairScope): string | null {
  if (op.applyAvailable === false || op.risk === 'low' || op.risk === 'medium') return null;
  return `${op.id} ${scope.coCode}`;
}

/**
 * A destructive operation is one that rewrites or removes historical business rows rather than correcting a
 * derived value in place. `high` and `danger` are exactly those, which is why they already carry a typed
 * confirmation; the remaining authority requirements attach to the same set so there is one threshold to
 * reason about instead of two.
 */
export function isDestructive(op: RepairOperation): boolean {
  return op.risk === 'high' || op.risk === 'danger';
}

/** Minimum length of the written reason a destructive apply must carry. */
export const REPAIR_REASON_MIN_LENGTH = 12;

/**
 * How recent a company backup must be to cover a destructive repair.
 *
 * A backup older than this may predate the very rows the operation is about to rewrite, so naming it would
 * prove recoverability that does not exist.
 */
export const REPAIR_BACKUP_MAX_AGE_MS = 24 * 60 * 60 * 1000;

/** The written reason a destructive change must carry, trimmed; refused below `REPAIR_REASON_MIN_LENGTH`. */
export function requireReason(input: string | undefined): string {
  const reason = (input ?? '').trim();
  if (reason.length < REPAIR_REASON_MIN_LENGTH) {
    throw new RepairError(
      'reason-required',
      `record why this repair is being applied (at least ${REPAIR_REASON_MIN_LENGTH} characters)`,
    );
  }
  return reason;
}

/** Everything the apply will demand for this operation, in the shape the console needs. */
export function authorityFor(op: RepairOperation, scope: RepairScope): RepairAuthority {
  const destructive = op.applyAvailable !== false && isDestructive(op);
  return {
    confirmation: confirmationFor(op, scope),
    reason: destructive,
    reauthentication: destructive,
    backupReference: destructive,
  };
}

/**
 * Hash the reviewed candidate set. Deliberately includes the scope and the exact counts, so moving the
 * company, adding a row, or repairing one record by hand between preview and apply all invalidate it.
 */
function hashPreview(
  op: RepairOperation,
  scope: RepairScope,
  diffs: RepairTableDiff[],
  samples: string[],
  candidateFingerprint?: string,
  undoGeneration = 0,
): string {
  const canonical = JSON.stringify({
    // Present only after a run of this operation has been undone, so every earlier hash is unchanged. It lets the same
    // repair be reviewed and applied again once its earlier apply was undone, instead of replaying the undone run.
    op: op.id,
    tenant: scope.tenantId,
    co: scope.coCode,
    lc: scope.lcCode ?? null,
    yr: scope.coYear ?? null,
    diffs: [...diffs]
      .sort((a, b) => a.table.localeCompare(b.table))
      .map((d) => [d.table, d.insert, d.update, d.delete]),
    samples: [...samples].sort(),
    candidates: candidateFingerprint ?? null,
    ...(undoGeneration > 0 ? { undone: undoGeneration } : {}),
  });
  return createHash('sha256').update(canonical).digest('hex');
}

const totalChanges = (diffs: RepairTableDiff[]): number =>
  diffs.reduce((a, d) => a + d.insert + d.update + d.delete, 0);

/** How many runs of this operation have been undone for the company: part of the preview hash. */
async function undoGenerationTx(tx: any, op: RepairOperation, scope: RepairScope): Promise<number> {
  const rows: Array<{ n: number }> = await tx.$queryRawUnsafe(
    `SELECT count(*)::int AS n FROM "data_repair_run"
      WHERE tenant_id=$1 AND operation_id=$2 AND co_code=$3 AND state='undone'`,
    scope.tenantId,
    op.id,
    scope.coCode,
  );
  return rows[0]?.n ?? 0;
}

/**
 * Preview an operation without business-data writes; append the reviewed set to the audit ledger (a pure check, whose
 * `recordPreview` is false, appends nothing).
 */
export async function previewRepair(
  prisma: any,
  operationId: string,
  scope: RepairScope,
  operator: string,
): Promise<RepairPreview> {
  const op = getRepair(operationId);
  return withTxBudget(prisma, scope.tenantId, 'heavy', async (tx: any) => {
    const { diffs, samples, candidateFingerprint, detail, refusal } = await op.preview(tx, scope);
    const previewHash = hashPreview(
      op,
      scope,
      diffs,
      samples,
      candidateFingerprint,
      await undoGenerationTx(tx, op, scope),
    );
    const clean = totalChanges(diffs) === 0;
    if (op.recordPreview !== false)
      await tx.$executeRawUnsafe(
        `INSERT INTO "data_repair_run"
           (tenant_id,operation_id,co_code,lc_code,co_year,state,preview_hash,counts,samples,operator)
         VALUES ($1,$2,$3,$4,$5,'previewed',$6,$7::jsonb,$8::jsonb,$9)`,
        scope.tenantId,
        op.id,
        scope.coCode,
        scope.lcCode ?? null,
        scope.coYear ?? null,
        previewHash,
        JSON.stringify(diffs),
        JSON.stringify(samples.slice(0, 50)),
        operator.slice(0, 64),
      );
    return {
      operationId: op.id,
      previewHash,
      applyAvailable: op.applyAvailable !== false && !refusal,
      blockedReason: op.blockedReason ?? refusal ?? null,
      refused: op.applyAvailable !== false && !!refusal,
      completionText: op.completionText ?? null,
      diffs,
      samples: samples.slice(0, 50),
      clean,
      risk: op.risk,
      requiresConfirmation: confirmationFor(op, scope),
      authority: authorityFor(op, scope),
      ...(detail === undefined ? {} : { detail }),
    };
  });
}

/** Input for an apply. The destructive fields are required only for `high`/`danger` operations. */
export interface RepairApplyInput {
  previewHash: string;
  confirmation?: string;
  operator: string;
  /** Company the operator's `LOGIN_MAST` row belongs to; defaults to the repaired company. */
  loginCoCode?: string;
  reason?: string;
  /** The operator's own password, re-entered for a destructive apply. */
  operatorPassword?: string;
  /** `company_backup_run.checksum` proving a recent restorable backup of this company exists. */
  backupReference?: string;
}

/**
 * Re-prove the operator's identity from `LOGIN_MAST`.
 *
 * Session possession is not enough for an operation that rewrites history: the desktop console sat on a shop
 * counter and the web session can be left open on one. Legacy plaintext passwords are accepted through the
 * same migration path login uses, so a shop that has not yet rotated credentials is not locked out of a
 * repair it is entitled to run.
 */
export async function requireReauthentication(
  tx: any,
  scope: RepairScope,
  input: RepairApplyInput,
): Promise<void> {
  const candidate = input.operatorPassword ?? '';
  if (!candidate) {
    throw new RepairError(
      'reauthentication-required',
      're-enter your password to apply a destructive repair',
    );
  }
  const rows: Array<{ LOGIN_PWD?: string | null }> = await tx.$queryRawUnsafe(
    `SELECT "LOGIN_PWD" FROM "LOGIN_MAST" WHERE "CO_CODE"=$1 AND "LOGIN_NAME"=$2 LIMIT 1`,
    input.loginCoCode ?? scope.coCode,
    input.operator,
  );
  const stored = rows[0]?.LOGIN_PWD;
  // A missing login row fails exactly like a wrong password: the caller learns nothing about which it was.
  const ok = stored ? (await verifyWithMigration(String(stored), candidate)).ok : false;
  if (!ok) {
    throw new RepairError(
      'reauthentication-failed',
      'password does not match the applying operator',
    );
  }
}

/**
 * Require a real, recent backup of the company being repaired.
 *
 * The reference is checked against `company_backup_run`, which `backupCompany` writes append-only. An
 * operator therefore cannot satisfy this by typing a plausible string, and an old backup cannot be reused to
 * cover rows created after it.
 */
export async function requireBackupReference(
  tx: any,
  scope: RepairScope,
  input: RepairApplyInput,
): Promise<void> {
  const reference = (input.backupReference ?? '').trim();
  if (!reference) {
    throw new RepairError(
      'backup-reference-required',
      'take a company backup and supply its checksum before applying a destructive repair',
    );
  }
  const rows: Array<{ generated_at: Date | string }> = await tx.$queryRawUnsafe(
    `SELECT "generated_at" FROM "company_backup_run"
      WHERE tenant_id=$1 AND co_code=$2 AND checksum=$3
      ORDER BY "generated_at" DESC LIMIT 1`,
    scope.tenantId,
    scope.coCode,
    reference,
  );
  if (!rows.length) {
    throw new RepairError(
      'backup-reference-unknown',
      'no backup of this company matches that checksum',
    );
  }
  const generatedAt = new Date(rows[0]!.generated_at as string).getTime();
  if (!Number.isFinite(generatedAt) || Date.now() - generatedAt > REPAIR_BACKUP_MAX_AGE_MS) {
    throw new RepairError(
      'backup-reference-stale',
      'that backup is too old to cover this repair; take a fresh one',
    );
  }
}

/**
 * Apply a previously reviewed repair.
 *
 * Refuses unless the recomputed hash still matches, so an operator can never commit a change set that
 * differs from the one they were shown. A destructive operation must additionally satisfy every requirement
 * in `authorityFor`, all of which are checked before the first write.
 */
export async function applyRepair(
  prisma: any,
  operationId: string,
  scope: RepairScope,
  input: RepairApplyInput,
): Promise<RepairApplied> {
  const op = getRepair(operationId);
  if (op.applyAvailable === false) {
    throw new RepairError(
      'preview-only',
      op.blockedReason ?? 'this operation is available for audited preview only',
    );
  }
  const authority = authorityFor(op, scope);
  if (authority.confirmation && input.confirmation !== authority.confirmation) {
    throw new RepairError(
      'confirmation-required',
      `this operation is ${op.risk} risk; type "${authority.confirmation}" to confirm`,
    );
  }
  const reason = authority.reason ? requireReason(input.reason) : (input.reason ?? '').trim();
  return withTxBudget(prisma, scope.tenantId, 'heavy', async (tx: any) => {
    // Authority first: an unauthorised caller must not even hold the operation lock.
    if (authority.reauthentication) await requireReauthentication(tx, scope, input);
    if (authority.backupReference) await requireBackupReference(tx, scope, input);
    const reauthenticatedAt = authority.reauthentication ? new Date() : null;

    // Serialise per tenant+operation so two operators cannot repair the same data concurrently.
    // executeRaw, not queryRaw: pg_advisory_xact_lock returns void and the driver cannot deserialise it.
    await tx.$executeRawUnsafe(
      'SELECT pg_advisory_xact_lock(hashtext($1))',
      `repair:${scope.tenantId}:${op.id}`,
    );

    // A replayed apply resolves to the run that already happened instead of repeating the work.
    // A run that was since undone is not "already applied": its hash no longer stands for the data.
    const prior: any[] = await tx.$queryRawUnsafe(
      `SELECT r.applied_counts FROM "data_repair_run" r
        WHERE r.tenant_id=$1 AND r.operation_id=$2 AND r.preview_hash=$3 AND r.state='applied'
          AND NOT EXISTS (SELECT 1 FROM "data_repair_run" u
                           WHERE u.tenant_id=r.tenant_id AND u.undoes_run_id=r.row_id AND u.state='undone')
        LIMIT 1`,
      scope.tenantId,
      op.id,
      input.previewHash,
    );
    if (prior.length) {
      return {
        operationId: op.id,
        previewHash: input.previewHash,
        applied: (prior[0].applied_counts ?? []) as RepairTableDiff[],
        deduplicated: true,
      };
    }

    // Re-derive under the lock and refuse if the data moved since the review.
    const { diffs, samples, candidateFingerprint, refusal } = await op.preview(tx, scope);
    if (refusal) throw new RepairError('refused-for-this-data', refusal);
    const recomputed = hashPreview(
      op,
      scope,
      diffs,
      samples,
      candidateFingerprint,
      await undoGenerationTx(tx, op, scope),
    );
    if (recomputed !== input.previewHash) {
      throw new RepairError(
        'stale-preview',
        'the data changed since the preview; review the operation again',
      );
    }

    const outcome = await op.apply(tx, scope);
    const applied = Array.isArray(outcome) ? outcome : outcome.applied;
    const beforeRows = Array.isArray(outcome) ? null : outcome.beforeRows;
    // What the apply just wrote, so a later undo can tell whether anything has changed since.
    const adapter = beforeRows == null ? undefined : undoAdapterFor(op.id);
    const afterMarks = adapter ? await adapter.capture(tx, scope, beforeRows) : null;
    // An operation that has an undo adapter must leave what the adapter needs whenever it changed anything; otherwise the
    // whole apply is rolled back rather than recorded as a change nobody can take back (WP-D3).
    if (undoAdapterFor(op.id) && totalChanges(applied) > 0 && afterMarks == null)
      throw new RepairError(
        'not-reversible',
        'This repair cannot be undone, so it was not applied and nothing was changed.',
      );
    await tx.$executeRawUnsafe(
      `INSERT INTO "data_repair_run"
         (tenant_id,operation_id,co_code,lc_code,co_year,state,preview_hash,counts,applied_counts,
          samples,operator,reason,backup_reference,reauthenticated_at,applied_at,before_rows,after_marks)
       VALUES ($1,$2,$3,$4,$5,'applied',$6,$7::jsonb,$8::jsonb,$9::jsonb,$10,$11,$12,$13,now(),$14::jsonb,$15::jsonb)`,
      scope.tenantId,
      op.id,
      scope.coCode,
      scope.lcCode ?? null,
      scope.coYear ?? null,
      input.previewHash,
      JSON.stringify(diffs),
      JSON.stringify(applied),
      JSON.stringify(samples.slice(0, 50)),
      input.operator.slice(0, 64),
      reason || null,
      (input.backupReference ?? '').trim() || null,
      reauthenticatedAt,
      beforeRows == null ? null : JSON.stringify(beforeRows),
      afterMarks == null ? null : JSON.stringify(afterMarks),
    );
    return { operationId: op.id, previewHash: input.previewHash, applied, deduplicated: false };
  });
}

/** Append-only run history for the console. */
export async function repairHistory(
  prisma: any,
  scope: {
    tenantId: string;
    coCode?: string;
    operationIds?: string[];
    /** The session's location and year: only a run of exactly this scope is offered for undo (WP-D3). */
    canUndoIn?: { lcCode: string | null; coYear: string | null };
  },
  limit = 50,
): Promise<Record<string, unknown>[]> {
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    const params: unknown[] = [scope.tenantId];
    let where = '';
    let inScope = 'true';
    if (scope.canUndoIn) {
      params.push(scope.canUndoIn.lcCode, scope.canUndoIn.coYear);
      inScope = `r.lc_code IS NOT DISTINCT FROM $${params.length - 1}::text AND r.co_year IS NOT DISTINCT FROM $${params.length}::text`;
    }
    if (scope.coCode) {
      params.push(scope.coCode);
      where += ` AND r.co_code=$${params.length}`;
    }
    // Filtered in SQL so the limit counts only the asked operations (Data Refresh lists its six).
    if (scope.operationIds) {
      params.push(scope.operationIds);
      where += ` AND r.operation_id = ANY($${params.length}::text[])`;
    }
    return tx.$queryRawUnsafe(
      `SELECT r.row_id::text AS run_id, r.operation_id, r.co_code, r.state, r.preview_hash, r.counts,
              r.applied_counts, r.operator, r.reason, r.backup_reference, r.reauthenticated_at, r.error,
              r.created_at, r.applied_at, r.undoes_run_id::text AS undoes_run_id,
              (r.state='applied' AND r.before_rows IS NOT NULL AND r.after_marks IS NOT NULL AND ${inScope}
                 AND NOT EXISTS (SELECT 1 FROM "data_repair_run" u
                                  WHERE u.tenant_id=r.tenant_id AND u.undoes_run_id=r.row_id
                                    AND u.state='undone')) AS can_undo,
              (r.state='applied' AND EXISTS (SELECT 1 FROM "data_repair_run" u
                                  WHERE u.tenant_id=r.tenant_id AND u.undoes_run_id=r.row_id
                                    AND u.state='undone')) AS was_undone
         FROM "data_repair_run" r WHERE r.tenant_id=$1${where}
        ORDER BY r.created_at DESC, r.row_id DESC LIMIT ${Math.min(Math.max(1, limit), 200)}`,
      ...params,
    );
  });
}

/** Helper for operations: a diff entry, omitted entirely when nothing changes. */
export const diff = (table: string, d: Partial<RepairTableDiff>): RepairTableDiff => ({
  table,
  insert: d.insert ?? 0,
  update: d.update ?? 0,
  delete: d.delete ?? 0,
});
