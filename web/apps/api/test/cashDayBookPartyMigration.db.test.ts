import { readFileSync } from 'node:fs';
import { PrismaClient, withTenant } from '@datacare/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { postPayment, postReceipt } from '../src/modules/finance/cashBank.js';
import { cashBankReport } from '../src/modules/reports/cashBankReport.js';
import { cashBankPrintData } from '../src/modules/reports/cashBankPrintData.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * CRC-088, CPY-085, migration 20261222130000_cash_day_book_party. Cash_Rojmel's cash row is `A.AC_CODE,B.AC_CODE`, the
 * party then the cash account (Ac_Rojmel.cs:181, :187); the web stored the two the other way round. The rows of vouchers
 * saved the old way must become what a save writes now, and no other day-book row may move: not the kasar pair, not a bank
 * voucher (whose type 04 is a kasar row), and nothing on a second run.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'cash-daybook-mig';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const YEAR = `${startYear}-${startYear + 1}`;
const DAY = `${startYear}-06-15`;
const sql = readFileSync(
  new URL(
    '../../../packages/db/prisma/migrations/20261222130000_cash_day_book_party/migration.sql',
    import.meta.url,
  ),
  'utf8',
).replace(/^\s*--.*$/gm, '');
const update = /UPDATE "ROJ_MEL_DATA"[\s\S]*?;/.exec(sql)![0].replace(/;$/, '');
const preflight = /DO \$preflight\$[\s\S]*?\n\$preflight\$;/.exec(sql)![0].replace(/;$/, '');

(enabled ? describe : describe.skip)('the cash day-book row migration', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  const query = <T = Record<string, any>>(text: string, ...params: unknown[]) =>
    owner.$queryRawUnsafe(text, ...params) as Promise<T[]>;
  const wipe = async () => {
    const rows = await query<{ table_name: string }>(
      `SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    for (const row of rows)
      await owner.$executeRawUnsafe(`DELETE FROM "${row.table_name}" WHERE tenant_id=$1`, tenantId);
  };
  const run = () => withTenant(runtime, tenantId, (tx: any) => tx.$executeRawUnsafe(update));
  const dayBook = () =>
    query(
      `SELECT to_jsonb(r) j FROM "ROJ_MEL_DATA" r WHERE tenant_id=$1 ORDER BY "CO_BOOK","LEDR_KEY"`,
      tenantId,
    );

  const reports = async () => {
    const scope = { tenantId, coCode: '01', lcCode: '01', coYear: YEAR };
    const period = { fromDate: DAY, toDate: DAY };
    return [
      await cashBankReport(runtime, scope as any, { ...period, partyCode: 'CASH' } as any),
      await cashBankPrintData(runtime, scope as any, { ...period, partyCode: 'CASH' } as any),
    ] as any[];
  };

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe();
    await seedCompany(runtime, tenantId, '01');
    await owner.$executeRawUnsafe(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR") VALUES ($1,'01','01','CUST01','A CUSTOMER','10')`,
      tenantId,
    );
    const common = {
      partyAc: 'CUST01',
      partyName: 'A CUSTOMER',
      amount: 500,
      kasar: 5,
      vchDate: DAY,
    };
    const scope = (coBook: string) => ({
      tenantId,
      coCode: '01',
      lcCode: '01',
      coYear: YEAR,
      coBook,
    });
    await postReceipt(runtime, { ...common, scope: scope('RCT'), mode: 'cash' });
    await postPayment(runtime, { ...common, scope: scope('PAY'), mode: 'cash' });
    await postReceipt(runtime, { ...common, scope: scope('BKR'), mode: 'bank' });
    await postPayment(runtime, { ...common, scope: scope('BKP'), mode: 'bank' });
  });
  afterAll(async () => {
    if (owner) await wipe();
    await runtime?.$disconnect();
    await owner?.$disconnect();
  });

  it('refuses to run without complete tenant visibility', async () => {
    await expect(runtime.$executeRawUnsafe(preflight)).rejects.toThrow(
      'cash day book backfill requires a migration role with complete tenant visibility',
    );
    await expect(owner.$executeRawUnsafe(preflight)).resolves.toBeDefined();
  });

  it('turns the two old cash rows into what a save writes now, and nothing else', async () => {
    const wanted = await dayBook();
    const shown = await reports();
    expect(shown[0]!.rows.length).toBeGreaterThan(0);
    // 3 rows for each cash voucher, 4 for each bank voucher.
    expect(wanted).toHaveLength(14);
    expect(await run()).toBe(0);
    const old = await owner.$executeRawUnsafe(
      `UPDATE "ROJ_MEL_DATA" SET "AC_CODE"='CASH',"LD_CODE"='CUST01' WHERE tenant_id=$1
        AND (("CO_BOOK"='RCT' AND substring("LEDR_KEY" from 22 for 2)='01')
          OR ("CO_BOOK"='PAY' AND substring("LEDR_KEY" from 22 for 2)='04'))`,
      tenantId,
    );
    expect(old).toBe(2);
    // Older desktop builds stored the rows this way too, so an imported shop brings them: the Cash Bank report, its zoom
    // keys and its print read AC_DATA and the voucher, never these two codes.
    expect(await reports()).toEqual(shown);
    expect(await run()).toBe(2);
    expect(await dayBook()).toEqual(wanted);
    expect(await run()).toBe(0);
  });
});
