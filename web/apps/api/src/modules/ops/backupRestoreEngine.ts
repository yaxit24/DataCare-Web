import type { Tx } from '@datacare/db';
import { companyWriteLockKey } from '../shared/companyWriteScope.js';
import {
  CompanyBackupValidationError,
  assertCompanyBackupIntegrity,
  checksumBackupRows,
  decodeBackupCell,
  loadBackupSchemaManifest,
  orderedCompanyTables,
  stableStringify,
  type BackupColumnManifest,
  type BackupSchemaManifest,
  type BackupTableManifest,
  type CompanyBackupDocument,
} from './backupManifest.js';
import {
  keepPendingPasswordChanges,
  readLiveSecrets,
  readPendingPasswordChanges,
  reapplyLiveSecrets,
  restoreSecretPlan,
} from './backupRestoreSecrets.js';
import {
  quoteIdentifier,
  readEncodedCompanyRows,
  companyFilter,
  type RestoreCompanyTarget,
} from './backupSql.js';

/**
 * The restore engine: everything `restoreCompanyTx` does inside the transaction its caller opened, and the checks that
 * run before one is opened. The entry points that own a transaction (`restoreCompany`, `backupCompany`) are in
 * `backup.ts`; the live-secret and pending-password handling is in `backupRestoreSecrets.ts`; the SQL helpers are in
 * `backupSql.ts`.
 */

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
