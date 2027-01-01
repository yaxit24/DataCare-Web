import { PrismaClient } from '@datacare/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { backupCompany, restoreCompany } from '../src/modules/ops/backup.js';
import {
  saveShopConfigTx,
  shopConfigHistoryTx,
  shopConfigTx,
  undoShopConfigTx,
} from '../src/modules/shopConfig/shopConfig.js';
import { withTxBudget, type Tx } from '../src/modules/shared/txBudget.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const A = { tenantId: 's9a-shop-a', coCode: '01' };
const A2 = { ...A, coCode: '02' };
const B = { tenantId: 's9a-shop-b', coCode: '01' };

(enabled ? describe : describe.skip)('S9a: what a shop has its own way', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;

  const as = <T>(scope: typeof A, work: (tx: Tx) => Promise<T>) =>
    withTxBudget(runtime as never, scope.tenantId, 'voucher', work as never) as Promise<T>;
  const save = (scope: typeof A, kind: string, key: string, value: unknown, expectedVersion = 0) =>
    as(scope, (tx) =>
      saveShopConfigTx(tx, scope, { kind, key, value, expectedVersion, operator: 'OWNER' }),
    );
  const messages = async (scope: typeof A) =>
    Object.fromEntries(await as(scope, (tx) => shopConfigTx(tx, scope, 'message')));
  const history = (scope: typeof A) => as(scope, (tx) => shopConfigHistoryTx(tx, scope));
  const wipe = () =>
    owner.$transaction(async (tx: any) => {
      await tx.$executeRawUnsafe(`SET LOCAL "app.allow_repair_purge" = 'on'`);
      for (const table of [
        'shop_config',
        'shop_config_log',
        'print_layout',
        'AC_MAST',
        'CO_SET',
        'CO_MAST',
        'company_backup_run',
      ])
        await tx.$executeRawUnsafe(
          `DELETE FROM "${table}" WHERE tenant_id IN ($1,$2)`,
          A.tenantId,
          B.tenantId,
        );
    });

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe();
    for (const { tenantId, coCode } of [A, A2, B])
      await owner.$executeRawUnsafe(
        `INSERT INTO "CO_MAST"(tenant_id,"CO_CODE","CO_NAME","LC_CODE") VALUES ($1,$2,'S9A TEST','00')`,
        tenantId,
        coCode,
      );
    await owner.$executeRawUnsafe(
      `INSERT INTO "CO_SET"(tenant_id,"CO_CODE","FINE_STK_TYPE","IP_WITH_PC","THEME") VALUES ($1,'01','F','A',1)`,
      A.tenantId,
    );
  });
  afterAll(async () => {
    await wipe();
    await owner.$disconnect();
    await runtime.$disconnect();
  });

  it('is empty for a shop that changed nothing, and a change is seen by its own company only', async () => {
    expect(await messages(A)).toEqual({});
    expect(await save(A, 'message', 'bill-thanks', { text: 'Thank you' })).toBe(1);
    expect(await messages(A)).toEqual({
      'bill-thanks': { value: { text: 'Thank you' }, version: 1 },
    });
    expect(await messages(A2)).toEqual({});
    expect(await messages(B)).toEqual({});
    expect(await history(B)).toEqual([]);
  });

  it('refuses what does not fit and a screen that is no longer up to date, and writes nothing then', async () => {
    const before = await history(A);
    await expect(save(A, 'message', 'x', { text: 1 })).rejects.toThrow('not valid');
    await expect(save(A, 'formula', 'x', { text: 'x' })).rejects.toThrow('not known');
    await expect(save(A, 'message', 'bill-thanks', { text: 'Late' })).rejects.toMatchObject({
      statusCode: 409,
    });
    expect(await history(A)).toEqual(before);
  });

  it('keeps who changed what, and takes a change back as a new one', async () => {
    expect(await save(A, 'message', 'bill-thanks', { text: 'Come again' }, 1)).toBe(2);
    const [last] = await history(A);
    expect(last).toMatchObject({
      version: 2,
      before: { text: 'Thank you' },
      after: { text: 'Come again' },
      changedBy: 'OWNER',
    });
    const undo = (id: string) => as(A, (tx) => undoShopConfigTx(tx, A, id, 'OWNER'));
    expect(await undo(last!.id)).toBe(3);
    expect((await messages(A))['bill-thanks']).toEqual({
      value: { text: 'Thank you' },
      version: 3,
    });
    expect(await history(A)).toHaveLength(3);
    await expect(undo(last!.id)).rejects.toMatchObject({ statusCode: 409 });

    // Taking it away gives the standard again; that can be taken back too.
    expect(await save(A, 'message', 'bill-thanks', null, 3)).toBe(4);
    expect(await messages(A)).toEqual({});
    expect(await undo((await history(A))[0]!.id)).toBe(5);
    expect((await messages(A))['bill-thanks']).toEqual({
      value: { text: 'Thank you' },
      version: 5,
    });
    // Another shop cannot take it back.
    const { id } = (await history(A))[0]!;
    await expect(as(B, (tx) => undoShopConfigTx(tx, B, id, 'OWNER'))).rejects.toMatchObject({
      statusCode: 404,
    });
  });

  it('lets only one of two screens save the same setting', async () => {
    const both = await Promise.allSettled([
      save(A, 'message', 'race', { text: 'one' }),
      save(A, 'message', 'race', { text: 'two' }),
    ]);
    expect(both.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
  });

  it('has room for twenty own fields at one place', async () => {
    const field = (order: number) => ({ label: `Field ${order}`, type: 'text', order, show: [] });
    for (let n = 1; n <= 20; n++) await save(A, 'own-field', `party/f${n}`, field(n));
    await expect(save(A, 'own-field', 'party/f21', field(21))).rejects.toThrow('at most 20');
    await save(A, 'own-field', 'item/f1', field(1));
    await save(A, 'own-field', 'party/f1', { ...field(1), label: 'Changed' }, 1);
  });

  it('leaves out a row this program cannot read', async () => {
    await owner.$executeRawUnsafe(
      `INSERT INTO "shop_config"(tenant_id,"CO_CODE","kind","key","value") VALUES ($1,'01','tag-pattern','*','{"later":1}')`,
      B.tenantId,
    );
    expect((await as(B, (tx) => shopConfigTx(tx, B, 'tag-pattern'))).size).toBe(0);
  });

  it('never lets the history or a print that was live be changed', async () => {
    const run = (sql: string) => as(A, (tx) => tx.$executeRawUnsafe(sql));
    await expect(run(`UPDATE "shop_config_log" SET "changed_by"='X'`)).rejects.toThrow(
      'append-only',
    );
    await expect(run(`DELETE FROM "shop_config_log"`)).rejects.toThrow('append-only');
    const layout = (version: number, state: string) =>
      run(
        `INSERT INTO "print_layout"(tenant_id,"CO_CODE","layout","version","base_version","patch","state")
         VALUES ('${A.tenantId}','01','bill',${version},'1','{"Text1":{"left":2}}','${state}')`,
      );
    await layout(1, 'live');
    await expect(run(`UPDATE "print_layout" SET "patch"='{}'`)).rejects.toThrow(
      'permission denied',
    );
    await expect(layout(2, 'live')).rejects.toThrow(/print_layout_one_live|tenant_id.*layout/);
    await run(`UPDATE "print_layout" SET "state"='old'`);
    await layout(2, 'live');
  });

  it('goes into the backup and comes back with it; the history stays as it is', async () => {
    await owner.$executeRawUnsafe(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","custom")
       VALUES ($1,'01','00','P1','PARTY','{"anniversary":"2026-02-14"}')`,
      A.tenantId,
    );
    const document = await backupCompany(runtime, A.tenantId, '01');
    const thanks = (await messages(A))['bill-thanks']!;
    await save(A, 'message', 'bill-thanks', { text: 'After the backup' }, thanks.version);
    await owner.$executeRawUnsafe(
      `UPDATE "AC_MAST" SET "custom"='{}' WHERE tenant_id=$1`,
      A.tenantId,
    );
    await owner.$executeRawUnsafe(`DELETE FROM "print_layout" WHERE tenant_id=$1`, A.tenantId);
    const before = await history(A);

    await restoreCompany(runtime, { tenantId: A.tenantId, companyCode: '01' }, document, {
      mode: 'replace',
    });
    expect((await messages(A))['bill-thanks']).toEqual(thanks);
    expect(
      await owner.$queryRawUnsafe(
        `SELECT "custom",(SELECT count(*)::int FROM "print_layout" WHERE tenant_id=$1) layouts FROM "AC_MAST" WHERE tenant_id=$1`,
        A.tenantId,
      ),
    ).toEqual([{ custom: { anniversary: '2026-02-14' }, layouts: 2 }]);
    expect(await history(A)).toEqual(before);
    // The next change still gets a number that was never used.
    const next = await save(A, 'message', 'bill-thanks', { text: 'Next' }, thanks.version);
    expect(next).toBe(thanks.version + 2);
  }, 60_000);
});
