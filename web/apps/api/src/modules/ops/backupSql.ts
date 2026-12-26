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

export const losslessColumnExpression = (
  column: BackupColumnManifest,
  tableName: string,
): string => {
  const identifier = quoteIdentifier(column.name);
  // D37: an excluded secret never leaves the database; the archive carries null in its place.
  if (isExcludedSecretColumn(tableName, column.name)) return `NULL::text AS ${identifier}`;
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
