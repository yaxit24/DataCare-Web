import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * The Sales Invoice's desktop rules of WP-FX4 over HTTP on a provisioned company. Expected figures are worked by hand from
 * the NextDm formula cited at each case (TR_SALE.cs unless named).
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'wp-fx4-sale-rules';
const PASSWORD = 'Wp-Fx4-Sale-Rules!2026';
const SECRET = 'wp-fx4-sale-rules-route-test-signing-secret-32+';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const YEAR = `${startYear}-${startYear + 1}`;
const DAY = `${startYear}-04-15`;
const TODAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(now);
/** 10 g at 6000 a gram = 60,000 and 10 g at 100 = 1,000 labour. */
const LINE = {
  ...{ itCode: 'GLD01', pcs: 1, grossWt: 10, netWt: 10, touch: 91.6, rate: 6000 },
  ...{ labourType: 'per_gram', labourRate: 100, labourBasis: 'N' },
};

(enabled ? describe : describe.skip)('WP-FX4 Sales Invoice desktop rules', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  let app: FastifyInstance;
  const cookies: Record<string, string> = {};
  const exec = (sql: string, ...params: unknown[]) =>
    owner.$executeRawUnsafe(sql, tenantId, ...params);
  const rows = <T = Record<string, any>>(sql: string, ...params: unknown[]) =>
    owner.$queryRawUnsafe<T[]>(sql, tenantId, ...params);
  const wipe = async () => {
    const tables: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
      `SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    for (const row of tables)
      await owner.$executeRawUnsafe(`DELETE FROM "${row.table_name}" WHERE tenant_id=$1`, tenantId);
  };
  const as = (login: string) => (method: 'POST' | 'PUT' | 'GET', url: string, payload?: unknown) =>
    app.inject({ method, url, headers: { cookie: cookies[login]! }, payload: payload as any });
  const call = as('owner1');
  const bill = (extra: Record<string, unknown> = {}) => ({
    ...{ coBook: 'SL', acCode: 'CUST01', acName: 'LOCAL CUSTOMER', vchDate: DAY },
    ...{ taxRatePct: 3, interState: false, lines: [LINE], ...extra },
  });
  const save = async (extra: Record<string, unknown> = {}) => {
    const r = await call('POST', '/sales', bill(extra));
    expect(r.statusCode, r.body).toBe(201);
    return String(r.json().vchNo).padStart(5, '0');
  };
  const refused = async (extra: Record<string, unknown>) => {
    const r = await call('POST', '/sales', bill(extra));
    expect(r.statusCode, r.body).toBe(400);
    return r.json().message as string;
  };
  const header = async (no: string, book = 'SL') =>
    (
      await rows(
        `SELECT "NET_AMT"::float8 net,"DISC_AMT"::float8 disc,"TAX_AMT"::float8 tax,"TOT_AMT"::float8 tot,"BILL_OS"::float8 os
           FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
        book,
        no,
      )
    )[0]!;
  const count = async (table: string, no: string, book = 'SL') =>
    (
      await rows<{ n: number }>(
        `SELECT count(*)::int n FROM "${table}" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
        book,
        no,
      )
    )[0]!.n;
  const reopen = async (no: string, book = 'SL') => {
    const r = await call('GET', `/sales/${no}?coBook=${book}`);
    expect(r.statusCode, r.body).toBe(200);
    return r.json();
  };

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe();
    await seedCompany(runtime, tenantId, '01');
    await exec(
      `INSERT INTO "GROUP_MAST"(tenant_id,"CO_CODE","GR_CODE","GR_NAME","SALE_AC","PURC_AC")
       VALUES ($1,'01','E1','E2E GOLD','SALES','PURCHASE'),($1,'01','E2','E2E STONE','SALES','PURCHASE')`,
    );
    await exec(
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE","RATE_TYPE","IT_LBR_RATE","LBR_PRC",
          "OTH_RATE","CON_PRC","OTH_DETL_POSTING","BULK_SALE")
       VALUES ($1,'01','GLD01','GOLD 22K ORNAMENT','G','E1','G',250,8,0,0,'N','Y'),
              ($1,'01','SLV01','SILVER ORNAMENT','S','E1','K',0,0,0,0,'N','Y'),
              ($1,'01','TAGON','TAG ONLY GOLD','G','E1','P',0,0,0,0,'N','N'),
              ($1,'01','DIA01','DIAMOND','D','E2','',0,0,45000,0.2,'Y','Y'),
              ($1,'01','CZ001','CZ STONE','D','E2','',0,0,0,0,'N','Y')`,
    );
    await exec(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GST_TYPE","AC_GR","AC_PANNO")
       VALUES ($1,'01','01','CUST01','LOCAL CUSTOMER','L','10',''),($1,'01','01','CUST02','SECOND CUSTOMER','L','10','')`,
    );
    await exec(
      `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
       VALUES($1,'01','owner1',$2,'ADMIN','Y','Y','Y','N'),($1,'01','clerk1',$2,'USER','Y','Y','Y','N')`,
      await hashPassword(PASSWORD),
    );
    await exec(
      `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
       VALUES($1,'01','01','clerk1','Sales','Sales Invoice','Y','Y','N','Y')`,
    );
    app = await buildApp({ prisma: runtime, secret: SECRET, secureCookies: false });
    for (const loginName of ['owner1', 'clerk1']) {
      const response = await app.inject({
        method: 'POST',
        url: '/auth/login',
        headers: { 'x-tenant-id': tenantId },
        payload: { coCode: '01', lcCode: '01', coYear: YEAR, loginName, password: PASSWORD },
      });
      expect(response.statusCode, response.body).toBe(200);
      const value = response.headers['set-cookie'];
      cookies[loginName] = (Array.isArray(value) ? value : [value ?? ''])
        .map((part) => part.split(';', 1)[0])
        .join('; ');
    }
  });
  afterAll(async () => {
    if (app) await app.close();
    if (owner) await wipe();
    if (runtime) await runtime.$disconnect();
    if (owner) await owner.$disconnect();
  });

  describe('money', () => {
    it('SAL-490: Disc% takes its percentage of the labour total (:18958-18960)', async () => {
      // Labour 1,000 x 10% = 100.00; net 61,000; tax (61,000 - 100) x 3% = 1,827; total 62,727.
      const no = await save({ discountPct: 10 });
      expect(await header(no)).toMatchObject({ net: 61000, disc: 100, tax: 1827, tot: 62727 });
      // The grid's own Disc Amt, when it is sent, is stored as it stands.
      const typed = await save({ discountPct: 10, discountAmount: 90 });
      expect(await header(typed)).toMatchObject({ disc: 90 });
    });
    it('SAL-494: the tax is worked out on Net less Discount as it stands (:18967)', async () => {
      // Net 1,000, discount 0.50: 999.50 x 3% = 29.985, kept at two places 29.98 (half to even, double below the half);
      // on a base rounded to 1,000 it was 30.00. The company keeps tax at two decimals.
      await exec(`UPDATE "CO_SET" SET "TAX_ROF"=2 WHERE tenant_id=$1`);
      const no = await save({
        ...{ discountAmount: 0.5 },
        lines: [{ ...LINE, rate: 100, labourRate: undefined, labourType: undefined }],
      });
      expect((await header(no)).tax).toBeCloseTo(29.98, 2);
      await exec(`UPDATE "CO_SET" SET "TAX_ROF"=0 WHERE tenant_id=$1`);
    });
    it('SAL-540: a bill whose Net is 0 is refused and writes nothing (:14923-14927)', async () => {
      const before = await rows(`SELECT count(*)::int n FROM "SL_DATA" WHERE tenant_id=$1`);
      expect(await refused({ lines: [{ ...LINE, rate: 0, labourRate: 0 }] })).toBe(
        'Please Insert Item Value Nat Amount  = 0 and try',
      );
      expect(await rows(`SELECT count(*)::int n FROM "SL_DATA" WHERE tenant_id=$1`)).toEqual(
        before,
      );
    });
    it('CASH_LIMIT is tested on every save, with or without cash on the bill (:14811-14822)', async () => {
      const customer = { acCode: 'CUST02', acName: 'SECOND CUSTOMER' };
      const limit = (value: number | null) =>
        exec(`UPDATE "CO_SET" SET "CASH_LIMIT"=$2::text::float8 WHERE tenant_id=$1`, value);
      try {
        await limit(0);
        const paid = await save({ ...customer, cashAmt: 6000 });
        // The party's earlier cash of 6,000 is over 5,000: a bill without cash is refused too.
        await limit(5000);
        expect(await refused(customer)).toBe(
          'Cash Recieved Limit Amount = 5000 \r\nOld Ledr Value Is 6000 \r\nAnd Total Cash Amount Is 6000 You Can Not Receive More Then Cash Limit ...',
        );
        // Another party, the cash party and a total exactly on the limit pass.
        await save();
        await save({ acCode: 'WALKIN', acName: 'WALK-IN', cashAmt: 6000 });
        await limit(6000);
        await save(customer);
        // LedrCash takes the bill's own cash off (DC_Main.cs:2146-2151): the bill itself can be saved again.
        const view = await reopen(paid);
        const again = await call('PUT', `/sales/${paid}`, {
          ...bill({ ...customer, cashAmt: 6000 }),
          expectedVersion: view.version,
        });
        expect(again.statusCode, again.body).toBe(200);
      } finally {
        await limit(null);
      }
    });
    it('SAL-578: neither cash party gets an outstanding row (:15736)', async () => {
      const walkIn = await save({ acCode: 'WALKIN', acName: 'WALK-IN' });
      expect(await count('BILL_OS_DATA', walkIn)).toBe(0);
      const named = await save();
      expect(await count('BILL_OS_DATA', named)).toBe(1);
    });
  });

  describe('credit notes (:6511-6604)', () => {
    /** A sales return of `acCode` worth `os`, as the return screen stores its header. */
    const note = (no: string, acCode: string, os: number, book = 'SRT') =>
      exec(
        `INSERT INTO "SL_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","HD_VCH_NO","AC_CODE","AC_NAME","RTN_BILL_OS")
         VALUES ($1,'01','01',$2,$3,$4,$5::date,$6,$7,'NOTE PARTY',$8)`,
        YEAR,
        book,
        no,
        DAY,
        `9${no.slice(1)}`,
        acCode,
        os,
      );
    const stored = (no: string) =>
      rows(
        `SELECT "CRNT_NO" no,"CRNT_YRCD" yr,"CRNT_DBCD" bk,"CRNT_LC" lc,"CRNT_AC_CODE" ac,"CRNT_HD_VCH_NO" hd,"CRNT_AMT"::float8 amt
           FROM "CRNT_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='SL' AND "VCH_NO"=$2`,
        no,
      );
    const help = async (acCode: string, vchNo = '') =>
      (
        await call('GET', `/sales/credit-notes?coBook=SL&acCode=${acCode}&vchNo=${vchNo}`)
      ).json() as Array<Record<string, any>>;
    beforeAll(async () => {
      // The help lists return books of the sale book's type: T here (:6539); the seeded SRT has none (= F).
      await exec(
        `UPDATE "BOOK_DATA" SET "BOOK_TYPE"='T' WHERE tenant_id=$1 AND "CO_BOOK" IN ('SL','SRT')`,
      );
      await note('00801', 'CUST01', 5000);
      await note('00802', 'CUST02', 4000);
      await note('00803', 'CUST01', 0);
    });

    it('SAL-147, 148: the help lists the open notes of the bill party only', async () => {
      expect(await help('CUST01')).toEqual([
        {
          ...{
            code: '00801',
            name: 'NOTE PARTY',
            vchNo: '00801',
            vchDate: `15/04/${startYear}`,
            acCode: 'CUST01',
          },
          ...{ acName: 'NOTE PARTY', amount: 5000, adjusted: 0, open: 5000 },
          ...{ year: YEAR, book: 'SRT', hdVchNo: '90801' },
        },
      ]);
    });
    it('SAL-146: the row is stored with its whole key, and the note cannot be used again', async () => {
      const no = await save({ creditNotes: [{ crntNo: '801', amount: 3000 }] });
      expect(await stored(no)).toEqual([
        {
          ...{ no: '00801', yr: YEAR, bk: 'SRT', lc: '01', ac: 'CUST01', hd: '90801', amt: 3000 },
        },
      ]);
      expect((await help('CUST01'))[0]).toMatchObject({ adjusted: 3000, open: 2000 });
      expect((await help('CUST01', no))[0]).toMatchObject({ adjusted: 0, open: 5000 });
      expect(await refused({ creditNotes: [{ crntNo: '00801', amount: 2500 }] })).toBe(
        'Cant Insert Mor Then CreditNot Value CreditNot Value Is 2000 Please Insert Less Value...',
      );
      // The bill's own use is not counted against it when it is saved again.
      const view = await reopen(no);
      const again = await call('PUT', `/sales/${no}`, {
        ...bill({ creditNotes: [{ crntNo: '00801', amount: 5000 }] }),
        expectedVersion: view.version,
      });
      expect(again.statusCode, again.body).toBe(200);
      expect(await help('CUST01')).toEqual([]);
    });
    it('SAL-148: another party note, a closed one and an unknown number are refused', async () => {
      for (const crntNo of ['00802', '00803', '00999'])
        expect(await refused({ creditNotes: [{ crntNo, amount: 10 }] })).toContain(
          `Credit note ${crntNo}`,
        );
    });
    it('a row saved before with a blank key counts as used by its number and party', async () => {
      await note('00804', 'CUST01', 1000);
      const old = await save({ creditNotes: [{ crntNo: '00804', amount: 700 }] });
      await exec(
        `UPDATE "CRNT_DATA" SET "CRNT_YRCD"='',"CRNT_DBCD"='',"CRNT_LC"='',"CRNT_AC_CODE"='' WHERE tenant_id=$1 AND "VCH_NO"=$2`,
        old,
      );
      const open = (await help('CUST01')).find((r) => r.vchNo === '00804');
      expect(open).toMatchObject({ adjusted: 700, open: 300 });
      expect(await refused({ creditNotes: [{ crntNo: '00804', amount: 301 }] })).toContain('300');
      // Reopened and saved, the old row gets its key.
      const view = await reopen(old);
      const saved = await call('PUT', `/sales/${old}`, {
        ...bill({ creditNotes: view.creditNotes }),
        expectedVersion: view.version,
      });
      expect(saved.statusCode, saved.body).toBe(200);
      expect((await stored(old))[0]).toMatchObject({ yr: YEAR, bk: 'SRT', lc: '01', amt: 700 });
    });
    it('a stored row whose return is gone still saves, for no more than it held', async () => {
      await note('00805', 'CUST01', 900);
      const no = await save({ creditNotes: [{ crntNo: '00805', amount: 900 }] });
      await exec(`DELETE FROM "SL_DATA" WHERE tenant_id=$1 AND "VCH_NO"='00805'`);
      const view = await reopen(no);
      const more = await call('PUT', `/sales/${no}`, {
        ...bill({ creditNotes: [{ ...view.creditNotes[0], amount: 901 }] }),
        expectedVersion: view.version,
      });
      expect(more.statusCode).toBe(400);
      const same = await call('PUT', `/sales/${no}`, {
        ...bill({ creditNotes: view.creditNotes }),
        expectedVersion: view.version,
      });
      expect(same.statusCode, same.body).toBe(200);
      expect((await stored(no))[0]).toMatchObject({ no: '00805', bk: 'SRT', amt: 900 });
    });
  });

  describe('stock and metal', () => {
    it('SAL-614, 616: a posting stone writes DM_DATA, and an edit writes it again (:15953)', async () => {
      const stones = [
        { ISR_NO: 1, IT_CODE: 'DIA01', IT_PCS: 2, IT_GWT: 0.5, IT_RATE: 45000, IT_AMT: 22500 },
        { ISR_NO: 2, IT_CODE: 'CZ001', IT_PCS: 5, IT_GWT: 0.1, IT_RATE: 10, IT_AMT: 50 },
      ].map((s) => ({ ...s, IT_NET_AMT: s.IT_AMT, DM_CODE: 'VVS' }));
      const lines = [{ ...LINE, otherAmount: 22550, stones, stonesTyped: true }];
      const no = await save({ lines });
      const dm = () =>
        rows(
          `SELECT "SR_NO"::int sr,"ISR_NO"::int isr,"IT_CODE" it,"DM_CODE" dm,"DM_PCS"::float8 pcs,"DM_WT"::float8 wt,"DM_SIGN" sg,
                  "DM_AMT"::float8 amt,"TAG_NO" tag,"MAIN_IT_CODE" main,"ENTRY_TYPE" et,"INOUT_TYPE" io
             FROM "DM_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='SL' AND "VCH_NO"=$2`,
          no,
        );
      const expected = {
        ...{ sr: 1, isr: 1, it: 'DIA01', dm: 'VVS', pcs: 2, wt: 0.5, sg: '-', amt: 22500 },
        ...{ tag: 'N', main: 'GLD01', et: 'S', io: 'S' },
      };
      expect(await dm()).toEqual([expected]);
      const view = await reopen(no);
      const edited = await call('PUT', `/sales/${no}`, {
        ...bill({ lines: [{ ...lines[0], stones: [{ ...stones[0], IT_PCS: 3 }] }] }),
        expectedVersion: view.version,
      });
      expect(edited.statusCode, edited.body).toBe(200);
      expect(await dm()).toEqual([{ ...expected, pcs: 3 }]);
    });
    it('SAL-615, 617: the narration goes to REMARK_DATA and follows an edit (:15963)', async () => {
      const no = await save({ description: 'SENT BY COURIER' });
      const remarks = () =>
        rows(
          `SELECT "SR_NO"::int sr,"AC_CODE" ac,"AC_NAME" name,"MAIN_BOOK" book,"VCH_REMARK" remark
             FROM "REMARK_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='SL' AND "VCH_NO"=$2`,
          no,
        );
      const row = { sr: 0, ac: 'CUST01', name: 'LOCAL CUSTOMER', book: 'SALES' };
      expect(await remarks()).toEqual([{ ...row, remark: 'SENT BY COURIER' }]);
      const view = await reopen(no);
      const edited = await call('PUT', `/sales/${no}`, {
        ...bill({ description: '' }),
        expectedVersion: view.version,
      });
      expect(edited.statusCode, edited.body).toBe(200);
      expect(await remarks()).toEqual([]);
    });
    it('a narration left behind under a reused number is replaced by the new bill (Ac_Tax.cs:534)', async () => {
      const next = String(Number(await save()) + 1).padStart(5, '0');
      await exec(
        `INSERT INTO "REMARK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_REMARK")
         VALUES ($1,'01','01',$2,'SL',$3,0,'OLD BILL')`,
        YEAR,
        next,
      );
      expect(await save({ description: 'NEW BILL' })).toBe(next);
      expect(
        await rows(
          `SELECT "VCH_REMARK" remark FROM "REMARK_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='SL' AND "VCH_NO"=$2`,
          next,
        ),
      ).toEqual([{ remark: 'NEW BILL' }]);
    });
    it('SAL-057, 088: a gold book takes no silver item, typed or tagged (:12234, :12659)', async () => {
      await exec(`UPDATE "BOOK_DATA" SET "ITM_TYPE"='G' WHERE tenant_id=$1 AND "CO_BOOK"='SL'`);
      try {
        expect(await refused({ lines: [{ ...LINE, itCode: 'SLV01' }] })).toContain('SLV01');
        await save();
        const items = async (query: string) =>
          ((await call('GET', `/lookup/items?${query}`)).json() as Array<{ code: string }>).map(
            (r) => r.code,
          );
        // The item box of an untagged line leaves out BULK_SALE 'N' as well (:12659-12663).
        for (const how of ['help=Y&q=', 'q=01', 'q=TAGON'])
          for (const code of await items(`form=sale&itType=G&${how}`))
            expect(code, how).not.toMatch(/SLV01|TAGON|DIA01/);
        expect(await items('help=Y&q=&form=sale&itType=G')).toContain('GLD01');
        expect(await items('help=Y&q=&form=sale&itType=A')).toContain('SLV01');
        await exec(
          `INSERT INTO "BAR_DETL"(tenant_id,"CO_CODE","LC_CODE","TAG_NO","VCH_SRNO","IT_CODE","ITM_PCS","ITM_GWT","ITM_NWT")
           VALUES ($1,'01','01','SLT000001',1,'SLV01',1,20,20),($1,'01','01','GLT000001',2,'GLD01',1,5,5)`,
        );
        await exec(
          `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","ISR_NO","TAG_NO","VCH_SRNO","IT_CODE","TR_TYPE","ITM_SIGN","ITM_QTY","ITM_PCS","ITM_GWT","ITM_NWT","VCH_DATE")
           VALUES ($1,'01','01',$2,'OPT','00901',1,1,'SLT000001',1,'SLV01','P','+',1,1,20,20,$3::date),
                  ($1,'01','01',$2,'OPT','00901',2,1,'GLT000001',2,'GLD01','P','+',1,1,5,5,$3::date)`,
          YEAR,
          DAY,
        );
        const tags = async (query: string) =>
          (
            (await call('GET', `/lookup/available-tags?help=Y&q=&${query}`)).json() as Array<{
              code: string;
            }>
          ).map((r) => r.code);
        expect(await tags('itType=G')).toEqual(['GLT000001']);
        expect(await tags('itType=A')).toEqual(['GLT000001', 'SLT000001']);
      } finally {
        await exec(`UPDATE "BOOK_DATA" SET "ITM_TYPE"='A' WHERE tenant_id=$1 AND "CO_BOOK"='SL'`);
      }
    });
    it('SAL-112: the item help carries the stone rate and conversion % (:8270-8281)', async () => {
      const list = (await call('GET', '/lookup/items?help=Y&q=')).json() as Array<
        Record<string, any>
      >;
      const stone = list.find((r) => r.code === 'DIA01')!;
      expect(Number(stone.OTH_RATE)).toBe(45000);
      expect(Number(stone.CON_PRC)).toBe(0.2);
    });
    it('SAL-091 to 093: a chosen item answers its day rate, labour rate and Lbr% (:12700-12790)', async () => {
      const pick = async (itCode: string, vchDate: string) =>
        (await call('GET', `/sales/item-pick?itCode=${itCode}&vchDate=${vchDate}`)).json();
      // No rate saved today: the login loaded no rate view and the rate is left alone.
      expect(await pick('GLD01', DAY)).toEqual({
        ...{ found: true, itCode: 'GLD01', rateType: 'G', labourRate: 250, labourPct: 8 },
        oldMetalRate: 0, // SAL-180: no group rate on the bill date
      });
      const saveRate = (day: string, rate: number) =>
        exec(
          `INSERT INTO "RATE_MAST"(tenant_id,"CO_CODE","LC_CODE","VCH_DATE","SR_NO","GR_CODE","GR_RATE")
           VALUES ($1,'01','01',$2::date,1,'E1',$3)`,
          day,
          rate,
        );
      await saveRate(DAY, 65432.1);
      // B285: the bill date's rate alone prices the item (MS_RATE.cs:2005 loads the rate view when it is saved).
      expect((await pick('GLD01', DAY)).rate).toBe(6543.21);
      await saveRate(TODAY, 71234.56);
      // The bill date's rate first: 65,432.10 / 10 = 6,543.21; else today's 71,234.56 / 10 = 7,123.46.
      expect((await pick('GLD01', DAY)).rate).toBe(6543.21);
      // SAL-180, F1 in the old-gold Rate (:7485-7504): the bill date's rate only, 65,432.10 / 10 to the rupee.
      expect((await pick('GLD01', DAY)).oldMetalRate).toBe(6543);
      expect((await pick('GLD01', `${startYear}-04-16`)).oldMetalRate).toBe(0);
      expect((await pick('GLD01', `${startYear}-04-16`)).rate).toBe(7123.46);
      // K: x 10 at no decimals.
      expect((await pick('SLV01', DAY)).rate).toBe(654321);
      expect((await pick('NOPE', DAY)).found).toBe(false);
    });
    it('G505: the bill items with their metal, group and the day rate the Save question reads', async () => {
      const read = async (items: string, date: string) =>
        (await call('GET', `/rate?items=${items}&date=${date}`)).json();
      const day = `${startYear}-04-20`;
      // An item the company does not have: no metal, no group, rate 0.
      const none = await read('GLD01,NOPE', day);
      expect(none.items[1]).toEqual({
        itCode: 'NOPE',
        itType: '',
        rateType: '',
        grCode: '',
        rate: 0,
      });
      expect(none.items[0]).toMatchObject({
        itCode: 'GLD01',
        itType: 'G',
        rateType: 'G',
        grCode: 'E1',
      });
      await exec(
        `INSERT INTO "RATE_MAST"(tenant_id,"CO_CODE","LC_CODE","VCH_DATE","SR_NO","GR_CODE","GR_RATE")
         VALUES ($1,'01','01',$2::date,1,'E1',0)`,
        day,
      );
      // The bill date's row with 0 is that day's rate, 0: today's is not read (TR_SALE.cs:12721-12733).
      expect((await read('GLD01', day)).items[0].rate).toBe(0);
      // The bill date's own rate.
      expect((await read('GLD01', DAY)).items[0].rate).toBe(65432.1);
    });
  });

  describe('tax and rights', () => {
    /** 40 g at 4,900 = 196,000 before tax and 201,880 with it. */
    const near = [{ ...LINE, grossWt: 40, netWt: 40, rate: 4900, labourRate: 0 }];
    const over = [{ ...LINE, grossWt: 40, netWt: 40, rate: 5000, labourRate: 0 }];
    it('SAL-542 to 544: the PAN test is Net before tax, on a tax book, by party (:14944-14963)', async () => {
      await save({ lines: near });
      expect(await refused({ lines: over })).toBe(
        'Please Insert Party PanNo in Party mast...BIll Value > 200000',
      );
      expect(await refused({ lines: over, acCode: 'WALKIN' })).toBe(
        'Please Select Party Account Because Bill Value > 200000',
      );
      // The estimate book (type M) is not tested.
      const estimate = await call('POST', '/sales', bill({ lines: over, coBook: '032' }));
      expect(estimate.statusCode, estimate.body).toBe(201);
      await exec(
        `UPDATE "AC_MAST" SET "AC_PANNO"='ABCDE1234F' WHERE tenant_id=$1 AND "AC_CODE"='CUST01'`,
      );
      await save({ lines: over });
    });
    it('SAL-044: without the delete right an edit may not drop a line (:11827-11831)', async () => {
      const two = [LINE, { ...LINE, rate: 5000 }];
      const no = await save({ lines: two });
      const view = await reopen(no);
      const edit = (login: string, lines: unknown[], version: string) =>
        as(login)('PUT', `/sales/${no}`, { ...bill({ lines }), expectedVersion: version });
      const dropped = await edit('clerk1', [LINE], view.version);
      expect(dropped.statusCode, dropped.body).toBe(400);
      expect(dropped.json().message).toBe('You Have No Rights.....');
      expect(await count('SL_DETL', no)).toBe(2);
      const kept = await edit('clerk1', two, view.version);
      expect(kept.statusCode, kept.body).toBe(200);
      const byOwner = await edit('owner1', [LINE], kept.json().version);
      expect(byOwner.statusCode, byOwner.body).toBe(200);
      expect(await count('SL_DETL', no)).toBe(1);
    });
  });
});
