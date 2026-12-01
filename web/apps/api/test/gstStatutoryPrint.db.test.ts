import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import type { PdfRenderer } from '../src/modules/reports/render.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * Gst Report -> the Gstr 1, Gstr 2 and Gstr 3 prints over HTTP and forced RLS (RP_GST.cs:1758-2207). The figures are
 * worked out by hand from the layouts' formulas; the scope sentinels each differ from a printed row in one dimension.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const TENANT = 'gst-print-db';
const OTHER_TENANT = 'gst-print-other';
const PASSWORD = 'Gst-Print!2026';
const SECRET = 'gst-print-test-signing-secret-over-thirty-two-characters';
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
    return Buffer.from('%PDF-1.4\n%gst-print\n%%EOF');
  }
}

(enabled ? describe : describe.skip)('Gst Report statutory prints over HTTP', () => {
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
    for (const row of rows)
      await owner.$executeRawUnsafe(`DELETE FROM "${row.table_name}" WHERE tenant_id=$1`, tenant);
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
  const print = (user: string, query: string) =>
    app.inject({
      method: 'GET',
      url: `/reports/gst-report/print?${query}&fromDate=${FROM}&toDate=${TO}`,
      headers: { cookie: cookies[user]! },
    });
  /** The cells of one row, in order, whatever their attributes: amounts are in the en-IN grouping the print uses. */
  const cells = (...values: string[]) =>
    new RegExp(
      values
        .map((value) => `<td[^>]*>${value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}</td>`)
        .join(''),
    );
  const html = async (query: string, user = 'viewer') => {
    const response = await print(user, `${query}&format=html`);
    expect(response.statusCode, response.body).toBe(200);
    expect(response.headers['content-type']).toContain('text/html');
    return response.body;
  };

  interface Tax {
    tenant?: string;
    co?: string;
    lc?: string;
    year?: string;
    book: string;
    vch: string;
    name: string;
    tran?: string;
    date?: string;
    ac: string;
    code?: string;
    type: string;
    prc?: number;
    net: number;
    tax: number;
    disc?: number;
    tot: number;
    sign?: string;
    party?: string;
    bill?: string;
  }
  const tax = (t: Tax) =>
    exec(
      `INSERT INTO "TAX_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","BOOK_NAME","TRAN_TYPE","VCH_DATE","AC_CODE","TAX_CODE","TAX_TYPE","TAX_PRC","NET_AMT","TAX_AMT","DISC_AMT","TOT_AMT","TAX_SIGN","PARTY_NAME","BILL_NO","ISR_NO")
       VALUES($1,$2,$3,$4,$5,$6,1,$7,$8,$9::date,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,0)`,
      t.tenant ?? TENANT,
      t.co ?? '01',
      t.lc ?? '01',
      t.year ?? YEAR,
      t.book,
      t.vch,
      t.name,
      t.tran ?? 'S',
      t.date ?? DAY,
      t.ac,
      t.code ?? '91',
      t.type,
      t.prc ?? 1.5,
      t.net,
      t.tax,
      t.disc ?? 0,
      t.tot,
      t.sign ?? '+',
      t.party ?? '',
      t.bill ?? '',
    );
  /** A GST bill is a CGST row and an SGST row of the same amounts. */
  const bill = async (t: Omit<Tax, 'type'>) => {
    await tax({ ...t, type: 'CGST' });
    await tax({ ...t, type: 'SGST' });
  };

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe(TENANT);
    await wipe(OTHER_TENANT);
    await seedCompany(runtime, TENANT, '01', { coName: 'Print <Jewellers>', lcCode: '01' });
    await seedCompany(runtime, OTHER_TENANT, '01', { coName: 'Other Tenant', lcCode: '01' });
    await exec(
      `UPDATE "CO_MAST" SET "CO_GST_NO"='24AAAAA0000A1Z5' WHERE tenant_id=$1 AND "CO_CODE"='01'`,
      TENANT,
    );
    await exec(
      `INSERT INTO "STATE_MAST"(tenant_id,"STATE_CODE","STATE_SHORT","STATE_NAME") VALUES
       ($1,'24','GJ','Gujarat'),($1,'27','MH','Maharashtra')`,
      TENANT,
    );
    await exec(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GSTNO","AC_GST_TYPE","AC_STATE") VALUES
       ($1,'01','01','CREG','Buyer One','24ABCDE1234F1Z5','L','Gujarat'),
       ($1,'01','01','UREG','Walk In','','L','Gujarat'),
       ($1,'01','01','UINT','Out Of State','','I','Maharashtra'),
       ($1,'01','01','SUP','Supplier One','24SUPPL1234F1Z5','L','Gujarat'),
       ($1,'01','01','SUPI','Inter Supplier','27SUPPL1234F1Z5','I','Maharashtra')`,
      TENANT,
    );
    for (const [code, main, prefix, type] of [
      ['GSL', 'SALES', 'S', 'T'],
      ['GSR', 'SALES RETURNE', 'SR', 'T'],
      ['GPR', 'PURCHASE', 'P', 'T'],
      ['GOA', 'ORD ADJUST', 'OA', 'T'],
      ['GES', 'SALES', 'E', 'M'],
    ] as const)
      await exec(
        `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","MAIN_BOOK","BOOK_TYPE","BOOK_SR_NAME","CUR_USE")
         VALUES($1,'01','01',$2,$3::text,$3::varchar(30),$4,$5,'Y')`,
        TENANT,
        code,
        main,
        type,
        prefix,
      );

    // Sales. 1: CGST + SGST on 1000 less 10 discount (taxable 990, tax 29.70, bill 1,019.70).
    await bill({
      book: 'GSL',
      vch: '00001',
      name: 'SALES',
      ac: 'CREG',
      net: 1000,
      disc: 10,
      tax: 14.85,
      tot: 1019.7,
    });
    // 2: IGST 3% on 500 for a walk-in out of state, the party's name typed on the bill.
    await tax({
      book: 'GSL',
      vch: '00002',
      name: 'SALES',
      ac: 'UINT',
      type: 'IGST',
      prc: 3,
      net: 500,
      tax: 15,
      tot: 515,
      party: 'WALK-IN <X>',
    });
    // 3: an unregistered buyer above 250,000 (B2CL).
    await bill({
      book: 'GSL',
      vch: '00003',
      name: 'SALES',
      ac: 'UREG',
      net: 250000,
      tax: 3750,
      tot: 257500,
    });
    // 5: a sales return of 100 (credit note, TAX_SIGN -) on the registered buyer.
    await bill({
      book: 'GSR',
      vch: '00005',
      name: 'SALES RETURNE',
      ac: 'CREG',
      net: 100,
      tax: 1.5,
      tot: 103,
      sign: '-',
      date: `${startYear}-04-03`,
    });
    // 8: an advance adjustment.
    await bill({
      book: 'GOA',
      vch: '00008',
      name: 'ORD ADJUST',
      ac: 'UREG',
      net: 300,
      tax: 4.5,
      tot: 309,
    });
    // Purchases. 9: the supplier's bill INV-77, CGST + SGST 6 each on 400. 10: IGST 20 on 800 from another state.
    await bill({
      book: 'GPR',
      vch: '00009',
      name: 'PURCHASE',
      tran: 'P',
      ac: 'SUP',
      net: 400,
      tax: 6,
      tot: 412,
      sign: '-',
      bill: 'INV-77',
      date: `${startYear}-04-07`,
    });
    await tax({
      book: 'GPR',
      vch: '00010',
      name: 'PURCHASE',
      tran: 'P',
      ac: 'SUPI',
      type: 'IGST',
      prc: 3,
      net: 800,
      tax: 20,
      tot: 824,
      sign: '-',
      date: `${startYear}-04-08`,
    });
    // Sentinels, each one dimension away from a printed row: location, company, year, date, estimate book, tenant.
    await bill({
      book: 'GSL',
      vch: 'LCSENT',
      name: 'SALES',
      ac: 'CREG',
      net: 9999,
      tax: 99,
      tot: 10197,
      lc: '02',
    });
    await bill({
      book: 'GSL',
      vch: 'COSENT',
      name: 'SALES',
      ac: 'CREG',
      net: 9999,
      tax: 99,
      tot: 10197,
      co: '02',
    });
    await bill({
      book: 'GSL',
      vch: 'YRSENT',
      name: 'SALES',
      ac: 'CREG',
      net: 9999,
      tax: 99,
      tot: 10197,
      year: `${startYear - 1}-${startYear}`,
    });
    await bill({
      book: 'GSL',
      vch: 'DTSENT',
      name: 'SALES',
      ac: 'CREG',
      net: 9999,
      tax: 99,
      tot: 10197,
      date: `${startYear}-05-01`,
    });
    await bill({
      book: 'GES',
      vch: 'ESTSENT',
      name: 'SALES',
      ac: 'CREG',
      net: 9999,
      tax: 99,
      tot: 10197,
    });
    await bill({
      tenant: OTHER_TENANT,
      book: 'GSL',
      vch: 'TNSENT',
      name: 'SALES',
      ac: 'CREG',
      net: 9999,
      tax: 99,
      tot: 10197,
    });

    for (const [name, view] of [
      ['viewer', 'Y'],
      ['blocked', 'N'],
    ] as const) {
      await exec(
        `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
         VALUES($1,'01',$2,$3,'USER','N','N','N','N')`,
        TENANT,
        name,
        await hashPassword(PASSWORD),
      );
      await exec(
        `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
         VALUES($1,'01','01',$2,'Report','Gst Report',$3,'N','N','N')`,
        TENANT,
        name,
        view,
      );
    }
    app = await buildApp({
      prisma: runtime,
      secret: SECRET,
      secureCookies: false,
      pdfRenderer: renderer,
    });
    cookies.viewer = await login('viewer');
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

  it('prints every outward bill of the session year in Gstr 1 and nothing of another scope', async () => {
    const body = await html('doc=gstr1');
    expect(body).toContain('FORM GSTR 1');
    expect(body).toContain('Gstr 1 Total Entry');
    expect(body).toContain('24AAAAA0000A1Z5');
    expect(body).toContain('Print &lt;Jewellers&gt;');
    // Lines by date then bill: the return of 3 April first, then 5 April S-00001, S-00002, S-00003 and OA-00008.
    const lines = [...body.matchAll(/<tr><td>((?:S|SR|OA)-\d+)<\/td>/g)].map((m) => m[1]);
    expect(lines).toEqual(['SR-00005', 'OA-00008', 'S-00001', 'S-00002', 'S-00003']);
    for (const sentinel of [
      'LCSENT',
      'COSENT',
      'YRSENT',
      'DTSENT',
      'ESTSENT',
      'TNSENT',
      'P-00009',
    ]) {
      expect(body).not.toContain(sentinel);
    }
    // S-00001: goods 990.00, CGST 14.85, SGST 14.85, bill 1,019.70, in Gujarat; S-00002 names the walk-in as typed.
    expect(body).toMatch(
      cells(
        'S-00001',
        `05/04/${startYear}`,
        'Buyer One',
        '24ABCDE1234F1Z5',
        '990.00',
        '0.00',
        '0.00',
        '1.50',
        '14.85',
        '1.50',
        '14.85',
        '1,019.70',
        'GJ',
      ),
    );
    expect(body).toMatch(
      cells(
        'S-00002',
        `05/04/${startYear}`,
        'WALK-IN &lt;X&gt;',
        '',
        '500.00',
        '3.00',
        '15.00',
        '0.00',
        '0.00',
        '0.00',
        '0.00',
        '515.00',
        'MH',
      ),
    );
    // Grand total: goods 990 + 500 + 250,000 + 300 - 100; IGST 15; CGST 14.85 + 3,750 + 4.50 - 1.50; bills 1,019.70 + 515 + 257,500 + 309 - 103.
    expect(body).toMatch(
      cells(
        'Grand Total :',
        '2,51,690.00',
        '',
        '15.00',
        '',
        '3,767.85',
        '',
        '3,767.85',
        '2,59,240.70',
        '',
      ),
    );
  });

  it('narrows Gstr 1 to the section on the screen and names it as the desktop does', async () => {
    const b2b = await html('doc=gstr1&section=B2B');
    expect(b2b).toContain('Summary For B2B(4)');
    expect([...b2b.matchAll(/<tr><td>((?:S|SR|OA)-\d+)<\/td>/g)].map((m) => m[1])).toEqual([
      'S-00001',
    ]);
    const b2cl = await html('doc=gstr1&section=B2CL');
    expect(b2cl).toContain('Summary For B2CL(5)');
    expect([...b2cl.matchAll(/<tr><td>((?:S|SR|OA)-\d+)<\/td>/g)].map((m) => m[1])).toEqual([
      'S-00003',
    ]);
    const b2cs = await html('doc=gstr1&section=B2CS');
    expect([...b2cs.matchAll(/<tr><td>((?:S|SR|OA)-\d+)<\/td>/g)].map((m) => m[1])).toEqual([
      'S-00002',
    ]);
    const cdnr = await html('doc=gstr1&section=CDNR');
    expect(cdnr).toContain('Summary For CDNR(9B)');
    expect([...cdnr.matchAll(/<tr><td>((?:S|SR|OA)-\d+)<\/td>/g)].map((m) => m[1])).toEqual([
      'SR-00005',
    ]);
    const adv = await html('doc=gstr1&section=AT');
    expect(adv).toContain('Summary For Advance Adjust(11B)');
    expect([...adv.matchAll(/<tr><td>((?:S|SR|OA)-\d+)<\/td>/g)].map((m) => m[1])).toEqual([
      'OA-00008',
    ]);
  });

  it('narrows to the Book and Party boxes of the screen', async () => {
    const byBook = await html('doc=gstr1&bookCode=GSR');
    expect([...byBook.matchAll(/<tr><td>((?:S|SR|OA)-\d+)<\/td>/g)].map((m) => m[1])).toEqual([
      'SR-00005',
    ]);
    const byParty = await html('doc=gstr1&partyCode=UINT');
    expect([...byParty.matchAll(/<tr><td>((?:S|SR|OA)-\d+)<\/td>/g)].map((m) => m[1])).toEqual([
      'S-00002',
    ]);
  });

  it("prints the purchases in Gstr 2 under the supplier's bill number with the input-side sign", async () => {
    const body = await html('doc=gstr2');
    expect(body).toContain('FORM GSTR 2');
    // INV-77: goods = TOT_AMT 412.00, CGST and SGST 6.00 at 1.50; P-00010: IGST 20 at 3.00, goods 824.00.
    expect(body).toMatch(
      cells(
        'INV-77',
        `07/04/${startYear}`,
        'Supplier One',
        '24SUPPL1234F1Z5',
        '412.00',
        '0.00',
        '0.00',
        '1.50',
        '6.00',
        '1.50',
        '6.00',
        '412.00',
        '24',
      ),
    );
    expect(body).toMatch(
      cells(
        'P-00010',
        `08/04/${startYear}`,
        'Inter Supplier',
        '27SUPPL1234F1Z5',
        '824.00',
        '3.00',
        '20.00',
        '0.00',
        '0.00',
        '0.00',
        '0.00',
        '824.00',
        '27',
      ),
    );
    expect(body).not.toContain('S-00001');
    expect(body).toMatch(
      cells('Grand Total :', '1,236.00', '', '20.00', '', '6.00', '', '6.00', '1,236.00', ''),
    );
  });

  it('prints Gstr 3 from both transaction types, inward first, with the net as Payable or Balance', async () => {
    const body = await html('doc=gstr3');
    expect(body).toContain('FORM GSTR 3');
    expect(body.indexOf('Detail Of Inward Supplies From GSTR - 2')).toBeGreaterThan(-1);
    expect(body.indexOf('Detail Of Inward Supplies From GSTR - 2')).toBeLessThan(
      body.indexOf('Detail Of Outward Supplies From GSTR - 1'),
    );
    // TAX_SIGN is the direction: the purchases and the sales return (all '-') are the inward set. Intra-state registered:
    // taxable -(100 + 400), CGST and SGST -(1.50 + 6); inter-state registered: -800 with IGST -20.
    expect(body).toMatch(
      cells('1', 'Intra State Registered Taxpayer', '-500.00', '0.00', '-7.50', '-7.50'),
    );
    expect(body).toMatch(
      cells('2', 'Inter State Registered Taxpayer', '-800.00', '-20.00', '0.00', '0.00'),
    );
    // Outward: registered 1,000; consumers within the state 250,000 + 300 with CGST and SGST 3,750 + 4.50; out of state 500, IGST 15.
    expect(body).toMatch(
      cells('3', 'Intra State Registered Taxpayer', '1,000.00', '0.00', '14.85', '14.85'),
    );
    expect(body).toMatch(
      cells('4', 'Intra State Consumers', '2,50,300.00', '0.00', '3,754.50', '3,754.50'),
    );
    expect(body).toMatch(cells('5', 'Inter State Consumers', '500.00', '15.00', '0.00', '0.00'));
    // Net: taxable 251,800 - 1,300; IGST 15 - 20 is a balance; CGST and SGST -7.50 + 14.85 + 3,754.50 = 3,761.85.
    expect(body).toMatch(cells('Payable Tax :', '2,50,500.00', '', '3,761.85', '3,761.85'));
    expect(body).toMatch(cells('Balance Tax :', '', '-5.00', '', ''));
  });

  it('leaves the View right as the only gate and refuses what is not valid', async () => {
    // RP_GST never tests UserPrint on these buttons: a viewer without the Print right prints.
    expect((await print('viewer', 'doc=gstr1&format=html')).statusCode).toBe(200);
    const blocked = await print('blocked', 'doc=gstr1&format=html');
    expect(blocked.statusCode).toBe(403);
    expect(blocked.json()).toMatchObject({ error: 'forbidden' });
    expect((await print('viewer', 'doc=gstr9&format=html')).statusCode).toBe(400);
    expect((await print('viewer', 'doc=gstr1&section=NOPE&format=html')).statusCode).toBe(400);
    const outside = await app.inject({
      method: 'GET',
      url: `/reports/gst-report/print?doc=gstr1&fromDate=${startYear - 1}-01-01&toDate=${TO}&format=html`,
      headers: { cookie: cookies.viewer! },
    });
    expect(outside.statusCode).toBe(400);
    expect(outside.json()).toMatchObject({ error: 'date-outside-year' });
  });

  it('renders the PDF from the same document', async () => {
    renderer.html.length = 0;
    const response = await print('viewer', 'doc=gstr3');
    expect(response.statusCode, response.body).toBe(200);
    expect(response.headers['content-type']).toBe('application/pdf');
    expect(renderer.html).toHaveLength(1);
    expect(renderer.html[0]).toContain('FORM GSTR 3');
    expect(renderer.html[0]).toContain('@page{size:A4 portrait');
  });
});
