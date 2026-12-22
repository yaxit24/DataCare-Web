import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * WP-15 Tag Stock over HTTP: the List right opens the JSON report, the Print right is needed for CSV and Excel
 * (RP_TAG.cs:3257-3263 refuses Excel without the print right; the web also refuses the other outputs), a bad mode
 * is a 400 rather than a silent stock report, and the CSV carries every row plus a TOTAL row equal to the JSON
 * footer (no 5000-row cap, gap 7).
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'tag-stock-routes';
const PASSWORD = 'Tag-Stock-Routes!2026';
const SECRET = 'tag-stock-routes-test-signing-secret-thirty-two';
const YEAR = '2026-2027';

(enabled ? describe : describe.skip)('Tag Stock routes (rights, validation, CSV = JSON)', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  let app: FastifyInstance;
  const cookies = new Map<string, string>();
  const exec = (sql: string, ...params: unknown[]) => owner.$executeRawUnsafe(sql, ...params);
  const wipe = async () => {
    const tables: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
      `SELECT DISTINCT table_name FROM information_schema.columns
        WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    for (const { table_name } of tables)
      await owner.$executeRawUnsafe(`DELETE FROM "${table_name}" WHERE tenant_id=$1`, tenantId);
  };
  const login = async (user: string): Promise<string> => {
    const response = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: { 'x-tenant-id': tenantId },
      payload: { coCode: '01', lcCode: '01', coYear: YEAR, loginName: user, password: PASSWORD },
    });
    expect(response.statusCode, response.body).toBe(200);
    const setCookie = response.headers['set-cookie'];
    return (Array.isArray(setCookie) ? setCookie : [setCookie ?? ''])
      .map((part) => part.split(';', 1)[0])
      .join('; ');
  };
  const get = (user: string, url: string) =>
    app.inject({ method: 'GET', url, headers: { cookie: cookies.get(user) ?? '' } });

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe();
    await seedCompany(runtime, tenantId, '01');
    const hash = await hashPassword(PASSWORD);
    const users: Array<[string, string, string | null]> = [
      ['tsprint', 'Y', 'Y'],
      ['tslist', 'Y', 'N'],
      ['tsnone', 'N', 'N'],
    ];
    for (const [user, view, print] of users) {
      await exec(
        `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
         VALUES ($1,'01',$2,$3,'USER','N','N',$4,'N')`,
        tenantId,
        user,
        hash,
        print,
      );
      await exec(
        `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
         VALUES ($1,'01','01',$2,'Desktop','Tag Stock',$3,'N','N',$4)`,
        tenantId,
        user,
        view,
        print,
      );
    }
    await exec(
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE") VALUES ($1,'01','GR','Gold Ring','G')`,
      tenantId,
    );
    // 5,100 tags (more than the former 5,000-row cap), each +1 id, 1 pc, 1.000 gross, 0.900 net, MRP 100.
    await exec(
      `INSERT INTO "BAR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","STK_DATE","VCH_TYPE",
         "IT_CODE","TAG_NO","TBL_CODE","ITM_PCS","ITM_GWT","ITM_NWT","LBR_AMT","OTH_AMT","KR_COST","ITM_MRP","VCH_SRNO","DATA_TYPE")
       SELECT $1,'01','01',$2,'TOP','B'||g,'2026-04-05','2026-04-05','TO','GR','B'||lpad(g::text,5,'0'),'C1',1,1.000,0.900,5,1,80,100,g,'A'
         FROM generate_series(1,5100) g`,
      tenantId,
      YEAR,
    );
    await exec(
      `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","VCH_TYPE",
         "IT_CODE","TAG_NO","TBL_CODE","ITM_SIGN","ITM_PCS","ITM_GWT","ITM_NWT","VCH_SRNO","DATA_TYPE")
       SELECT $1,'01','01',$2,'TOP','B'||g,'2026-04-05','TO','GR','B'||lpad(g::text,5,'0'),'C1','+',1,1.000,0.900,g,'A'
         FROM generate_series(1,5100) g`,
      tenantId,
      YEAR,
    );
    await exec(
      `UPDATE "BAR_DETL" SET "ITM_SIZE"=(ARRAY['7','8','18'])[1+(row_id % 3)::int] WHERE tenant_id=$1`,
      tenantId,
    );
    app = await buildApp({ prisma: runtime, secret: SECRET, secureCookies: false });
    for (const user of ['tsprint', 'tslist', 'tsnone']) cookies.set(user, await login(user));
  });

  afterAll(async () => {
    if (app) await app.close();
    if (owner) await wipe();
    if (runtime) await runtime.$disconnect();
    if (owner) await owner.$disconnect();
  });

  it('a user without the List right is refused (JSON, CSV and Excel)', async () => {
    for (const path of ['/reports/tag-stock', '/reports/tag-stock.csv', '/reports/tag-stock.xlsx'])
      expect((await get('tsnone', path)).statusCode, path).toBe(403);
  });

  it('a list-only user reads the report but is refused CSV and Excel without the Print right', async () => {
    const json = await get('tslist', '/reports/tag-stock?tab=stock&toDate=2026-05-31');
    expect(json.statusCode, json.body).toBe(200);
    expect(json.json().rows).toHaveLength(5100);
    expect((await get('tslist', '/reports/tag-stock.csv?tab=stock')).statusCode).toBe(403);
    expect((await get('tslist', '/reports/tag-stock.xlsx?tab=stock')).statusCode).toBe(403);
  });

  it('JSON totals and the CSV cover all 5,100 rows and agree', async () => {
    const json = (await get('tsprint', '/reports/tag-stock?tab=stock&toDate=2026-05-31')).json();
    expect(json.rows).toHaveLength(5100);
    expect(json.totals).toMatchObject({
      qty: 5100,
      pcs: 5100,
      grossWt: 5100,
      mrp: 510000,
      prCost: 5100 * 80,
      lbrAmt: 5100 * 5,
      othAmt: 5100,
    });
    expect(Math.abs(json.totals.netWt - 5100 * 0.9)).toBeLessThan(1e-6);
    const csv = await get('tsprint', '/reports/tag-stock.csv?tab=stock&toDate=2026-05-31');
    expect(csv.statusCode).toBe(200);
    expect(String(csv.headers['content-type'])).toContain('text/csv');
    const lines = csv.body.split('\n');
    const header = lines[0]!.split(',');
    // U271: the grid captions split the alias into words, as the desktop grid prints them (WIN2-QA-3 Q5-03).
    expect(header.slice(0, 6)).toEqual([
      'Lc Code',
      'Vch Typ',
      'Vch No',
      'Vch Date',
      'Day',
      'Tag No',
    ]);
    expect(lines).toHaveLength(1 + 5100 + 1);
    const total = lines[lines.length - 1]!.split(',');
    expect(total[0]).toBe('TOTAL');
    expect(Number(total[header.indexOf('Qty')])).toBe(5100);
    expect(Number(total[header.indexOf('Mrp')])).toBe(510000);
    const xlsx = await get('tsprint', '/reports/tag-stock.xlsx?tab=stock&toDate=2026-05-31');
    expect(xlsx.statusCode).toBe(200);
  });

  it('the Size list is the distinct tag sizes sorted as text', async () => {
    const res = await get('tslist', '/reports/tag-stock/sizes');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual(['18', '7', '8']);
  });

  it('DESIGN_HELP = Y sorts Stock by design number, for the grid and the file alike (RP_TAG.cs:3989-3996)', async () => {
    const stock = '/reports/tag-stock?tab=stock&toDate=2026-05-31';
    const first = async () =>
      (await get('tslist', stock))
        .json()
        .rows.slice(0, 2)
        .map((r: any) => r.tagNo);
    const design = (tag: string, no: string | null) =>
      exec(
        `UPDATE "BAR_DETL" SET "DESIGN_NO"=$3 WHERE tenant_id=$1 AND "TAG_NO"=$2`,
        tenantId,
        tag,
        no,
      );
    const help = (value: string | null) =>
      exec(
        `INSERT INTO "CO_SET_NEW"(tenant_id,"CO_CODE","DESIGN_HELP") VALUES($1,'01',$2)
         ON CONFLICT (tenant_id,"CO_CODE") DO UPDATE SET "DESIGN_HELP"=EXCLUDED."DESIGN_HELP"`,
        tenantId,
        value,
      );
    await exec(`UPDATE "BAR_DETL" SET "DESIGN_NO"='ZZ9' WHERE tenant_id=$1`, tenantId);
    await design('B00009', 'AA1');
    await design('B00004', 'AA2');
    try {
      await help('N');
      expect(await first()).toEqual(['B00001', 'B00002']);
      await help('Y');
      expect(await first()).toEqual(['B00009', 'B00004']);
    } finally {
      await help(null);
      await exec(`UPDATE "BAR_DETL" SET "DESIGN_NO"=NULL WHERE tenant_id=$1`, tenantId);
    }
  });

  it('the zoom opens Wh Sales, Sales Order and Purchase Rtn, with the right of their menu (RP_TAG.cs:8945-9058, RP_HUID.cs:2318-2438)', async () => {
    const cases = [
      ['ZW1', 'WH SALES', 'Wholesale Sale', '/txn/wholesale-sale'],
      ['ZW2', 'SALES ORDER', 'Sales Order', '/txn/sales-order'],
      ['ZW3', 'PURC RETURN', 'Purchase Return', '/txn/purchase-return'],
    ];
    const zoom = (book: string) =>
      get('tslist', `/reports/tag-stock/zoom?bookCode=${book}&vchNo=00001`);
    try {
      for (const [book, main, menu, path] of cases as Array<[string, string, string, string]>) {
        await exec(
          `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","MAIN_BOOK") VALUES ($1,'01','01',$2::text,$2::text,$3)`,
          tenantId,
          book,
          main,
        );
        expect((await zoom(book)).statusCode, `${main} without the right`).toBe(403);
        await exec(
          `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
           VALUES ($1,'01','01','tslist','Desktop',$2,'Y','N','N','N')`,
          tenantId,
          menu,
        );
        const opened = await zoom(book);
        expect(opened.statusCode, opened.body).toBe(200);
        expect(opened.json().path).toBe(path);
      }
    } finally {
      await exec(`DELETE FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_BOOK" LIKE 'ZW%'`, tenantId);
      await exec(
        `DELETE FROM "USER_SET" WHERE tenant_id=$1 AND "USER_NAME"='tslist' AND "SUB_MENU"<>'Tag Stock'`,
        tenantId,
      );
    }
  });

  it('the opening It Type is Gold for a gold company and Silver otherwise (NextDm RP_TAG.cs:3584-3591)', async () => {
    const metal = (m: string | null) =>
      exec(
        `UPDATE "CO_MAST" SET "METAL_TYPE"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        tenantId,
        m,
      );
    try {
      for (const [m, want] of [
        ['G', 'G'],
        [null, 'G'],
        ['S', 'S'],
        ['O', 'S'],
      ] as const) {
        await metal(m);
        const res = await get('tslist', '/reports/tag-stock/defaults');
        expect(res.statusCode, String(m)).toBe(200);
        expect(res.json(), String(m)).toEqual({ itType: want });
      }
      expect((await get('tsnone', '/reports/tag-stock/defaults')).statusCode).toBe(403);
    } finally {
      await metal('G');
    }
  });

  it('an unknown mode, view or date is a 400, never a silent stock report', async () => {
    for (const q of ['tab=bogus', 'tab=STOCK%20;%20DROP', 'view=sideways', 'toDate=2026-02-30']) {
      const res = await get('tsprint', `/reports/tag-stock?${q}`);
      expect(res.statusCode, q).toBe(400);
      expect(res.json()).toMatchObject({ error: 'invalid-request' });
    }
  });

  it('a client-sent dataType is ignored, never a filter or a refusal (session decides)', async () => {
    const res = await get('tsprint', '/reports/tag-stock?tab=stock&dataType=Z');
    expect(res.statusCode).toBe(200);
  });

  it('hostile filter text is a value: zero rows, status 200', async () => {
    const res = await get(
      'tsprint',
      `/reports/tag-stock?tab=stock&tagNo=${encodeURIComponent("A'00")}&itCode=${encodeURIComponent("X' OR '1'='1")}`,
    );
    expect(res.statusCode).toBe(200);
    expect(res.json().rows).toHaveLength(0);
  });
});
