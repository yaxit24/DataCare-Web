import { PrismaClient } from '@datacare/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { gstReport } from '../src/modules/reports/gstReport.js';
import { salesReturnRegister } from '../src/modules/reports/reports4.js';
import { createSale } from '../src/modules/sales/sales.js';
import { createSaleReturn } from '../src/modules/sales/salesReturn.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * B433 (WEB-CHANGE, decided by the Mac, 1 Jan 2027): the HSN section takes a credit note's GST off with its goods. The
 * desktop reads RTN_IT_TAX_AMT for it (RP_GST.cs:2719), a column its Sales Return never fills, so it took the goods off and
 * left their GST in: 36,000 at 3 % beside 1,800. The web works the lines' GST out of the note's own stored tax.
 */
const RUN = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const TENANT = 'b433-hsn-credit-note';
const scope = (coBook: string) => ({
  ...{ tenantId: TENANT, coCode: '01', lcCode: '01', coYear: '2026-2027', coBook },
});
const line = (itCode: string, wt: number, rate = 6000) => ({
  ...{ itCode, tagNo: 'N', pcs: 1, grossWt: wt, netWt: wt, touch: 100, rate },
});

(RUN ? describe : describe.skip)('B433 the HSN section and the GST of a credit note', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  const exec = (q: string, ...p: unknown[]) => owner.$executeRawUnsafe(q, ...p);
  const wipe = async () => {
    const tables: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
      `SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    for (const { table_name } of tables)
      await exec(`DELETE FROM "${table_name}" WHERE tenant_id=$1`, TENANT);
  };
  const party = (acCode: string, interState: boolean) => ({ acCode, acName: acCode, interState });
  const LOCAL = party('B433L', false);
  const OUTSIDE = party('B433I', true);
  const sell = (who: typeof LOCAL, vchDate: string, ...lines: ReturnType<typeof line>[]) =>
    createSale(
      runtime,
      { scope: scope('SL'), ...who, vchDate, taxRatePct: 3, taxCode: '10' } as any,
      lines as any,
    );
  const takeBack = (
    who: typeof LOCAL,
    vchDate: string,
    lines: ReturnType<typeof line>[],
    taxRatePct = 3,
  ) =>
    createSaleReturn(
      runtime,
      { scope: scope('346'), mainUser: 'counter', ...who, vchDate, taxRatePct } as any,
      lines as any,
    );
  const hsn = async (month: string) => {
    const report = await gstReport(runtime, {
      ...{ tenantId: TENANT, coCode: '01', lcCode: '01', coYear: '2026-2027' },
      ...{ view: 'gstr1', section: 'HSN', fromDate: `${month}-01`, toDate: `${month}-28` },
    } as any);
    return (report.rows as any[]).map((r) => [
      ...[r.hsn, r.taxableValue, r.totalValue, r.igstAmount, r.cgstAmount, r.sgstAmount],
    ]);
  };

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe();
    await seedCompany(runtime, TENANT, '01');
    await exec(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR","AC_GST_TYPE")
       VALUES ($1,'01','01','B433L','LOCAL CUSTOMER','10','L'),($1,'01','01','B433I','OUTSIDE CUSTOMER','10','I')`,
      TENANT,
    );
    await exec(
      `UPDATE "ITEM_MAST" SET "HSN_CODE"=CASE "IT_CODE" WHEN '999' THEN '7113' ELSE '7106' END
        WHERE tenant_id=$1 AND "IT_CODE" IN ('999','FSL')`,
      TENANT,
    );
  }, 120_000);
  afterAll(async () => {
    if (owner) await wipe();
    await runtime?.$disconnect();
    await owner?.$disconnect();
  });

  it('a sale of 60,000 and a note of 24,000 in one month read 36,000 with 1,080', async () => {
    await sell(LOCAL, '2026-05-10', line('999', 10));
    await takeBack(LOCAL, '2026-05-20', [line('999', 4)]);
    expect(await hsn('2026-05')).toEqual([
      ['7113', '36000.00', '37080.00', '0.00', '540.00', '540.00'],
    ]);
  });

  it('a note in a month without its sale is a minus line, in IGST for a party outside the state', async () => {
    await takeBack(LOCAL, '2026-06-05', [line('999', 4)]);
    expect(await hsn('2026-06')).toEqual([
      ['7113', '-24000.00', '-24720.00', '0.00', '-360.00', '-360.00'],
    ]);
    await takeBack(OUTSIDE, '2026-07-05', [line('999', 4)]);
    expect(await hsn('2026-07')).toEqual([
      ['7113', '-24000.00', '-24720.00', '-720.00', '0.00', '0.00'],
    ]);
  });

  it('a note of two HSN codes shares its tax by the value of the lines, to the last paisa', async () => {
    await takeBack(OUTSIDE, '2026-08-05', [line('999', 1, 1001), line('FSL', 1, 2003)]);
    const headers = (await owner.$queryRawUnsafe(
      `SELECT "TAX_AMT"::float tax FROM "SL_DATA" WHERE tenant_id=$1 AND "VCH_DATE"='2026-08-05'`,
      TENANT,
    )) as Array<{ tax: number }>;
    expect(headers).toEqual([{ tax: 90.12 }]);
    const rows = await hsn('2026-08');
    // 1,001 x 3 % = 30.03; 2,003 x 3 % = 60.09.
    expect(rows.map((r) => [r[0], r[1], r[3]])).toEqual([
      ['7106', '-2003.00', '-60.09'],
      ['7113', '-1001.00', '-30.03'],
    ]);
  });

  it('three equal lines of a note whose tax does not divide still add up to it', async () => {
    const third = line('999', 1, 1000);
    await takeBack(OUTSIDE, '2026-10-05', [third, line('FSL', 1, 1000), third]);
    const rows = await hsn('2026-10');
    expect(rows.map((r) => [r[0], r[3]])).toEqual([
      ['7106', '-30.00'],
      ['7113', '-60.00'],
    ]);
    await exec(
      `UPDATE "SL_DATA" SET "TAX_AMT"=10,"IGST_TAX"=10 WHERE tenant_id=$1 AND "VCH_DATE"='2026-10-05'`,
      TENANT,
    );
    // 10.00 over three lines: 3.33, 3.34 (the FSL line) and 3.33.
    expect((await hsn('2026-10')).map((r) => [r[0], r[3]])).toEqual([
      ['7106', '-3.34'],
      ['7113', '-6.66'],
    ]);
  });

  it('a note without tax takes no GST off', async () => {
    await takeBack(LOCAL, '2026-09-05', [line('999', 4)], 0);
    expect(await hsn('2026-09')).toEqual([
      ['7113', '-24000.00', '-24000.00', '0.00', '0.00', '0.00'],
    ]);
  });

  it('the Sales Return Register reads the same tax (B435)', async () => {
    await takeBack(LOCAL, '2026-11-05', [line('999', 4), line('FSL', 1, 1000)]);
    await takeBack(LOCAL, '2026-11-06', [line('999', 1)], 0);
    const report = await salesReturnRegister(runtime, {
      ...{ tenantId: TENANT, coCode: '01', coYear: '2026-2027' },
      ...{ fromDate: '2026-11-01', toDate: '2026-11-30' },
    } as any);
    const figures = report.rows.map((r: any) => [r.party, r.taxable, r.tax, r.total]);
    expect(figures).toEqual([
      ['LOCAL CUSTOMER', 25000, 750, 25750],
      ['LOCAL CUSTOMER', 6000, 0, 6000],
    ]);
  });
});
