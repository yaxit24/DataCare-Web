import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { readFileSync } from 'node:fs';
import { strFromU8, unzipSync } from 'fflate';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import type { PdfRenderer } from '../src/modules/reports/render.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const TENANT = 'gst-report-db';
const OTHER_TENANT = 'gst-report-other';
const PASSWORD = 'Gst-Report!2026';
const SECRET = 'gst-report-test-signing-secret-over-thirty-two-characters';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const YEAR = `${startYear}-${startYear + 1}`;
const FROM = `${startYear}-04-01`;
const TO = `${startYear}-04-30`;
const DAY = `${startYear}-04-05`;

class CapturingRenderer implements PdfRenderer {
  html: string[] = [];
  async render(html: string): Promise<Buffer> {
    this.html.push(html);
    return Buffer.from('%PDF-1.4\n%gst-report\n%%EOF');
  }
}

(enabled ? describe : describe.skip)('RP_GST canonical HTTP report under forced RLS', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  let app: FastifyInstance;
  const renderer = new CapturingRenderer();
  const cookies: Record<string, string> = {};
  const exec = (sql: string, ...params: unknown[]) => owner.$executeRawUnsafe(sql, ...params);
  const wipe = async (tenant: string) => {
    const rows: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
      `SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    for (const row of rows) {
      await owner.$executeRawUnsafe(`DELETE FROM "${row.table_name}" WHERE tenant_id=$1`, tenant);
    }
  };
  const login = async (name: string) => {
    const response = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: { 'x-tenant-id': TENANT },
      payload: { coCode: '01', lcCode: '01', coYear: YEAR, loginName: name, password: PASSWORD },
    });
    expect(response.statusCode, response.body).toBe(200);
    const values = response.headers['set-cookie'];
    return (Array.isArray(values) ? values : [values ?? ''])
      .map((value) => value.split(';', 1)[0])
      .join('; ');
  };
  const get = (user: string, url: string) =>
    app.inject({ method: 'GET', url, headers: { cookie: cookies[user]! } });
  const url = (view: string, section?: string, extra = '') =>
    `/reports/gst-report?view=${view}${section ? `&section=${section}` : ''}&fromDate=${FROM}&toDate=${TO}${extra}`;

  const insertTax = async (tenant: string, row: Record<string, unknown>) => {
    await exec(
      `INSERT INTO "TAX_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","BOOK_NAME","TRAN_TYPE","VCH_DATE","AC_CODE","TAX_CODE","TAX_TYPE","TAX_PRC","NET_AMT","TAX_AMT","DISC_AMT","TOT_AMT","TAX_SIGN","R_CHARG","BILL_NO","BILL_DATE","BILL_DBCD")
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::date,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22::date,$23)`,
      tenant,
      row.coCode ?? '01',
      row.lcCode ?? '01',
      row.coYear ?? YEAR,
      row.coBook,
      row.vchNo,
      row.srNo ?? 1,
      row.bookName,
      row.tranType ?? 'S',
      row.vchDate ?? DAY,
      row.acCode,
      row.taxCode ?? '91',
      row.taxType ?? null,
      row.taxRate ?? 3,
      row.netAmount ?? 0,
      row.taxAmount ?? 0,
      row.discountAmount ?? 0,
      row.invoiceValue ?? 0,
      row.taxSign ?? '+',
      row.reverseCharge ?? 'N',
      row.billNo ?? '',
      row.billDate ?? DAY,
      row.billBook ?? '',
    );
  };

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe(TENANT);
    await wipe(OTHER_TENANT);
    await seedCompany(runtime, TENANT, '01', { coName: 'GST Test Jewellers', lcCode: '01' });
    await seedCompany(runtime, OTHER_TENANT, '01', { coName: 'Other Tenant', lcCode: '01' });
    await exec(
      `UPDATE "CO_MAST" SET "CO_STATE"='Gujarat',"CO_STATE_CODE"='24' WHERE tenant_id=$1 AND "CO_CODE"='01'`,
      TENANT,
    );
    await exec(
      `INSERT INTO "LOCT_MAST"(tenant_id,"CO_CODE","LC_CODE","LC_NAME") VALUES($1,'01','02','Other Location')`,
      TENANT,
    );
    // B226: no manual STATE_MAST rows — seedCompany provisions the installer's states, and UINT holds its state in
    // capitals so the grids must join STATE_MAST without case, as the desktop's SQL Server does.
    await exec(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GSTNO","AC_GST_TYPE","AC_STATE") VALUES
       ($1,'01','01','CREG','Buyer, Registered','24ABCDE1234F1Z5','L','Gujarat'),
       ($1,'01','01','UREG','Walk In','','L','Gujarat'),
       ($1,'01','01','UINT','Interstate Walk In','','I','MAHARASHTRA'),
       ($1,'01','02','LOC2','Other Location Party','24LOC1234F1Z5','L','Gujarat'),
       ($1,'02','01','C2REG','Other Company Party','24COMP1234F1Z5','L','Gujarat')`,
      TENANT,
    );
    await exec(
      `INSERT INTO "TAX_MAST"(tenant_id,"CO_CODE","TAX_CODE","SR_NO","TAX_NAME","TAX_PRC") VALUES
       ($1,'01','91',0,'GST 3%',3),($1,'01','92',0,'GST 5%',5)`,
      TENANT,
    );
    const books = [
      ['GSL', 'SALES', 'S'],
      ['GSR', 'SALES RETURNE', 'SR'],
      ['GPR', 'PURCHASE', 'P'],
      ['GRT', 'PURC RETURN', 'PR'],
      ['GSO', 'SALES ORDER', 'SO'],
      ['GOA', 'ORD ADJUST', 'OA'],
      ['GLB', 'LABOUR WORK', 'LW'],
      ['GEC', 'E CRNT', 'EC'],
      ['GT3', 'TAX 3B', 'T3'],
      ['GT4', 'TAX 3B', 'T4'],
    ];
    for (const [code, main, prefix] of books) {
      await exec(
        `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","MAIN_BOOK","BOOK_TYPE","BOOK_SR_NAME","CUR_USE")
         VALUES($1,'01','01',$2,$3::text,$3::varchar(30),'T',$4,'Y')`,
        TENANT,
        code,
        main,
        prefix,
      );
    }

    await insertTax(TENANT, {
      coBook: 'GSL',
      vchNo: '00001',
      srNo: 1,
      bookName: 'SALES',
      acCode: 'CREG',
      taxCode: '91',
      netAmount: 1000,
      discountAmount: 10,
      invoiceValue: 1240,
    });
    await insertTax(TENANT, {
      coBook: 'GSL',
      vchNo: '00001',
      srNo: 3,
      bookName: 'SALES',
      acCode: 'CREG',
      taxCode: '92',
      taxRate: 5,
      netAmount: 200,
      invoiceValue: 1240,
    });
    await insertTax(TENANT, {
      coBook: 'GSL',
      vchNo: '00002',
      bookName: 'SALES',
      acCode: 'UREG',
      netAmount: 240000,
      invoiceValue: 250000,
    });
    await insertTax(TENANT, {
      coBook: 'GSL',
      vchNo: '00003',
      bookName: 'SALES',
      acCode: 'UREG',
      netAmount: 100,
      discountAmount: 10,
      invoiceValue: 103,
    });
    await insertTax(TENANT, {
      coBook: 'GSL',
      vchNo: '00004',
      bookName: 'SALES',
      acCode: 'UREG',
      netAmount: 50,
      discountAmount: 5,
      invoiceValue: 51.5,
    });
    await insertTax(TENANT, {
      coBook: 'GSR',
      vchNo: '00005',
      bookName: 'SALES RETURNE',
      acCode: 'CREG',
      netAmount: 80,
      invoiceValue: 82.4,
      billNo: '00001',
      billBook: 'GSL',
    });
    await insertTax(TENANT, {
      coBook: 'GRT',
      vchNo: '00006',
      bookName: 'PURC RETURN',
      acCode: 'UREG',
      netAmount: 240000,
      invoiceValue: 250000,
      billNo: 'P9',
      billBook: 'GPR',
    });
    await insertTax(TENANT, {
      coBook: 'GSO',
      vchNo: '00007',
      bookName: 'SALES ORDER',
      acCode: 'UREG',
      netAmount: 500,
      invoiceValue: 500,
    });
    await insertTax(TENANT, {
      coBook: 'GOA',
      vchNo: '00008',
      srNo: 11,
      bookName: 'ORD ADJUST',
      acCode: 'UREG',
      netAmount: 300,
      invoiceValue: 300,
    });
    await insertTax(TENANT, {
      coBook: 'GPR',
      vchNo: '00009',
      bookName: 'PURCHASE',
      tranType: 'P',
      acCode: 'CREG',
      netAmount: 400,
      invoiceValue: 412,
    });
    await insertTax(TENANT, {
      coBook: 'GPR',
      vchNo: '00010',
      bookName: 'PURCHASE',
      tranType: 'P',
      acCode: 'UINT',
      netAmount: 250000,
      invoiceValue: 250000,
    });
    await insertTax(TENANT, {
      coBook: 'GPR',
      vchNo: '00011',
      bookName: 'PURCHASE',
      tranType: 'P',
      acCode: 'UREG',
      netAmount: 75,
      invoiceValue: 77.25,
    });

    await insertTax(TENANT, {
      coBook: 'GT3',
      vchNo: '30001',
      bookName: 'TAX 3B',
      acCode: 'CREG',
      taxType: 'CGST',
      netAmount: 1000,
      taxAmount: 15,
      invoiceValue: 1030,
    });
    await insertTax(TENANT, {
      coBook: 'GT3',
      vchNo: '30001',
      srNo: 2,
      bookName: 'TAX 3B',
      acCode: 'CREG',
      taxType: 'SGST',
      netAmount: 1000,
      taxAmount: 15,
      invoiceValue: 1030,
    });
    await insertTax(TENANT, {
      coBook: 'GT3',
      vchNo: '30002',
      bookName: 'TAX 3B',
      tranType: 'P',
      acCode: 'UINT',
      taxType: 'IGST',
      netAmount: 500,
      taxAmount: 15,
      invoiceValue: 515,
      reverseCharge: 'Y',
    });
    await insertTax(TENANT, {
      coBook: 'GT3',
      vchNo: '30003',
      bookName: 'TAX 3B',
      tranType: 'P',
      acCode: 'CREG',
      taxType: 'CGST',
      netAmount: 400,
      taxAmount: 6,
      taxSign: '-',
      invoiceValue: 412,
    });
    await insertTax(TENANT, {
      coBook: 'GT3',
      vchNo: '30003',
      srNo: 2,
      bookName: 'TAX 3B',
      tranType: 'P',
      acCode: 'CREG',
      taxType: 'SGST',
      netAmount: 400,
      taxAmount: 6,
      taxSign: '-',
      invoiceValue: 412,
    });
    // WP-19: book GT4 feeds 3.2(1), the From..To range (owner decision Q1) and a blank R_CHARG read as 'N'.
    await insertTax(TENANT, {
      coBook: 'GT4',
      vchNo: '40001',
      bookName: 'TAX 3B',
      acCode: 'UINT',
      taxType: 'IGST',
      netAmount: 250,
      taxAmount: 7.5,
      invoiceValue: 257.5,
    });
    for (const [srNo, taxType] of [
      [1, 'SGST'],
      [2, 'CGST'],
    ] as const)
      await insertTax(TENANT, {
        coBook: 'GT4',
        vchNo: '40002',
        srNo,
        bookName: 'TAX 3B',
        acCode: 'UREG',
        taxType,
        netAmount: 100,
        taxAmount: 1.5,
        invoiceValue: 103,
        vchDate: `${startYear}-04-20`,
      });
    for (const [srNo, taxType] of [
      [1, 'SGST'],
      [2, 'CGST'],
    ] as const)
      await insertTax(TENANT, {
        coBook: 'GT4',
        vchNo: '40003',
        srNo,
        bookName: 'TAX 3B',
        tranType: 'P',
        acCode: 'CREG',
        taxType,
        netAmount: 300,
        taxAmount: 4.5,
        taxSign: '-',
        reverseCharge: '',
        invoiceValue: 309,
      });
    // Opposite-side returns: a sales return is S/- and stays out of ITC (owner decision Q2); a purchase return is
    // P/+ and counts in 3.1(a) as RP_GST's sign-only SQL counts it (architect decision Q10).
    await insertTax(TENANT, {
      coBook: 'GT3',
      vchNo: '30004',
      bookName: 'TAX 3B',
      tranType: 'S',
      acCode: 'CREG',
      taxType: 'SGST',
      netAmount: 999,
      taxAmount: 99,
      taxSign: '-',
      invoiceValue: 1098,
    });
    await insertTax(TENANT, {
      coBook: 'GT3',
      vchNo: '30005',
      bookName: 'TAX 3B',
      tranType: 'P',
      acCode: 'CREG',
      taxType: 'SGST',
      netAmount: 888,
      taxAmount: 88,
      taxSign: '+',
      invoiceValue: 976,
    });

    await exec(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GSTNO","AC_GST_TYPE","AC_STATE")
       VALUES($1,'01','01','OREG','Other Tenant Party','24OTHER1234F1Z5','L','Gujarat')`,
      OTHER_TENANT,
    );
    // Scope sentinels: each differs in exactly one mandatory dimension and must never leak.
    await insertTax(TENANT, {
      coBook: 'GSL',
      vchNo: 'LCSENT',
      bookName: 'SALES',
      acCode: 'LOC2',
      lcCode: '02',
      netAmount: 9999,
      invoiceValue: 9999,
    });
    await insertTax(TENANT, {
      coBook: 'GSL',
      vchNo: 'COSENT',
      bookName: 'SALES',
      acCode: 'C2REG',
      coCode: '02',
      netAmount: 9999,
      invoiceValue: 9999,
    });
    await insertTax(TENANT, {
      coBook: 'GSL',
      vchNo: 'YRSENT',
      bookName: 'SALES',
      acCode: 'CREG',
      coYear: `${startYear - 1}-${startYear}`,
      netAmount: 9999,
      invoiceValue: 9999,
    });
    await insertTax(TENANT, {
      coBook: 'GSL',
      vchNo: 'DTSENT',
      bookName: 'SALES',
      acCode: 'CREG',
      vchDate: `${startYear}-05-01`,
      netAmount: 9999,
      invoiceValue: 9999,
    });
    await insertTax(OTHER_TENANT, {
      coBook: 'GSL',
      vchNo: 'TNSENT',
      bookName: 'SALES',
      acCode: 'OREG',
      netAmount: 9999,
      invoiceValue: 9999,
    });

    await exec(
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","RATE_TYPE","HSN_CODE") VALUES
       ($1,'01','ZG1','Gold Ring','G','G','7113'),($1,'01','ZO1','Repair','O','P','9983')`,
      TENANT,
    );
    await exec(
      `INSERT INTO "SL_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","BOOK_NAME","AC_CODE","IT_CODE","ITM_PCS","ITM_NWT","NET_AMT","IT_TAX_AMT","IT_DISC_AMT")
       VALUES($1,'01','01',$2,'GSL','H001',1,$3::date,'SALES','CREG','ZG1',1,4.25,1000,30,10)`,
      TENANT,
      YEAR,
      DAY,
    );
    await exec(
      `INSERT INTO "SL_DETL_RTN"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","BOOK_NAME","AC_CODE","IT_CODE","ITM_PCS","ITM_NWT","NET_AMT","RTN_IT_TAX_AMT")
       VALUES($1,'01','01',$2,'GSR','H002',1,$3::date,'SALES RETURNE','UINT','ZG1',1,1.25,200,6)`,
      TENANT,
      YEAR,
      DAY,
    );
    await exec(
      // RP_GST.cs:2719 sums the post-save shares (IT_NET_AMT/IT_TAX_AMT/IT_DISC_AMT, IT_LBR_AMT/IT_LBR_TAX/IT_LBR_DISC,
      // TR_SALE_LBR.cs:9748-9830), not the entry columns NET_AMT/LBR_AMT, which differ here on purpose (WP-19).
      `INSERT INTO "LBR_ISU_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","BOOK_NAME","AC_CODE","IT_CODE","ITM_PCS","ITM_NWT","NET_AMT","IT_NET_AMT","IT_TAX_AMT","IT_DISC_AMT","LBR_AMT","IT_LBR_AMT","IT_LBR_TAX","IT_LBR_DISC")
       VALUES($1,'01','01',$2,'GLB','H003',1,$3::date,'LABOUR WORK','CREG','ZO1',2,2,47,40,'1.2',0,13,10,'0.3',1.5)`,
      TENANT,
      YEAR,
      DAY,
    );

    for (const [name, view, print] of [
      ['viewer', 'Y', 'N'],
      ['printer', 'Y', 'Y'],
      ['blocked', 'N', 'N'],
    ] as const) {
      await exec(
        `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
         VALUES($1,'01',$2,$3,'USER','N','N',$4,'N')`,
        TENANT,
        name,
        await hashPassword(PASSWORD),
        print,
      );
      await exec(
        `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
         VALUES($1,'01','01',$2,'Report','Gst Report',$3,'N','N',$4)`,
        TENANT,
        name,
        view,
        print,
      );
    }
    app = await buildApp({
      prisma: runtime,
      secret: SECRET,
      secureCookies: false,
      pdfRenderer: renderer,
    });
    cookies.viewer = await login('viewer');
    cookies.printer = await login('printer');
    cookies.blocked = await login('blocked');
  });

  afterAll(async () => {
    if (app) await app.close();
    if (owner) {
      await wipe(TENANT);
      await wipe(OTHER_TENANT);
      await owner.$disconnect();
    }
    if (runtime) await runtime.$disconnect();
  });

  it('returns every settled GSTR-1 section with exact columns, values, totals and ordering', async () => {
    const b2b = await get('viewer', url('gstr1', 'B2B'));
    expect(b2b.statusCode, b2b.body).toBe(200);
    expect(b2b.json()).toMatchObject({
      title: 'Summary For B2B(4)',
      columns: [
        { header: 'GSTIN/UIN' },
        { header: 'Receiver Name' },
        { header: 'Invoice No' },
        { header: 'Invoice Date' },
        { header: 'Invoice Value' },
        { header: 'Plase Of Supply' },
        { header: 'R Charg' },
        { header: 'App% Rate' },
        { header: 'Invoice Type' },
        { header: 'E-Com GSTIN' },
        { header: 'Rate' },
        { header: 'Taxable Value' },
        { header: 'Cess Amt' },
      ],
      rows: [
        { invoiceNo: 'S-00001', rate: '3.00', taxableValue: '990' },
        { invoiceNo: 'S-00001', rate: '5.00', taxableValue: '200' },
      ],
      totals: { invoiceCount: '1', invoiceValue: '2480.00', taxableValue: '1190.00' },
    });
    expect(JSON.stringify(b2b.json())).not.toMatch(/SENT|9999/);

    const expected: Array<[string, unknown[], Record<string, string>]> = [
      [
        'B2CL',
        [{ invoiceNo: 'S-00002', invoiceValue: '250000.00', taxableValue: '240000.00' }],
        { invoiceCount: '1', taxableValue: '240000.00' },
      ],
      [
        'B2CS',
        [{ placeOfSupply: '24 - Gujarat', rate: '3.00', taxableValue: '135.00' }],
        { taxableValue: '135.00' },
      ],
      [
        'CDNR',
        [
          {
            refundVoucherNo: 'SR-00005',
            originalInvoiceNo: 'S-00001',
            noteType: 'C',
          },
        ],
        { noteCount: '1', taxableValue: '80.00' },
      ],
      [
        'CDNUR',
        [{ refundVoucherNo: 'PR-00006', originalInvoiceNo: 'P9', urType: 'B2CL', noteType: 'D' }],
        { noteCount: '1', taxableValue: '240000.00' },
      ],
      [
        'AT',
        [{ placeOfSupply: '24 - Gujarat', grossAdvance: '500.00' }],
        { grossAdvance: '500.00' },
      ],
      [
        'ATADJ',
        [{ placeOfSupply: '24 - Gujarat', grossAdvance: '300.00' }],
        { grossAdvance: '300.00' },
      ],
    ];
    for (const [section, rows, totals] of expected) {
      const response = await get('viewer', url('gstr1', section));
      expect(response.statusCode, `${section}: ${response.body}`).toBe(200);
      expect(response.json().rows).toMatchObject(rows);
      expect(response.json().totals).toMatchObject(totals);
    }
  });

  it('returns settled GSTR-2 purchase and return equivalents without changing old fixed routes', async () => {
    for (const [section, expected] of [
      ['B2B', { invoiceNo: 'P-00009', gstin: '24ABCDE1234F1Z5', taxableValue: '400.00' }],
      ['B2CL', { invoiceNo: 'P-00010', invoiceValue: '250000.00' }],
      ['B2CS', { placeOfSupply: '24 - Gujarat', taxableValue: '75.00' }],
      ['CDNR', { refundVoucherNo: 'SR-00005', noteType: 'C' }],
      ['CDNUR', { refundVoucherNo: 'PR-00006', noteType: 'D' }],
    ] as const) {
      const response = await get('viewer', url('gstr2', section));
      expect(response.statusCode, `${section}: ${response.body}`).toBe(200);
      expect(response.json().rows).toContainEqual(expect.objectContaining(expected));
    }
    const legacy = await get('viewer', `/reports/gstr2?fromDate=${FROM}&toDate=${TO}`);
    expect(legacy.statusCode).not.toBe(404);
  });

  it('B430: HSN shows the tax of a party without a Gst Type as CGST and SGST, on the line of the local parties', async () => {
    // A company the web creates has CASH ON HAND with a blank AC_GST_TYPE; its bills are posted as local (Ac_Tax.cs:229-250,
    // 'I' alone is interstate), so the return must not call their tax IGST.
    const hsn = async () => (await get('viewer', url('gstr1', 'HSN'))).json();
    const local = await hsn();
    const parties: Array<{ row_id: bigint }> = await owner.$queryRawUnsafe(
      `SELECT row_id FROM "AC_MAST" WHERE tenant_id=$1 AND "AC_GST_TYPE"='L' ORDER BY row_id`,
      TENANT,
    );
    const set = (type: string | null, ids: bigint[]) =>
      exec(
        `UPDATE "AC_MAST" SET "AC_GST_TYPE"=$2 WHERE tenant_id=$1 AND row_id=ANY($3::bigint[])`,
        TENANT,
        type,
        ids,
      );
    const all = parties.map((p) => p.row_id);
    try {
      for (const ids of [...all.map((id) => [id]), all])
        for (const type of ['', null]) {
          await set(type, ids);
          expect(await hsn(), `${ids.length} parties, type ${type}`).toEqual(local);
          await set('L', ids);
        }
    } finally {
      await set('L', all);
    }
  });

  it('returns HSN sale, return, item-labour and labour-service rows with exact splits', async () => {
    const response = await get('viewer', url('gstr1', 'HSN'));
    expect(response.statusCode, response.body).toBe(200);
    expect(response.json().rows).toEqual([
      {
        hsn: '7113',
        description: 'Gold',
        uqc: 'GMS-GRAMMES',
        totalQuantity: '-1.25',
        totalValue: '-206.00',
        taxableValue: '-200.00',
        igstAmount: '-6.00',
        cgstAmount: '0.00',
        sgstAmount: '0.00',
        cessAmount: '0.00',
      },
      {
        hsn: '7113',
        description: 'Gold',
        uqc: 'GMS-GRAMMES',
        totalQuantity: '4.25',
        totalValue: '1020.00',
        taxableValue: '990.00',
        igstAmount: '0.00',
        cgstAmount: '15.00',
        sgstAmount: '15.00',
        cessAmount: '0.00',
      },
      {
        hsn: '9983',
        description: 'Other',
        uqc: 'PCS',
        totalQuantity: '2.00',
        totalValue: '41.20',
        taxableValue: '40.00',
        igstAmount: '0.00',
        cgstAmount: '0.60',
        sgstAmount: '0.60',
        cessAmount: '0.00',
      },
      {
        hsn: '998892',
        description: 'Other',
        uqc: 'PCS',
        totalQuantity: '2.00',
        // IT_LBR_AMT 10 + IT_LBR_TAX 0.3 - IT_LBR_DISC 1.5 = 8.80; taxable 10 - 1.5 = 8.50 (WP-19 labour discount).
        totalValue: '8.80',
        taxableValue: '8.50',
        igstAmount: '0.00',
        cgstAmount: '0.15',
        sgstAmount: '0.15',
        cessAmount: '0.00',
      },
    ]);
    expect(response.json().totals).toMatchObject({
      totalValue: '864.00',
      taxableValue: '838.50',
      igstAmount: '-6.00',
      cgstAmount: '15.75',
      sgstAmount: '15.75',
    });
  });

  it('returns the desktop GSTR-3B grid with the computed rows, the 3.1 total and 6.1', async () => {
    const response = await get('viewer', url('gstr3b', undefined, '&bookCode=GT3'));
    expect(response.statusCode, response.body).toBe(200);
    const rows = response.json().rows as Array<Record<string, string>>;
    const computed = rows.filter((row) => ['(a)', '(d)', '(5)'].includes(row.code ?? ''));
    expect(computed).toEqual([
      {
        table: '3.1',
        code: '(a)',
        nature: 'OutWord Taxable Supplies(Other then Zero rated)',
        placeOfSupply: '',
        // Every '+' row (RP_GST.cs:3541, Q10): NET_AMT on the IGST/SGST rows 1000 (30001 SGST) + 500 (30002 IGST,
        // reverse charge, counted in (a) and (d) as the desktop does) + 888 (30005 purchase return SGST) = 2388.
        taxableValue: '2388.00',
        igstAmount: '15.00',
        cgstAmount: '15.00',
        // 15 (30001) + 88 (30005 purchase return).
        sgstAmount: '103.00',
        cessAmount: '',
      },
      {
        table: '3.1',
        code: '(d)',
        nature: 'InWord Supplies(Lible to Reverse Charge)',
        placeOfSupply: '',
        taxableValue: '500.00',
        igstAmount: '15.00',
        cgstAmount: '0.00',
        sgstAmount: '0.00',
        cessAmount: '',
      },
      {
        table: '4(A)',
        code: '(5)',
        nature: 'All Other ITC)',
        placeOfSupply: '',
        taxableValue: '400.00',
        igstAmount: '0.00',
        cgstAmount: '6.00',
        sgstAmount: '6.00',
        cessAmount: '',
      },
    ]);
    expect(response.json().metadata.blockedRows).toBeUndefined();
    // 3.1 total = (a) + (d) of the displayed cells; 6.1 Taxpayable is that total, Paid is the 4(A)(5) row.
    expect(rows[5]).toMatchObject({
      table: '3.1',
      code: '',
      taxableValue: '2888.00',
      igstAmount: '30.00',
      cgstAmount: '15.00',
      sgstAmount: '103.00',
    });
    const at = (code: string) => rows.find((row) => row.code === code)!;
    expect(at('Integrated Tax')).toMatchObject({
      nature: '30.00',
      placeOfSupply: '0.00',
      taxableValue: '6.00',
      igstAmount: '6.00',
    });
    expect(at('Centrel Tax').nature).toBe('15.00');
    expect(at('State/Ut Tax').nature).toBe('103.00');
    // 3.2(1): the reverse-charge '+' row of the unregistered inter-state party UINT. B226: the name is the party's
    // own AC_STATE text ('MAHARASHTRA', RP_GST.cs:3641 prints B.AC_STATE) and the code 27 comes from the seeded
    // STATE_MAST row 'Maharashtra', joined without case.
    expect(rows.find((row) => row.table === '3.2' && row.code === '(1)')).toMatchObject({
      placeOfSupply: '27 - MAHARASHTRA',
      taxableValue: '500.00',
      igstAmount: '15.00',
    });
    expect(at('TCS')).toMatchObject({ nature: '', placeOfSupply: '', taxableValue: '' });
    // 37 desktop rows: one place of supply in 3.2(1).
    expect(rows).toHaveLength(37);
  });

  it('computes 3.2(1), sums From..To and reads a blank R_CHARG as N (WP-19)', async () => {
    const response = await get('viewer', url('gstr3b', undefined, '&bookCode=GT4'));
    expect(response.statusCode, response.body).toBe(200);
    const rows = response.json().rows as Array<Record<string, string>>;
    const line = (row: Record<string, string>) => [
      row.table,
      row.code,
      row.placeOfSupply,
      row.taxableValue,
      row.igstAmount,
      row.cgstAmount,
      row.sgstAmount,
    ];
    const at = (table: string, code: string) =>
      line(rows.find((row) => row.table === table && row.code === code)!);
    // (a): the IGST row (250) and the SGST row (100, dated 20 April, inside From..To) count the taxable once each.
    expect(at('3.1', '(a)')).toEqual(['3.1', '(a)', '', '350.00', '7.50', '1.50', '1.50']);
    expect(at('3.1', '(d)')).toEqual(['3.1', '(d)', '', '', '', '', '']);
    expect(line(rows[5]!)).toEqual(['3.1', '', '', '350.00', '7.50', '1.50', '1.50']);
    // Only the unregistered party outside Gujarat (the company state) is an inter-state supply to it; B226: the
    // seeded 'Maharashtra' row joins the party's capitals text without case, so the code 27 prints.
    expect(
      rows.filter((row) => row.table === '3.2' && (row.placeOfSupply ?? '').includes(' - ')),
    ).toEqual([
      expect.objectContaining({
        code: '(1)',
        placeOfSupply: '27 - MAHARASHTRA',
        taxableValue: '250.00',
        igstAmount: '7.50',
      }),
    ]);
    expect(at('4(A)', '(5)')).toEqual(['4(A)', '(5)', '', '300.00', '0.00', '4.50', '4.50']);
    expect(at('6.1', 'Integrated Tax')).toEqual([
      '6.1',
      'Integrated Tax',
      '0.00',
      '4.50',
      '4.50',
      '',
      '',
    ]);
    expect(rows.find((row) => row.code === 'Integrated Tax')!.nature).toBe('7.50');
    expect(rows.find((row) => row.code === 'Centrel Tax')!.nature).toBe('1.50');
    expect(rows.find((row) => row.code === 'State/Ut Tax')!.nature).toBe('1.50');
  });

  it('3.1(d) takes TAX_SIGN + with R_CHARG Y, not TRAN_TYPE P (RP_GST.cs:3583)', async () => {
    await exec(
      `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","MAIN_BOOK","BOOK_TYPE","BOOK_SR_NAME","CUR_USE")
       VALUES($1,'01','01','GT5','TAX 3B','TAX 3B','T','T5','Y')`,
      TENANT,
    );
    // A sale-type '+' row under reverse charge is in (d); a purchase-type '-' row under reverse charge is not.
    await insertTax(TENANT, {
      coBook: 'GT5',
      vchNo: '50001',
      bookName: 'TAX 3B',
      tranType: 'S',
      acCode: 'CREG',
      taxType: 'SGST',
      netAmount: 700,
      taxAmount: 10,
      invoiceValue: 710,
      taxSign: '+',
      reverseCharge: 'Y',
    });
    await insertTax(TENANT, {
      coBook: 'GT5',
      vchNo: '50002',
      bookName: 'TAX 3B',
      tranType: 'P',
      acCode: 'CREG',
      taxType: 'SGST',
      netAmount: 300,
      taxAmount: 5,
      invoiceValue: 305,
      taxSign: '-',
      reverseCharge: 'Y',
    });
    const response = await get('viewer', url('gstr3b', undefined, '&bookCode=GT5'));
    expect(response.statusCode, response.body).toBe(200);
    const d = (response.json().rows as Array<Record<string, string>>).find(
      (row) => row.code === '(d)',
    )!;
    expect([d.taxableValue, d.sgstAmount]).toEqual(['700.00', '10.00']);
  });

  it('back-fills labour rows of any book under a LABOUR WORK main book, only where still at the default (WP-19)', async () => {
    await exec(
      `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","MAIN_BOOK","BOOK_TYPE","BOOK_SR_NAME","CUR_USE")
       VALUES($1,'01','01','GLX','JOB WORK LABOUR','LABOUR WORK','T','LX','Y')`,
      TENANT,
    );
    for (const [vch, metalTax, labourTax] of [
      ['LX001', 3, 0.6],
      ['LX002', 3, 0.6],
    ] as const) {
      await exec(
        `INSERT INTO "LBR_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SL_NET_AMT","TAX_AMT","LBR_DR_AMT","LBR_TAX_AMT")
         VALUES($1,'01','01',$2,'GLX',$3,100,$4,20,$5)`,
        TENANT,
        YEAR,
        vch,
        metalTax,
        labourTax,
      );
    }
    // BOOK_NAME is not 'LABOUR' and the voucher type is not LBRI: the old predicate skipped this row.
    await exec(
      `INSERT INTO "LBR_ISU_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","BOOK_NAME","AC_CODE","IT_CODE","ITM_PCS","ITM_NWT","NET_AMT","LBR_AMT")
       VALUES($1,'01','01',$2,'GLX','LX001',1,$3::date,'JOB WORK LABOUR','CREG','ZO1',1,1,100,20)`,
      TENANT,
      YEAR,
      DAY,
    );
    // Already holds a share (a writer stored it): must not be overwritten.
    await exec(
      `INSERT INTO "LBR_ISU_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","BOOK_NAME","AC_CODE","IT_CODE","ITM_PCS","ITM_NWT","NET_AMT","LBR_AMT","IT_NET_AMT","IT_TAX_AMT")
       VALUES($1,'01','01',$2,'GLX','LX002',1,$3::date,'JOB WORK LABOUR','CREG','ZO1',1,1,100,20,40,'1.2')`,
      TENANT,
      YEAR,
      DAY,
    );
    const migration = readFileSync(
      new URL(
        '../../../packages/db/prisma/migrations/20261122110000_labour_detail_gst_shares/migration.sql',
        import.meta.url,
      ),
      'utf8',
    );
    // The back-fill statement alone: the owner role sees every tenant, so the BEGIN/preflight/COMMIT wrapper (covered
    // by labourGstSharesMigration.db.test.ts) is not needed here.
    await exec(
      migration.slice(migration.indexOf('WITH voucher'), migration.lastIndexOf('COMMIT;')),
    );
    const stored = await owner.$queryRawUnsafe<Array<Record<string, unknown>>>(
      `SELECT "VCH_NO","IT_NET_AMT","IT_TAX_AMT","IT_LBR_AMT","IT_LBR_TAX" FROM "LBR_ISU_DETL"
        WHERE tenant_id=$1 AND "CO_BOOK"='GLX' ORDER BY "VCH_NO"`,
      TENANT,
    );
    expect(stored).toEqual([
      { VCH_NO: 'LX001', IT_NET_AMT: 100, IT_TAX_AMT: '3', IT_LBR_AMT: 20, IT_LBR_TAX: '0.6' },
      { VCH_NO: 'LX002', IT_NET_AMT: 40, IT_TAX_AMT: '1.2', IT_LBR_AMT: 0, IT_LBR_TAX: null },
    ]);
    const response = await get('viewer', url('gstr1', 'HSN', '&bookCode=GLX'));
    expect(response.statusCode, response.body).toBe(200);
    const rows = response.json().rows as Array<Record<string, string>>;
    expect(rows.find((row) => row.hsn === '9983')).toMatchObject({ taxableValue: '140.00' });
    expect(rows.find((row) => row.hsn === '998892')).toMatchObject({ taxableValue: '20.00' });
  });

  it('applies book, party, location, company, year and date scope and refuses location replacement', async () => {
    const filtered = await get(
      'viewer',
      url('gstr1', 'B2B', '&bookCode=GSL&partyCode=CREG&lcCode=01'),
    );
    expect(filtered.statusCode, filtered.body).toBe(200);
    expect(filtered.json().rows).toHaveLength(2);
    const wrongParty = await get('viewer', url('gstr1', 'B2B', '&partyCode=UREG'));
    expect(wrongParty.statusCode).toBe(200);
    expect(wrongParty.json().rows).toEqual([]);
    const wrongLocation = await get('viewer', url('gstr1', 'B2B', '&lcCode=02'));
    expect(wrongLocation.statusCode).toBe(409);
    expect(wrongLocation.json()).toEqual({ error: 'scope-mismatch' });
  });

  it('fails closed for missing, unknown and source-incomplete sections and invalid dates', async () => {
    for (const [target, status, error] of [
      [url('gstr1'), 400, 'missing-section'],
      [url('gstr1', 'WHAT'), 400, 'invalid-section'],
      [url('gstr1', 'TCS'), 400, 'invalid-section'],
      [url('gstr2', 'HSN'), 422, 'section-not-supported'],
      [url('gstr1', 'B2B', '&unexpected=x'), 400, 'invalid-query'],
      [url('gstr1', 'B2B', '&bookCode=LONG'), 400, 'invalid-query'],
      [`/reports/gst-report?view=gstr1&section=B2B&fromDate=no&toDate=${TO}`, 400, 'invalid-date'],
      [
        `/reports/gst-report?view=gstr3b&section=B2B&fromDate=${FROM}&toDate=${TO}`,
        400,
        'invalid-section',
      ],
    ] as const) {
      const response = await get('viewer', target);
      expect(response.statusCode, `${target}: ${response.body}`).toBe(status);
      expect(response.json().error).toBe(error);
    }
  });

  it('requires list rights for JSON and print rights for all exports', async () => {
    expect((await get('blocked', url('gstr1', 'B2B'))).statusCode).toBe(403);
    expect((await get('viewer', url('gstr1', 'B2B'))).statusCode).toBe(200);
    for (const extension of ['csv', 'xlsx', 'pdf']) {
      expect(
        (
          await get(
            'viewer',
            url('gstr1', 'B2B').replace('gst-report?', `gst-report/export.${extension}?`),
          )
        ).statusCode,
      ).toBe(403);
      expect(
        (
          await get(
            'printer',
            url('gstr1', 'B2B').replace('gst-report?', `gst-report/export.${extension}?`),
          )
        ).statusCode,
      ).toBe(200);
    }
  });

  it('exports CSV, XLSX and PDF from the same exact dataset', async () => {
    const query = `view=gstr1&section=B2CL&fromDate=${FROM}&toDate=${TO}`;
    const json = (await get('printer', `/reports/gst-report?${query}`)).json();
    const csv = await get('printer', `/reports/gst-report/export.csv?${query}`);
    expect(csv.statusCode, csv.body).toBe(200);
    expect(csv.headers['content-disposition']).toBe('attachment; filename="B2CL.csv"');
    expect(csv.body).toContain(
      `${json.rows[0].invoiceNo},${json.rows[0].invoiceDate},${json.rows[0].invoiceValue}`,
    );

    const xlsx = await get('printer', `/reports/gst-report/export.xlsx?${query}`);
    expect(xlsx.statusCode, xlsx.body).toBe(200);
    const parts = unzipSync(new Uint8Array(xlsx.rawPayload));
    const workbookText = Object.values(parts)
      .map((part) => strFromU8(part))
      .join('');
    expect(workbookText).toContain(json.rows[0].invoiceNo);
    expect(workbookText).toContain('Invoice Value');

    const pdf = await get('printer', `/reports/gst-report/export.pdf?${query}`);
    expect(pdf.statusCode, pdf.body).toBe(200);
    expect(pdf.rawPayload.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    expect(renderer.html.at(-1)).toContain(json.rows[0].invoiceNo);
    expect(renderer.html.at(-1)).toContain('Invoice Value');
  });

  it('shows EXP, EXEMP and DOCS as the desktop caption grid with no query, rows or CSV (WP-19)', async () => {
    for (const [section, title] of [
      ['EXP', 'Summary For Exp(6)'],
      ['EXEMP', 'Summary For Nill Rated,Exmp and Non Gst outword(8)'],
      ['DOCS', 'Summary of Doc. issued The Tax Period'],
    ] as const) {
      const response = await get('viewer', url('gstr1', section));
      expect(response.statusCode, `${section}: ${response.body}`).toBe(200);
      expect(response.json()).toMatchObject({ section, title, rows: [], totals: {} });
      expect(response.json().metadata.headerOnly).toBe(true);
      const csv = await get(
        'printer',
        url('gstr1', section).replace('gst-report?', 'gst-report/export.csv?'),
      );
      expect(csv.statusCode, csv.body).toBe(422);
      expect(csv.json().error).toBe(section === 'EXP' ? 'csv-not-settled' : 'csv-not-emitted');
    }
  });

  it('exports every GSTR-1 section B2B..HSN as one workbook in the desktop sheet order (WP-19 Q6)', async () => {
    const query = `fromDate=${FROM}&toDate=${TO}`;
    expect((await get('viewer', `/reports/gst-report/workbook.xlsx?${query}`)).statusCode).toBe(
      403,
    );
    const refused = await get('printer', `/reports/gst-report/workbook.xlsx?${query}&section=B2B`);
    expect(refused.statusCode).toBe(400);
    const xlsx = await get('printer', `/reports/gst-report/workbook.xlsx?${query}`);
    expect(xlsx.statusCode, xlsx.body).toBe(200);
    const parts = unzipSync(new Uint8Array(xlsx.rawPayload));
    const workbook = strFromU8(parts['xl/workbook.xml']!);
    const names = [...workbook.matchAll(/<sheet [^>]*name="([^"]+)"/g)].map((m) => m[1]);
    expect(names).toEqual([
      'B2B',
      'B2CL',
      'B2CS',
      'CDNR',
      'CDNUR',
      'EXP',
      'AT',
      'ATADJ',
      'EXEMP',
      'HSN',
    ]);
    const text = Object.values(parts)
      .map((part) => strFromU8(part))
      .join('');
    const b2cl = (await get('printer', url('gstr1', 'B2CL'))).json();
    expect(text).toContain(b2cl.rows[0].invoiceNo);
    expect(text).toContain('Nil Rated Supply');
    expect(text).not.toContain('Nature Of Document');
  });

  it('keeps return amounts numeric in the HSN CSV, as RP_GST.SaveCSV writes them', async () => {
    // RP_GST.cs:3114-3145 joins the grid cells with commas, so the sale-return HSN row (7113, -1.25 g) reaches the
    // file as plain numbers. A leading apostrophe would make them text for the GST portal and for Excel sums.
    const csv = await get(
      'printer',
      url('gstr1', 'HSN').replace('gst-report?', 'gst-report/export.csv?'),
    );
    expect(csv.statusCode, csv.body).toBe(200);
    expect(csv.headers['content-disposition']).toBe('attachment; filename="HSNSUM.csv"');
    const [header, ...lines] = csv.body.split('\r\n').filter(Boolean);
    const names = header!.split(',');
    const returnLine = lines.map((line) => line.split(',')).find((cells) => cells[3] === '-1.25');
    expect(returnLine, csv.body).toBeDefined();
    const at = (name: string) => returnLine![names.indexOf(name)];
    expect(at('Total Qty')).toBe('-1.25');
    expect(at('Total Value')).toBe('-206.00');
    expect(at('Taxable Value')).toBe('-200.00');
    expect(at('IGST Amount')).toBe('-6.00');
    // No numeric column of any row may carry the spreadsheet-neutralising apostrophe.
    for (const line of lines) expect(line).not.toMatch(/"'-?\d/);
  });

  it('does not change business or staging data while executing reports and exports', async () => {
    const snapshot = async () =>
      owner.$queryRawUnsafe<Array<{ table_name: string; rows: number }>>(
        `SELECT table_name,count(*)::int AS rows FROM (
         SELECT 'TAX_DATA' AS table_name FROM "TAX_DATA" WHERE tenant_id=$1
         UNION ALL SELECT 'SL_DETL' FROM "SL_DETL" WHERE tenant_id=$1
         UNION ALL SELECT 'SL_DETL_RTN' FROM "SL_DETL_RTN" WHERE tenant_id=$1
         UNION ALL SELECT 'LBR_ISU_DETL' FROM "LBR_ISU_DETL" WHERE tenant_id=$1
       ) x GROUP BY table_name ORDER BY table_name`,
        TENANT,
      );
    const before = await snapshot();
    await get('printer', url('gstr1', 'B2B'));
    await get('printer', url('gstr1', 'HSN').replace('gst-report?', 'gst-report/export.csv?'));
    await get(
      'printer',
      url('gstr3b', undefined, '&bookCode=GT3').replace('gst-report?', 'gst-report/export.xlsx?'),
    );
    expect(await snapshot()).toEqual(before);
  });
});
