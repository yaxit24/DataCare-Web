import type { Tx } from '@datacare/db';
import { companyWriteLockKey } from '../shared/companyWriteScope.js';
import {
  CompanyBackupValidationError,
  checksumBackupRows,
  decodeBackupCell,
  orderedCompanyTables,
  type BackupColumnManifest,
  type BackupSchemaManifest,
  type BackupTableManifest,
  type BackupEnvelope,
  type EncodedCell,
} from './backupManifest.js';
import { TableChecksum, type ArchiveTableSeal } from './backupArchiveFormat.js';
import { assertLiveSchema, schemaMismatchError } from './backupSchemaStamp.js';
import type { SchemaBridge } from './backupSchemaBridge.js';
import { ArchiveFacts, type ArchiveSummary, type RestoreSource } from './backupSource.js';
import {
  keepPendingPasswordChanges,
  readLiveSecrets,
  readPendingPasswordChanges,
  reapplyLiveSecrets,
  restoreSecretPlan,
} from './backupRestoreSecrets.js';
import {
  BATCH_BYTES,
  quoteIdentifier,
  readCompanyRowBatches,
  readEncodedCompanyRows,
  companyFilter,
  type ReadBackCasts,
  type RestoreCompanyTarget,
} from './backupSql.js';

/**
 * The restore engine: everything `restoreCompanyTx` does inside the transaction its caller opened. The checks that need no
 * database, and the reading of the file, are in `backupSource.ts` and `backupArchiveFormat.ts`. The entry points that own a transaction (`restoreCompany`, `backupCompany`) are in
 * `backup.ts`; the live-secret and pending-password handling is in `backupRestoreSecrets.ts`; the SQL helpers are in
 * `backupSql.ts`.
 */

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
  /** Users whose name another shop of the service had: what they type at the sign-in from now on (APP_MODE=saas). */
  newSignInNames: Array<{ loginName: string; signInName: string }>;
  /** B12: the tenant configuration of the archive, loaded only into tables that are empty. */
  tenantConfig: TenantConfigLoad;
  /** S7: how a file of an earlier schema was bridged (`backupSchemaBridge.ts`); null for a file of the live schema. */
  bridge: RestoreBridgeResult | null;
}

export interface RestoreBridgeResult {
  from: string;
  to: string;
  migrations: string[];
  /** Live company tables the file does not have, left empty for the company. */
  emptied: string[];
  /** Columns taken over into a wider type, as `table.column`. */
  widened: string[];
  /** The data-only top-ups that ran after the rows were proved. */
  topUps: string[];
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
  /** Asked once the whole archive has been read and proved, before the first live row is touched; it refuses by throwing. */
  accept?: (archive: ArchiveSummary) => Promise<void>;
  /** The bridge list to use (the tests give their own); `SCHEMA_BRIDGE` otherwise. */
  bridge?: SchemaBridge;
}

const parameterCast = (column: BackupColumnManifest): string =>
  column.dataType === 'character varying' ||
  column.dataType === 'character' ||
  column.dataType === 'text'
    ? 'text'
    : column.formattedType;

/** A checked cell as a statement parameter. A picture stays the base64 text it is in the file; PostgreSQL decodes it. */
const cellValue = (cell: EncodedCell, column: BackupColumnManifest): unknown =>
  column.dataType === 'bytea' && cell !== null
    ? (cell as { value: string }).value
    : decodeBackupCell(cell, column);

const insertRows = async (
  tx: Tx,
  qTable: string,
  columns: readonly BackupColumnManifest[],
  rows: readonly unknown[][],
): Promise<number> => {
  if (!rows.length) return 0;
  const overrideIdentity = columns.some((column) => column.identity)
    ? ' OVERRIDING SYSTEM VALUE'
    : '';
  const values: unknown[] = [];
  const tuples = rows.map((row) => {
    const placeholders = row.map((value, index) => {
      values.push(value);
      const column = columns[index]!;
      return column.dataType === 'bytea'
        ? `decode($${values.length}::text,'base64')`
        : `$${values.length}::${parameterCast(column)}`;
    });
    return `(${placeholders.join(',')})`;
  });
  return tx.$executeRawUnsafe(
    `INSERT INTO ${qTable} (${columnList(columns)})${overrideIdentity} VALUES ${tuples.join(',')}`,
    ...values,
  );
};

const columnList = (columns: readonly BackupColumnManifest[]): string =>
  columns.map((column) => quoteIdentifier(column.name)).join(',');

const rowsPerInsert = (columns: number): number =>
  Math.max(1, Math.min(250, Math.floor(30_000 / Math.max(columns, 1))));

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
  document: BackupEnvelope,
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
        column.name === 'tenant_id' ? target.tenantId : cellValue(row[column.name] ?? null, column),
      ),
    );
    let inserted = 0;
    const step = rowsPerInsert(columns.length);
    for (let start = 0; start < rows.length; start += step)
      inserted += await insertRows(
        tx,
        quoteIdentifier(table.name),
        columns,
        rows.slice(start, start + step),
      );
    if (inserted !== rows.length)
      throw new CompanyBackupValidationError(
        `tenantConfig ${entry.table} inserted ${inserted} rows; expected ${rows.length}`,
      );
    result.loaded[entry.table] = inserted;
  }
  return result;
};

const signInNames = async (tx: Tx): Promise<Map<string, string>> =>
  new Map(
    (
      await tx.$queryRawUnsafe<Array<{ login_name: string; login: string }>>(
        `SELECT login_name,login FROM platform.this_shop_logins()`,
      )
    ).map((row) => [row.login_name, row.login]),
  );

/**
 * The restore inside a transaction its caller opened (`restoreCompany`, or the guarded restore of
 * `backupRestoreOps.ts`, which writes its ledger row in the same transaction).
 *
 * The archive is read once, a batch of rows at a time, into temporary tables with every constraint of the real ones
 * (`stageArchive`). Only when its last line has proved the whole file, and the caller's own `accept` has agreed to it, is
 * the first live row touched; the rows then go from the temporary tables to the real ones inside the database.
 */
export async function restoreCompanyTx(
  tx: Tx,
  target: RestoreCompanyTarget,
  source: RestoreSource,
  options: RestoreCompanyOptions = { mode: 'replace' },
): Promise<RestoreCompanyResult> {
  const { manifest } = source.envelope;
  const tables = orderedCompanyTables(manifest);
  await tx.$executeRawUnsafe(`SET LOCAL TIME ZONE 'UTC'`);
  // Same exclusive company key as reset, before restore's advisory and table locks.
  // An in-flight writer/reset gets 10 seconds to finish, then the API returns a retryable 503.
  await tx.$executeRawUnsafe(`SELECT set_config('lock_timeout', '10s', true)`);
  await tx.$executeRawUnsafe(
    'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
    companyWriteLockKey(target.tenantId, target.companyCode),
  );
  await tx.$executeRawUnsafe(`SELECT set_config('lock_timeout', '0', true)`);
  // The archive's table and column names go into statements, so they must be the live ones (or bridged to them, S7)
  // before the first is built.
  const schema = await assertLiveSchema(tx, source.envelope, options.bridge);
  const plan = schema.bridge;
  const emptied = orderedCompanyTables(schema.manifest).filter((table) =>
    plan?.addedTables.includes(table.name),
  );
  const { summary, staged } = await stageArchive(tx, target, source, tables, schema.manifest);
  await options.accept?.(summary);
  // The table locks stop every company's writers: they are taken once the file is in, not while it is read.
  await lockRestoreTables(tx, target, [...tables, ...emptied]);
  if (
    (await assertLiveSchema(tx, source.envelope, options.bridge)).fingerprint !== schema.fingerprint
  )
    throw schemaMismatchError(source.envelope, plan?.to ?? '');

  // The users go out and come back: their sign-in names (schema platform) are brought in line once, at the end. A name that
  // another shop of the service has taken in the meantime gets a free one; the restore does not stop for it.
  await tx.$executeRawUnsafe(`SET CONSTRAINTS "login_mast_platform_login" DEFERRED`);
  await tx.$executeRawUnsafe(`SELECT set_config('app.login_clash', 'rename', true)`);

  const namesBefore = await signInNames(tx);
  const liveSecrets = await readLiveSecrets(tx, restoreSecretPlan(manifest.tables), target);
  const pendingChanges = await readPendingPasswordChanges(tx, target);
  const deleted: Record<string, number> = {};
  const inserted: Record<string, number> = {};
  let archived = 0;
  // Children first, in the live schema's order: a table the file does not have (S7) is emptied with the rest.
  const restoredNames = new Set(tables.map((table) => table.name));
  const cleared = orderedCompanyTables(schema.manifest).filter(
    (table) => restoredNames.has(table.name) || plan?.addedTables.includes(table.name),
  );
  for (const table of [...cleared].reverse()) {
    const gone = await deleteCompanyRows(tx, table, target, options.archiveRunId);
    deleted[table.name] = gone.deleted;
    archived += gone.archived;
  }
  // Parents first, in the live schema's order too (S7b): a foreign key made since the file can need another order than
  // the file's. The columns are still the file's: a column it does not have takes its default.
  const byName = new Map(tables.map((table) => [table.name, table]));
  const insertOrder = orderedCompanyTables(schema.manifest).flatMap((live) => {
    const table = byName.get(live.name);
    return table ? [table] : [];
  });
  if (insertOrder.length !== tables.length)
    throw new CompanyBackupValidationError(
      'a table of the file is not a company table of the database',
    );
  for (const table of insertOrder) {
    const columns = columnList(table.columns);
    const overrideIdentity = table.columns.some((column) => column.identity)
      ? ' OVERRIDING SYSTEM VALUE'
      : '';
    inserted[table.name] = await tx.$executeRawUnsafe(
      `INSERT INTO ${quoteIdentifier(table.name)} (${columns})${overrideIdentity}
       SELECT ${columns} FROM pg_temp.${quoteIdentifier(staged.get(table.name)!)}`,
    );
  }
  const keptSecrets = await reapplyLiveSecrets(tx, liveSecrets, target);

  const tableChecksums: Record<string, string> = {};
  for (const table of tables) {
    const expected = summary.seal.tables[table.name]!;
    if (inserted[table.name] !== expected.rowCount)
      throw new CompanyBackupValidationError(
        `${table.name} inserted ${inserted[table.name]} rows; expected ${expected.rowCount}`,
      );
    const restored = await readBack(
      tx,
      table,
      target,
      source.tableChecksums,
      plan?.casts.get(table.name),
    );
    if (restored.rowCount !== expected.rowCount || restored.checksum !== expected.checksum)
      throw new CompanyBackupValidationError(
        `${table.name} restored rows do not match the backup checksum`,
      );
    tableChecksums[table.name] = restored.checksum;
  }
  await keepPendingPasswordChanges(tx, pendingChanges, target);
  for (const table of tables) await advanceOwnedSequences(tx, table);
  const tenantConfig = await loadTenantConfigIntoEmptyTables(tx, source.envelope, target);
  // S7: a data-only migration made since the file puts its rows back, after the file's rows were proved.
  for (const topUp of plan?.topUps ?? []) await topUp.run(tx, target);
  await tx.$executeRawUnsafe(`SET CONSTRAINTS "login_mast_platform_login" IMMEDIATE`);
  const newSignInNames = [...(await signInNames(tx))]
    .filter(
      ([loginName, signInName]) =>
        !namesBefore.has(loginName) && signInName !== loginName.toLowerCase(),
    )
    .map(([loginName, signInName]) => ({ loginName, signInName }));
  return {
    mode: 'replace' as const,
    tenant: target.tenantId,
    company: target.companyCode,
    schemaFingerprint: manifest.fingerprint,
    restored: Object.values(inserted).reduce((sum, count) => sum + count, 0),
    cleared: Object.values(deleted).reduce((sum, count) => sum + count, 0),
    deleted,
    inserted,
    tableChecksums,
    archived,
    keptSecrets,
    newSignInNames,
    tenantConfig,
    bridge: plan && {
      from: plan.from,
      to: plan.to,
      migrations: plan.migrations,
      emptied: plan.addedTables,
      widened: [...plan.casts].flatMap(([table, columns]) =>
        [...columns.keys()].map((column) => `${table}.${column}`),
      ),
      topUps: plan.topUps.map((topUp) => topUp.name),
    },
  };
}

/** The restored rows of one table read from the database again, with the checksum the archive's version uses. */
const readBack = async (
  tx: Tx,
  table: BackupTableManifest,
  target: RestoreCompanyTarget,
  method: RestoreSource['tableChecksums'],
  casts?: ReadBackCasts,
): Promise<ArchiveTableSeal> => {
  if (method === 'sorted') {
    const rows = await readEncodedCompanyRows(tx, table, target, casts);
    return { rowCount: rows.length, checksum: checksumBackupRows(rows) };
  }
  const checksum = new TableChecksum();
  for await (const rows of readCompanyRowBatches(tx, table, target, casts)) checksum.addRows(rows);
  return checksum.seal();
};

const lockRestoreTables = async (
  tx: Tx,
  target: RestoreCompanyTarget,
  restored: readonly BackupTableManifest[],
): Promise<void> => {
  await tx.$executeRawUnsafe(
    `SELECT pg_advisory_xact_lock(hashtextextended($1,0))`,
    `${target.tenantId.length}:${target.tenantId}${target.companyCode}`,
  );
  const names = new Set(restored.map((table) => table.name));
  for (const table of restored)
    for (const constraint of table.constraints)
      if (constraint.type === 'f' && constraint.referencedSchema === 'public')
        if (constraint.referencedTable) names.add(constraint.referencedTable);
  const tables = [...names]
    .sort()
    .map((name) => `public.${quoteIdentifier(name)}`)
    .join(',');
  if (tables) await tx.$executeRawUnsafe(`LOCK TABLE ${tables} IN SHARE ROW EXCLUSIVE MODE`);
};

/**
 * Reads the archive into temporary copies of the company tables, with their constraints, indexes and foreign keys (also to
 * copies of the shared parents), so that a row the database would refuse is refused before a live row is deleted. While
 * the rows go in, the copies carry the real names, as the foreign keys need; then they are renamed, so that a table's name
 * means the live table again for every statement that follows. They are dropped at commit.
 */
const stageArchive = async (
  tx: Tx,
  target: RestoreCompanyTarget,
  source: RestoreSource,
  tables: readonly BackupTableManifest[],
  live: BackupSchemaManifest,
): Promise<{ summary: ArchiveSummary; staged: Map<string, string> }> => {
  // The temporary tables are copies of the live ones, so the foreign keys and parents they are checked against are the
  // live schema's too (the same as the file's unless the file was made before a bridged change, S7).
  const liveTable = (name: string): BackupTableManifest | undefined =>
    live.tables.find((entry) => entry.name === name);
  const constraintsOf = (table: BackupTableManifest) =>
    (liveTable(table.name) ?? table).constraints;
  if (tables.some((table) => table.columns.some((column) => column.sequence !== null))) {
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

  for (const table of tables) {
    await tx.$executeRawUnsafe(
      `CREATE TEMP TABLE ${quoteIdentifier(table.name)}
         (LIKE public.${quoteIdentifier(table.name)} INCLUDING ALL)
         ON COMMIT DROP`,
    );
  }

  const companyNames = new Set(tables.map((table) => table.name));
  const externalNames = new Set<string>();
  for (const table of tables) {
    for (const constraint of constraintsOf(table).filter((entry) => entry.type === 'f')) {
      if (constraint.referencedSchema !== 'public' || !constraint.referencedTable)
        throw new CompanyBackupValidationError(
          `${table.name} has an unsupported cross-schema foreign key`,
        );
      if (!companyNames.has(constraint.referencedTable))
        externalNames.add(constraint.referencedTable);
    }
  }

  for (const name of [...externalNames].sort()) {
    const parent = liveTable(name);
    if (!parent)
      throw new CompanyBackupValidationError(
        `${name} foreign-key parent is absent from the manifest`,
      );
    if (parent.columns.some((column) => column.generated))
      throw new CompanyBackupValidationError(`${name} generated FK parent cannot be preflighted`);
    await tx.$executeRawUnsafe(
      `CREATE TEMP TABLE ${quoteIdentifier(name)}
         (LIKE public.${quoteIdentifier(name)} INCLUDING ALL)
         ON COMMIT DROP`,
    );
    const columns = parent.columns.map((column) => quoteIdentifier(column.name)).join(',');
    const overrideIdentity = parent.columns.some((column) => column.identity)
      ? ' OVERRIDING SYSTEM VALUE'
      : '';
    await tx.$executeRawUnsafe(
      `INSERT INTO pg_temp.${quoteIdentifier(name)} (${columns})${overrideIdentity}
       SELECT ${columns} FROM public.${quoteIdentifier(name)}`,
    );
  }

  const temporaryNames = new Set([...companyNames, ...externalNames]);
  const foreignKeys: string[] = [];
  for (const table of tables) {
    for (const constraint of constraintsOf(table).filter((entry) => entry.type === 'f')) {
      const referenced = constraint.referencedTable!;
      if (!temporaryNames.has(referenced))
        throw new CompanyBackupValidationError(
          `${table.name} foreign-key parent cannot be preflighted safely`,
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
          `${table.name} foreign-key definition cannot be preflighted safely`,
        );
      foreignKeys.push(
        `ALTER TABLE pg_temp.${quoteIdentifier(table.name)}
           ADD CONSTRAINT ${quoteIdentifier(constraint.name)} ${definition}`,
      );
    }
  }

  // The rows come in the file's table order, which can put a child before its parent when the live schema has a foreign
  // key the file's did not (S7b); so the foreign keys are added once every row is in, which checks every staged row
  // against them, still before a live row is touched.
  const summary = await stageRows(tx, target, source);
  for (const statement of foreignKeys) await tx.$executeRawUnsafe(statement);

  const staged = new Map<string, string>();
  for (const [index, name] of [...temporaryNames].entries()) {
    staged.set(name, `dc_restore_${index}`);
    await tx.$executeRawUnsafe(
      `ALTER TABLE pg_temp.${quoteIdentifier(name)} RENAME TO ${quoteIdentifier(staged.get(name)!)}`,
    );
  }
  return { summary, staged };
};

/** How much of the archive may lie in the database client's list of its last statements, see `forgetStatements`. */
const REMEMBERED_BYTES = 16 * 1024 * 1024;

/**
 * Prisma (7.10) keeps its last 100 log entries with every value of their statements, also when logging is off: hundreds of
 * megabytes when those are pictures. It has no call to empty that list, so as many empty statements push them out of it.
 */
const forgetStatements = async (tx: Tx): Promise<void> => {
  for (let i = 0; i < 100; i++) await tx.$executeRawUnsafe('SELECT 1');
};

/** The archive's rows into the temporary tables, in batches of limited size; the seal proves the file at the end. */
const stageRows = async (
  tx: Tx,
  target: RestoreCompanyTarget,
  source: RestoreSource,
): Promise<ArchiveSummary> => {
  const facts = new ArchiveFacts();
  let table: BackupTableManifest | null = null;
  let batch: unknown[][] = [];
  let bytes = 0;
  let remembered = 0;
  const flush = async (): Promise<void> => {
    if (!table || !batch.length) return;
    const inserted = await insertRows(
      tx,
      `pg_temp.${quoteIdentifier(table.name)}`,
      table.columns,
      batch,
    );
    if (inserted !== batch.length)
      throw new CompanyBackupValidationError(
        `${table.name} preflight inserted ${inserted} rows; expected ${batch.length}`,
      );
    remembered += bytes;
    batch = [];
    bytes = 0;
    if (remembered < REMEMBERED_BYTES) return;
    await forgetStatements(tx);
    remembered = 0;
  };
  const rows = source.rows();
  try {
    for (let next = await rows.next(); ; next = await rows.next()) {
      if (next.done) {
        await flush();
        return { seal: next.value, facts };
      }
      const { table: owner, row } = next.value;
      if (owner !== table) {
        await flush();
        table = owner;
      }
      facts.see(owner.name, row);
      const values = owner.columns.map((column) => {
        if (column.name === 'tenant_id') return target.tenantId;
        if (column.name === 'CO_CODE') return target.companyCode;
        return cellValue(row[column.name] ?? null, column);
      });
      const size = values.reduce<number>(
        (sum, value) => sum + (typeof value === 'string' ? value.length : 8),
        0,
      );
      if (batch.length && bytes + size > BATCH_BYTES) await flush();
      batch.push(values);
      bytes += size;
      if (batch.length >= rowsPerInsert(owner.columns.length)) await flush();
    }
  } finally {
    // A refusal by the database leaves the file open otherwise.
    await rows.return(undefined as never);
  }
};
