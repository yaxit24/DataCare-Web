import { Prisma, type PrismaClient } from '@datacare/db';
import { withTenant, type Tx } from '@datacare/db';
import { withTxBudget } from '../shared/txBudget.js';
import { resolveSettingsBehaviorTx } from '../shared/settingsBehavior.js';
import {
  COMPANY_BACKUP_KIND,
  COMPANY_BACKUP_VERSION,
  CompanyBackupValidationError,
  assertCompanyBackupIntegrity,
  encodeBackupRow,
  loadBackupSchemaManifest,
  orderedCompanyTables,
  resealCompanyBackupDocument,
  type BackupSchemaManifest,
  type BackupTableManifest,
  type CompanyBackupDocument,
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
import {
  parseRestoreTarget,
  restoreCompanyTx,
  type RestoreCompanyOptions,
  type RestoreCompanyResult,
} from './backupRestoreEngine.js';
import {
  losslessColumnExpression,
  quoteIdentifier,
  readEncodedCompanyRows,
  type RestoreCompanyTarget,
} from './backupSql.js';

export type { CompanyBackupDocument as CompanyBackup } from './backupManifest.js';
export {
  COMPANY_BACKUP_KIND,
  COMPANY_BACKUP_VERSION,
  CompanyBackupValidationError,
  assertCompanyBackupIntegrity,
  loadBackupSchemaManifest,
  resealCompanyBackupDocument,
} from './backupManifest.js';
export type { RestoreCompanyTarget } from './backupSql.js';
export {
  assertRestorableTables,
  assertRestoreDocument,
  parseRestoreDocument,
  parseRestoreTarget,
  restoreCompanyTx,
  type PreparedTable,
  type RestoreCompanyOptions,
  type RestoreCompanyResult,
  type TenantConfigLoad,
} from './backupRestoreEngine.js';
export { restoreSecretPlan, type RestoreSecretPlan } from './backupRestoreSecrets.js';

const BACKUP_TRANSACTION_TIMEOUT_MS = 120_000;
const RESTORE_TRANSACTION_TIMEOUT_MS = 300_000;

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
