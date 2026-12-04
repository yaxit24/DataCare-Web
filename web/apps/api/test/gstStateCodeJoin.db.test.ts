import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import type { PdfRenderer } from '../src/modules/reports/render.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * B226: the Gst Report joins STATE_MAST to the party's state on the name (RP_GST.cs:2665, :3195, :3217: `LEFT JOIN
 * STATE_MAST AS C ON B.AC_STATE = C.STATE_NAME`). SQL Server compares those strings without case and pads the shorter
 * one with blanks, so a trailing blank never keeps two names apart. The desktop installer's own state list holds one
 * such name, 'Arunachal Pradesh ' (code 12, short AR; Next24.BAK, test/fixtures/desktop-template/STATE_MAST.json),
 * while the party master saves the state typed in capitals and trimmed (MS_ACCT.cs:7786 saves the combo text; the web
 * party master upper-cases and trims). The three joins of the web (the Gstr 1 / Gstr 2 print loader, the section grids
 * and the GSTR-3B grid) must therefore print the code for that party as the desktop does.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const TENANT = 'gst-state-join-db';
const PASSWORD = 'Gst-State!2026';
const SECRET = 'gst-state-join-signing-secret-over-thirty-two-characters';
/** 15:30 on 1 December 2026 in India: inside the session year 2026-2027 (WP-X3 business clock). */
const FROZEN = new Date('2026-12-01T10:00:00.000Z');
const startYear = 2026;
const YEAR = `${startYear}-${startYear + 1}`;
const FROM = `${startYear}-04-01`;
const TO = `${startYear}-04-30`;
const DAY = `${startYear}-04-05`;
const PURCHASE_DAY = `${startYear}-04-09`;

class CapturingRenderer implements PdfRenderer {
  async render(): Promise<Buffer> {
    return Buffer.from('%PDF-1.4\n%gst-state-join\n%%EOF');
  }
}

(enabled ? describe : describe.skip)('Gst Report: State Code from STATE_MAST (B226)', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  let app: FastifyInstance;
  let cookie = '';
  const exec = (sql: string, ...params: unknown[]) => owner.$executeRawUnsafe(sql, ...params);
  const wipe = async () => {
    const rows: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
      `SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    for (const row of rows)
      await owner.$executeRawUnsafe(`DELETE FROM "${row.table_name}" WHERE tenant_id=$1`, TENANT);
  };
  const get = (url: string) => app.inject({ method: 'GET', url, headers: { cookie } });
  const range = `fromDate=${FROM}&toDate=${TO}`;
  /** The cells of one printed row, in order, whatever their attributes. */
  const cells = (...values: string[]) =>
    new RegExp(
      values
        .map((value) => `<td[^>]*>${value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}</td>`)
        .join(''),
    );
  const printed = async (doc: string) => {
    const response = await get(`/reports/gst-report/print?doc=${doc}&${range}&format=html`);
    expect(response.statusCode, response.body).toBe(200);
    return response.body;
  };
  /** A GST bill of one party: the SGST row is SR_NO 1 and the CGST row SR_NO 2, as the desktop stores it. */
  const bill = async (
    book: string,
    vch: string,
    tran: 'S' | 'P',
    sign: '+' | '-',
    date: string,
  ) => {
    for (const [srNo, type] of [
      [1, 'SGST'],
      [2, 'CGST'],
    ] as const)
      await exec(
        `INSERT INTO "TAX_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","BOOK_NAME","TRAN_TYPE","VCH_DATE","AC_CODE","TAX_CODE","TAX_TYPE","TAX_PRC","NET_AMT","TAX_AMT","DISC_AMT","TOT_AMT","TAX_SIGN","R_CHARG","PARTY_NAME","BILL_NO","ISR_NO")
         VALUES($1,'01','01',$2,$3,$4,$5,$6,$7,$8::date,'ARPT','91',$9,1.5,100,1.5,0,103,$10,'N','',$11,0)`,
        TENANT,
        YEAR,
        book,
        vch,
        srNo,
        tran === 'S' ? 'SALES' : 'PURCHASE',
        tran,
        date,
        type,
        sign,
        tran === 'P' ? 'INV-AR' : '',
      );
  };

  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(FROZEN);
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe();
    await seedCompany(runtime, TENANT, '01', { coName: 'State Join Jewellers', lcCode: '01' });
    // The company is in Gujarat, as the company master saves it (upper case): the party's state is another one.
    await exec(
      `UPDATE "CO_MAST" SET "CO_STATE"='GUJARAT',"CO_STATE_CODE"='24' WHERE tenant_id=$1 AND "CO_CODE"='01'`,
      TENANT,
    );
    // An unregistered party of Arunachal Pradesh, the state text the way the party master saves it.
    await exec(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GSTNO","AC_GST_TYPE","AC_STATE")
       VALUES ($1,'01','01','ARPT','Arunachal Walk In','','I','ARUNACHAL PRADESH')`,
      TENANT,
    );
    for (const [code, main, prefix] of [
      ['GSL', 'SALES', 'S'],
      ['GPR', 'PURCHASE', 'P'],
    ] as const)
      await exec(
        `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","MAIN_BOOK","BOOK_TYPE","BOOK_SR_NAME","CUR_USE")
         VALUES($1,'01','01',$2,$3::text,$3::varchar(30),'T',$4,'Y')`,
        TENANT,
        code,
        main,
        prefix,
      );
    await exec(
      `INSERT INTO "TAX_MAST"(tenant_id,"CO_CODE","TAX_CODE","SR_NO","TAX_NAME","TAX_PRC") VALUES ($1,'01','91',0,'GST 3%',3)`,
      TENANT,
    );
    await bill('GSL', '00051', 'S', '+', DAY);
    await bill('GPR', '00052', 'P', '-', PURCHASE_DAY);
    await exec(
      `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
       VALUES($1,'01','viewer',$2,'USER','N','N','N','N')`,
      TENANT,
      await hashPassword(PASSWORD),
    );
    await exec(
      `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
       VALUES($1,'01','01','viewer','Report','Gst Report','Y','N','N','N')`,
      TENANT,
    );
    app = await buildApp({
      prisma: runtime,
      secret: SECRET,
      secureCookies: false,
      pdfRenderer: new CapturingRenderer(),
    });
    const response = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: { 'x-tenant-id': TENANT },
      payload: {
        coCode: '01',
        lcCode: '01',
        coYear: YEAR,
        loginName: 'viewer',
        password: PASSWORD,
      },
    });
    expect(response.statusCode, response.body).toBe(200);
    const values = response.headers['set-cookie'];
    cookie = (Array.isArray(values) ? values : [values ?? ''])
      .map((value) => value.split(';', 1)[0])
      .join('; ');
  });

  afterAll(async () => {
    vi.useRealTimers();
    if (app) await app.close();
    if (owner) {
      await wipe();
      await owner.$disconnect();
    }
    if (runtime) await runtime.$disconnect();
  });

  it("provisioning ships the installer's Arunachal Pradesh row as it is, with its trailing blank", async () => {
    const rows = await owner.$queryRawUnsafe<
      Array<{ code: string; short: string; name: string; padded: boolean }>
    >(
      `SELECT "STATE_CODE" code,"STATE_SHORT" short,"STATE_NAME" name,("STATE_NAME" LIKE '% ') padded
         FROM "STATE_MAST" WHERE tenant_id=$1 AND "STATE_CODE"='12'`,
      TENANT,
    );
    expect(rows).toEqual([{ code: '12', short: 'AR', name: 'Arunachal Pradesh ', padded: true }]);
  });

  it('prints the short name in Gstr 1 and the code in Gstr 2 of a state the installer lists with a trailing blank', async () => {
    // The sale: goods 100.00, CGST and SGST 1.50 at 1.50, bill 103.00, state short name AR.
    expect(await printed('gstr1')).toMatch(
      cells(
        'S-00051',
        `05/04/${startYear}`,
        'Arunachal Walk In',
        '',
        '100.00',
        '-',
        '-',
        '1.50',
        '1.50',
        '1.50',
        '1.50',
        '103.00',
        'AR',
      ),
    );
    // The purchase under the supplier's bill number: the same bill, state code 12.
    expect(await printed('gstr2')).toMatch(
      cells(
        'INV-AR',
        `09/04/${startYear}`,
        'Arunachal Walk In',
        '',
        '100.00',
        '-',
        '-',
        '1.50',
        '1.50',
        '1.50',
        '1.50',
        '103.00',
        '12',
      ),
    );
  });

  it('shows the code in the Gstr 1 B2CS grid place of supply', async () => {
    const response = await get(`/reports/gst-report?view=gstr1&section=B2CS&${range}`);
    expect(response.statusCode, response.body).toBe(200);
    // The grid shows the master's own spelling of the state (STATE_MAST.STATE_NAME) after its code.
    expect(response.json().rows).toEqual([
      expect.objectContaining({ placeOfSupply: '12 - Arunachal Pradesh', taxableValue: '100.00' }),
    ]);
  });

  it('shows the code in the GSTR-3B 3.2(1) place of supply', async () => {
    const response = await get(`/reports/gst-report?view=gstr3b&${range}`);
    expect(response.statusCode, response.body).toBe(200);
    const rows = response.json().rows as Array<Record<string, string>>;
    // 3.2(1) prints B.AC_STATE as the party holds it (RP_GST.cs:3641) behind the code of the joined row.
    expect(rows.find((row) => row.table === '3.2' && row.code === '(1)')).toMatchObject({
      placeOfSupply: '12 - ARUNACHAL PRADESH',
      taxableValue: '100.00',
    });
  });
});
