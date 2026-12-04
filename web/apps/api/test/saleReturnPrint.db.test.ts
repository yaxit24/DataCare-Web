import { PrismaClient } from '@datacare/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createSaleReturn } from '../src/modules/sales/salesReturn.js';
import { saleReturnPrintData, saleReturnPrintHtml } from '../src/modules/sales/saleReturnPrint.js';
import type { VoucherScope } from '../src/modules/vouchers/numbering.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * Review of #415, finding 3: the credit note of a taxed return, through the real writer.
 *
 * The desktop return has no bill discount: its save writes SL_DATA.DISC_PRC and DISC_AMT 0 (TR_SALE_RTN.cs:12627-12631),
 * and the web writer refuses one (WP-T2G, B43). Its only discount is the line's labour discount (LDisc% / LDiscAmt,
 * columns 25/26, :3661-3664, :5022-5024, saved per line :14422-14426), which the web return line does not take yet. So
 * the credit note is checked on a desktop-possible return: RTN_NET_AMT is the line net and the tax is charged on it.
 * SalesRtnA4Gst prints `SL_DATA.DISC_AMT` in its footer (Section22, 0 here) and has no HSN summary; the web's HSN summary
 * (B116) prints each HSN group's taxable value and the stored tax. Worked by hand (the residuals of WP-27: Line R, 10 g
 * at 6,123.45 with 237.50 per gram making: metal 61,234 + making 2,375 = 63,609, TR_SALE_RTN.cs:4955, :4985):
 *   taxable 63,609; tax 3% = 1,908.27, CGST and SGST 954.135 each; total 63,609 + 1,908 (whole rupees) = 65,517.
 */
const EXPECTED_HEADER = {
  disc: 0,
  net: 63609,
  tot: 65517,
  tax: 1908.27,
  cgst: 954.135,
  sgst: 954.135,
};
const EXPECTED_HSN_ROW =
  '<td>7113</td><td>63,609.00</td><td>954.14</td><td>954.14</td><td>1,908.27</td>';
const RUN = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const databaseDescribe = RUN ? describe : describe.skip;
const TENANT = 'p1-return-print';
const CO = '01';
const LC = '01';
const YEAR = '2024-2025';
const DAY = '2024-04-10';
const scope: VoucherScope = {
  tenantId: TENANT,
  coCode: CO,
  lcCode: LC,
  coYear: YEAR,
  coBook: 'SRT',
};
const LINE_R = {
  itCode: 'LOOSE',
  pcs: 1,
  grossWt: 10.25,
  netWt: 10,
  touch: 91.6,
  rate: 6123.45,
  labourType: 'per_gram' as const,
  labourRate: 237.5,
};

databaseDescribe('Sales Return credit note of a discounted return (writer to print)', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  const sql = (q: string, ...p: unknown[]) => owner.$executeRawUnsafe(q, ...p);
  const rows = <T = Record<string, unknown>>(q: string, ...p: unknown[]) =>
    owner.$queryRawUnsafe(q, ...p) as Promise<T[]>;
  const cleanup = async (): Promise<void> => {
    for (const table of [
      'USER_DATA',
      'DELETE_DATA',
      'SL_DATA',
      'SL_DETL_RTN',
      'SL_DETL',
      'MAIN_STOCK',
      'AC_DATA',
      'TAX_DATA',
      'ROJ_MEL_DATA',
      'BILL_OS_DATA',
      'DM_DATA',
      'REMARK_DATA',
      'BAR_DETL',
      'TEMP_BOOK_DATA',
      'BOOK_DETL',
      'BOOK_DATA',
      'ITEM_MAST',
      'GROUP_MAST',
      'TAX_MAST',
      'AC_MAST',
      'YEAR_MAST',
      'CO_MAST',
      'CO_SET_NEW',
      'CO_SET',
    ])
      await sql(`DELETE FROM "${table}" WHERE tenant_id=$1`, TENANT);
  };
  const seed = async (): Promise<void> => {
    await sql(
      `INSERT INTO "YEAR_MAST"(tenant_id,"CO_CODE","CO_YEAR","OP_DATE","CL_DATE") VALUES($1,$2,$3,'2024-04-01','2025-03-31')`,
      TENANT,
      CO,
      YEAR,
    );
    await sql(
      `INSERT INTO "CO_MAST"(tenant_id,"CO_CODE","CO_NAME","LC_CODE","CO_TYPE") VALUES($1,$2,'Print Co','01','A')`,
      TENANT,
      CO,
    );
    await sql(
      `INSERT INTO "CO_SET"(tenant_id,"CO_CODE","LOCK_DATE","SL_AMT_TYPE","TAX_ROF") VALUES ($1,$2,NULL,'N','2')`,
      TENANT,
      CO,
    );
    await sql(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GST_TYPE")
       VALUES ($1,$2,$3,'CUST','Print Customer','L')`,
      TENANT,
      CO,
      LC,
    );
    await sql(
      `INSERT INTO "TAX_MAST"(tenant_id,"CO_CODE","TAX_CODE","SR_NO","TAX_GROUP","TAX_NAME","TAX_PRC","TAX_AC")
       VALUES ($1,$2,'10',0,'GST','GST 3%',3,'GSTLED')`,
      TENANT,
      CO,
    );
    await sql(
      `INSERT INTO "GROUP_MAST"(tenant_id,"CO_CODE","GR_CODE","GR_NAME","SALE_AC","HSN_CODE") VALUES ($1,$2,'G01','Gold','SALEAC','7113')`,
      TENANT,
      CO,
    );
    await sql(
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE")
       VALUES ($1,$2,'LOOSE','Loose Gold','G','G01')`,
      TENANT,
      CO,
    );
    await sql(
      `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","BOOK_SNAME","BOOK_SR_NAME","MAIN_BOOK","BOOK_INOUT","BOOK_TYPE","CUR_USE","BOOK_TBL_NAME")
       VALUES ($1,$2,$3,'SRT','CREDIT NOTE','SRTN','CRNOT','SALES RETURNE','I','T','Y','SL_DATA')`,
      TENANT,
      CO,
      LC,
    );
    await sql(
      `INSERT INTO "BOOK_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","SR_NO","AC_CODE","MAIN_BOOK","BOOK_INOUT")
       VALUES ($1,$2,$3,'SRT',1,'CTRL','SALES RETURNE','I'),
              ($1,$2,$3,'SRT',2,'CASH','SALES RETURNE','I'),
              ($1,$2,$3,'SRT',3,'ROUND','SALES RETURNE','I')`,
      TENANT,
      CO,
      LC,
    );
    await sql(
      `INSERT INTO "TEMP_BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","VCH_NO","BOOK_NAME") VALUES ($1,$2,$3,'SRT','00040','seed')`,
      TENANT,
      CO,
      LC,
    );
  };

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    const ownerUrl = process.env.MIGRATE_DATABASE_URL;
    const runtimeUrl = process.env.DATABASE_URL;
    if (!ownerUrl || !runtimeUrl)
      throw new Error('RUN_DB_INTEGRITY_TESTS requires MIGRATE_DATABASE_URL and DATABASE_URL');
    owner = new PrismaClient({ datasources: { db: { url: ownerUrl } } });
    runtime = new PrismaClient({ datasources: { db: { url: runtimeUrl } } });
    await cleanup();
    await seed();
  });
  afterAll(async () => {
    if (owner) await cleanup();
    if (runtime) await runtime.$disconnect();
    if (owner) await owner.$disconnect();
  });

  const save = async (discountAmount: number, cashAmt: number) => {
    const saved = await createSaleReturn(
      runtime,
      {
        scope,
        mainUser: 'return-owner',
        acCode: 'CUST',
        acName: 'Print Customer',
        vchDate: DAY,
        taxRatePct: 3,
        interState: false,
        discountAmount,
        cashAmt,
      },
      [LINE_R],
    );
    const vchNo = String(saved.vchNo).padStart(5, '0');
    const data = await saleReturnPrintData(runtime, {
      tenantId: TENANT,
      coCode: CO,
      lcCode: LC,
      coYear: YEAR,
      coBook: 'SRT',
      vchNo,
    });
    expect(data).not.toBeNull();
    return { vchNo, data: data!, html: saleReturnPrintHtml(data!) };
  };

  it('a taxed return stores DISC_AMT 0, RTN_NET_AMT the line net and the tax on it (TR_SALE_RTN.cs:12627-12631)', async () => {
    const { vchNo } = await save(0, 65517);
    const [h] = await rows<Record<string, number>>(
      `SELECT "DISC_AMT"::float disc,"RTN_NET_AMT"::float net,"RTN_TOT_AMT"::float tot,"TAX_AMT"::float tax,
              "CGST_TAX"::float cgst,"SGST_TAX"::float sgst FROM "SL_DATA"
        WHERE tenant_id=$1 AND "CO_BOOK"='SRT' AND "VCH_NO"=$2`,
      TENANT,
      vchNo,
    );
    expect(h).toEqual(EXPECTED_HEADER);
  });

  it('a bill discount is refused, as the desktop return has none (TR_SALE_RTN.cs:12627-12631)', async () => {
    await expect(save(109, 65405)).rejects.toThrow(/no bill discount/);
  });

  it('the credit note HSN summary prints the value taxed and the stored tax; the footer has no discount row', async () => {
    const { html } = await save(0, 65517);
    expect(html).toContain(EXPECTED_HSN_ROW);
    // The summary of the footer keeps the desktop's order: the net, then the tax heads and the total.
    expect(html).toContain('<td>Taxable Value</td><td class="r">63,609.00</td>');
    expect(html).not.toContain('<td>Discount</td>');
    expect(html).toContain('<td class="r">₹ 65,517.00</td>');
    // The returned line prints at its own net.
    expect(html).toContain('<td class="r">63,609.00</td>');
  });

  it('a return without a discount keeps the whole line as the taxable value', async () => {
    const { html } = await save(0, 65517);
    expect(html).toContain('<td>7113</td><td>63,609.00</td>');
    expect(html).not.toContain('<td>Discount</td>');
  });
});
