import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * Report -> Cash Bank over HTTP and forced RLS (RP_CASH_BANK "Cash Bank" mode): the screen's data, its two help lists,
 * the AcLedger print and the Excel and CSV exports, with the rights each needs. The figures are checked against the
 * database in cashBankReport.db.test.ts; this file proves the routes, their schemas, their rights and their errors.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const TENANT = 'cash-bank-routes';
const PASSWORD = 'Cash-Bank!2026';
const SECRET = 'cash-bank-routes-signing-secret-over-thirty-two-characters';
/** 15:30 on 1 December 2026 in India: the shop's day is 2026-12-01, inside the session year 2026-2027. */
const FROZEN = new Date('2026-12-01T10:00:00.000Z');
const startYear = 2026;
const YEAR = `${startYear}-${startYear + 1}`;
const FROM = `${startYear}-04-10`;
const TO = `${startYear}-04-20`;

(enabled ? describe : describe.skip)('Cash Bank report routes under forced RLS', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  let app: FastifyInstance;
  const cookies: Record<string, string> = {};
  const exec = (sql: string, ...params: unknown[]) => owner.$executeRawUnsafe(sql, ...params);
  const wipe = async () => {
    const rows: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
      `SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    for (const row of rows)
      await owner.$executeRawUnsafe(`DELETE FROM "${row.table_name}" WHERE tenant_id=$1`, TENANT);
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
  const q = `partyCode=ZCASH&fromDate=${FROM}&toDate=${TO}`;
  let seq = 0;
  const leg = (book: string, vch: string, date: string, cr: number, dr: number, desc?: string) =>
    exec(
      `INSERT INTO "AC_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_TYPE","VCH_DATE","LEDR_KEY","BOOK_NAME","AC_CODE","LD_CODE","CR_AMT","DR_AMT","IT_DESC","DATA_TYPE")
       VALUES($1,'01','01',$2,$3,$4,'RCT',$5::date,$6,'CASH','ZCASH','Z100',$7,$8,$9,'A')`,
      TENANT,
      YEAR,
      book,
      vch,
      date,
      `${TENANT}-${(seq += 1)}`,
      cr,
      dr,
      desc ?? null,
    );

  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(FROZEN);
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe();
    await seedCompany(runtime, TENANT, '01', { coName: 'Cash Bank Jewellers', lcCode: '01' });
    await exec(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR","AC_AREA") VALUES
       ($1,'01','01','ZCASH','ZZ CASH BOX','21',NULL),($1,'01','01','Z100','ZZ PARTY ONE','05','WARD ONE')`,
      TENANT,
    );
    await exec(
      `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","MAIN_BOOK","DATA_TYPE") VALUES
       ($1,'01','01','ZB1','ZZ CASH IN','CASH REC','A')`,
      TENANT,
    );
    // Opening Cr 700 (Cr 1000, Dr 300), then Cr 250 and Dr 100 on one day: 950 Cr, 850 Cr.
    await leg('ZB1', 'Z0001', `${startYear}-04-01`, 1000, 0);
    await leg('ZB1', 'Z0002', `${startYear}-04-05`, 0, 300);
    await leg('ZB1', 'Z0003', `${startYear}-04-12`, 250, 0, 'ADVANCE');
    await leg('ZB1', 'Z0004', `${startYear}-04-12`, 0, 100);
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
         VALUES($1,'01','01',$2,'Report','Cash Bank',$3,'N','N',$4)`,
        TENANT,
        name,
        view,
        print,
      );
    }
    app = await buildApp({ prisma: runtime, secret: SECRET, secureCookies: false });
    for (const name of ['viewer', 'printer', 'blocked']) cookies[name] = await login(name);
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

  it('answers the screen for the account and the dates, and for no query at all', async () => {
    const one = await get('viewer', `/reports/cash-book?${q}`);
    expect(one.statusCode, one.body).toBe(200);
    const body = one.json();
    expect(body.account).toEqual({ acCode: 'ZCASH', acName: 'ZZ CASH BOX' });
    expect(body.period).toEqual({ fromDate: FROM, toDate: TO });
    expect(
      body.rows.map((r: any) => [r.book, r.vchNo, r.drAmt, r.crAmt, r.balAmt, r.side]),
    ).toEqual([
      ['Op Balance', '', 0, 700, 700, 'Cr'],
      ['ZZ CASH IN', 'Z0003', 0, 250, 950, 'Cr'],
      ['ZZ CASH IN', 'Z0004', 100, 0, 850, 'Cr'],
    ]);
    expect(body.totals).toEqual({ drAmt: 100, crAmt: 950, balAmt: 850, side: 'Cr' });
    // No query: the form's start state, the company's cash account and the shop's day (the clock stands at 1 Dec 2026).
    const start = await get('viewer', '/reports/cash-book');
    expect(start.statusCode, start.body).toBe(200);
    expect(start.json().account).toEqual({ acCode: 'CASH', acName: 'CASH ON HAND' });
    expect(start.json().period).toEqual({ fromDate: '2026-12-01', toDate: '2026-12-01' });
    // 00:30 on 2 December in India is still 1 December at 19:00 UTC.
    vi.setSystemTime(new Date('2026-12-01T19:00:00.000Z'));
    try {
      const after = await get('viewer', '/reports/cash-book');
      expect(after.json().period).toEqual({ fromDate: '2026-12-02', toDate: '2026-12-02' });
    } finally {
      vi.setSystemTime(FROZEN);
    }
  });

  it('lists the Party Code and Book helps', async () => {
    const accounts = await get('viewer', '/reports/cash-book/accounts?q=ZZ&limit=20');
    expect(accounts.statusCode, accounts.body).toBe(200);
    expect(accounts.json().map((r: any) => r.code)).toEqual(['ZCASH']);
    const exact = await get('viewer', '/reports/cash-book/accounts?q=Z100&limit=20');
    expect(exact.json().map((r: any) => r.code)).toEqual(['Z100']);
    const books = await get('viewer', '/reports/cash-book/books?q=zb1&limit=20');
    expect(books.statusCode, books.body).toBe(200);
    expect(books.json()).toEqual([{ code: 'ZB1', name: 'ZZ CASH IN' }]);
  });

  it('prints the AcLedger document on the View right alone, as HTML or as a PDF', async () => {
    const html = await get('viewer', `/reports/cash-book/print?${q}&format=html`);
    expect(html.statusCode, html.body).toBe(200);
    expect(html.headers['content-type']).toContain('text/html');
    expect(html.body).toContain('Cash Bank Jewellers');
    expect(html.body).toContain(
      'Cash and Bank Report From 10/04/' + startYear + ' To 20/04/' + startYear,
    );
    expect(html.body).toContain('ADVANCE');
    expect(html.body).toMatch(
      /Closing Balance :<\/td><td class="r">850\.00<\/td><td class="r"><\/td><td class="r">850\.00<\/td><td>Cr<\/td>/,
    );
  });

  it('writes Excel and CSV only for the Print right', async () => {
    for (const path of ['export.xlsx', 'export.csv']) {
      const refused = await get('viewer', `/reports/cash-book/${path}?${q}`);
      expect(refused.statusCode, path).toBe(403);
      expect(refused.json()).toMatchObject({ error: 'forbidden', action: 'print' });
    }
    const xlsx = await get('printer', `/reports/cash-book/export.xlsx?${q}`);
    expect(xlsx.statusCode, xlsx.body).toBe(200);
    expect(xlsx.headers['content-type']).toContain('spreadsheetml');
    expect(xlsx.headers['content-disposition']).toContain('.xlsx');
    expect(xlsx.rawPayload.subarray(0, 2).toString()).toBe('PK');
    const csv = await get('printer', `/reports/cash-book/export.csv?${q}`);
    expect(csv.statusCode, csv.body).toBe(200);
    expect(csv.body.split('\n')[0]).toBe(
      'Sr,Book,VchNo,Date,Party Name,Area,Dr Amt,Cr Amt,Bal Amt,CrDr',
    );
    expect(csv.body).toContain(
      `2,ZZ CASH IN,Z0003,12/04/${startYear},ZZ PARTY ONE,WARD ONE,0,250,950,Cr`,
    );
  });

  it('refuses a user without the View right on every route', async () => {
    for (const path of [
      `/reports/cash-book?${q}`,
      '/reports/cash-book/accounts?q=Z',
      '/reports/cash-book/books?q=Z',
      `/reports/cash-book/print?${q}`,
      `/reports/cash-book/export.xlsx?${q}`,
    ]) {
      const response = await get('blocked', path);
      expect(response.statusCode, path).toBe(403);
    }
  });

  it('refuses what is not a valid request without running a query', async () => {
    const bad = async (query: string) => get('viewer', `/reports/cash-book?${query}`);
    expect((await bad('fromDate=31-12-2024')).statusCode).toBe(400);
    expect((await bad('fromDate=2024-02-31')).json()).toMatchObject({ error: 'invalid-date' });
    expect((await bad('partyCode=123456789')).statusCode).toBe(400);
    expect((await bad('coBook=1234')).statusCode).toBe(400);
    const unknown = await bad('partyCode=NOPE');
    expect(unknown.statusCode).toBe(404);
    expect(unknown.json()).toMatchObject({ error: 'account-not-found', partyCode: 'NOPE' });
    const noBook = await bad('coBook=999');
    expect(noBook.statusCode).toBe(404);
    expect(noBook.json()).toMatchObject({ error: 'book-not-found' });
  });
  it('holds the request to the session year and to From before To, on every output', async () => {
    const reversed = await get('viewer', `/reports/cash-book?partyCode=ZCASH&fromDate=${TO}&toDate=${FROM}`);
    expect(reversed.statusCode).toBe(400);
    expect(reversed.json()).toMatchObject({ error: 'invalid-date-range' });
    for (const [from, to] of [
      ['2026-03-31', FROM],
      [FROM, '2027-04-01'],
    ]) {
      const outside = await get('viewer', `/reports/cash-book?partyCode=ZCASH&fromDate=${from}&toDate=${to}`);
      expect(outside.statusCode, `${from}..${to}`).toBe(400);
      expect(outside.json()).toMatchObject({
        error: 'date-outside-year',
        fiscalFrom: '2026-04-01',
        fiscalTo: '2027-03-31',
      });
    }
    // The first and the last day of the year are inside it.
    const edges = await get('viewer', '/reports/cash-book?partyCode=ZCASH&fromDate=2026-04-01&toDate=2027-03-31');
    expect(edges.statusCode, edges.body).toBe(200);
    for (const path of ['print', 'export.xlsx', 'export.csv', 'export.pdf']) {
      const response = await get('printer', `/reports/cash-book/${path}?partyCode=ZCASH&fromDate=${TO}&toDate=${FROM}`);
      expect(response.statusCode, path).toBe(400);
      expect(response.json(), path).toMatchObject({ error: 'invalid-date-range' });
    }
  });

  it('refuses a query key it does not know on every endpoint, after the right is checked', async () => {
    // Fastify's validator drops what a schema does not list, so each route reads the raw keys itself (D16).
    for (const path of ['', '/accounts', '/books', '/print', '/export.xlsx', '/export.csv', '/export.pdf']) {
      const response = await get('printer', `/reports/cash-book${path}?${q}&bogus=1`);
      expect(response.statusCode, path).toBe(400);
      expect(response.json(), path).toMatchObject({ error: 'invalid-request', fields: ['query.bogus'] });
    }
    // The shared report filters' names (acCode, bookCode) are not this report's: they are refused, never dropped.
    for (const name of ['acCode', 'bookCode']) {
      const response = await get('viewer', `/reports/cash-book?${name}=ZCASH&fromDate=${FROM}&toDate=${TO}`);
      expect(response.statusCode, name).toBe(400);
      expect(response.body, name).toContain(name);
    }
    // A repeated key is not a string either.
    const twice = await get('viewer', `/reports/cash-book?partyCode=ZCASH&partyCode=Z100&fromDate=${FROM}&toDate=${TO}`);
    expect(twice.statusCode).toBe(400);
    // Authorization comes first: a user without the View right is refused, not told what is wrong with the request.
    const blocked = await get('blocked', `/reports/cash-book?${q}&bogus=1`);
    expect(blocked.statusCode).toBe(403);
  });

  it('prints from its own records: a Book narrows the lines and never the opening', async () => {
    // A Dr 50 in another book before From: the account's opening is Cr 650, the book ZB1's alone Cr 700.
    await leg('ZB2', 'Z0005', `${startYear}-04-03`, 0, 50);
    try {
      const html = await get('viewer', `/reports/cash-book/print?${q}&coBook=ZB1&format=html`);
      expect(html.statusCode, html.body).toBe(200);
      expect(html.body).toMatch(/Opening Balance :<\/td><td class="r"><\/td><td class="r">650\.00<\/td>/);
      expect(html.body).toContain('Book : ZZ CASH IN');
      expect(html.body).toContain('ADVANCE');
      const grid = await get('viewer', `/reports/cash-book?${q}&coBook=ZB1`);
      expect(grid.json().opening.net).toBe(700);
    } finally {
      await owner.$executeRawUnsafe(`DELETE FROM "AC_DATA" WHERE tenant_id=$1 AND "VCH_NO"='Z0005'`, TENANT);
    }
  });

  it('answers the old export.pdf address with the AcLedger print, not the placeholder dataset (B02)', async () => {
    const refused = await get('viewer', `/reports/cash-book/export.pdf?${q}&format=html`);
    expect(refused.statusCode).toBe(403);
    expect(refused.json()).toMatchObject({ error: 'forbidden', action: 'print' });
    const alias = await get('printer', `/reports/cash-book/export.pdf?${q}&format=html`);
    expect(alias.statusCode, alias.body).toBe(200);
    expect(alias.headers['content-type']).toContain('text/html');
    expect(alias.body).toContain('Cash and Bank Report From');
    expect(alias.body).toContain('ADVANCE');
    expect(alias.body).toMatch(/Closing Balance :<\/td>/);
    const print = await get('printer', `/reports/cash-book/print?${q}&format=html`);
    expect(alias.body).toBe(print.body);
  });
});
