import { readFileSync } from 'node:fs';
import { PrismaClient, withTenant } from '@datacare/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { createPurchase } from '../src/modules/purchase/purchase.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * V16-04: the desktop tells the cash purchase party by its code 00050 alone (TR_PURC.cs:11590-11604, :13285, :15087-15090,
 * :15271) and its new company copies the account from the installer chart (MS_YEAR.cs:1515-1520, :1560: AC_CODE below 101;
 * AC_MAST.json 00050). A company the web provisioned had no such account, so its cash purchase rules never applied.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const PROV = 'v1604-cash-provision';
const SALE = 'v1604-cash-purchase';
const DESKTOP_COLUMNS = {
  AC_NAME: 'CASH PURCHASE A/C',
  AC_SHORT: '',
  AC_GR: '05',
  AC_MAIN_GR: '1',
  AC_GST_TYPE: 'L',
  AC_TYPE: 'A',
  DATA_TRFR: 'N',
  VISIT_TRAN: 'AC',
  APP_TRFR: 'N',
};
const migration = readFileSync(
  new URL(
    '../../../packages/db/prisma/migrations/20261222150000_cash_purchase_account/migration.sql',
    import.meta.url,
  ),
  'utf8',
);
const migrationInsert = (() => {
  const body = migration
    .split('\n')
    .filter((l) => !/^\s*--/.test(l))
    .join('\n');
  const start = body.indexOf('INSERT INTO "AC_MAST"');
  return body.slice(start, body.indexOf(';', start));
})();

(enabled ? describe : describe.skip)('V16-04 cash purchase account 00050', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  const wipe = async (tenant: string) => {
    const tables: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
      `SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    await withTenant(owner, tenant, async (tx: any) => {
      await tx.$executeRawUnsafe(`SET LOCAL "app.allow_repair_purge"='on'`);
      for (const { table_name } of tables)
        await tx.$executeRawUnsafe(`DELETE FROM "${table_name}" WHERE tenant_id=$1`, tenant);
    });
  };
  const exec = (tenant: string, sql: string, ...args: unknown[]) =>
    withTenant(owner, tenant, (tx: any) => tx.$executeRawUnsafe(sql, tenant, ...args));
  const query = (tenant: string, sql: string, ...args: unknown[]): Promise<any[]> =>
    withTenant(owner, tenant, (tx: any) => tx.$queryRawUnsafe(sql, tenant, ...args));
  const cashRows = (tenant: string, co: string) =>
    query(
      tenant,
      `SELECT "LC_CODE","AC_NAME","AC_SHORT","AC_GR","AC_MAIN_GR","AC_GST_TYPE","AC_TYPE","DATA_TRFR","VISIT_TRAN","APP_TRFR"
         FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "AC_CODE"='00050'`,
      co,
    );

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe(PROV);
    await wipe(SALE);
  });
  afterAll(async () => {
    if (owner) {
      await wipe(PROV);
      await wipe(SALE);
    }
    await runtime?.$disconnect();
    await owner?.$disconnect();
  });

  it('provisioning creates 00050 with the columns of the installer account, once', async () => {
    await seedCompany(runtime, PROV, '81');
    expect(await cashRows(PROV, '81')).toEqual([{ LC_CODE: '01', ...DESKTOP_COLUMNS }]);
    await seedCompany(runtime, PROV, '81');
    expect(await cashRows(PROV, '81')).toHaveLength(1);
  });

  it('the migration adds 00050 to a company provisioned before, once, and leaves others alone', async () => {
    await seedCompany(runtime, PROV, '82');
    await seedCompany(runtime, PROV, '83');
    // '82' was provisioned before: no 00050. '83' has one the operator renamed: left as it is.
    await exec(
      PROV,
      `DELETE FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"='82' AND "AC_CODE"='00050'`,
    );
    await exec(
      PROV,
      `UPDATE "AC_MAST" SET "AC_NAME"='COUNTER PURCHASE' WHERE tenant_id=$1 AND "CO_CODE"='83' AND "AC_CODE"='00050'`,
    );
    const run = () =>
      withTenant(runtime, PROV, (tx: any) =>
        tx.$executeRawUnsafe(migrationInsert),
      ) as Promise<number>;
    expect(Number(await run())).toBe(1);
    expect(await cashRows(PROV, '82')).toEqual([{ LC_CODE: '01', ...DESKTOP_COLUMNS }]);
    expect((await cashRows(PROV, '83')).map((r) => r.AC_NAME)).toEqual(['COUNTER PURCHASE']);
    expect(Number(await run())).toBe(0);
    // Run by a migration role that sees every tenant (FORCE ROW LEVEL SECURITY).
    expect(migration).toContain('rolsuper OR rolbypassrls');
    expect(migration).toContain('SET LOCAL row_security=off;');
  });

  it('a purchase from 00050 in a new company is paid in full in cash (TR_PURC.cs:15087-15092)', async () => {
    const y = new Date().getMonth() >= 3 ? new Date().getFullYear() : new Date().getFullYear() - 1;
    const scope = {
      ...{ tenantId: SALE, coCode: '01', lcCode: '01', coYear: `${y}-${y + 1}`, coBook: 'PR' },
    };
    await seedCompany(runtime, SALE, '01', { lcCode: '01' });
    await exec(
      SALE,
      `INSERT INTO "GROUP_MAST"(tenant_id,"CO_CODE","GR_CODE","GR_NAME","PURC_AC") VALUES ($1,'01','V16','Gold','PURCHASE')`,
    );
    await exec(
      SALE,
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE","RATE_TYPE") VALUES ($1,'01','V16G','Gold','G','V16','G')`,
    );
    const saved = await createPurchase(
      runtime,
      {
        scope,
        ...{
          acCode: '00050',
          acName: 'RAMESH SONI',
          taxRatePct: 0,
          interState: false,
          vchDate: `${y}-06-15`,
          userId: 'T',
        },
      } as any,
      [
        {
          ...{ itCode: 'V16G', metal: 'G', pcs: 1, grossWt: 10, netWt: 10, withStock: 'Y' },
          ...{ rate: 6000, metalAmount: 60000 },
        },
      ] as any,
    );
    const [bill] = await query(
      SALE,
      `SELECT "AC_NAME" name,"TOT_AMT"::float tot,"CASH_AMT"::float cash,"BILL_OS"::float os
         FROM "PR_DATA" WHERE tenant_id=$1 AND "VCH_NO"=$2`,
      String(saved.vchNo).padStart(5, '0'),
    );
    expect(bill).toEqual({ name: 'RAMESH SONI', tot: 60000, cash: 60000, os: 0 });
    const legs = await query(
      SALE,
      `SELECT sum("DR_AMT")::float dr,sum("CR_AMT")::float cr FROM "AC_DATA" WHERE tenant_id=$1 AND "AC_CODE"=$2`,
      '00050',
    );
    expect(legs).toEqual([{ dr: 60000, cr: 60000 }]);
  });
});
