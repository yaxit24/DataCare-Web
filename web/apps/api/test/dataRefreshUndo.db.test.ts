import { createHash } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { PrismaClient, withTenant } from '@datacare/db';
import { hashPassword } from '../src/modules/auth/password.js';
import { editContra, getContra, postContra } from '../src/modules/finance/contra.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import '../src/modules/utilities/dataRefreshOps.js';
import { undoRun } from '../src/modules/utilities/dataRefreshUndo.js';
import { applyRepair, previewRepair, repairHistory } from '../src/modules/utilities/dataRepair.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * Data Refresh: undo of an applied run (WP-D3, G48). An Account repair replaces a voucher's ledger, day-book and GST
 * rows and keeps the replaced rows on its run; undo puts them back. It must restore exactly, refuse when anything
 * changed since, run once, and leave the run ledger append-only.
 */
const RUN = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const T = 'refresh-undo-db';
const OTHER = 'refresh-undo-other-db';
const CO = '01';
const LC = '01';
// A fixed clock, never the live one: 00:53 on 1 December 2026 in India (still 30 November in UTC). seedCompany opens the
// fiscal year of "today", so under this clock it opens 2026-2027 and every date below lies inside it.
const FROZEN = new Date('2026-11-30T19:23:45.678Z');
const y = 2026;
const YEAR = `${y}-${y + 1}`;
const OP = 'dba-undo';
const PASSWORD = 'Undo-Refresh-1!';
const FAMILY = 'data-refresh-account-contra';
const scope = { tenantId: T, coCode: CO, lcCode: LC, coYear: YEAR };

(RUN ? describe : describe.skip)('Data Refresh undo of an applied run', () => {
  const owner = new PrismaClient({
    datasources: { db: { url: process.env.MIGRATE_DATABASE_URL ?? '' } },
  });
  const runtime = new PrismaClient();
  const exec = (sql: string, ...p: unknown[]) =>
    withTenant(owner, T, (tx: any) => tx.$executeRawUnsafe(sql, ...p));
  const query = <R = any>(sql: string, ...p: unknown[]): Promise<R[]> =>
    withTenant(owner, T, (tx: any) => tx.$queryRawUnsafe(sql, ...p));

  const wipe = async () => {
    const tables: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
      `SELECT DISTINCT table_name FROM information_schema.columns
        WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    for (const tenant of [T, OTHER])
      await withTenant(owner, tenant, async (tx: any) => {
        await tx.$executeRawUnsafe(`SET LOCAL "app.allow_repair_purge"='on'`);
        for (const { table_name } of tables)
          await tx.$executeRawUnsafe(`DELETE FROM "${table_name}" WHERE tenant_id=$1`, tenant);
      });
  };
  const book = { ...scope, coBook: 'CON' };
  const lines = (amount: number) => [
    { crdr: 'DR' as const, acCode: 'UCASH', amount },
    { crdr: 'CR' as const, acCode: 'UBANK', amount },
  ];
  const saveContra = async (amount: number, date = `${y}-05-10`) =>
    String(
      (
        await postContra(runtime, {
          scope: book,
          lines: lines(amount),
          vchDate: date,
          mainUser: OP,
        })
      ).vchNo,
    ).padStart(5, '0');

  /** Every posting row of a voucher, exactly as stored (row ids included). */
  const stored = async (vchNo: string) => {
    const out: Record<string, unknown[]> = {};
    for (const table of ['AC_DATA', 'ROJ_MEL_DATA', 'TAX_DATA'])
      out[table] = (
        await query(
          `SELECT to_jsonb(t) AS r FROM "${table}" t
            WHERE tenant_id=$1 AND "CO_YEAR"=$2 AND "CO_BOOK"='CON' AND "VCH_NO"=$3 ORDER BY to_jsonb(t)::text`,
          T,
          YEAR,
          vchNo,
        )
      ).map((row) => row.r);
    return out;
  };
  const backup = async () => {
    const checksum = createHash('sha256').update(`${T}:${Math.random()}`).digest('hex');
    await exec(
      `INSERT INTO "company_backup_run"(tenant_id,co_code,checksum,document_version,generated_at,table_count,row_count,operator)
       VALUES ($1,$2,$3,1,now(),1,0,$4)`,
      T,
      CO,
      checksum,
      OP,
    );
    return checksum;
  };
  const authority = async (extra: Record<string, unknown> = {}) => ({
    operator: OP,
    reason: 'put the postings back as they were',
    operatorPassword: PASSWORD,
    backupReference: await backup(),
    ...extra,
  });
  /** Damage a voucher's amount, so the Account check finds it. */
  const damage = (vchNo: string) =>
    exec(
      `UPDATE "AC_DATA" SET "DR_AMT"="DR_AMT"+7 WHERE tenant_id=$1 AND "CO_BOOK"='CON' AND "VCH_NO"=$2 AND "DR_AMT">0`,
      T,
      vchNo,
    );
  /** Preview and apply the repair of a damaged voucher: the run that the tests undo. */
  const repair = async (vchNo: string, damaged = true) => {
    if (damaged) await damage(vchNo);
    const p = await previewRepair(runtime, FAMILY, scope, OP);
    expect(p.clean).toBe(false);
    await applyRepair(runtime, FAMILY, scope, {
      previewHash: p.previewHash,
      operator: OP,
      confirmation: `${FAMILY} ${CO}`,
      reason: 'repair contra postings after a fault',
      operatorPassword: PASSWORD,
      backupReference: await backup(),
    });
    const [run] = await query(
      `SELECT row_id::text id FROM "data_repair_run" WHERE tenant_id=$1 AND operation_id=$2 AND state='applied' ORDER BY row_id DESC LIMIT 1`,
      T,
      FAMILY,
    );
    return { runId: run.id as string, hash: p.previewHash };
  };
  const undo = async (runId: string, extra: Record<string, unknown> = {}) =>
    undoRun(runtime, runId, scope, {
      confirmation: `undo ${FAMILY} ${CO}`,
      ...(await authority()),
      ...extra,
    } as any);

  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(FROZEN);
    assertIsolatedTestDatabase();
  });
  beforeEach(async () => {
    await wipe();
    for (const tenant of [T, OTHER]) {
      await seedCompany(runtime, tenant, CO);
      await withTenant(owner, tenant, async (tx: any) => {
        // B108: Contra_Ledr posts a Contra book's ledger legs only when BOOK_INOUT is 'O' (Ac_Ledr.cs:842, :844), and
        // these cases damage and repair those legs; seedCompany's CON is inward, so the fixture makes it outward.
        await tx.$executeRawUnsafe(
          `UPDATE "BOOK_DATA" SET "BOOK_INOUT"='O' WHERE tenant_id=$1 AND "CO_BOOK"='CON'`,
          tenant,
        );
        for (const code of ['UCASH', 'UBANK'])
          await tx.$executeRawUnsafe(
            `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR") VALUES ($1,$2,$3,$4,$4,'10')`,
            tenant,
            CO,
            LC,
            code,
          );
      });
    }
    await exec(
      `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG") VALUES ($1,$2,$3,$4,'ADMIN')`,
      T,
      CO,
      OP,
      await hashPassword(PASSWORD),
    );
  });
  afterAll(async () => {
    await wipe();
    await runtime.$disconnect();
    await owner.$disconnect();
    vi.useRealTimers();
  });

  it('puts a repaired voucher back exactly as it was before the repair', async () => {
    const vchNo = await saveContra(500);
    await damage(vchNo);
    const damaged = await stored(vchNo);
    const { runId } = await repair(vchNo, false);
    expect(await stored(vchNo)).not.toEqual(damaged);
    const result = await undo(runId);
    expect(result).toMatchObject({ runId, operationId: FAMILY });
    expect(result.restored.find((d) => d.table === 'AC_DATA')).toMatchObject({
      insert: 2,
      delete: 2,
    });
    expect(await stored(vchNo)).toEqual(damaged);
  });

  it('is recorded as its own append-only run and the applied run is left alone', async () => {
    const vchNo = await saveContra(500);
    const { runId } = await repair(vchNo);
    const before = await query(
      `SELECT to_jsonb(r)::text j FROM "data_repair_run" r WHERE tenant_id=$1 AND row_id=$2::bigint`,
      T,
      runId,
    );
    const result = await undo(runId);
    const [undone] = await query(
      `SELECT state, undoes_run_id::text u, operation_id, reason FROM "data_repair_run" WHERE tenant_id=$1 AND row_id=$2::bigint`,
      T,
      result.undoRunId,
    );
    expect(undone).toMatchObject({ state: 'undone', u: runId, operation_id: FAMILY });
    expect(undone.reason).toContain('put the postings back');
    expect(
      await query(
        `SELECT to_jsonb(r)::text j FROM "data_repair_run" r WHERE tenant_id=$1 AND row_id=$2::bigint`,
        T,
        runId,
      ),
    ).toEqual(before);
    // A terminal run cannot be edited or removed, an undone one included.
    await expect(
      exec(
        `UPDATE "data_repair_run" SET reason='x' WHERE tenant_id=$1 AND row_id=$2::bigint`,
        T,
        result.undoRunId,
      ),
    ).rejects.toThrow(/immutable/);
    await expect(
      exec(
        `DELETE FROM "data_repair_run" WHERE tenant_id=$1 AND row_id=$2::bigint`,
        T,
        result.undoRunId,
      ),
    ).rejects.toThrow(/immutable/);
  });

  it('runs once', async () => {
    const vchNo = await saveContra(500);
    const { runId } = await repair(vchNo);
    await undo(runId);
    await expect(undo(runId)).rejects.toMatchObject({ code: 'already-undone' });
  });

  it('refuses, and changes nothing, when a repaired voucher was saved again afterwards', async () => {
    const one = await saveContra(500);
    const two = await saveContra(900, `${y}-06-01`);
    await exec(
      `UPDATE "AC_DATA" SET "DR_AMT"="DR_AMT"+7 WHERE tenant_id=$1 AND "CO_BOOK"='CON' AND "DR_AMT">0`,
      T,
    );
    const p = await previewRepair(runtime, FAMILY, scope, OP);
    await applyRepair(runtime, FAMILY, scope, {
      previewHash: p.previewHash,
      operator: OP,
      confirmation: `${FAMILY} ${CO}`,
      reason: 'repair contra postings after a fault',
      operatorPassword: PASSWORD,
      backupReference: await backup(),
    });
    const [run] = await query(
      `SELECT row_id::text id FROM "data_repair_run" WHERE tenant_id=$1 AND state='applied' ORDER BY row_id DESC LIMIT 1`,
      T,
    );
    // The operator edits voucher two after the repair.
    await editContra(
      runtime,
      {
        scope: book,
        lines: lines(1000),
        vchDate: `${y}-06-01`,
        mainUser: OP,
        expectedVersion: (await getContra(runtime, book, two)).version,
      },
      two,
    );
    const snapshot = [await stored(one), await stored(two)];
    await expect(undo(run.id)).rejects.toMatchObject({ code: 'changed-since' });
    expect([await stored(one), await stored(two)]).toEqual(snapshot);
    expect(
      await query(`SELECT 1 FROM "data_repair_run" WHERE tenant_id=$1 AND state='undone'`, T),
    ).toHaveLength(0);
  });

  it('refuses when a posting row was changed by hand after the repair', async () => {
    const vchNo = await saveContra(500);
    const { runId } = await repair(vchNo);
    await exec(
      `UPDATE "AC_DATA" SET "IT_DESC"='edited' WHERE tenant_id=$1 AND "VCH_NO"=$2 AND "CO_BOOK"='CON'`,
      T,
      vchNo,
    );
    await expect(undo(runId)).rejects.toMatchObject({ code: 'changed-since' });
  });

  it('asks for what the apply asked for: confirmation, reason, password and a backup', async () => {
    const vchNo = await saveContra(500);
    const { runId } = await repair(vchNo);
    const base = await authority();
    const attempt = (over: Record<string, unknown>) =>
      undoRun(runtime, runId, scope, {
        confirmation: `undo ${FAMILY} ${CO}`,
        ...base,
        ...over,
      } as any);
    await expect(attempt({ confirmation: 'yes' })).rejects.toMatchObject({
      code: 'confirmation-required',
    });
    await expect(attempt({ reason: 'short' })).rejects.toMatchObject({ code: 'reason-required' });
    await expect(attempt({ operatorPassword: undefined })).rejects.toMatchObject({
      code: 'reauthentication-required',
    });
    await expect(attempt({ operatorPassword: 'wrong-password' })).rejects.toMatchObject({
      code: 'reauthentication-failed',
    });
    await expect(attempt({ backupReference: undefined })).rejects.toMatchObject({
      code: 'backup-reference-required',
    });
    await expect(attempt({ backupReference: 'f'.repeat(64) })).rejects.toMatchObject({
      code: 'backup-reference-unknown',
    });
    expect(
      await query(`SELECT 1 FROM "data_repair_run" WHERE tenant_id=$1 AND state='undone'`, T),
    ).toHaveLength(0);
  });

  it('refuses a run that does not exist, is a preview, or belongs to another company', async () => {
    const vchNo = await saveContra(500);
    const { hash } = await repair(vchNo);
    await expect(undo('999999999')).rejects.toMatchObject({ code: 'run-not-found' });
    await expect(undo('not-a-number')).rejects.toMatchObject({ code: 'run-not-found' });
    const [preview] = await query(
      `SELECT row_id::text id FROM "data_repair_run" WHERE tenant_id=$1 AND state='previewed' AND preview_hash=$2 ORDER BY row_id LIMIT 1`,
      T,
      hash,
    );
    await expect(undo(preview.id)).rejects.toMatchObject({ code: 'not-undoable' });
    const [run] = await query(
      `SELECT row_id::text id FROM "data_repair_run" WHERE tenant_id=$1 AND state='applied' LIMIT 1`,
      T,
    );
    await expect(
      undoRun(runtime, run.id, { ...scope, coCode: '02' }, {
        confirmation: `undo ${FAMILY} 02`,
        ...(await authority()),
      } as any),
    ).rejects.toMatchObject({ code: 'run-not-found' });
    await expect(
      undoRun(runtime, run.id, { ...scope, tenantId: OTHER }, {
        confirmation: `undo ${FAMILY} ${CO}`,
        ...(await authority()),
      } as any),
    ).rejects.toMatchObject({ code: 'run-not-found' });
  });

  it('lets the same repair be reviewed and applied again after its run was undone', async () => {
    const vchNo = await saveContra(500);
    const { runId, hash } = await repair(vchNo);
    await undo(runId);
    // The voucher is damaged again exactly as before: the same preview, a new hash, and the apply is not a replay.
    const again = await previewRepair(runtime, FAMILY, scope, OP);
    expect(again.clean).toBe(false);
    expect(again.previewHash).not.toBe(hash);
    await expect(
      applyRepair(runtime, FAMILY, scope, {
        previewHash: hash,
        operator: OP,
        confirmation: `${FAMILY} ${CO}`,
        reason: 'repair contra postings after a fault',
        operatorPassword: PASSWORD,
        backupReference: await backup(),
      }),
    ).rejects.toMatchObject({ code: 'stale-preview' });
    const second = await applyRepair(runtime, FAMILY, scope, {
      previewHash: again.previewHash,
      operator: OP,
      confirmation: `${FAMILY} ${CO}`,
      reason: 'repair contra postings after a fault',
      operatorPassword: PASSWORD,
      backupReference: await backup(),
    });
    expect(second.deduplicated).toBe(false);
    expect((await previewRepair(runtime, FAMILY, scope, OP)).clean).toBe(true);
  });

  it('keeps asking for the destructive authority even if the family is switched back to preview-only', async () => {
    const { ACCOUNT_REFRESH_VERIFIED } = await import('../src/modules/utilities/accountRefresh.js');
    const { undoAuthorityFor } = await import('../src/modules/utilities/dataRefreshUndo.js');
    const verified = ACCOUNT_REFRESH_VERIFIED as Set<string>;
    verified.delete('contra');
    try {
      expect(undoAuthorityFor(FAMILY, scope)).toEqual({
        confirmation: `undo ${FAMILY} ${CO}`,
        reason: true,
        reauthentication: true,
        backupReference: true,
      });
    } finally {
      verified.add('contra');
    }
    expect(undoAuthorityFor('approval-reconcile', scope)).toEqual({
      confirmation: null,
      reason: false,
      reauthentication: false,
      backupReference: false,
    });
  });

  it('lists in the history which runs can be undone, and which were', async () => {
    const vchNo = await saveContra(500);
    const { runId } = await repair(vchNo);
    const find = async () =>
      (await repairHistory(runtime, { tenantId: T, coCode: CO })).find(
        (r: any) => r.run_id === runId,
      ) as any;
    expect(await find()).toMatchObject({ state: 'applied', can_undo: true, was_undone: false });
    await undo(runId);
    expect(await find()).toMatchObject({ state: 'applied', can_undo: false, was_undone: true });
    const history = await repairHistory(runtime, { tenantId: T, coCode: CO });
    expect(history.find((r: any) => r.state === 'undone')).toMatchObject({ undoes_run_id: runId });
  });
});

(RUN ? describe : describe.skip)('Data Refresh undo of Approval Adj', () => {
  const owner = new PrismaClient({
    datasources: { db: { url: process.env.MIGRATE_DATABASE_URL ?? '' } },
  });
  const runtime = new PrismaClient();
  const tenant = 'refresh-undo-approval-db';
  const scopeA = { tenantId: tenant, coCode: CO, lcCode: LC, coYear: YEAR };
  const exec = (sql: string, ...p: unknown[]) =>
    withTenant(owner, tenant, (tx: any) => tx.$executeRawUnsafe(sql, tenant, ...p));
  const query = <R = any>(sql: string, ...p: unknown[]): Promise<R[]> =>
    withTenant(owner, tenant, (tx: any) => tx.$queryRawUnsafe(sql, tenant, ...p));
  const wipe = async () => {
    const tables: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
      `SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    await withTenant(owner, tenant, async (tx: any) => {
      await tx.$executeRawUnsafe(`SET LOCAL "app.allow_repair_purge"='on'`);
      for (const { table_name } of tables)
        await tx.$executeRawUnsafe(`DELETE FROM "${table_name}" WHERE tenant_id=$1`, tenant);
    });
  };
  const flags = () =>
    query(
      `SELECT 'APR' k, "TAG_NO" tag, "ISU_REC" f FROM "APR_DETL" WHERE tenant_id=$1 AND "BOOK_NAME"='APR ISU'
       UNION ALL SELECT 'BAR', "TAG_NO", "APR_ISU" FROM "BAR_DETL" WHERE tenant_id=$1 ORDER BY 1,2`,
    );
  beforeAll(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(FROZEN);
    assertIsolatedTestDatabase();
  });
  beforeEach(async () => {
    await wipe();
    // One approval issue nobody has consumed (flag N, tag out on approval but flagged blank) and one stale Y.
    await exec(
      `INSERT INTO "APR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","OLD_SRNO","BOOK_NAME","TAG_NO","VCH_SRNO","ISU_REC")
       VALUES ($1,'01','01',$2,'TUR','00001',1,1,'APR ISU','AT1',1,'Y'),($1,'01','01',$2,'TUR','00001',2,2,'APR ISU','AT2',2,NULL)`,
      YEAR,
    );
    await exec(
      `INSERT INTO "BAR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","TAG_NO","VCH_SRNO","APR_ISU")
       VALUES ($1,'01','01',$2,'TGN','00001',1,'AT1',1,'Y'),($1,'01','01',$2,'TGN','00001',2,'AT2',2,NULL)`,
      YEAR,
    );
  });
  afterAll(async () => {
    await wipe();
    await runtime.$disconnect();
    await owner.$disconnect();
    vi.useRealTimers();
  });
  const apply = async () => {
    const p = await previewRepair(runtime, 'approval-reconcile', scopeA, 'u');
    await applyRepair(runtime, 'approval-reconcile', scopeA, {
      previewHash: p.previewHash,
      operator: 'u',
    });
    const [run] = await query(
      `SELECT row_id::text id FROM "data_repair_run" WHERE tenant_id=$1 AND state='applied' ORDER BY row_id DESC LIMIT 1`,
    );
    return run.id as string;
  };

  it('puts the flags back, a NULL as NULL, and refuses once a flag changed since', async () => {
    const before = await flags();
    const runId = await apply();
    expect(await flags()).not.toEqual(before);
    const result = await undoRun(runtime, runId, scopeA, { operator: 'u' });
    expect(result.restored.map((d) => d.table).sort()).toEqual(['APR_DETL', 'BAR_DETL']);
    expect(await flags()).toEqual(before);

    const again = await apply();
    await exec(`UPDATE "BAR_DETL" SET "APR_ISU"='N' WHERE tenant_id=$1 AND "TAG_NO"='AT2'`);
    await expect(undoRun(runtime, again, scopeA, { operator: 'u' })).rejects.toMatchObject({
      code: 'changed-since',
    });
  });

  it('needs no reason, password or backup: Approval Adj is not a destructive repair', async () => {
    const runId = await apply();
    await expect(undoRun(runtime, runId, scopeA, { operator: 'u' })).resolves.toMatchObject({
      operationId: 'approval-reconcile',
    });
  });
});
