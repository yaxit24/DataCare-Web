import { createHash, randomUUID } from 'node:crypto';
import { Prisma } from '@datacare/db';
import { withTxBudget, type TxProfile } from '../shared/txBudget.js';
import { isAdminRole } from '../rbac/users.js';
import {
  REPAIR_REASON_MIN_LENGTH,
  RepairError,
  requireReason,
  requireReauthentication,
} from '../utilities/dataRepair.js';
import {
  assertRestorableTables,
  parseRestoreDocument,
  parseRestoreTarget,
  restoreCompanyTx,
  type TenantConfigLoad,
} from './backup.js';
import {
  CompanyBackupValidationError,
  loadBackupSchemaManifest,
  orderedCompanyTables,
  stableStringify,
  type CompanyBackupDocument,
} from './backupManifest.js';
import { readiness, type PdfRendererProbe, type Readiness } from './health.js';

/**
 * Company → Data Backup, Restore (B12, WP-C3).
 *
 * Desktop: UT_BKP keeps a Restore button that is never shown (`UT_BKP.cs:859`, `Visible = false`). Its handler refuses
 * without the Print right ("You Have No Print Rights.....", :1258-1261), refuses without a chosen file ("Please Select
 * Path and Try", :1264-1267) and then runs `RESTORE DATABASE <company database> FROM disk='<file>'` (:1271) with no
 * further question. NextMain is never restored. The web restores the JSON archive that Backup Data downloads:
 *
 *  * Administrators only (the route policy), and the file is checked first (`previewBackupRestore`): integrity, the
 *    tenant and company it belongs to, the live schema it was made on, what it would replace.
 *  * The restore asks for the company code again, the operator's own password and a written reason, like the company
 *    reset (D4), because it replaces every row of the company, every year and location, in one transaction.
 *  * Every replaced row is copied to the protected `company_reset_archive` under a `data_repair_run` row (who, when,
 *    why, counts) in the same transaction; support can read it, there is no self-service undo.
 *  * An archive carries no password hash or integration key (D37): the live ones are kept for rows that exist in both
 *    (`backup.ts` restoreSecretPlan), and a restore that would leave the operator without an active administrator
 *    login is refused, so nobody is locked out.
 *  * The tenant configuration section is loaded only into tables that are empty (`backup.ts`, X31).
 *  * The database, role and row-level-security part of /ready must be green first (`assertRestoreReady`).
 */
export const COMPANY_RESTORE_OPERATION = 'company-restore';

export class BackupRestoreError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly statusCode = 400,
  ) {
    super(message);
    this.name = 'BackupRestoreError';
  }
}

export interface BackupRestoreScope {
  tenantId: string;
  coCode: string;
  coYear?: string;
  /** The company the operator's own LOGIN_MAST row belongs to (their authentication company). */
  loginCoCode: string;
  operator: string;
}

export interface BackupRestoreInput {
  coCode?: string;
  password?: string;
  reason?: string;
}

type ReadinessProbe = (
  prisma: any,
  tenantId?: string,
  rendererProbe?: PdfRendererProbe,
) => Promise<Readiness>;
export interface BackupRestoreDeps {
  readiness?: ReadinessProbe;
}

export interface BackupRestorePreview {
  archive: {
    company: string;
    companyName: string;
    generatedAt: string;
    checksum: string;
    tables: number;
    rows: number;
  };
  current: { rows: number };
  /** Tables whose row count now differs from the archive's. */
  changes: Array<{ table: string; now: number; backup: number }>;
  /** Logins that exist now and are not in the archive: the restore removes them. */
  logins: { removed: number };
  tenantConfig: { tables: number; rows: number };
  reasonMinLength: number;
}

export interface BackupRestoreOutcome {
  runId: string;
  company: string;
  generatedAt: string;
  checksum: string;
  restored: number;
  cleared: number;
  archived: number;
  keptSecrets: number;
  tenantConfig: TenantConfigLoad;
}

/** The whole company in one transaction for up to five minutes, serializable, like the engine itself. */
const RESTORE_PROFILE: TxProfile = Object.freeze({
  budget: 'maintenance',
  isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
});

const NO_RENDERER: PdfRendererProbe = async () => ({
  available: true,
  engine: 'playwright-chromium',
});

/**
 * The release gate of the logical restore asks for a green /ready probe. A restore has no use for the PDF renderer
 * the full probe also launches, so it runs the probe without it and refuses unless the database answers, the role
 * neither is a superuser nor bypasses row-level security, and every tenant table has it forced.
 */
export async function assertRestoreReady(
  prisma: any,
  probe: ReadinessProbe = readiness,
): Promise<void> {
  const status = await probe(prisma, 'readiness', NO_RENDERER);
  if (status.db !== 'up' || !status.role.safe || !status.rls.safe)
    throw new BackupRestoreError(
      'not-ready',
      'The database is not ready for a restore. Nothing was changed; try again in a moment.',
      503,
    );
}

const RESTORE_TEXT: Record<string, string> = {
  'reason-required': `Write why this company is being restored (at least ${REPAIR_REASON_MIN_LENGTH} characters).`,
  'reauthentication-required': 'Enter your password.',
  'reauthentication-failed': 'The password is not correct.',
};
const asRestoreError = (error: unknown): never => {
  if (error instanceof RepairError) {
    const status = error.code.startsWith('reauthentication') ? 403 : 400;
    throw new BackupRestoreError(error.code, RESTORE_TEXT[error.code] ?? error.message, status);
  }
  throw error;
};

const quote = (name: string) => `"${name.replace(/"/g, '""')}"`;

/** The refusal the restore itself makes: an archive made on another schema cannot be loaded. */
async function assertLiveSchema(tx: any, document: CompanyBackupDocument): Promise<void> {
  const live = await loadBackupSchemaManifest(tx);
  if (
    live.fingerprint !== document.manifest.fingerprint ||
    stableStringify(live.tables) !== stableStringify(document.manifest.tables)
  )
    throw new CompanyBackupValidationError(
      'live database schema does not exactly match the backup manifest',
    );
}

const text = (value: unknown): string => (typeof value === 'string' ? value : '');

/**
 * What a restore of this file would do, and whether it would be accepted: reads only. Runs every refusal the restore
 * makes before it writes (integrity, scope, restorable tables, live schema), so the screen can say so before the
 * operator is asked for a password.
 */
export async function previewBackupRestore(
  prisma: any,
  scope: BackupRestoreScope,
  value: unknown,
  deps: BackupRestoreDeps = {},
): Promise<BackupRestorePreview> {
  await assertRestoreReady(prisma, deps.readiness);
  const target = { tenantId: scope.tenantId, companyCode: scope.coCode };
  const document = parseRestoreDocument(target, value);
  assertRestorableTables(document);
  const tables = orderedCompanyTables(document.manifest).map((table) => table.name);
  return withTxBudget(prisma, scope.tenantId, 'maintenance', async (tx: any) => {
    await assertLiveSchema(tx, document);
    const counted: Array<{ t: string; n: number }> = await tx.$queryRawUnsafe(
      tables
        .map(
          (name, index) =>
            `SELECT $${index + 3}::text t, count(*)::int n FROM ${quote(name)} WHERE tenant_id=$1 AND "CO_CODE"::text=$2`,
        )
        .join(' UNION ALL '),
      scope.tenantId,
      scope.coCode,
      ...tables,
    );
    const now = new Map(counted.map((row) => [row.t, Number(row.n)]));
    const changes = tables
      .map((table) => ({
        table,
        now: now.get(table) ?? 0,
        backup: document.tables[table]?.rowCount ?? 0,
      }))
      .filter((entry) => entry.now !== entry.backup)
      .sort((a, b) => a.table.localeCompare(b.table));
    const named = new Set(
      (document.tables.LOGIN_MAST?.rows ?? []).map((row) => text(row.LOGIN_NAME)),
    );
    const logins: Array<{ name: string | null }> = await tx.$queryRawUnsafe(
      `SELECT "LOGIN_NAME" AS name FROM "LOGIN_MAST" WHERE tenant_id=$1 AND "CO_CODE"::text=$2`,
      scope.tenantId,
      scope.coCode,
    );
    return {
      archive: {
        company: document.source.companyCode,
        companyName: text(document.tables.CO_MAST?.rows[0]?.CO_NAME),
        generatedAt: document.generatedAt,
        checksum: document.checksum,
        tables: document.totals.companyTables,
        rows: document.totals.rows,
      },
      current: { rows: [...now.values()].reduce((sum, count) => sum + count, 0) },
      changes,
      logins: { removed: logins.filter((row) => !named.has(text(row.name))).length },
      tenantConfig: {
        tables: document.tenantConfig?.totals.tables ?? 0,
        rows: document.tenantConfig?.totals.rows ?? 0,
      },
      reasonMinLength: REPAIR_REASON_MIN_LENGTH,
    };
  });
}

/**
 * The restoring operator must still be able to sign in as an administrator afterwards: the principal is resolved from
 * LOGIN_MAST on every request (rbac/authorization.ts), and the restore replaces the company's logins with the
 * archive's. When their login lives in another company this restore does not touch it.
 */
function assertOperatorKeepsLogin(
  document: CompanyBackupDocument,
  scope: BackupRestoreScope,
): void {
  if (scope.loginCoCode !== scope.coCode) return;
  const mine = (document.tables.LOGIN_MAST?.rows ?? []).find(
    (row) => text(row.LOGIN_NAME) === scope.operator,
  );
  if (!mine || text(mine.LOGIN_ACTIVE) !== 'Y' || !isAdminRole(text(mine.LOGIN_CATG)))
    throw new BackupRestoreError(
      'operator-not-in-backup',
      `This backup has no active administrator login named ${scope.operator}. Restoring it would lock you out of company ${scope.coCode}. Nothing was changed.`,
      409,
    );
}

/** Replaces the company with the archive, archives what it replaced and records the run; one transaction. */
export async function applyBackupRestore(
  prisma: any,
  scope: BackupRestoreScope,
  value: unknown,
  input: BackupRestoreInput,
  deps: BackupRestoreDeps = {},
): Promise<BackupRestoreOutcome> {
  await assertRestoreReady(prisma, deps.readiness);
  const target = { tenantId: scope.tenantId, companyCode: scope.coCode };
  const { document, prepared } = parseRestoreTarget(target, value);
  let reason = '';
  try {
    reason = requireReason(input.reason);
  } catch (error) {
    asRestoreError(error);
  }
  if (input.coCode !== scope.coCode)
    throw new BackupRestoreError(
      'confirmation-mismatch',
      'Type the company code exactly as shown.',
    );
  return withTxBudget(prisma, scope.tenantId, RESTORE_PROFILE, async (tx: any) => {
    // Authority before the lock, as the company reset does: an unauthorised caller must not hold it.
    try {
      await requireReauthentication(
        tx,
        { tenantId: scope.tenantId, coCode: scope.loginCoCode },
        {
          previewHash: '',
          operator: scope.operator,
          loginCoCode: scope.loginCoCode,
          operatorPassword: input.password,
        },
      );
    } catch (error) {
      asRestoreError(error);
    }
    const reauthenticatedAt = new Date();
    assertOperatorKeepsLogin(document, scope);

    // The run row is written last with the final counts (it is immutable once applied); the archive's foreign key to
    // it is deferred to commit.
    const [{ id: runId }] = await tx.$queryRawUnsafe(
      `SELECT nextval(pg_get_serial_sequence('"data_repair_run"','row_id'))::text AS id`,
    );
    const result = await restoreCompanyTx(tx, target, document, prepared, {
      mode: 'replace',
      archiveRunId: runId,
    });
    const diffs = Object.keys(result.inserted)
      .map((table) => ({
        table,
        insert: result.inserted[table] ?? 0,
        update: 0,
        delete: result.deleted[table] ?? 0,
      }))
      .filter((entry) => entry.insert || entry.delete);
    // preview_hash is unique per applied operation; bind it to this run and the archive that was restored.
    const runHash = createHash('sha256')
      .update(JSON.stringify({ archive: document.checksum, run: randomUUID() }))
      .digest('hex');
    await tx.$executeRawUnsafe(
      `INSERT INTO "data_repair_run"
         (row_id,tenant_id,operation_id,co_code,co_year,state,preview_hash,counts,applied_counts,samples,operator,
          reason,reauthenticated_at,applied_at)
       VALUES ($1::bigint,$2,$3,$4,$5,'applied',$6,$7::jsonb,$7::jsonb,$8::jsonb,$9,$10,$11,now())`,
      runId,
      scope.tenantId,
      COMPANY_RESTORE_OPERATION,
      scope.coCode,
      scope.coYear ?? null,
      runHash,
      JSON.stringify(diffs),
      JSON.stringify([
        `archive ${document.checksum} generated ${document.generatedAt}`,
        `archived ${result.archived} replaced rows to company_reset_archive`,
        `kept ${result.keptSecrets} live passwords and keys`,
        `tenant configuration loaded ${JSON.stringify(result.tenantConfig.loaded)}`,
      ]),
      scope.operator.slice(0, 64),
      reason,
      reauthenticatedAt,
    );
    return {
      runId: String(runId),
      company: scope.coCode,
      generatedAt: document.generatedAt,
      checksum: document.checksum,
      restored: result.restored,
      cleared: result.cleared,
      archived: result.archived,
      keptSecrets: result.keptSecrets,
      tenantConfig: result.tenantConfig,
    };
  });
}
