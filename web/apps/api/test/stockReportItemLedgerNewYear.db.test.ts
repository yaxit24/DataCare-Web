/**
 * Stock Report > InOut (the item ledger) in a new year (B125, WP-C1F), over HTTP under forced RLS.
 *
 * The desktop's new-year database holds the carried stock as MAIN_STOCK rows dated the day before the year opens
 * (Ac_Stock.cs:11-17), and InOut reads MAIN_STOCK of that database up to To (RP_STOCK.cs:5946-5976 `IT_CODE in [..]`,
 * VCH_DATE <= To). So an item that exists in the new year only through the carry (no movement of its own yet) is listed
 * with the carried quantity as its opening, and an item with movements opens with the carry and adds them.
 *
 * The carry is made by the real writer (Balance TrFr, Item Stock); every expected figure is added up here from the
 * seeded movements: CHN 8 in - 2 sold = 6 pcs / 60.000 net at the closing of the closed year; RNG 10 / 100.000, then 2 / 20.000
 * in and 1 / 10.000 out in the new year.
 */
import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { carryItemStock } from '../src/modules/ops/balanceTransfer.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import type { PdfRenderer } from '../src/modules/reports/render.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const TENANT = 'wpc1f-ledger-ny';
const PASSWORD = 'Ledger-Ny-Db!2026';
const SECRET = 'wpc1f-item-ledger-new-year-signing-secret-over-32-chars';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const Y2 = `${startYear}-${startYear + 1}`;
const Y1 = `${startYear - 1}-${startYear}`;
const D = (y: number, md: string) => `${y}-${md}`;
const CHN = 'WCHN1';
const RNG = 'WRNG1';

class CapturingRenderer implements PdfRenderer {
  readonly html: string[] = [];
  async render(html: string): Promise<Buffer> {
    this.html.push(html);
    return Buffer.from('%PDF-1.4\n%captured\n%%EOF');
  }
}

(enabled ? describe : describe.skip)('Stock Report item ledger in a new year (B125)', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  let app: FastifyInstance;
  const renderer = new CapturingRenderer();
  const cookies: Record<string, string> = {};
  const exec = (sql: string, ...params: unknown[]) => owner.$executeRawUnsafe(sql, ...params);
  const wipe = async () => {
    const rows: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
      `SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    for (const row of rows)
      await owner.$executeRawUnsafe(`DELETE FROM "${row.table_name}" WHERE tenant_id=$1`, TENANT);
  };
  const login = async (year: string) => {
    const response = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: { 'x-tenant-id': TENANT },
      payload: {
        coCode: '01',
        lcCode: '01',
        coYear: year,
        loginName: 'printer',
        password: PASSWORD,
      },
    });
    expect(response.statusCode, response.body).toBe(200);
    const values = response.headers['set-cookie'];
    return (Array.isArray(values) ? values : [values ?? ''])
      .map((value) => value.split(';', 1)[0])
      .join('; ');
  };
  const get = (year: string, url: string) =>
    app.inject({ method: 'GET', url, headers: { cookie: cookies[year]! } });
  const url = (kind: 'item-ledger' | 'item-ledger.pdf', items: string, from: string, to: string) =>
    `/reports/stock-report/${kind}?items=${items}&fromDate=${from}&toDate=${to}`;

  let n = 0;
  const move = (
    year: string,
    date: string,
    book: string,
    item: string,
    sign: '+' | '-',
    pcs: number,
    gwt: number,
    nwt: number,
    lc = '01',
  ) => {
    n += 1;
    return exec(
      `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","VCH_TYPE",
          "AC_CODE","IT_CODE","TAG_NO","TR_TYPE","ITM_SIGN","ITM_PCS","ITM_GWT","ITM_NWT","ITM_FINE","KR_FINE","DATA_TYPE")
       VALUES ($1,'01',$2,$3,$4,$5,1,$6::date,'X','',$7,'N',$8,$9,$10,$11,$12,$12,$12,'A')`,
      TENANT,
      lc,
      year,
      book,
      String(n).padStart(5, '0'),
      date,
      item,
      sign === '+' ? 'P' : 'S',
      sign,
      pcs,
      gwt,
      nwt,
    );
  };

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe();
    await seedCompany(runtime, TENANT, '01', { coName: 'Ledger New Year', lcCode: '01' });
    // seedCompany makes the current year; the closed year before it is added here.
    await exec(
      `INSERT INTO "YEAR_MAST"(tenant_id,"CO_CODE","CO_YEAR","OP_DATE","CL_DATE") VALUES ($1,'01',$2,$3,$4::timestamp)`,
      TENANT,
      Y1,
      D(startYear - 1, '04-01'),
      D(startYear, '03-31'),
    );
    for (const [code, name] of [
      [CHN, 'CARRIED CHAIN'],
      [RNG, 'CARRIED RING'],
    ])
      await exec(
        `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE","ITEM_RATE","AVG_TOUCH")
         VALUES ($1,'01',$2,$3,'G','GA',0,91.6)`,
        TENANT,
        code,
        name,
      );
    await exec(
      `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
       VALUES($1,'01','printer',$2,'USER','N','N','Y','N')`,
      TENANT,
      await hashPassword(PASSWORD),
    );
    await exec(
      `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
       VALUES($1,'01','01','printer','Report','Stock Report','Y','N','N','Y')`,
      TENANT,
    );
    // The closed year.
    await move(Y1, D(startYear - 1, '06-01'), 'PUR', CHN, '+', 8, 83.2, 80);
    await move(Y1, D(startYear - 1, '07-01'), 'SAL', CHN, '-', 2, 20.8, 20);
    await move(Y1, D(startYear - 1, '06-01'), 'PUR', RNG, '+', 10, 105, 100);
    // Balance TrFr > Item Stock, by the real writer.
    await carryItemStock(
      runtime,
      { tenantId: TENANT, coCode: '01', lcCode: '01', coYear: Y1 },
      { toYear: Y2, mainUser: 'TESTER' },
    );
    // The new year: RING moves, CHAIN does not. A row of another location is a sentinel.
    await move(Y2, D(startYear, '04-10'), 'PUR', RNG, '+', 2, 21, 20);
    await move(Y2, D(startYear, '04-20'), 'SAL', RNG, '-', 1, 10.5, 10);
    await move(Y2, D(startYear, '04-12'), 'PUR', CHN, '+', 999, 999, 999, '02');
    app = await buildApp({
      prisma: runtime,
      secret: SECRET,
      secureCookies: false,
      pdfRenderer: renderer,
    });
    cookies[Y1] = await login(Y1);
    cookies[Y2] = await login(Y2);
  });

  afterAll(async () => {
    if (app) await app.close();
    if (owner) {
      await wipe();
      await owner.$disconnect();
    }
    if (runtime) await runtime.$disconnect();
  });

  const W2 = { from: D(startYear, '04-01'), to: D(startYear + 1, '03-31') };
  const W1 = { from: D(startYear - 1, '04-01'), to: D(startYear, '03-31') };
  const figures = (i: any) => [
    i.openingPcs,
    i.openingNetWt,
    i.rows.length,
    i.closingPcs,
    i.closingNetWt,
  ];

  it('an item that is in the new year only through the carry opens with the carried stock', async () => {
    const res = await get(Y2, url('item-ledger', CHN, W2.from, W2.to));
    expect(res.statusCode, res.body).toBe(200);
    const body = res.json();
    expect(body.items.map((i: any) => i.code)).toEqual([CHN]);
    // 8 - 2 = 6 pcs, 80 - 20 = 60.000 net: the closing of the closed year (the other location's 999 is not counted).
    expect(figures(body.items[0])).toEqual([6, 60, 0, 6, 60]);
  });

  it('an item with movements opens with the carry and adds them', async () => {
    const res = await get(Y2, url('item-ledger', `${CHN},${RNG}`, W2.from, W2.to));
    const byCode = Object.fromEntries(res.json().items.map((i: any) => [i.code, figures(i)]));
    // RNG: opening 10 / 100, in 2 / 20, out 1 / 10 = 11 / 110.
    expect(byCode).toEqual({ [CHN]: [6, 60, 0, 6, 60], [RNG]: [10, 100, 2, 11, 110] });
  });

  it('from a date before the year opens, the carry is a line of the ledger the day before the year opens', async () => {
    const res = await get(Y2, url('item-ledger', CHN, W1.from, W2.to));
    const chain = res.json().items[0];
    expect(chain.openingPcs).toBe(0);
    expect(chain.rows).toHaveLength(1);
    expect(chain.rows[0]).toMatchObject({
      date: D(startYear, '03-31'),
      pcs: 6,
      netWt: 60,
      sign: '+',
    });
    expect([chain.closingPcs, chain.closingNetWt]).toEqual([6, 60]);
  });

  it('the closed year is as it was: its own movements, no carried line', async () => {
    const res = await get(Y1, url('item-ledger', CHN, W1.from, W1.to));
    const chain = res.json().items[0];
    expect(figures(chain)).toEqual([0, 0, 2, 6, 60]);
  });

  it('the PDF prints the same lines', async () => {
    const res = await get(Y2, url('item-ledger.pdf', `${CHN},${RNG}`, W2.from, W2.to));
    expect(res.statusCode, res.body).toBe(200);
    expect(res.rawPayload.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    const html = renderer.html.at(-1)!;
    expect(html).toContain('CARRIED CHAIN');
    expect(html).toContain('60.000');
    expect(html).toContain('CARRIED RING');
    expect(html).toContain('110.000');
  });
});
