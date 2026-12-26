import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * Proofs for rows of docs/parity/functions/sales-order.md that no test had read, through HTTP. Every expected value is worked
 * from the desktop line named beside it (TR_SALE_ORD.cs).
 */
const db = process.env.RUN_DB_INTEGRITY_TESTS === '1' ? describe : describe.skip;
db('Sales Order functions proved against the desktop lines', () => {
  const tenantId = 'sales-order-proofs';
  let owner: PrismaClient;
  let runtime: PrismaClient;
  let app: FastifyInstance;
  let cookie = '';
  const sql = (query: string, ...args: unknown[]) =>
    owner.$executeRawUnsafe(query, tenantId, ...args);
  const rows = (query: string, ...args: unknown[]): Promise<any[]> =>
    owner.$queryRawUnsafe(query, tenantId, ...args);
  const path = (suffix: string, book: string) =>
    `/sales-orders${suffix}?${new URLSearchParams({
      coCode: '01',
      lcCode: '01',
      coYear: '2024-2025',
      coBook: book,
    })}`;
  const request = (method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: unknown) =>
    app.inject({
      method,
      url,
      headers: { cookie },
      ...(payload === undefined ? {} : { payload: payload as any }),
    });
  // ORG 1 pc, 6 g, 6,000 /g, labour 450 /g on gross: 36,000 + 2,700 = 38,700 (the plan's B210 scenario).
  const draft = (over: Record<string, unknown> = {}) => ({
    acCode: 'PARTY',
    acName: '',
    vchDate: '2024-07-10',
    vchTime: '11:00:00',
    advanceAmount: 0,
    taxRatePct: 0,
    taxCode: '00',
    lines: [
      {
        itCode: 'ORG',
        designImageId: 'N',
        pcs: 1,
        grossWt: 6,
        netWt: 6,
        touch: 100,
        rate: 6000,
        labourType: 'G',
        labourRate: 450,
        labourAmount: 2700,
        components: [],
      },
    ],
    ...over,
  });
  const no = (response: { json: () => any }) => String(response.json().vchNo).padStart(5, '0');
  const clean = async () => {
    for (const table of [
      'audit_log',
      'auth_session',
      'DELETE_DATA',
      'REMARK_DATA',
      'ROJ_MEL_DATA',
      'AC_DATA',
      'SL_ORD_ADJ',
      'SL_ORD_IDTL',
      'SL_ORD_DETL',
      'SL_ORD_DATA',
      'SL_PR_DETL',
      'MAIN_STOCK',
      'UPI_DATA',
      'TEMP_BOOK_DATA',
      'TAX_MAST',
      'CO_SET_NEW',
      'CO_SET',
      'ITEM_MAST',
      'AC_MAST',
      'USER_SET',
      'LOGIN_MAST',
      'BOOK_DATA',
      'YEAR_MAST',
      'LOCT_MAST',
      'CO_MAST',
    ])
      await sql(`DELETE FROM "${table}" WHERE tenant_id=$1`);
  };
  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await clean();
    await sql(
      `INSERT INTO "CO_MAST"(tenant_id,"CO_CODE","CO_NAME","LC_CODE") VALUES($1,'01','Order Tax','01')`,
    );
    await sql(
      `INSERT INTO "LOCT_MAST"(tenant_id,"CO_CODE","LC_CODE","LC_NAME") VALUES($1,'01','01','Main')`,
    );
    await sql(
      `INSERT INTO "YEAR_MAST"(tenant_id,"CO_CODE","CO_YEAR","OP_DATE","CL_DATE") VALUES($1,'01','2024-2025','2024-04-01','2025-03-31')`,
    );
    // TAX_CODE blank: MsTaxCode is '10' (MS_OPNCOMP.cs:869-872).
    await sql(
      `INSERT INTO "CO_SET"(tenant_id,"CO_CODE","LBR_ROF","TAX_CODE") VALUES($1,'01',2,'')`,
    );
    await sql(`INSERT INTO "CO_SET_NEW"(tenant_id,"CO_CODE","LBR_WITH_GHT") VALUES($1,'01','N')`);
    await sql(`INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","BOOK_SNAME","MAIN_BOOK","BOOK_INOUT","BOOK_TYPE","CUR_USE","BOOK_TBL_NAME","BOOK_TBL_DETL")
      VALUES($1,'01','01','SOF','Sales Order','SORD','SALES ORDER','O','F','Y','SL_ORD_DATA','SL_ORD_DETL'),
      ($1,'01','01','SON','Sales Order Blank','SORD','SALES ORDER','O',NULL,'Y','SL_ORD_DATA','SL_ORD_DETL'),
      ($1,'01','01','SOT','Sales Order Tax','SORD','SALES ORDER','O','T','Y','SL_ORD_DATA','SL_ORD_DETL')`);
    // Two masters at 3%: the order's tax travels by its code, never by its rate (B100).
    await sql(`INSERT INTO "TAX_MAST"(tenant_id,"CO_CODE","TAX_CODE","SR_NO","TAX_NAME","TAX_PRC","TAX_GROUP")
      VALUES($1,'01','00',0,'TAX FREE',0,'N'),($1,'01','10',0,'GST 3%',3,'N'),($1,'01','15',0,'GST 3% B',3,'N'),
            ($1,'01','10',1,'SGST',1.5,'SGST'),($1,'01','10',2,'CGST',1.5,'CGST')`);
    await sql(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_MOBILE") VALUES($1,'01','01','PARTY','C1 RAMESH','9800000011'),($1,'01','01','CASH','Cash',NULL),($1,'01','01','PARTY2','C2 SURESH','9811111122')`,
    );
    await sql(
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","RATE_TYPE","PR_CODE") VALUES($1,'01','ORG','GOLD ORNAMENTS','G','G','OR'),
              ($1,'01','PIECE','By piece','G','P','OR'),($1,'01','TENG','By ten grams','G','1','OR'),($1,'01','PERKG','By kilogram','G','K','OR')`,
    );
    const password = 'Sales-Order-Proofs!2026';
    await sql(
      `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED") VALUES($1,'01','all',$2,'USER','Y','Y','Y','N')`,
      await hashPassword(password),
    );
    await sql(
      `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT") VALUES($1,'01','01','all','Sales','Sales Order','Y','Y','Y','Y')`,
    );
    app = await buildApp({
      prisma: runtime,
      secret: 'sales-order-proofs-test-secret-longer-than-thirty-two-chars',
      secureCookies: false,
    });
    const login = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: { 'x-tenant-id': tenantId },
      payload: { coCode: '01', lcCode: '01', coYear: '2024-2025', loginName: 'all', password },
    });
    expect(login.statusCode, login.body).toBe(200);
    const set = login.headers['set-cookie'];
    cookie = (Array.isArray(set) ? set : [set ?? '']).map((p) => p.split(';', 1)[0]).join('; ');
  });
  afterAll(async () => {
    if (app) await app.close();
    if (owner) await clean();
    if (runtime) await runtime.$disconnect();
    if (owner) await owner.$disconnect();
  });

  const make = async (
    lines: Array<Record<string, unknown>>,
    over: Record<string, unknown> = {},
  ) => {
    const base = { pcs: 1, touch: 100, labourType: 'G', labourRate: 0, components: [] };
    const saved = await request(
      'POST',
      path('', 'SOF'),
      draft({ lines: lines.map((line) => ({ ...base, ...line })), ...over }),
    );
    expect(saved.statusCode, saved.body).toBe(201);
    return no(saved);
  };
  const detail = (vchNo: string) =>
    rows(
      `SELECT "ITM_AMT"::float amt,"LBR_RATE"::float rate,"LBR_AMT"::float lbr,"TOT_AMT"::float tot,"NET_AMT"::float net,
              "TAX_PRC"::float tax,"KR_FINE"::float krf
         FROM "SL_ORD_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='SOF' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
      vchNo,
    );

  it('SOR-113: rate types P, 1, K and G (:6638-6672)', async () => {
    const weight = { pcs: 2, grossWt: 100, netWt: 100 };
    const vchNo = await make([
      { ...weight, itCode: 'PIECE', rate: 150 },
      { ...weight, itCode: 'TENG', rate: 800 },
      { ...weight, itCode: 'PERKG', rate: 80000 },
      { ...weight, itCode: 'ORG', rate: 80 },
    ]);
    // 2 x 150; 100 x 800 / 10; 100 x 80,000 / 1,000; 100 x 80.
    expect((await detail(vchNo)).map((l) => l.amt)).toEqual([300, 8000, 8000, 8000]);
  });

  it('SOR-117, 192: LType K is (Net + Ghat) x rate / 1,000; the line keeps its total and no tax (:6866, :9247-9249)', async () => {
    const vchNo = await make([
      {
        itCode: 'ORG',
        grossWt: 5.2,
        netWt: 5,
        ghtWt: 0.25,
        rate: 6000,
        labourType: 'K',
        labourRate: 4000,
      },
    ]);
    const [line] = await detail(vchNo);
    expect(line!.lbr).toBe(21); // 5.25 x 4,000 / 1,000
    expect(line!.tot).toBe(line!.amt + 21);
    expect(line!.net).toBe(line!.tot);
    expect(line!.tax ?? 0).toBe(0);
  });

  it('SOR-127: KrFine is (KrNwt + ghat) x (KrTouch + KrWest) / 100 (:6500)', async () => {
    const vchNo = await make([
      { itCode: 'ORG', grossWt: 5, netWt: 5, rate: 6000, karigarTouch: 91.6, karigarWestPct: 1 },
    ]);
    expect((await detail(vchNo))[0]!.krf).toBe(4.63);
  });

  it('SOR-025, 244: a Vch Desc of 250 characters is stored on the order and copied to REMARK_DATA, which goes with the delete (:9156, :9567, :9726)', async () => {
    const vchDesc = 'D'.repeat(250);
    const vchNo = await make([{ itCode: 'ORG', grossWt: 6, netWt: 6, rate: 6000 }], { vchDesc });
    const view = await request('GET', path(`/${vchNo}`, 'SOF'));
    expect(view.statusCode, view.body).toBe(200);
    expect(view.json().vchDesc).toBe(vchDesc);
    const remarks = () =>
      rows(`SELECT "VCH_REMARK" d FROM "REMARK_DATA" WHERE tenant_id=$1 AND "VCH_NO"=$2`, vchNo);
    expect(await remarks()).toEqual([{ d: vchDesc }]);
    const gone = await request('DELETE', path(`/${vchNo}`, 'SOF'), {
      expectedVersion: view.json().version,
    });
    expect(gone.statusCode, gone.body).toBe(200);
    expect(await remarks()).toEqual([]);
    expect(await detail(vchNo)).toEqual([]);
  });

  it('SOR-250, 259: an edit and a print need their rights; an order opened by USER_UPDATE Y is saved once (:9032-9036, :9779-9782)', async () => {
    const vchNo = await make([{ itCode: 'ORG', grossWt: 6, netWt: 6, rate: 6000 }]);
    const right = (value: string) =>
      sql(`UPDATE "USER_SET" SET "FRM_EDIT"=$2,"FRM_PRINT"=$2 WHERE tenant_id=$1`, value);
    const login = (value: string) =>
      sql(`UPDATE "LOGIN_MAST" SET "USER_UPDATE"=$2,"USER_PRINT"=$2 WHERE tenant_id=$1`, value);
    const edit = async () => {
      const { version } = (await request('GET', path(`/${vchNo}`, 'SOF'))).json();
      return request('PUT', path(`/${vchNo}`, 'SOF'), draft({ expectedVersion: version }));
    };
    await right('N');
    await login('N');
    try {
      const refused = await edit();
      expect(refused.statusCode, refused.body).toBe(403);
      expect(refused.json().message).toBe('You Have No Rights.....');
      const print = await request(
        'GET',
        `/sales/order-confirmation${path('', 'SOF').slice('/sales-orders'.length)}&vchNo=${vchNo}&format=html`,
      );
      expect(print.statusCode, print.body).toBe(403);
      expect(print.json().message).toBe('You Have No Print Rights.....');
      await sql(
        `UPDATE "SL_ORD_DATA" SET "USER_UPDATE"='Y' WHERE tenant_id=$1 AND "VCH_NO"=$2`,
        vchNo,
      );
      const granted = await edit();
      expect(granted.statusCode, granted.body).toBe(200);
      expect((await edit()).statusCode).toBe(403);
      // The same for a delete: refused, then opened by USER_DELETE Y.
      const remove = async () => {
        const { version } = (await request('GET', path(`/${vchNo}`, 'SOF'))).json();
        return request('DELETE', path(`/${vchNo}`, 'SOF'), { expectedVersion: version });
      };
      await sql(`UPDATE "USER_SET" SET "FRM_DELETE"='N' WHERE tenant_id=$1`);
      await sql(`UPDATE "LOGIN_MAST" SET "USER_DELETE"='N' WHERE tenant_id=$1`);
      expect((await remove()).json().message).toBe('You Have No Rights.....');
      await sql(
        `UPDATE "SL_ORD_DATA" SET "USER_DELETE"='Y' WHERE tenant_id=$1 AND "VCH_NO"=$2`,
        vchNo,
      );
      const deleted = await remove();
      expect(deleted.statusCode, deleted.body).toBe(200);
    } finally {
      await right('Y');
      await login('Y');
    }
  });
});
