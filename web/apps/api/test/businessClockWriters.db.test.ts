// A server east of UTC (the suite pins TZ=UTC in vitest.config.ts): move the process to India Standard Time before
// anything builds a Date. Node re-reads TZ when it changes.
process.env.TZ = 'Asia/Kolkata';

import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { PrismaClient, withTenant } from '@datacare/db';
import { postContra } from '../src/modules/finance/contra.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * B37 / B41: a voucher saved just after midnight IST keeps the operator's date and wall clock in every column.
 * Desktop stores the PC's local wall-clock `Now` (TR_SALE.cs:15331) next to the voucher date. Expected values are
 * written from that rule, not read back from the writer. Synthetic data only.
 */
const RUN = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const d = RUN ? describe : describe.skip;

const T = 'business-clock-db';
const CO = '01';
const LC = '01';

d('business time zone on a server in Asia/Kolkata', () => {
  const owner = new PrismaClient({
    datasources: {
      db: { url: process.env.MIGRATE_DATABASE_URL ?? process.env.DATABASE_URL ?? '' },
    },
  });
  const runtime = new PrismaClient();
  const y =
    new Date().getMonth() + 1 >= 4 ? new Date().getFullYear() : new Date().getFullYear() - 1;
  const scope = { tenantId: T, coCode: CO, lcCode: LC, coYear: `${y}-${y + 1}`, coBook: 'CON' };
  const query = <R = any>(sql: string, ...p: unknown[]): Promise<R[]> =>
    withTenant(owner, T, (tx: any) => tx.$queryRawUnsafe(sql, ...p));
  const wipe = async () => {
    const tables: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
      `SELECT DISTINCT table_name FROM information_schema.columns
        WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    await withTenant(owner, T, async (tx: any) => {
      await tx.$executeRawUnsafe(`SET LOCAL "app.allow_repair_purge"='on'`);
      for (const { table_name } of tables)
        await tx.$executeRawUnsafe(`DELETE FROM "${table_name}" WHERE tenant_id=$1`, T);
    });
  };
  const stored = async (vchNo: string) => ({
    header: await query(
      `SELECT "VCH_DATE"::text d,"VCH_TIME"::text t FROM "CONTRA_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='CON' AND "VCH_NO"=$2 LIMIT 1`,
      T,
      vchNo,
    ),
    ledger: await query(
      `SELECT "VCH_DATE"::text d,"ENTRY_TIME"::text t FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='CON' AND "VCH_NO"=$2`,
      T,
      vchNo,
    ),
  });
  const lines = [
    { crdr: 'DR' as const, acCode: 'BCBANK', amount: 10 },
    { crdr: 'CR' as const, acCode: 'BCCASH', amount: 10 },
  ];

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    expect(new Date(2026, 0, 1).getTimezoneOffset()).toBe(-330);
    await wipe();
    await seedCompany(runtime, T, CO);
    for (const code of ['BCBANK', 'BCCASH'])
      await withTenant(owner, T, (tx: any) =>
        tx.$executeRawUnsafe(
          `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR") VALUES ($1,$2,$3,$4,$4,'10')`,
          T,
          CO,
          LC,
          code,
        ),
      );
  }, 120_000);

  afterEach(() => vi.useRealTimers());
  afterAll(async () => {
    if (RUN) await wipe();
    await owner.$disconnect();
    await runtime.$disconnect();
  });

  it('stores a typed date and the business wall clock at 00:53 IST (B41, B37)', async () => {
    // 00:53:45 IST on 1 Dec is 19:23:45 UTC on 30 Nov.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(`${y}-11-30T19:23:45.000Z`));
    const r = await postContra(runtime, {
      scope,
      mainUser: 'tz',
      vchDate: `${y}-12-01`,
      lines,
    });
    vi.useRealTimers();
    const rows = await stored(String((r as any).vchNo).padStart(5, '0'));
    expect(rows.header).toEqual([{ d: `${y}-12-01`, t: `${y}-12-01 00:53:45` }]);
    expect(rows.ledger.length).toBe(2);
    for (const l of rows.ledger) {
      expect(l.d).toBe(`${y}-12-01`);
      expect(l.t).toBe(`${y}-12-01 00:53:45`);
    }
  });

  it('defaults a missing date to today in the business zone, not the UTC day (B40)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(`${y}-11-30T19:23:45.000Z`));
    const r = await postContra(runtime, { scope, mainUser: 'tz', lines });
    vi.useRealTimers();
    const rows = await stored(String((r as any).vchNo).padStart(5, '0'));
    expect(rows.header).toEqual([{ d: `${y}-12-01`, t: `${y}-12-01 00:53:45` }]);
  });
});
