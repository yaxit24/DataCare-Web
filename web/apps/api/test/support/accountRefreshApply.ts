import { createHash } from 'node:crypto';
import { withTenant } from '@datacare/db';
import { hashPassword } from '../../src/modules/auth/password.js';
import { applyRepair } from '../../src/modules/utilities/dataRepair.js';
import { undoRun } from '../../src/modules/utilities/dataRefreshUndo.js';

/** The operator the Account family suites preview and apply as (synthetic, test-only). */
export const REFRESH_OPERATOR = 'refresh-test';
const PASSWORD = 'Account-Refresh-Suite-1!';

/**
 * Apply one Account family repair the way the screen does for a `danger` operation: typed confirmation, reason, the
 * operator's password and a company backup under 24 hours (dataRepair.ts). Seeds the operator's login and the backup
 * row for the tenant under test, through the owner connection.
 */
/** Seed the operator's login and a fresh company backup; returns the backup checksum. */
async function authorityTx(
  owner: any,
  scope: { tenantId: string; coCode: string },
  tag: string,
): Promise<string> {
  const checksum = createHash('sha256')
    .update(`${scope.tenantId}:${tag}:${Date.now()}:${Math.random()}`)
    .digest('hex');
  await withTenant(owner, scope.tenantId, async (tx: any) => {
    await tx.$executeRawUnsafe(
      `DELETE FROM "LOGIN_MAST" WHERE tenant_id=$1 AND "LOGIN_NAME"=$2`,
      scope.tenantId,
      REFRESH_OPERATOR,
    );
    await tx.$executeRawUnsafe(
      `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG") VALUES ($1,$2,$3,$4,'ADMIN')`,
      scope.tenantId,
      scope.coCode,
      REFRESH_OPERATOR,
      await hashPassword(PASSWORD),
    );
    await tx.$executeRawUnsafe(
      `INSERT INTO "company_backup_run"(tenant_id,co_code,checksum,document_version,generated_at,table_count,row_count,operator)
       VALUES ($1,$2,$3,1,now(),1,0,$4)`,
      scope.tenantId,
      scope.coCode,
      checksum,
      REFRESH_OPERATOR,
    );
  });
  return checksum;
}

/** Undo one applied run the way the History list does (dataRefreshUndo.ts undoRun). */
export async function undoAccountRefresh(
  runtime: any,
  owner: any,
  scope: { tenantId: string; coCode: string; lcCode: string; coYear: string },
  operation: string,
  runId: string,
) {
  const backupReference = await authorityTx(owner, scope, `undo:${runId}`);
  return undoRun(runtime, runId, scope, {
    operator: REFRESH_OPERATOR,
    confirmation: `undo ${operation} ${scope.coCode}`,
    reason: 'undo the account repair in a test',
    operatorPassword: PASSWORD,
    backupReference,
  });
}

export async function applyAccountRefresh(
  runtime: any,
  owner: any,
  scope: { tenantId: string; coCode: string; lcCode: string; coYear: string },
  operation: string,
  previewHash: string,
) {
  const checksum = createHash('sha256')
    .update(`${scope.tenantId}:${operation}:${Date.now()}:${Math.random()}`)
    .digest('hex');
  await withTenant(owner, scope.tenantId, async (tx: any) => {
    await tx.$executeRawUnsafe(
      `DELETE FROM "LOGIN_MAST" WHERE tenant_id=$1 AND "LOGIN_NAME"=$2`,
      scope.tenantId,
      REFRESH_OPERATOR,
    );
    await tx.$executeRawUnsafe(
      `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG") VALUES ($1,$2,$3,$4,'ADMIN')`,
      scope.tenantId,
      scope.coCode,
      REFRESH_OPERATOR,
      await hashPassword(PASSWORD),
    );
    await tx.$executeRawUnsafe(
      `INSERT INTO "company_backup_run"(tenant_id,co_code,checksum,document_version,generated_at,table_count,row_count,operator)
       VALUES ($1,$2,$3,1,now(),1,0,$4)`,
      scope.tenantId,
      scope.coCode,
      checksum,
      REFRESH_OPERATOR,
    );
  });
  return applyRepair(runtime, operation, scope, {
    previewHash,
    operator: REFRESH_OPERATOR,
    confirmation: `${operation} ${scope.coCode}`,
    reason: 'repair a damaged posting found by the account check',
    operatorPassword: PASSWORD,
    backupReference: checksum,
  });
}
