import type { Tx } from '@datacare/db';
import { CompanyBackupValidationError, type BackupTableManifest } from './backupManifest.js';
import { BACKUP_EXCLUDED_SECRETS } from './backupTenantConfigPolicy.js';
import { companyFilter, quoteIdentifier, type RestoreCompanyTarget } from './backupSql.js';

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

export interface LiveSecret {
  plan: RestoreSecretPlan;
  keyValues: Array<string | null>;
  secrets: Record<string, string>;
}

export const readLiveSecrets = async (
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
export const reapplyLiveSecrets = async (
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
export const readPendingPasswordChanges = async (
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

export const keepPendingPasswordChanges = async (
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
