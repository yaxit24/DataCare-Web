import { Prisma, type PrismaClient } from '@datacare/db';
import { withTenant, type Tx } from '@datacare/db';
import { withTxBudget } from '../shared/txBudget.js';
import { companyWriteLockKey } from '../shared/companyWriteScope.js';
import { resolveSettingsBehaviorTx } from '../shared/settingsBehavior.js';
import {
  COMPANY_BACKUP_KIND,
  COMPANY_BACKUP_VERSION,
  CompanyBackupValidationError,
  assertCompanyBackupIntegrity,
  checksumBackupRows,
  decodeBackupCell,
  encodeBackupRow,
  loadBackupSchemaManifest,
  orderedCompanyTables,
  resealCompanyBackupDocument,
  stableStringify,
  type BackupColumnManifest,
  type BackupSchemaManifest,
  type BackupTableManifest,
  type CompanyBackupDocument,
  type EncodedBackupRow,
  type TenantConfigSection,
  resealTenantConfig,
  tenantConfigDescriptor,
} from './backupManifest.js';
import {
  BACKUP_EXCLUDED_SECRETS,
  TENANT_CONFIG_ALLOWLIST,
  TENANT_CONFIG_EXCLUDED_TABLES,
  TENANT_CONFIG_KIND,
  TENANT_CONFIG_VERSION,
  UNREVIEWED_TENANT_TABLE_REASON,
  isExcludedSecretColumn,
} from './backupTenantConfigPolicy.js';

export type { CompanyBackupDocument as CompanyBackup } from './backupManifest.js';
export {
  COMPANY_BACKUP_KIND,
  COMPANY_BACKUP_VERSION,
  CompanyBackupValidationError,
  assertCompanyBackupIntegrity,
  loadBackupSchemaManifest,
  resealCompanyBackupDocument,
} from './backupManifest.js';

const BACKUP_TRANSACTION_TIMEOUT_MS = 120_000;
const RESTORE_TRANSACTION_TIMEOUT_MS = 300_000;

const quoteIdentifier = (identifier: string): string => {
  if (!identifier || identifier.includes('\0'))
    throw new CompanyBackupValidationError('invalid database identifier');
  return `"${identifier.replaceAll('"', '""')}"`;
};

const companyFilter = `"tenant_id"=$1 AND "CO_CODE"::text=$2::text`;

const losslessColumnExpression = (column: BackupColumnManifest, tableName: string): string => {
  const identifier = quoteIdentifier(column.name);
  // D37: an excluded secret never leaves the database; the archive carries null in its place.
  if (isExcludedSecretColumn(tableName, column.name)) return `NULL::text AS ${identifier}`;
  if (column.dataType === 'bytea') return `encode(${identifier},'base64') AS ${identifier}`;
  if (
    column.dataType === 'bigint' ||
    column.dataType === 'numeric' ||
    column.dataType === 'decimal' ||
    column.dataType === 'money' ||
    column.dataType === 'double precision' ||
    column.dataType === 'real' ||
    column.dataType === 'date' ||
    column.dataType === 'time' ||
    column.dataType.startsWith('timestamp') ||
    column.dataType === 'json' ||
    column.dataType === 'jsonb'
  )
    return `${identifier}::text AS ${identifier}`;
  return identifier;
};

const readEncodedCompanyRows = async (
  tx: Tx,
  table: BackupTableManifest,
  target: RestoreCompanyTarget,
): Promise<EncodedBackupRow[]> => {
  const orderBy = table.primaryKey.length
    ? ` ORDER BY ${table.primaryKey.map(quoteIdentifier).join(',')}`
    : '';
  const rows = await tx.$queryRawUnsafe<Array<Record<string, unknown>>>(
    `SELECT ${table.columns.map((column) => losslessColumnExpression(column, table.name)).join(',')}
       FROM ${quoteIdentifier(table.name)}
      WHERE ${companyFilter}${orderBy}`,
    target.tenantId,
    target.companyCode,
  );
  return rows.map((row) => encodeBackupRow(row, table));
};

/**
 * D37 / D-BKP-3 (G64/N80, N237/G249): the NextMain equivalent, i.e. this tenant's rows of the allowlisted
 * tenant-shared configuration tables, column by column. Unlisted tables and columns are never read (allowlist,
 * not denylist): a column added to a configuration table later stays out until it is reviewed and listed.
 * Exported for the unit test only.
 */
export const readTenantConfig = async (
  tx: Tx,
  manifest: BackupSchemaManifest,
  tenantId: string,
): Promise<TenantConfigSection> => {
  const byName = new Map(manifest.tables.map((table) => [table.name, table]));
  const allowlist: TenantConfigSection['allowlist'] = [];
  const tables: TenantConfigSection['tables'] = {};
  for (const entry of TENANT_CONFIG_ALLOWLIST) {
    const table = byName.get(entry.table);
    if (!table || table.scope !== 'tenant-shared')
      throw new CompanyBackupValidationError(
        `${entry.table} allowlisted tenant configuration table is absent or not tenant-shared`,
      );
    const columns = entry.columns.map((name) => {
      const column = table.columns.find((candidate) => candidate.name === name);
      if (!column || isExcludedSecretColumn(entry.table, name))
        throw new CompanyBackupValidationError(
          `${entry.table}.${name} allowlisted column is absent or an excluded secret`,
        );
      return column;
    });
    const scoped: BackupTableManifest = { ...table, columns };
    const orderBy = table.primaryKey.every((name) => entry.columns.includes(name))
      ? table.primaryKey
      : entry.columns;
    const raw = await tx.$queryRawUnsafe<Array<Record<string, unknown>>>(
      `SELECT ${columns.map((column) => losslessColumnExpression(column, table.name)).join(',')}
         FROM ${quoteIdentifier(table.name)}
        WHERE "tenant_id"=$1
        ORDER BY ${orderBy.map(quoteIdentifier).join(',')}`,
      tenantId,
    );
    allowlist.push({ table: entry.table, columns: [...entry.columns] });
    tables[entry.table] = {
      rows: raw.map((row) => encodeBackupRow(row, scoped)),
      rowCount: 0,
      checksum: '',
    };
  }
  const allowlisted = new Set(TENANT_CONFIG_ALLOWLIST.map((entry) => entry.table));
  const excludedTables = manifest.tables
    .filter((table) => table.scope === 'tenant-shared' && !allowlisted.has(table.name))
    .map((table) => ({
      table: table.name,
      reason:
        TENANT_CONFIG_EXCLUDED_TABLES.find((entry) => entry.table === table.name)?.reason ??
        UNREVIEWED_TENANT_TABLE_REASON,
    }));
  return resealTenantConfig({
    kind: TENANT_CONFIG_KIND,
    version: TENANT_CONFIG_VERSION,
    allowlist,
    excludedTables,
    excludedSecrets: BACKUP_EXCLUDED_SECRETS.map((entry) => ({ ...entry })),
    totals: { tables: 0, rows: 0 },
    tables,
  });
};

export const assertRestoreDocument = (value: unknown): CompanyBackupDocument => {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new CompanyBackupValidationError('company backup document must be an object');
  const document = value as CompanyBackupDocument;
  try {
    assertCompanyBackupIntegrity(document);
  } catch (error) {
    if (error instanceof CompanyBackupValidationError) throw error;
    throw new CompanyBackupValidationError(
      `malformed company backup: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  return document;
};

export async function backupCompany(
  prisma: PrismaClient,
  tenantId: string,
  coCode: string,
): Promise<CompanyBackupDocument> {
  if (!tenantId || !coCode)
    throw new CompanyBackupValidationError('tenant and company are required for backup');
  return withTenant(
    prisma,
    tenantId,
    async (tx) => {
      await tx.$executeRawUnsafe(`SET LOCAL TIME ZONE 'UTC'`);
      const settings = await resolveSettingsBehaviorTx(tx, { tenantId, coCode });
      const schema = await loadBackupSchemaManifest(tx);
      const tenantConfig = await readTenantConfig(tx, schema, tenantId);
      const manifest: BackupSchemaManifest = {
        ...schema,
        tenantConfig: tenantConfigDescriptor(tenantConfig),
      };
      const tables: CompanyBackupDocument['tables'] = {};
      for (const table of orderedCompanyTables(manifest)) {
        const rows = await readEncodedCompanyRows(tx, table, {
          tenantId,
          companyCode: coCode,
        });
        tables[table.name] = {
          rows,
          rowCount: rows.length,
          checksum: '',
        };
      }
      const draft: CompanyBackupDocument = {
        kind: COMPANY_BACKUP_KIND,
        version: COMPANY_BACKUP_VERSION,
        generatedAt: new Date().toISOString(),
        tenant: tenantId,
        company: coCode,
        databaseTarget: settings.exportDatabaseTarget,
        source: { tenantId, companyCode: coCode },
        manifest,
        totals: {
          schemaTables: manifest.tables.length,
          companyTables: Object.keys(tables).length,
          excludedTables: manifest.tables.filter((table) => !table.included).length,
          rows: 0,
        },
        tables,
        tenantConfig,
        checksum: '',
      };
      const document = resealCompanyBackupDocument(draft);
      assertCompanyBackupIntegrity(document);
      return document;
    },
    {
      isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
      timeout: BACKUP_TRANSACTION_TIMEOUT_MS,
    },
  );
}

export interface RestoreCompanyTarget {
  tenantId: string;
  companyCode: string;
}

/**
 * Record that a backup artefact was handed to an operator.
 *
 * Deliberately NOT part of `backupCompany`. That function is also the comparison oracle used by restore
 * verification and by the WP-02A tests, so it must stay side-effect free — a snapshot that writes cannot be
 * used to prove that nothing else changed.
 *
 * What this row buys is the ability to require a REAL backup reference before a destructive data repair
 * (`dataRepair.applyRepair`). Failing to record is fail-safe rather than fail-open: an unrecorded backup
 * simply cannot be named as cover for a repair.
 */
export async function recordCompanyBackup(
  prisma: PrismaClient,
  document: CompanyBackupDocument,
  operator?: string,
): Promise<void> {
  await withTxBudget(prisma, document.tenant, 'voucher', async (tx) => {
    await tx.$executeRawUnsafe(
      `INSERT INTO "company_backup_run"
         (tenant_id,co_code,checksum,document_version,generated_at,table_count,row_count,operator)
       VALUES ($1,$2,$3,$4,$5::timestamptz,$6,$7,$8)
       ON CONFLICT (tenant_id,co_code,checksum) DO NOTHING`,
      document.tenant,
      document.company,
      document.checksum,
      document.version,
      document.generatedAt,
      document.totals.companyTables,
      document.totals.rows,
      operator?.slice(0, 64) ?? null,
    );
  });
}
export interface RestoreCompanyResult {
  mode: 'replace';
  tenant: string;
  company: string;
  schemaFingerprint: string;
  restored: number;
  cleared: number;
  deleted: Record<string, number>;
  inserted: Record<string, number>;
  tableChecksums: Record<string, string>;
  /** Rows copied to `company_reset_archive` before they were replaced (0 unless `archiveRunId` was given). */
  archived: number;
  /** Restored rows that got their live password hash or integration key back (see `restoreSecretPlan`). */
  keptSecrets: number;
  /** B12: the tenant configuration of the archive, loaded only into tables that are empty. */
  tenantConfig: TenantConfigLoad;
}

export interface TenantConfigLoad {
  loaded: Record<string, number>;
  kept: string[];
}

export interface RestoreCompanyOptions {
  mode: 'replace';
  /**
   * The `data_repair_run` row id the guarded restore will write at the end of the same transaction: every row the
   * restore replaces is copied to `company_reset_archive` under it, in the statement that deletes it (the company
   * reset's archive, D4). Without it nothing is archived (the drill and the engine tests).
   */
  archiveRunId?: string;
}

export interface PreparedTable {
  table: BackupTableManifest;
  columns: BackupColumnManifest[];
  rows: unknown[][];
}

/** The schema-level reasons a company table cannot be restored by this version; the same refusals for the file check. */
export const assertRestorableTables = (document: CompanyBackupDocument): void => {
  for (const table of orderedCompanyTables(document.manifest)) {
    if (
      table.columns.some(
        (column) =>
          column.sequence !== null &&
          (column.sequence.cycle ||
            !/^\d+$/.test(column.sequence.increment) ||
            BigInt(column.sequence.increment) <= 0n),
      )
    )
      throw new CompanyBackupValidationError(
        `${table.name} contains an unsupported cycling or non-positive owned sequence`,
      );
    if (table.triggers.length)
      throw new CompanyBackupValidationError(
        `${table.name} contains restore-side-effect triggers, which are not supported`,
      );
    if (table.columns.some((column) => column.generated))
      throw new CompanyBackupValidationError(
        `${table.name} contains generated columns, which this restore version cannot preserve`,
      );
  }
};

const prepareRestoreRows = (
  document: CompanyBackupDocument,
  target: RestoreCompanyTarget,
): PreparedTable[] => {
  assertRestorableTables(document);
  return orderedCompanyTables(document.manifest).map((table) => {
    const columns = table.columns;
    const rows = document.tables[table.name]!.rows.map((row) =>
      columns.map((column) => {
        if (column.name === 'tenant_id') return target.tenantId;
        if (column.name === 'CO_CODE') return target.companyCode;
        return decodeBackupCell(row[column.name] ?? null, column);
      }),
    );
    return { table, columns, rows };
  });
};

const parameterCast = (column: BackupColumnManifest): string =>
  column.dataType === 'character varying' ||
  column.dataType === 'character' ||
  column.dataType === 'text'
    ? 'text'
    : column.formattedType;

const insertRows = async (
  tx: Tx,
  prepared: PreparedTable,
  destinationName = prepared.table.name,
  destinationSchema?: string,
): Promise<number> => {
  if (!prepared.rows.length) return 0;
  const qTable = destinationSchema
    ? `${quoteIdentifier(destinationSchema)}.${quoteIdentifier(destinationName)}`
    : quoteIdentifier(destinationName);
  const qColumns = prepared.columns.map((column) => quoteIdentifier(column.name)).join(',');
  const overrideIdentity = prepared.columns.some((column) => column.identity)
    ? ' OVERRIDING SYSTEM VALUE'
    : '';
  const rowsPerBatch = Math.max(
    1,
    Math.min(250, Math.floor(30_000 / Math.max(prepared.columns.length, 1))),
  );
  let inserted = 0;
  for (let start = 0; start < prepared.rows.length; start += rowsPerBatch) {
    const batch = prepared.rows.slice(start, start + rowsPerBatch);
    const values: unknown[] = [];
    const tuples = batch.map((row) => {
      const placeholders = row.map((value, columnIndex) => {
        values.push(value);
        const column = prepared.columns[columnIndex]!;
        return `$${values.length}::${parameterCast(column)}`;
      });
      return `(${placeholders.join(',')})`;
    });
    const count = await tx.$executeRawUnsafe(
      `INSERT INTO ${qTable} (${qColumns})${overrideIdentity} VALUES ${tuples.join(',')}`,
      ...values,
    );
    inserted += count;
  }
  return inserted;
};

const advanceOwnedSequences = async (tx: Tx, table: BackupTableManifest): Promise<void> => {
  for (const column of table.columns.filter((entry) => entry.sequence !== null)) {
    await tx.$executeRawUnsafe(
      `SELECT public.datacare_advance_owned_sequence($1::regclass,$2::name)`,
      `public.${quoteIdentifier(table.name)}`,
      column.name,
    );
  }
};

/**
 * An archive never carries a secret (D37), so the restored rows hold null where the live rows have a password hash or
 * an integration key. Taken as they are, a restore would leave every login of the company without a password, the
 * operator who ran it included, and break the mail, GSP and rate integrations. Before the delete, the live secrets are
 * read; after the insert, each goes back into the restored row with the same key. A row that exists only in the
 * archive stays null (an administrator sets it, D37); a row that exists only live is removed with the rest.
 *
 * LOGIN_MAST's primary key is a surrogate row id, so a login is found again by its company and name, as the
 * credential lookup finds it (auth/sessionContextLogin.ts). Every other table keeps its primary key.
 */
const SECRET_ROW_KEYS: Readonly<Record<string, readonly string[]>> = {
  LOGIN_MAST: ['CO_CODE', 'LOGIN_NAME'],
};

export interface RestoreSecretPlan {
  table: string;
  key: string[];
  secrets: string[];
}

/** For each company table with an excluded secret, the columns that find its row again and the secret columns. */
export function restoreSecretPlan(tables: readonly BackupTableManifest[]): RestoreSecretPlan[] {
  const plan: RestoreSecretPlan[] = [];
  for (const table of tables.filter((entry) => entry.included)) {
    const secrets = BACKUP_EXCLUDED_SECRETS.filter((entry) => entry.table === table.name).map(
      (entry) => entry.column,
    );
    if (!secrets.length) continue;
    const key = [
      ...(SECRET_ROW_KEYS[table.name] ?? table.primaryKey.filter((name) => name !== 'tenant_id')),
    ];
    const names = new Set(table.columns.map((column) => column.name));
    if (!key.length || key.some((name) => !names.has(name)) || secrets.some((n) => !names.has(n)))
      throw new CompanyBackupValidationError(
        `${table.name} has an excluded secret that a restore cannot match back to its row`,
      );
    plan.push({ table: table.name, key, secrets });
  }
  return plan;
}

interface LiveSecret {
  plan: RestoreSecretPlan;
  keyValues: Array<string | null>;
  secrets: Record<string, string>;
}

const readLiveSecrets = async (
  tx: Tx,
  plans: readonly RestoreSecretPlan[],
  target: RestoreCompanyTarget,
): Promise<LiveSecret[]> => {
  const saved: LiveSecret[] = [];
  for (const plan of plans) {
    const rows = await tx.$queryRawUnsafe<Array<Record<string, unknown>>>(
      `SELECT ${[...plan.key, ...plan.secrets].map(quoteIdentifier).join(',')}
         FROM ${quoteIdentifier(plan.table)}
        WHERE ${companyFilter} AND (${plan.secrets.map((c) => `${quoteIdentifier(c)} IS NOT NULL`).join(' OR ')})`,
      target.tenantId,
      target.companyCode,
    );
    for (const row of rows)
      saved.push({
        plan,
        keyValues: plan.key.map((name) => (row[name] == null ? null : String(row[name]))),
        secrets: Object.fromEntries(
          plan.secrets.filter((name) => row[name] != null).map((name) => [name, String(row[name])]),
        ),
      });
  }
  return saved;
};

/** Puts each saved secret into the restored row with the same key; returns how many rows took one back. */
const reapplyLiveSecrets = async (
  tx: Tx,
  saved: readonly LiveSecret[],
  target: RestoreCompanyTarget,
): Promise<number> => {
  let rows = 0;
  for (const entry of saved) {
    const columns = Object.keys(entry.secrets);
    const sets = columns.map(
      (name, index) =>
        `${quoteIdentifier(name)}=COALESCE(${quoteIdentifier(name)},$${index + 3}::text)`,
    );
    const keys = entry.plan.key.map(
      (name, index) =>
        `${quoteIdentifier(name)}::text IS NOT DISTINCT FROM $${columns.length + 3 + index}::text`,
    );
    rows += Number(
      await tx.$executeRawUnsafe(
        `UPDATE ${quoteIdentifier(entry.plan.table)} SET ${sets.join(',')}
          WHERE ${companyFilter} AND ${keys.join(' AND ')}`,
        target.tenantId,
        target.companyCode,
        ...columns.map((name) => entry.secrets[name]),
        ...entry.keyValues,
      ),
    );
  }
  return rows;
};

/**
 * A login whose live password is a temporary one carries PASSWORD_RESET_REQUIRED='Y': an administrator's reset, or a
 * desktop password migrated at its first sign-in (auth/passwordAccount.ts). The restored row carries the archive's
 * flag, which may predate that, so the kept hash would stay valid with no forced change. A pending change is therefore
 * kept: read before the delete, set again after the rows are verified (the archive's own flag is what the checksum
 * proves, so the verification runs first).
 */
const readPendingPasswordChanges = async (
  tx: Tx,
  target: RestoreCompanyTarget,
): Promise<string[]> =>
  (
    await tx.$queryRawUnsafe<Array<{ name: string }>>(
      `SELECT "LOGIN_NAME" AS name FROM "LOGIN_MAST"
        WHERE ${companyFilter} AND "PASSWORD_RESET_REQUIRED"='Y' AND "LOGIN_NAME" IS NOT NULL`,
      target.tenantId,
      target.companyCode,
    )
  ).map((row) => row.name);

const keepPendingPasswordChanges = async (
  tx: Tx,
  names: readonly string[],
  target: RestoreCompanyTarget,
): Promise<void> => {
  if (!names.length) return;
  await tx.$executeRawUnsafe(
    `UPDATE "LOGIN_MAST" SET "PASSWORD_RESET_REQUIRED"='Y'
      WHERE ${companyFilter} AND "LOGIN_NAME" = ANY($3::text[])`,
    target.tenantId,
    target.companyCode,
    [...names],
  );
};

/**
 * Deletes the company's rows of one table. With `archiveRunId` the same statement copies each deleted row to
 * `company_reset_archive` (the company reset's protected archive, D4), so the rows archived are exactly the rows deleted.
 */
const deleteCompanyRows = async (
  tx: Tx,
  table: BackupTableManifest,
  target: RestoreCompanyTarget,
  archiveRunId?: string,
): Promise<{ deleted: number; archived: number }> => {
  const qTable = quoteIdentifier(table.name);
  if (!archiveRunId)
    return {
      deleted: await tx.$executeRawUnsafe(
        `DELETE FROM ${qTable} WHERE ${companyFilter}`,
        target.tenantId,
        target.companyCode,
      ),
      archived: 0,
    };
  const [row] = await tx.$queryRawUnsafe<Array<{ n: number }>>(
    `WITH gone AS (DELETE FROM ${qTable} WHERE ${companyFilter} RETURNING *),
          kept AS (INSERT INTO "company_reset_archive"(tenant_id,run_id,co_code,table_name,row_data)
                   SELECT $1,$3::bigint,$2,$4,to_jsonb(gone) FROM gone RETURNING 1)
     SELECT count(*)::int AS n FROM kept`,
    target.tenantId,
    target.companyCode,
    archiveRunId,
    table.name,
  );
  const archived = Number(row?.n ?? 0);
  return { deleted: archived, archived };
};

/**
 * X31 (tenantConfig import). The archive's `tenantConfig` section is this tenant's configuration tables (menus,
 * tiles, states, countries, ...), which every company of the tenant shares. A restore of one company must not
 * rewrite what the others use, and the section has no key that tells two versions of a row apart, so a table is loaded
 * only when the tenant has no row in it (a new tenant, or one whose configuration was lost); a table that has rows is
 * left exactly as it is. Row ids are not copied: they come from another database's sequence. The excluded secret
 * (BOOK_IDTL.SVR_PWD) is not in the section and stays null.
 */
const loadTenantConfigIntoEmptyTables = async (
  tx: Tx,
  document: CompanyBackupDocument,
  target: RestoreCompanyTarget,
): Promise<TenantConfigLoad> => {
  const result: TenantConfigLoad = { loaded: {}, kept: [] };
  const section = document.tenantConfig;
  if (!section) return result;
  for (const entry of section.allowlist) {
    const data = section.tables[entry.table];
    const table = document.manifest.tables.find((candidate) => candidate.name === entry.table);
    if (!data?.rows.length || !table) continue;
    const present = await tx.$queryRawUnsafe<unknown[]>(
      `SELECT 1 FROM ${quoteIdentifier(entry.table)} WHERE "tenant_id"=$1 LIMIT 1`,
      target.tenantId,
    );
    if (present.length) {
      result.kept.push(entry.table);
      continue;
    }
    const columns = table.columns.filter(
      (column) => entry.columns.includes(column.name) && column.name !== 'row_id',
    );
    const rows = data.rows.map((row) =>
      columns.map((column) =>
        column.name === 'tenant_id'
          ? target.tenantId
          : decodeBackupCell(row[column.name] ?? null, column),
      ),
    );
    const inserted = await insertRows(tx, { table, columns, rows });
    if (inserted !== rows.length)
      throw new CompanyBackupValidationError(
        `tenantConfig ${entry.table} inserted ${inserted} rows; expected ${rows.length}`,
      );
    result.loaded[entry.table] = inserted;
  }
  return result;
};

/** Checks the archive and that it belongs to the signed-in tenant and company; no transaction, no write. */
export function parseRestoreDocument(
  target: RestoreCompanyTarget,
  value: unknown,
): CompanyBackupDocument {
  if (!target.tenantId || !target.companyCode)
    throw new CompanyBackupValidationError('authenticated tenant and company are required');
  const document = assertRestoreDocument(value);
  if (document.source.tenantId !== target.tenantId)
    throw new CompanyBackupValidationError('backup tenant does not match the authenticated tenant');
  if (document.source.companyCode !== target.companyCode)
    throw new CompanyBackupValidationError(
      'backup company does not match the authenticated company',
    );
  return document;
}

/** `parseRestoreDocument`, then the archive's rows decoded for the insert: the refusals before any transaction opens. */
export function parseRestoreTarget(
  target: RestoreCompanyTarget,
  value: unknown,
): { document: CompanyBackupDocument; prepared: PreparedTable[] } {
  const document = parseRestoreDocument(target, value);
  return { document, prepared: prepareRestoreRows(document, target) };
}

export async function restoreCompany(
  prisma: PrismaClient,
  target: RestoreCompanyTarget,
  value: unknown,
  options: RestoreCompanyOptions = { mode: 'replace' },
): Promise<RestoreCompanyResult> {
  if (options.mode !== 'replace')
    throw new CompanyBackupValidationError('only replace-mode company restore is supported');
  const { document, prepared } = parseRestoreTarget(target, value);
  return withTenant(
    prisma,
    target.tenantId,
    (tx) => restoreCompanyTx(tx, target, document, prepared, options),
    {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      timeout: RESTORE_TRANSACTION_TIMEOUT_MS,
    },
  );
}

/**
 * The restore inside a transaction its caller opened (`restoreCompany`, or the guarded restore of
 * `backupRestoreOps.ts`, which writes its ledger row in the same transaction).
 */
export async function restoreCompanyTx(
  tx: Tx,
  target: RestoreCompanyTarget,
  document: CompanyBackupDocument,
  prepared: PreparedTable[],
  options: RestoreCompanyOptions = { mode: 'replace' },
): Promise<RestoreCompanyResult> {
  await tx.$executeRawUnsafe(`SET LOCAL TIME ZONE 'UTC'`);
  // Same exclusive company key as reset, before restore's advisory and table locks.
  // An in-flight writer/reset gets 10 seconds to finish, then the API returns a retryable 503.
  await tx.$executeRawUnsafe(`SELECT set_config('lock_timeout', '10s', true)`);
  await tx.$executeRawUnsafe(
    'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
    companyWriteLockKey(target.tenantId, target.companyCode),
  );
  await tx.$executeRawUnsafe(`SELECT set_config('lock_timeout', '0', true)`);
  await lockRestoreTables(tx, target, prepared);
  const liveManifest = await loadBackupSchemaManifest(tx);
  if (
    liveManifest.fingerprint !== document.manifest.fingerprint ||
    stableStringify(liveManifest.tables) !== stableStringify(document.manifest.tables)
  )
    throw new CompanyBackupValidationError(
      'live database schema does not exactly match the backup manifest',
    );
  await preflightRestoreRows(tx, prepared, document.manifest);

  const liveSecrets = await readLiveSecrets(
    tx,
    restoreSecretPlan(document.manifest.tables),
    target,
  );
  const pendingChanges = await readPendingPasswordChanges(tx, target);
  const deleted: Record<string, number> = {};
  const inserted: Record<string, number> = {};
  let archived = 0;
  for (const item of [...prepared].reverse()) {
    const gone = await deleteCompanyRows(tx, item.table, target, options.archiveRunId);
    deleted[item.table.name] = gone.deleted;
    archived += gone.archived;
  }
  for (const item of prepared) inserted[item.table.name] = await insertRows(tx, item);
  const keptSecrets = await reapplyLiveSecrets(tx, liveSecrets, target);

  const tableChecksums: Record<string, string> = {};
  for (const item of prepared) {
    const expected = document.tables[item.table.name]!;
    if (inserted[item.table.name] !== expected.rowCount)
      throw new CompanyBackupValidationError(
        `${item.table.name} inserted ${inserted[item.table.name]} rows; expected ${expected.rowCount}`,
      );
    const restoredRows = await readEncodedCompanyRows(tx, item.table, target);
    const restoredChecksum = checksumBackupRows(restoredRows);
    if (restoredRows.length !== expected.rowCount || restoredChecksum !== expected.checksum)
      throw new CompanyBackupValidationError(
        `${item.table.name} restored rows do not match the backup checksum`,
      );
    tableChecksums[item.table.name] = restoredChecksum;
  }
  await keepPendingPasswordChanges(tx, pendingChanges, target);
  for (const item of prepared) await advanceOwnedSequences(tx, item.table);
  const tenantConfig = await loadTenantConfigIntoEmptyTables(tx, document, target);
  return {
    mode: 'replace' as const,
    tenant: target.tenantId,
    company: target.companyCode,
    schemaFingerprint: document.manifest.fingerprint,
    restored: Object.values(inserted).reduce((sum, count) => sum + count, 0),
    cleared: Object.values(deleted).reduce((sum, count) => sum + count, 0),
    deleted,
    inserted,
    tableChecksums,
    archived,
    keptSecrets,
    tenantConfig,
  };
}

const lockRestoreTables = async (
  tx: Tx,
  target: RestoreCompanyTarget,
  prepared: readonly PreparedTable[],
): Promise<void> => {
  await tx.$executeRawUnsafe(
    `SELECT pg_advisory_xact_lock(hashtextextended($1,0))`,
    `${target.tenantId.length}:${target.tenantId}${target.companyCode}`,
  );
  const names = new Set(prepared.map((item) => item.table.name));
  for (const item of prepared)
    for (const constraint of item.table.constraints)
      if (constraint.type === 'f' && constraint.referencedSchema === 'public')
        if (constraint.referencedTable) names.add(constraint.referencedTable);
  const tables = [...names]
    .sort()
    .map((name) => `public.${quoteIdentifier(name)}`)
    .join(',');
  if (tables) await tx.$executeRawUnsafe(`LOCK TABLE ${tables} IN SHARE ROW EXCLUSIVE MODE`);
};

const preflightRestoreRows = async (
  tx: Tx,
  prepared: readonly PreparedTable[],
  manifest: BackupSchemaManifest,
): Promise<void> => {
  if (prepared.some((item) => item.table.columns.some((column) => column.sequence !== null))) {
    const [guard] = await tx.$queryRawUnsafe<Array<{ installed: boolean; executable: boolean }>>(
      `WITH function_oid AS (
         SELECT to_regprocedure('public.datacare_advance_owned_sequence(regclass,name)') AS oid
       )
       SELECT oid IS NOT NULL AS installed,
              CASE WHEN oid IS NULL THEN false
                   ELSE has_function_privilege(current_user,oid,'EXECUTE') END AS executable
         FROM function_oid`,
    );
    if (!guard?.installed || !guard.executable)
      throw new CompanyBackupValidationError(
        'guarded company restore sequence function is unavailable',
      );
  }

  for (const item of prepared) {
    await tx.$executeRawUnsafe(
      `CREATE TEMP TABLE ${quoteIdentifier(item.table.name)}
         (LIKE public.${quoteIdentifier(item.table.name)} INCLUDING ALL)
         ON COMMIT DROP`,
    );
  }

  const companyNames = new Set(prepared.map((item) => item.table.name));
  const externalNames = new Set<string>();
  for (const item of prepared) {
    for (const constraint of item.table.constraints.filter((entry) => entry.type === 'f')) {
      if (constraint.referencedSchema !== 'public' || !constraint.referencedTable)
        throw new CompanyBackupValidationError(
          `${item.table.name} has an unsupported cross-schema foreign key`,
        );
      if (!companyNames.has(constraint.referencedTable))
        externalNames.add(constraint.referencedTable);
    }
  }

  for (const name of [...externalNames].sort()) {
    const table = manifest.tables.find((entry) => entry.name === name);
    if (!table)
      throw new CompanyBackupValidationError(
        `${name} foreign-key parent is absent from the manifest`,
      );
    if (table.columns.some((column) => column.generated))
      throw new CompanyBackupValidationError(`${name} generated FK parent cannot be preflighted`);
    await tx.$executeRawUnsafe(
      `CREATE TEMP TABLE ${quoteIdentifier(name)}
         (LIKE public.${quoteIdentifier(name)} INCLUDING ALL)
         ON COMMIT DROP`,
    );
    const columns = table.columns.map((column) => quoteIdentifier(column.name)).join(',');
    const overrideIdentity = table.columns.some((column) => column.identity)
      ? ' OVERRIDING SYSTEM VALUE'
      : '';
    await tx.$executeRawUnsafe(
      `INSERT INTO pg_temp.${quoteIdentifier(name)} (${columns})${overrideIdentity}
       SELECT ${columns} FROM public.${quoteIdentifier(name)}`,
    );
  }

  const temporaryNames = new Set([...companyNames, ...externalNames]);
  for (const item of prepared) {
    for (const constraint of item.table.constraints.filter((entry) => entry.type === 'f')) {
      const referenced = constraint.referencedTable!;
      if (!temporaryNames.has(referenced))
        throw new CompanyBackupValidationError(
          `${item.table.name} foreign-key parent cannot be preflighted safely`,
        );
      const escaped = referenced.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const reference = new RegExp(
        `(REFERENCES\\s+)(?:ONLY\\s+)?(?:(?:"public"|public)\\s*\\.\\s*)?(?:"${escaped}"|${escaped})(?=\\s*\\()`,
        'i',
      );
      const definition = constraint.definition.replace(
        reference,
        `$1pg_temp.${quoteIdentifier(referenced)}`,
      );
      if (definition === constraint.definition)
        throw new CompanyBackupValidationError(
          `${item.table.name} foreign-key definition cannot be preflighted safely`,
        );
      await tx.$executeRawUnsafe(
        `ALTER TABLE pg_temp.${quoteIdentifier(item.table.name)}
           ADD CONSTRAINT ${quoteIdentifier(constraint.name)} ${definition}`,
      );
    }
  }

  for (const item of prepared) {
    const inserted = await insertRows(tx, item, item.table.name, 'pg_temp');
    if (inserted !== item.rows.length)
      throw new CompanyBackupValidationError(
        `${item.table.name} preflight inserted ${inserted} rows; expected ${item.rows.length}`,
      );
  }
  for (const item of [...prepared].reverse())
    await tx.$executeRawUnsafe(`DROP TABLE pg_temp.${quoteIdentifier(item.table.name)}`);
  for (const name of [...externalNames].sort())
    await tx.$executeRawUnsafe(`DROP TABLE pg_temp.${quoteIdentifier(name)}`);
};
