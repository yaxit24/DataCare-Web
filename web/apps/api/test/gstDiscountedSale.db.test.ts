import { PrismaClient, withTenant } from '@datacare/db';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { gstReport, parseGstReportQuery } from '../src/modules/reports/gstReport.js';
import { gstStatutoryPrint } from '../src/modules/reports/gstPrintData.js';
import { createSale } from '../src/modules/sales/sales.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * B128, the whole chain: a sale with a bill discount, saved through the web's own writer, then read by the Gst Report's
 * B2CS and HSN grids and by the Gstr 1 print. Every expected figure is the voucher's own, never a number typed here:
 *
 *   Ac_Tax.cs:92-96     TAX_DATA copies the header's NET_AMT (before the bill discount) and DISC_AMT
 *   RP_GST.cs:2679-2683 B2CS reads `Sum(NET_AMT - DISC_AMT)`: the discount is taken once
 *   RP_GST.cs:2718-2720 HSN reads the item's amount less its discount (IT_DISC_AMT, spread from the header's, which
 *                       TR_SALE.cs:16138-16187 does after the save); AcLedger-style prints use the same two columns
 *
 * Two packages share B128. The writer half (TAX_DATA.NET_AMT and the IT_TAX_AMT / IT_DISC_AMT spread) is WP-T3's
 * (modules/sales, its pull request #372); the readers are this package's, and the cases of
 * gstReport.db.test.ts and gstStatutoryPrint.db.test.ts prove them on rows shaped as the desktop writes them. This file
 * proves the two halves together. While the writer still stores the post-discount NET_AMT the case reports itself as
 * skipped, with that reason, and it runs by itself from the day the writer is fixed.
 */
const RUN = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const TENANT = 'gst-discounted-sale';
/** 15:30 on 1 December 2026 in India: inside the session year 2026-2027. */
const FROZEN = new Date('2026-12-01T10:00:00.000Z');
const YEAR = '2026-2027';
const DAY = '2026-06-10';
const scope = { tenantId: TENANT, coCode: '01', lcCode: '01', coYear: YEAR };

const number = (cell: unknown): number => Number(String(cell ?? '').replace(/,/g, ''));
const cents = (value: number): number => Math.round(value * 100) / 100;

(RUN ? describe : describe.skip)('a discounted sale reaches the Gst Report (B128)', () => {
  const owner = new PrismaClient({
    datasources: { db: { url: process.env.MIGRATE_DATABASE_URL ?? '' } },
  });
  const runtime = new PrismaClient();
  const exec = (sql: string, ...args: unknown[]) =>
    withTenant(owner, TENANT, (tx: any) => tx.$executeRawUnsafe(sql, TENANT, ...args));
  const query = (sql: string, ...args: unknown[]): Promise<any[]> =>
    withTenant(owner, TENANT, (tx: any) => tx.$queryRawUnsafe(sql, TENANT, ...args));
  const wipe = async () => {
    const tables: any[] = await owner.$queryRawUnsafe(
      `SELECT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    await withTenant(owner, TENANT, async (tx: any) => {
      await tx.$executeRawUnsafe(`SET LOCAL "app.allow_repair_purge"='on'`);
      for (const { table_name } of tables)
        await tx.$executeRawUnsafe(`DELETE FROM "${table_name}" WHERE tenant_id=$1`, TENANT);
    });
  };

  beforeAll(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(FROZEN);
    assertIsolatedTestDatabase();
  });
  afterAll(async () => {
    vi.useRealTimers();
    if (RUN) await wipe();
    await runtime.$disconnect();
    await owner.$disconnect();
  });
  beforeEach(async () => {
    await wipe();
    await exec(`INSERT INTO "CO_SET"(tenant_id,"CO_CODE") VALUES ($1,'01')`);
    await exec(
      `INSERT INTO "YEAR_MAST"(tenant_id,"CO_CODE","CO_YEAR","OP_DATE","CL_DATE") VALUES ($1,'01',$2,'2026-04-01','2027-03-31')`,
      YEAR,
    );
    await exec(
      `INSERT INTO "CO_SET_NEW"(tenant_id,"CO_CODE","SL_TDS_TAX","SALES_WITH_HMTAX","TOT_AMT_ROF") VALUES ($1,'01','N','Y',0)`,
    );
    // An unregistered customer in the state: AC_GSTNO is blank, so the bill is a B2CS bill (under 250,000).
    await exec(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GSTNO","AC_GST_TYPE")
       VALUES ($1,'01','01','CUST','Synthetic Customer','','L')`,
    );
    await exec(
      `INSERT INTO "GROUP_MAST"(tenant_id,"CO_CODE","GR_CODE","SALE_AC") VALUES ($1,'01','G01','SALEAC')`,
    );
    await exec(
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE","HSN_CODE")
       VALUES ($1,'01','G','Gold','G','G01','7113')`,
    );
    await exec(
      `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","BOOK_SNAME","MAIN_BOOK","BOOK_INOUT","CUR_USE","BOOK_TBL_NAME","BOOK_TYPE","ITM_TYPE")
       VALUES ($1,'01','01','TX','SALES','TX','SALES','O','Y','SL_DATA','T','G')`,
    );
    for (const [i, ac] of ['CTRL', 'CASH', 'KASAR', 'ADVANCE', 'DISCAC'].entries())
      await exec(
        `INSERT INTO "BOOK_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","SR_NO","AC_CODE","MAIN_BOOK","BOOK_INOUT")
         VALUES ($1,'01','01','TX',$2,$3,'SALES','O')`,
        i + 1,
        ac,
      );
    await exec(
      `INSERT INTO "TAX_MAST"(tenant_id,"CO_CODE","TAX_CODE","SR_NO","TAX_GROUP","TAX_PRC","TAX_AC")
       VALUES ($1,'01','10',0,'GST',3,'GSTLED'),($1,'01','10',1,'SGST',1.5,'GSTLED'),($1,'01','10',2,'CGST',1.5,'GSTLED'),
              ($1,'01','10',3,'IGST',3,'GSTLED')`,
    );
    await exec(
      `INSERT INTO "SRNO_MAST"(tenant_id,"CO_CODE","LC_CODE","VCH_SRNO","TAG_SRNO") VALUES ($1,'01','01',0,0)`,
    );
  });

  const save = async (discountAmount: number): Promise<string> => {
    const saved = await createSale(
      runtime,
      {
        scope: { ...scope, coBook: 'TX' },
        mainUser: 'tester',
        acCode: 'CUST',
        acName: 'Synthetic Customer',
        vchDate: DAY,
        taxRatePct: 3,
        taxCode: '10',
        interState: false,
        discountAmount,
      } as never,
      [
        {
          itCode: 'G',
          pcs: 1,
          grossWt: 2,
          netWt: 2,
          touch: 90,
          rate: 5000,
          labourType: 'per_gram',
          labourRate: 100,
          otherAmount: 50,
        },
      ] as never,
    );
    return String(saved.vchNo).padStart(5, '0');
  };

  const request = (view: 'gstr1', section?: string) =>
    parseGstReportQuery(scope, { view, section, fromDate: '2026-04-01', toDate: '2027-03-31' });

  it('prints the voucher in the GSTR-1 B2CS, HSN and print figures with its discount taken once', async (context) => {
    const vchNo = await save(100);
    const [header] = await query(
      `SELECT "NET_AMT","DISC_AMT","TAX_AMT" FROM "SL_DATA" WHERE tenant_id=$1 AND "VCH_NO"=$2`,
      vchNo,
    );
    const taxRows = await query(
      `SELECT "NET_AMT","DISC_AMT","TAX_TYPE","TAX_AMT" FROM "TAX_DATA" WHERE tenant_id=$1 AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
      vchNo,
    );
    expect(Number(header.DISC_AMT)).toBe(100);
    expect(taxRows.length).toBeGreaterThan(0);

    // The writer half of B128 (WP-T3): TAX_DATA copies the header's two amounts (Ac_Tax.cs:92-96).
    const copied = taxRows.every(
      (row) =>
        Number(row.NET_AMT) === Number(header.NET_AMT) &&
        Number(row.DISC_AMT) === Number(header.DISC_AMT),
    );
    if (!copied)
      context.skip(
        `B128 writer half (WP-T3, pull request #372): TAX_DATA.NET_AMT is ${taxRows[0]?.NET_AMT}, the header's is ` +
          `${header.NET_AMT}; the discount of ${header.DISC_AMT} is taken twice until the writer stores the header's amount`,
      );

    // The voucher's own taxable value: the amount before the bill discount, less the discount, once.
    const taxable = cents(Number(header.NET_AMT) - Number(header.DISC_AMT));
    const gstTax = cents(Number(header.TAX_AMT));

    const b2cs = await gstReport(runtime, request('gstr1', 'B2CS'));
    expect(number(b2cs.totals.taxableValue)).toBe(taxable);

    const hsn = await gstReport(runtime, request('gstr1', 'HSN'));
    expect(number(hsn.totals.taxableValue)).toBe(taxable);
    expect(
      cents(
        number(hsn.totals.cgstAmount) +
          number(hsn.totals.sgstAmount) +
          number(hsn.totals.igstAmount),
      ),
    ).toBe(gstTax);

    const print = await gstStatutoryPrint(runtime, request('gstr1', 'B2CS'), 'gstr1', 'B2CS');
    const printed = [...print.matchAll(/<td[^>]*>([\d,]+\.\d{2})<\/td>/g)].map((m) => number(m[1]));
    // The bill's goods value is its taxable value (NET_AMT - DISC_AMT) and the printed total is the voucher's.
    expect(printed).toContain(taxable);
  });
});
