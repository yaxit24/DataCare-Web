import type { Tx } from '@datacare/db';
import { UnsafeIdentifierError, assertSafeIdent, quoteIdent } from '../security/sql.js';
import {
  CompanyBackupValidationError,
  encodeBackupRow,
  type BackupColumnManifest,
  type BackupTableManifest,
  type EncodedBackupRow,
} from './backupManifest.js';
import { isExcludedSecretColumn } from './backupTenantConfigPolicy.js';

/** The tenant and company a backup is read from or a restore writes to. */
export interface RestoreCompanyTarget {
  tenantId: string;
  companyCode: string;
}

/**
 * The one way a backup or restore statement names a table, column or constraint (B12 review): the identifier must be a
 * plain `[A-Za-z_][A-Za-z0-9_]*` name (`security/sql.ts`, which rejects an unsafe name instead of stripping it), then
 * it is double-quoted. Table and column names come from the live schema manifest, and a restore compares the archive's
 * manifest to it before it writes, so this is a second line of defence against a name altered in a file. Every value is
 * a bound parameter; no value is ever put into a statement text.
 */
export const quoteIdentifier = (identifier: string): string => {
  try {
    return quoteIdent(assertSafeIdent(identifier));
  } catch (error) {
    if (error instanceof UnsafeIdentifierError)
      throw new CompanyBackupValidationError('invalid database identifier');
    throw error;
  }
};

export const companyFilter = `"tenant_id"=$1 AND "CO_CODE"::text=$2::text`;

/**
 * Per column, the type a restored row is read back as (S7: a column the live schema widened since the file was made is
 * read as the file's type, so its checksum is the file's). The types come from the bridge list in the code.
 */
export type ReadBackCasts = ReadonlyMap<string, string>;

export const losslessColumnExpression = (
  column: BackupColumnManifest,
  tableName: string,
  castTo?: string,
): string => {
  const identifier = quoteIdentifier(column.name);
  // D37: an excluded secret never leaves the database; the archive carries null in its place.
  if (isExcludedSecretColumn(tableName, column.name)) return `NULL::text AS ${identifier}`;
  if (castTo) {
    const inner = losslessColumnExpression(column, tableName);
    const source = `(${identifier}::${castTo})`;
    return inner === identifier ? `${source} AS ${identifier}` : inner.replace(identifier, source);
  }
  // encode() breaks its base64 into lines of 76 characters; the archive holds one unbroken text (validBase64).
  if (column.dataType === 'bytea')
    return `translate(encode(${identifier},'base64'),E'\\n','') AS ${identifier}`;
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

export const readEncodedCompanyRows = async (
  tx: Tx,
  table: BackupTableManifest,
  target: RestoreCompanyTarget,
  casts?: ReadBackCasts,
): Promise<EncodedBackupRow[]> => {
  const orderBy = table.primaryKey.length
    ? ` ORDER BY ${table.primaryKey.map(quoteIdentifier).join(',')}`
    : '';
  const rows = await tx.$queryRawUnsafe<Array<Record<string, unknown>>>(
    `SELECT ${table.columns.map((column) => losslessColumnExpression(column, table.name, casts?.get(column.name))).join(',')}
       FROM ${quoteIdentifier(table.name)}
      WHERE ${companyFilter}${orderBy}`,
    target.tenantId,
    target.companyCode,
  );
  return rows.map((row) => encodeBackupRow(row, table));
};

/** A batch of rows read or written at a time: at most this many rows, and about this many bytes (one large row is a batch). */
export const BATCH_ROWS = 500;
export const BATCH_BYTES = 4 * 1024 * 1024;
const KEY_PAGE = 2_000;
const isText = (column: BackupColumnManifest): boolean =>
  /^(?:text|character|character varying)$/.test(column.dataType);

/** About how many bytes a row takes, from the stored sizes: PostgreSQL knows them without reading a picture. */
const rowSizeExpression = (table: BackupTableManifest): string =>
  [
    String(table.columns.length * 24),
    ...table.columns
      .filter((column) => !isExcludedSecretColumn(table.name, column.name))
      .flatMap((column) => {
        const name = quoteIdentifier(column.name);
        if (column.dataType === 'bytea') return [`COALESCE(octet_length(${name}),0)::bigint*4/3`];
        if (isText(column)) return [`COALESCE(octet_length(${name}),0)::bigint`];
        if (column.dataType === 'json' || column.dataType === 'jsonb')
          return [`COALESCE(pg_column_size(${name}),0)::bigint*4`];
        return [];
      }),
  ].join('+');

/**
 * The company's rows of one table in primary-key order, a batch at a time, so that the memory used does not grow with the
 * table: a cursor walks the row addresses and their sizes, and each batch then reads its own rows. It must run in one
 * REPEATABLE READ or stricter transaction that does not write to the table meanwhile: a row's address holds for the
 * snapshot. Text keys are ordered by code point ("C"), so the order is the same on every database.
 */
export async function* readCompanyRowBatches(
  tx: Tx,
  table: BackupTableManifest,
  target: RestoreCompanyTarget,
  casts?: ReadBackCasts,
): AsyncGenerator<EncodedBackupRow[]> {
  if (!table.primaryKey.length)
    throw new CompanyBackupValidationError(`${table.name} has no primary key to order its rows by`);
  const columns = new Map(table.columns.map((column) => [column.name, column]));
  const orderBy = table.primaryKey
    .map((name) => `${quoteIdentifier(name)}${isText(columns.get(name)!) ? ' COLLATE "C"' : ''}`)
    .join(',');
  const from = quoteIdentifier(table.name);
  const cells = table.columns.map((column) =>
    losslessColumnExpression(column, table.name, casts?.get(column.name)),
  );
  const read = async (ids: string[]): Promise<EncodedBackupRow[]> => {
    const rows = await tx.$queryRawUnsafe<Array<Record<string, unknown>>>(
      `SELECT ctid::text AS "dc_row_address",${cells.join(',')} FROM ${from} WHERE ctid = ANY($1::text[]::tid[])`,
      ids,
    );
    const byId = new Map(rows.map((row) => [String(row.dc_row_address), row]));
    return ids.map((id) => {
      const row = byId.get(id);
      if (!row) throw new CompanyBackupValidationError(`${table.name} changed while it was read`);
      return encodeBackupRow(row, table);
    });
  };
  // Read the addressed rows directly: for a large table the planner may otherwise scan all of it for every batch.
  await tx.$executeRawUnsafe(`SET LOCAL enable_seqscan = off`);
  await tx.$executeRawUnsafe(
    `DECLARE dc_backup_rows NO SCROLL CURSOR FOR
       SELECT ctid::text AS id,(${rowSizeExpression(table)})::text AS size
         FROM ${from} WHERE ${companyFilter} ORDER BY ${orderBy}`,
    target.tenantId,
    target.companyCode,
  );
  let ids: string[] = [];
  let bytes = 0;
  for (;;) {
    const page = await tx.$queryRawUnsafe<Array<{ id: string; size: string }>>(
      `FETCH FORWARD ${KEY_PAGE} FROM dc_backup_rows`,
    );
    for (const { id, size } of page) {
      if (ids.length && (ids.length >= BATCH_ROWS || bytes + Number(size) > BATCH_BYTES)) {
        yield await read(ids);
        ids = [];
        bytes = 0;
      }
      ids.push(id);
      bytes += Number(size);
    }
    if (page.length < KEY_PAGE) break;
  }
  if (ids.length) yield await read(ids);
  await tx.$executeRawUnsafe(`CLOSE dc_backup_rows`);
  await tx.$executeRawUnsafe(`SET LOCAL enable_seqscan TO DEFAULT`);
}

/** Row counts of the company's rows in each of the given tables (names from a manifest the live schema was compared to). */
export const countCompanyRows = async (
  tx: Tx,
  tables: readonly BackupTableManifest[],
  target: RestoreCompanyTarget,
): Promise<Map<string, number>> => {
  if (!tables.length) return new Map();
  const counted = await tx.$queryRawUnsafe<Array<{ t: string; n: number }>>(
    tables
      .map(
        (table, index) =>
          `SELECT $${index + 3}::text t, count(*)::int n FROM ${quoteIdentifier(table.name)} WHERE ${companyFilter}`,
      )
      .join(' UNION ALL '),
    target.tenantId,
    target.companyCode,
    ...tables.map((table) => table.name),
  );
  return new Map(counted.map((row) => [row.t, Number(row.n)]));
};

/** The login names the company has now. */
export const readCompanyLoginNames = async (
  tx: Tx,
  target: RestoreCompanyTarget,
): Promise<Array<string | null>> =>
  (
    await tx.$queryRawUnsafe<Array<{ name: string | null }>>(
      `SELECT "LOGIN_NAME" AS name FROM "LOGIN_MAST" WHERE ${companyFilter}`,
      target.tenantId,
      target.companyCode,
    )
  ).map((row) => row.name);

/** True when the append-only ledger of backups handed out holds a file of this tenant and company with this checksum. */
export const isRecordedBackup = async (
  tx: Tx,
  target: RestoreCompanyTarget,
  checksum: string,
): Promise<boolean> =>
  (
    await tx.$queryRawUnsafe<unknown[]>(
      `SELECT 1 FROM "company_backup_run" WHERE tenant_id=$1 AND co_code=$2 AND checksum=$3 LIMIT 1`,
      target.tenantId,
      target.companyCode,
      checksum,
    )
  ).length > 0;
