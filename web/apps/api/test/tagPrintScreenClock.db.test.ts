// B37 (WP-X3): the Tag Print stock list filters STK_DATE by today in the shop, not the UTC/database day. Just after
// midnight in India the business day has advanced while the UTC day has not, so a tag stocked "today" must still be
// listed. The suite pins TZ=UTC (vitest.config.ts); tagPrintStock reads the day through Intl in the business zone, so
// the process zone does not matter — the clock is frozen at 00:53:45 IST on 1 December 2026 (19:23 UTC, 30 November).
import { PrismaClient, withTenant } from '@datacare/db';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { tagPrintStock } from '../src/modules/stock/tagPrintScreen.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

const RUN = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const d = RUN ? describe : describe.skip;

const T = 'tag-print-clock';
const CO = '01';
const LC = '01';
const YEAR = '2026-2027';
const SAVE_AT = new Date('2026-11-30T19:23:45.678Z'); // 00:53:45 IST on 1 December 2026

d('Tag Print stock list uses today in the shop (B37)', () => {
  const owner = new PrismaClient({
    datasources: {
      db: { url: process.env.MIGRATE_DATABASE_URL ?? process.env.DATABASE_URL ?? '' },
    },
  });
  const runtime = new PrismaClient();
  const exec = (sql: string, ...p: unknown[]) =>
    withTenant(owner, T, (tx: any) => tx.$executeRawUnsafe(sql, ...p));
  const wipe = async () => {
    for (const { table_name } of (await owner.$queryRawUnsafe(
      `SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
    )) as Array<{ table_name: string }>)
      await owner.$executeRawUnsafe(`DELETE FROM "${table_name}" WHERE tenant_id=$1`, T);
  };
  // A BAR_DETL tag with a stock date, made available by one MAIN_STOCK '+' row.
  const tag = async (tagNo: string, stkDate: string) => {
    await exec(
      `INSERT INTO "BAR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","IT_CODE","TAG_NO","VCH_SRNO","STK_DATE","ITM_NWT")
       VALUES ($1,$2,$3,$4,'TOP','00001',1,'TPGL',$5,1,$6,10)`,
      T,
      CO,
      LC,
      YEAR,
      tagNo,
      stkDate,
    );
    await exec(
      `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","IT_CODE","TAG_NO","VCH_SRNO","ITM_SIGN","ITM_NWT")
       VALUES ($1,$2,$3,$4,'TOP','00001','TPGL',$5,1,'+',10)`,
      T,
      CO,
      LC,
      YEAR,
      tagNo,
    );
  };

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    await wipe();
    await seedCompany(runtime, T, CO, { coName: 'Tag Print Clock', lcCode: LC });
    await exec(
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE") VALUES ($1,'01','TPGL','Gold Tag','G','TPG')`,
      T,
    );
    await exec(
      `INSERT INTO "GROUP_MAST"(tenant_id,"CO_CODE","GR_CODE","GR_NAME") VALUES ($1,'01','TPG','Gold')`,
      T,
    );
    await tag('TODAY', '2026-12-01'); // today in the shop
    await tag('YESTERDAY', '2026-11-30'); // already the UTC day
    await tag('TOMORROW', '2026-12-02'); // not yet in stock
  }, 120_000);
  afterEach(() => vi.useRealTimers());
  afterAll(async () => {
    if (RUN) await wipe();
    await runtime.$disconnect();
    await owner.$disconnect();
  });

  it("lists a tag stocked today in the shop though the UTC day is still yesterday, and hides tomorrow's", async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(SAVE_AT);
    const rows = await tagPrintStock(
      runtime,
      { tenantId: T, coCode: CO, lcCode: LC, coYear: YEAR },
      {},
    );
    expect(rows.map((r) => r.tagNo).sort()).toEqual(['TODAY', 'YESTERDAY']);
  });
});
