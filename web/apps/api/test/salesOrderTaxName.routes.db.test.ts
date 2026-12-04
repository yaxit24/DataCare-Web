import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * WP-T3B, B210, B220 and B221 (TR_SALE_ORD):
 * - B210: a new order's tax row follows the order book's type. A T book opens with the company tax MsTaxCode
 *   (CO_SET.TAX_CODE, '10' when blank; TR_SALE_ORD.cs:8462-8477, MS_OPNCOMP.cs:704, :869-872); any other book with
 *   TAX FREE / 0.00 / code 00 (:11054-11059). The save stores the tax code (:9120) and the order total is the net.
 * - B212 (main): a blank customer name saves the AC_MAST name (AC_NAME = tAcName.Text, :9118).
 * - B220: ORD_REC_AMT is the advance spread over the lines (:9568-9593); MOBILE defaults to AC_MOBILE (:10510, :9161).
 * - B221: PR_CODE / RATE_TYPE / IT_TYPE from ITEM_MAST (:7796-7799), KR_NET_WT and KR_FINE (:6332, :6500-6504),
 *   RATE_FIX 'N' of a new row (:5537-5558); the new row's LType MsLbrType comes from the configuration.
 */
const db = process.env.RUN_DB_INTEGRITY_TESTS === '1' ? describe : describe.skip;
db('Sales Order tax row, advance spread and line defaults (B210, B220, B221)', () => {
  const tenantId = 'sales-order-tax-name-t3b';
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
  const request = (method: 'GET' | 'POST' | 'PUT', url: string, payload?: unknown) =>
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
  const header = async (book: string, vchNo = '00001') =>
    (
      await rows(
        `SELECT "AC_NAME" name,"TAX_CODE" code,"TAX_PRC"::float pct,"TAX_AMT"::float tax,
                "NET_AMT"::float net,"TOT_AMT"::float tot
           FROM "SL_ORD_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
        book,
        vchNo,
      )
    )[0];
  const snapshot = async () => {
    const result: Record<string, string> = {};
    for (const table of ['SL_ORD_DATA', 'SL_ORD_DETL', 'AC_DATA', 'ROJ_MEL_DATA', 'SL_ORD_ADJ']) {
      const [row] = await rows(
        `SELECT COALESCE(jsonb_agg(to_jsonb(t) - 'row_id' ORDER BY (to_jsonb(t) - 'row_id')::text),'[]'::jsonb)::text AS data FROM "${table}" t WHERE tenant_id=$1`,
      );
      result[table] = row.data;
    }
    return result;
  };
  const clean = async () => {
    for (const table of [
      'audit_log',
      'auth_session',
      'DELETE_DATA',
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
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","RATE_TYPE","PR_CODE") VALUES($1,'01','ORG','GOLD ORNAMENTS','G','G','OR')`,
    );
    const password = 'Sales-Order-Tax-Test!2026';
    await sql(
      `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED") VALUES($1,'01','all',$2,'USER','Y','Y','Y','N')`,
      await hashPassword(password),
    );
    await sql(
      `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT") VALUES($1,'01','01','all','Sales','Sales Order','Y','Y','Y','Y')`,
    );
    app = await buildApp({
      prisma: runtime,
      secret: 'sales-order-tax-name-test-secret-longer-than-thirty-two-chars',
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

  it('B210: an F book and a book with no type open with TAX FREE, code 00; a T book with the company tax', async () => {
    // Every TAX_MAST row, as the help lists them (TR_SALE_ORD.cs:11013: no SR_NO filter, ORDER BY TAX_CODE).
    const codes = ['00:0', '10:0', '10:1', '10:2', '15:0'];
    for (const book of ['SOF', 'SON']) {
      const response = await request('GET', path('/configuration', book));
      expect(response.statusCode, response.body).toBe(200);
      const { taxes } = response.json();
      // U222: CO_SET.LBR_TYPE blank is MsLbrType 'G' (MS_OPNCOMP.cs:733-735), a new row's LType (TR_SALE_ORD.cs:5542).
      expect(response.json().labourType).toBe('G');
      expect(taxes.taxInvoice).toBe(false);
      expect(taxes.opening).toEqual({ code: '00', name: 'TAX FREE', pct: 0 });
      expect(taxes.rows.map((row: any) => `${row.code}:${row.srNo}`)).toEqual(codes);
      expect(taxes.rows.find((row: any) => row.srNo === 1)).toEqual({
        code: '10',
        name: 'SGST',
        pct: 1.5,
        srNo: 1,
      });
    }
    const t = (await request('GET', path('/configuration', 'SOT'))).json().taxes;
    expect(t.taxInvoice).toBe(true);
    expect(t.opening).toEqual({ code: '10', name: 'GST 3%', pct: 3 });
    // CO_SET.TAX_CODE names the company tax; a code with no header row leaves the row blank (:8465-8476).
    await sql(`UPDATE "CO_SET" SET "TAX_CODE"='15' WHERE tenant_id=$1`);
    try {
      expect((await request('GET', path('/configuration', 'SOT'))).json().taxes.opening).toEqual({
        code: '15',
        name: 'GST 3% B',
        pct: 3,
      });
      await sql(`UPDATE "CO_SET" SET "TAX_CODE"='99' WHERE tenant_id=$1`);
      expect((await request('GET', path('/configuration', 'SOT'))).json().taxes.opening).toEqual({
        code: '',
        name: '',
        pct: 0,
      });
    } finally {
      await sql(`UPDATE "CO_SET" SET "TAX_CODE"='' WHERE tenant_id=$1`);
    }
  });

  it('B210/B212: a TAX FREE order totals its net, stores code 00 and the master name of a blank-name customer', async () => {
    const created = await request('POST', path('', 'SOF'), draft());
    expect(created.statusCode, created.body).toBe(201);
    expect(created.json().total).toBe(38700);
    expect(await header('SOF')).toEqual({
      name: 'C1 RAMESH',
      code: '00',
      pct: 0,
      tax: 0,
      net: 38700,
      tot: 38700,
    });
    // The read gives the stored name back, so the Order Cancel list copies it (TR_SL_ORD_ADJ.cs:3545).
    const read = await request('GET', path('/00001', 'SOF'));
    expect(read.json()).toMatchObject({ acName: 'C1 RAMESH', taxCode: '00' });
  });

  it('B210: a T order stores the picked tax code and its rate; the total adds the whole-rupee tax', async () => {
    const created = await request(
      'POST',
      path('', 'SOT'),
      draft({ taxCode: '15', taxRatePct: 3, acName: 'Typed Name' }),
    );
    expect(created.statusCode, created.body).toBe(201);
    // round(38,700 x 3%, 0) = 1,161; total 39,861 (TR_SALE_ORD.cs:11340-11342).
    expect(await header('SOT')).toEqual({
      name: 'Typed Name',
      code: '15',
      pct: 3,
      tax: 1161,
      net: 38700,
      tot: 39861,
    });
  });

  it('B220: the advance is spread over the lines (ORD_REC_AMT) and the party mobile is saved', async () => {
    const line = (grossWt: number) => ({
      itCode: 'ORG',
      designImageId: 'N',
      pcs: 1,
      grossWt,
      netWt: grossWt,
      touch: 100,
      rate: 6000,
      labourType: 'G',
      labourRate: 450,
      components: [],
    });
    const spread = async (vchNo: string) =>
      (
        await rows(
          `SELECT "ORD_REC_AMT"::float rec FROM "SL_ORD_DETL"
            WHERE tenant_id=$1 AND "CO_BOOK"='SOF' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
          vchNo,
        )
      ).map((row) => row.rec);
    const mobile = async (vchNo: string) =>
      (
        await rows(
          `SELECT "MOBILE" m FROM "SL_ORD_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='SOF' AND "VCH_NO"=$2`,
          vchNo,
        )
      )[0].m;
    // Lite 020/00002: one line 38,700, advance 5,000: ORD_REC_AMT 5,000; MOBILE the party's AC_MOBILE.
    const one = await request(
      'POST',
      path('', 'SOF'),
      draft({ advanceAmount: 5000, lines: [line(6)] }),
    );
    expect(one.statusCode, one.body).toBe(201);
    expect(await spread(no(one))).toEqual([5000]);
    expect(String(await mobile(no(one))).trim()).toBe('9800000011');
    // Lines 38,700 and 12,900, advance 5,000: 3,750.00 and 1,250.00 (ROUND(net x adv / header net, 2)).
    const two = await request(
      'POST',
      path('', 'SOF'),
      draft({ advanceAmount: 5000, mobile: '9000000000', lines: [line(6), line(2)] }),
    );
    expect(two.statusCode, two.body).toBe(201);
    expect(await spread(no(two))).toEqual([3750, 1250]);
    expect(String(await mobile(no(two))).trim()).toBe('9000000000');
    // No advance: the insert's literal 0.
    const none = await request('POST', path('', 'SOF'), draft({ lines: [line(6)] }));
    expect(none.statusCode, none.body).toBe(201);
    expect(await spread(no(none))).toEqual([0]);
    // An edit of the advance re-spreads it over the re-inserted rows (:9087, :9306, :9568-9593).
    const saved = (await request('GET', path(`/${no(two)}`, 'SOF'))).json();
    const put = await request('PUT', path(`/${no(two)}`, 'SOF'), {
      ...saved,
      advanceAmount: 2000,
      dirtyFields: ['advanceAmount'],
      expectedVersion: saved.version,
    });
    expect(put.statusCode, put.body).toBe(200);
    expect(await spread(no(two))).toEqual([1500, 500]);
  });

  it('B221: a new line takes PR_CODE, RATE_TYPE, IT_TYPE from the item, KR_NET_WT, KR_FINE, and RATE_FIX', async () => {
    const created = await request(
      'POST',
      path('', 'SOF'),
      draft({
        lines: [
          {
            itCode: 'ORG',
            pcs: 1,
            grossWt: 6,
            netWt: 6,
            touch: 100,
            rate: 6000,
            // The screen's new row LType is the configuration's MsLbrType (checked in the B210 case).
            labourType: 'G',
            labourRate: 450,
            components: [],
          },
          {
            itCode: 'ORG',
            pcs: 1,
            grossWt: 5,
            netWt: 5,
            touch: 100,
            rate: 6000,
            labourType: 'N',
            labourRate: 450,
            rateFix: 'Y',
            karigarTouch: 91.6,
            karigarWestPct: 1,
            components: [],
          },
        ],
      }),
    );
    expect(created.statusCode, created.body).toBe(201);
    const detl = await rows(
      `SELECT "PR_CODE" pr,"RATE_TYPE" rt,"IT_TYPE" it,"KR_NET_WT"::float krn,"KR_FINE"::float krf,
              "LBR_TYPE" lt,"RATE_FIX" rf
         FROM "SL_ORD_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='SOF' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
      no(created),
    );
    const trim = (row: Record<string, any>) =>
      Object.fromEntries(
        Object.entries(row).map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v]),
      );
    // Lite 020/00002: PR_CODE OR, RATE_TYPE G, KR_NET_WT 6, KR_FINE 6, LBR_TYPE G, RATE_FIX N.
    expect(trim(detl[0])).toEqual({ pr: 'OR', rt: 'G', it: 'G', krn: 6, krf: 6, lt: 'G', rf: 'N' });
    // Typed cells are kept; KrFine = KrNwt x (KrTouch + KrWst%) / 100 = 5 x 92.6 / 100 = 4.63 (:6500-6504).
    expect(trim(detl[1])).toEqual({
      pr: 'OR',
      rt: 'G',
      it: 'G',
      krn: 5,
      krf: 4.63,
      lt: 'N',
      rf: 'Y',
    });
  });
  it('B220: the spread rounds half to even like Math.Round on the decimal columns (0.625 -> 0.62)', async () => {
    const line = (rate: number) => ({
      itCode: 'ORG',
      pcs: 1,
      grossWt: 1,
      netWt: 1,
      touch: 100,
      rate,
      labourType: 'G',
      labourRate: 0,
      components: [],
    });
    // Lines 1 and 7 (order net 8), advance 5: 5 x 1 / 8 = 0.625 -> 0.62 and 5 x 7 / 8 = 4.375 -> 4.38.
    const created = await request(
      'POST',
      path('', 'SOF'),
      draft({ advanceAmount: 5, lines: [line(1), line(7)] }),
    );
    expect(created.statusCode, created.body).toBe(201);
    const spread = await rows(
      `SELECT "NET_AMT"::float net,"ORD_REC_AMT"::text rec FROM "SL_ORD_DETL"
        WHERE tenant_id=$1 AND "CO_BOOK"='SOF' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
      no(created),
    );
    expect(spread.map((row) => [row.net, Number(row.rec)])).toEqual([
      [1, 0.62],
      [7, 4.38],
    ]);
  });

  it('B220: an edit that changes the party refills a blank Mobile from the new party (:10508-10510)', async () => {
    const created = await request('POST', path('', 'SOF'), draft());
    expect(created.statusCode, created.body).toBe(201);
    const vchNo = no(created);
    const saved = (await request('GET', path(`/${vchNo}`, 'SOF'))).json();
    const put = await request('PUT', path(`/${vchNo}`, 'SOF'), {
      ...saved,
      acCode: 'PARTY2',
      acName: 'C2 SURESH',
      mobile: '',
      dirtyFields: ['acCode', 'acName', 'mobile'],
      expectedVersion: saved.version,
    });
    expect(put.statusCode, put.body).toBe(200);
    const [h] = await rows(
      `SELECT btrim("MOBILE") m FROM "SL_ORD_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='SOF' AND "VCH_NO"=$2`,
      vchNo,
    );
    expect(h.m).toBe('9811111122');
  });

  it('B221: an edit that changes a saved line GrWt recomputes KR_NET_WT and KR_FINE (:6332, :6500-6504)', async () => {
    const created = await request('POST', path('', 'SOF'), draft());
    expect(created.statusCode, created.body).toBe(201);
    const vchNo = no(created);
    const saved = (await request('GET', path(`/${vchNo}`, 'SOF'))).json();
    const kr = async () =>
      (
        await rows(
          `SELECT "KR_NET_WT"::float krn,"KR_FINE"::float krf FROM "SL_ORD_DETL"
            WHERE tenant_id=$1 AND "CO_BOOK"='SOF' AND "VCH_NO"=$2`,
          vchNo,
        )
      )[0];
    expect(await kr()).toEqual({ krn: 6, krf: 6 });
    const put = await request('PUT', path(`/${vchNo}`, 'SOF'), {
      ...saved,
      lines: saved.lines.map((line: any) => ({
        ...line,
        grossWt: 7,
        netWt: 7,
        dirtyFields: ['grossWt', 'netWt'],
      })),
      expectedVersion: saved.version,
    });
    expect(put.statusCode, put.body).toBe(200);
    expect(await kr()).toEqual({ krn: 7, krf: 7 });
  });
});
