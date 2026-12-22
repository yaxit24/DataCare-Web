import { createHash } from 'node:crypto';
import { withTenant } from '@datacare/db';
import { hashPassword } from '../../src/modules/auth/password.js';
import { expect } from 'vitest';
import { ACCOUNT_REFRESH_VERIFIED } from '../../src/modules/utilities/accountRefresh.js';
import { applyRepair, previewRepair } from '../../src/modules/utilities/dataRepair.js';
import '../../src/modules/utilities/dataRefreshOps.js';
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

/**
 * The two promises of an Account repair, proved on the vouchers the caller saved through their writer:
 * a refresh of undamaged vouchers writes nothing (every posting row stays the same row), and a refresh after `damage`
 * puts back exactly the postings the writer made, only for the vouchers it damaged; an undo restores the damage.
 * `rows` reads the posting tables. A family whose apply is off (D11) is switched on for the proof only.
 */
export async function proveAccountRepair(input: {
  runtime: any;
  owner: any;
  scope: { tenantId: string; coCode: string; lcCode: string; coYear: string };
  family: string;
  damage: () => Promise<unknown>;
}): Promise<void> {
  const { runtime, owner, scope, family, damage } = input;
  const operation = `data-refresh-account-${family}`;
  const verified = ACCOUNT_REFRESH_VERIFIED as Set<string>;
  const wasOn = verified.has(family);
  const rows = async (identity: boolean): Promise<string[]> =>
    withTenant(owner, scope.tenantId, async (tx: any) => {
      const out: string[] = [];
      for (const table of ['AC_DATA', 'ROJ_MEL_DATA', 'TAX_DATA', 'BANK_RECONCILE']) {
        const found: Array<{ r: string }> = await tx.$queryRawUnsafe(
          `SELECT '${table} '||(to_jsonb(t)${identity ? '' : " - 'row_id' - 'created_at' - 'updated_at'"})::text AS r
             FROM "${table}" t WHERE tenant_id=$1 ORDER BY 1`,
          scope.tenantId,
        );
        out.push(...found.map((x) => x.r));
      }
      return out;
    });
  verified.add(family);
  try {
    const untouched = await rows(true);
    expect(untouched.length).toBeGreaterThan(0);
    const clean = await previewRepair(runtime, operation, scope, REFRESH_OPERATOR);
    expect(clean.diffs).toEqual([]);
    const nothing = await applyAccountRefresh(runtime, owner, scope, operation, clean.previewHash);
    expect(nothing.applied).toEqual([]);
    expect(await rows(true)).toEqual(untouched);
    // The remarks the writer saved stand too (Wh Sales saves none, as TR_WH_SALE; the refresh adds them).
    const remarks = await previewRepair(runtime, 'data-refresh-remarks', scope, REFRESH_OPERATOR);
    expect(remarks.diffs.filter((x) => x.update)).toEqual([]);

    const written = await rows(false);
    await damage();
    const damaged = await rows(false);
    expect(damaged).not.toEqual(written);
    const p = await previewRepair(runtime, operation, scope, REFRESH_OPERATOR);
    expect(p.applyAvailable).toBe(true);
    expect(p.diffs.length).toBeGreaterThan(0);
    await applyAccountRefresh(runtime, owner, scope, operation, p.previewHash);
    expect(await rows(false)).toEqual(written);
    expect((await previewRepair(runtime, operation, scope, REFRESH_OPERATOR)).diffs).toEqual([]);

    const [run] = (await withTenant(owner, scope.tenantId, (tx: any) =>
      tx.$queryRawUnsafe(
        `SELECT row_id::text AS id FROM "data_repair_run"
          WHERE tenant_id=$1 AND operation_id=$2 AND state='applied' AND before_rows IS NOT NULL
          ORDER BY row_id DESC LIMIT 1`,
        scope.tenantId,
        operation,
      ),
    )) as Array<{ id: string }>;
    await undoAccountRefresh(runtime, owner, scope, operation, run!.id);
    expect(await rows(false)).toEqual(damaged);
  } finally {
    if (!wasOn) verified.delete(family);
  }
}
