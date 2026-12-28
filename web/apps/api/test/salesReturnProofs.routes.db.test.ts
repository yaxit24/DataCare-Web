import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * Proofs for rows of docs/parity/functions/sales-return.md that no test had read, through HTTP. Every expected value is
 * worked from the desktop line named beside it (TR_SALE_RTN.cs).
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'sale-return-proofs';
const password = 'Return-Proofs!2026';
const YEAR = '2024-2025';
const DAY = '2024-04-10';
const LINE_R = {
  itCode: 'LOOSE',
  pcs: 1,
  grossWt: 10.25,
  netWt: 10,
  touch: 91.6,
  rate: 6123.45,
  labourType: 'per_gram',
  labourRate: 237.5,
};
const body = (overrides: Record<string, unknown> = {}) => ({
  coBook: 'SRT',
  coYear: YEAR,
  acCode: 'CUST',
  acName: 'Route Customer',
  vchDate: DAY,
  taxRatePct: 3,
  interState: false,
  lines: [LINE_R],
  ...overrides,
});
(enabled ? describe : describe.skip)(
  'Sales Return functions proved against the desktop lines',
  () => {
    let owner: PrismaClient;
    let runtime: PrismaClient;
    let app: FastifyInstance;
    const cookies: Record<'full' | 'viewer', string> = { full: '', viewer: '' };
    const sql = (q: string, ...p: unknown[]) => owner.$executeRawUnsafe(q, ...p);
    const rows = <T = Record<string, unknown>>(q: string, ...p: unknown[]) =>
      owner.$queryRawUnsafe(q, ...p) as Promise<T[]>;
    const call = (
      method: 'GET' | 'POST' | 'PUT' | 'DELETE',
      url: string,
      payload?: unknown,
      role: 'full' | 'viewer' = 'full',
    ) => app.inject({ method, url, headers: { cookie: cookies[role] }, payload: payload as any });

    const wipe = async () => {
      const tables: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
        `SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
      );
      for (const { table_name: table } of tables)
        await sql(`DELETE FROM "${table}" WHERE tenant_id=$1`, tenantId);
    };
    const create = async (overrides: Record<string, unknown> = {}) => {
      const response = await call('POST', '/sales-returns', body(overrides));
      expect(response.statusCode, response.body).toBe(201);
      return String(response.json().vchNo).padStart(5, '0');
    };
    beforeAll(async () => {
      assertIsolatedTestDatabase();
      owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
      runtime = new PrismaClient();
      await wipe();
      await sql(
        `INSERT INTO "CO_MAST"(tenant_id,"CO_CODE","CO_NAME","LC_CODE","CO_TYPE") VALUES($1,'01','Route test','01','A')`,
        tenantId,
      );
      await sql(
        `INSERT INTO "LOCT_MAST"(tenant_id,"CO_CODE","LC_CODE","LC_NAME") VALUES($1,'01','01','Main')`,
        tenantId,
      );
      await sql(
        `INSERT INTO "YEAR_MAST"(tenant_id,"CO_CODE","CO_YEAR","OP_DATE","CL_DATE") VALUES($1,'01',$2,'2024-04-01','2025-03-31')`,
        tenantId,
        YEAR,
      );
      await sql(
        `INSERT INTO "CO_SET"(tenant_id,"CO_CODE","LOCK_DATE","SL_AMT_TYPE","TAX_ROF") VALUES($1,'01',NULL,'N','2')`,
        tenantId,
      );
      await sql(
        `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GST_TYPE") VALUES($1,'01','01','CUST','Route Customer','L')`,
        tenantId,
      );
      await sql(
        `INSERT INTO "TAX_MAST"(tenant_id,"CO_CODE","TAX_CODE","SR_NO","TAX_GROUP","TAX_NAME","TAX_PRC","TAX_AC") VALUES($1,'01','10',0,'GST','GST 3%',3,'GSTLED')`,
        tenantId,
      );
      await sql(
        `INSERT INTO "GROUP_MAST"(tenant_id,"CO_CODE","GR_CODE","GR_NAME","SALE_AC") VALUES($1,'01','G01','Gold','SALEAC')`,
        tenantId,
      );
      await sql(
        `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE","RATE_TYPE","PR_CODE","BULK_SALE")
       VALUES($1,'01','LOOSE','Loose Gold','G','G01',NULL,NULL,'Y'),($1,'01','PIECE','By piece','G','G01','P','OR','Y'),
             ($1,'01','TENG','By ten grams','G','G01','1','OR','Y'),($1,'01','PERKG','By kilogram','G','G01','K','OR','Y'),
             ($1,'01','NOBLK','Tag only','G','G01','G','OR','N')`,
        tenantId,
      );
      await sql(
        `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","BOOK_SNAME","MAIN_BOOK","BOOK_INOUT","CUR_USE","BOOK_TBL_NAME")
       VALUES($1,'01','01','SRT','Sales Return','SRTN','SALES RETURNE','I','Y','SL_DATA')`,
        tenantId,
      );
      await sql(
        `INSERT INTO "BOOK_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","SR_NO","AC_CODE","MAIN_BOOK","BOOK_INOUT")
       VALUES($1,'01','01','SRT',1,'CTRL','SALES RETURNE','I'),($1,'01','01','SRT',2,'CASH','SALES RETURNE','I'),
             ($1,'01','01','SRT',3,'ROUND','SALES RETURNE','I')`,
        tenantId,
      );
      const hashed = await hashPassword(password);
      for (const [name, edit] of [
        ['full', 'Y'],
        ['viewer', 'N'],
      ] as const) {
        await sql(
          `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
         VALUES($1,'01',$2,$3,'USER',$4,$4,'Y','N')`,
          tenantId,
          name,
          hashed,
          edit,
        );
        await sql(
          `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
         VALUES($1,'01','01',$2,'Sales','Sales Return','Y',$3,$3,'Y')`,
          tenantId,
          name,
          edit,
        );
      }
      app = await buildApp({
        prisma: runtime,
        secret: 'sale-return-proofs-signing-secret-over-thirty-two-chars',
        secureCookies: false,
      });
      for (const role of ['full', 'viewer'] as const) {
        const login = await app.inject({
          method: 'POST',
          url: '/auth/login',
          headers: { 'x-tenant-id': tenantId },
          payload: { coCode: '01', lcCode: '01', coYear: YEAR, loginName: role, password },
        });
        expect(login.statusCode, login.body).toBe(200);
        const value = login.headers['set-cookie'];
        cookies[role] = (Array.isArray(value) ? value : [value ?? ''])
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

    const header = async (vchNo: string, columns: string) =>
      (
        await rows(
          `SELECT ${columns} FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='SRT' AND "VCH_NO"=$2`,
          tenantId,
          vchNo,
        )
      )[0];
    const lines = (table: 'SL_DETL' | 'SL_DETL_RTN', vchNo: string, columns: string) =>
      rows<Record<string, any>>(
        `SELECT ${columns} FROM "${table}" WHERE tenant_id=$1 AND "CO_BOOK"='SRT' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
        tenantId,
        vchNo,
      );
    const tag = async (
      tagNo: string,
      serial: number,
      over: { empIsu?: string; cost?: number } = {},
    ) => {
      await sql(
        `INSERT INTO "BAR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","IT_CODE","TAG_NO","VCH_SRNO","ITM_PCS","ITM_GWT","ITM_NWT","ITM_FINE","RATE_TYPE","EMP_ISU","KR_COST")
       VALUES($1,'01','01',$2,'TOP','00009',$4::int,$5::date,'LOOSE',$3,$4::int,1,4,4,4,'G',$6,$7::float8)`,
        tenantId,
        YEAR,
        tagNo,
        serial,
        DAY,
        over.empIsu ?? 'N',
        over.cost ?? 0,
      );
      await sql(
        `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","IT_CODE","TAG_NO","VCH_SRNO","ITM_SIGN","ITM_PCS","ITM_GWT","ITM_NWT")
       VALUES($1,'01','01',$2,'TOP','00009',$4::int,$5::date,'LOOSE',$3,$4::int,'+',1,4,4)`,
        tenantId,
        YEAR,
        tagNo,
        serial,
        DAY,
      );
    };
    const help = async (url: string) => {
      const response = await call('GET', url);
      expect(response.statusCode, response.body).toBe(200);
      return response.json() as Array<Record<string, any>>;
    };

    it('SRT-101: a received line priced per piece, per 10 g, per kg and per gram (:4869-4882)', async () => {
      const weight = { pcs: 2, grossWt: 100, netWt: 100, touch: 100 };
      const vchNo = await create({
        taxRatePct: 0,
        lines: [
          { ...weight, itCode: 'PIECE', rate: 150 },
          { ...weight, itCode: 'TENG', rate: 800 },
          { ...weight, itCode: 'PERKG', rate: 80000 },
          { ...weight, itCode: 'LOOSE', rate: 80 },
        ],
      });
      const saved = await lines('SL_DETL_RTN', vchNo, '"ITM_AMT"::float amt');
      // 2 x 150; 100 x 800 / 10; 100 x 80,000 / 1,000; 100 x 80.
      expect(saved.map((line) => line.amt)).toEqual([300, 8000, 8000, 8000]);
    });

    it('SRT-077, 079: a tag issued to an employee is not offered; two pieces of one number are two rows (:8467, :8655-8756)', async () => {
      await tag('EMPTAG', 11, { empIsu: 'Y' });
      await tag('TWICE', 21);
      await tag('TWICE', 22);
      expect(await help('/lookup/available-tags?form=return&q=EMPTAG')).toEqual([]);
      const twice = await help('/lookup/available-tags?form=return&q=TWICE');
      expect(twice.map((row) => Number(row.VCH_SRNO)).sort()).toEqual([21, 22]);
    });

    it('SRT-086: without a tag, the item help and a typed code leave out BULK_SALE N (:8338-8357)', async () => {
      const codes = async (query: string) =>
        (await help(`/lookup/items${query}`)).map((row) => row.IT_CODE ?? row.code);
      expect(await codes('')).toContain('NOBLK');
      const given = await codes('?form=return-given');
      expect(given).toContain('LOOSE');
      expect(given).not.toContain('NOBLK');
    });

    it('SRT-082, 128: a given tag takes its KR_COST; an MRP is the net and clears rate, labour and other (:8990, :14846, :6951-6978)', async () => {
      await tag('COSTTAG', 31, { cost: 21500 });
      const vchNo = await create({
        taxRatePct: 0,
        issuedLines: [
          {
            ...LINE_R,
            tagNo: 'COSTTAG',
            grossWt: 4,
            netWt: 4,
            touch: 100,
            mrp: 30000,
            otherAmount: 75,
          },
        ],
      });
      const [given] = await lines(
        'SL_DETL',
        vchNo,
        `"TAG_COST"::float cost,"ITM_MRP"::float mrp,"ITM_RATE"::float rate,"ITM_AMT"::float amt,"LBR_RATE"::float lrate,
       "LBR_AMT"::float lbr,"OTH_AMT"::float oth,"NET_AMT"::float net`,
      );
      expect(given).toEqual({
        cost: 21500,
        mrp: 30000,
        rate: 0,
        amt: 0,
        lrate: 0,
        lbr: 0,
        oth: 0,
        net: 30000,
      });
    });

    it('SRT-138, 181: no tax name is no tax, and the unused header amounts are 0 (:12530-12566, :12614, :12676-12688)', async () => {
      const vchNo = await create({ taxRatePct: 0, taxCode: '' });
      const zero = [
        ...['TAX_PRC', 'TAX_AMT', 'DISC_PRC', 'DISC_AMT', 'ROF_AMT', 'ADV_AMT', 'CRNT_ADJ_AMT'],
        ...[
          'OLD_GL_AMT',
          'OLD_SL_AMT',
          'SCHM_AMT',
          'OLD_GL',
          'OLD_SL',
          'HM_AMT',
          'HM_TAX_PRC',
          'HM_TAX_AMT',
        ],
      ];
      const row = await header(
        vchNo,
        zero.map((column) => `coalesce("${column}",0)::float "${column}"`).join(','),
      );
      expect(row).toEqual(Object.fromEntries(zero.map((column) => [column, 0])));
      const view = await call('GET', `/sales-returns/${vchNo}?coBook=SRT&coYear=${YEAR}`);
      expect(view.json().taxRatePct).toBe(0);
      // The desktop finds no TAX_MAST name for the code it stored either (:10071-10076): the box reopens blank.
      expect(view.json().taxCode ?? '').toBe('');
    });

    it('SRT-196, 198: the labour code and the four hallmark ids with their weights are stored at their lengths (:14281, :14392-14416)', async () => {
      const vchNo = await create({
        lines: [
          {
            ...LINE_R,
            lbrCode: 'L001',
            huid: 'ABCDEFGHIJKL',
            hallmarkId2: 'HM2',
            hallmarkId3: 'HM3',
            hallmarkId4: 'HM4',
            hallmarkIdWt: 1.111,
            hallmarkId2Wt: 2.222,
            hallmarkId3Wt: 3.333,
            hallmarkId4Wt: 4.444,
          },
        ],
      });
      const [line] = await lines(
        'SL_DETL_RTN',
        vchNo,
        `btrim("LBR_CODE") lbr,"HM_ID" h1,"HM_ID2" h2,"HM_ID3" h3,"HM_ID4" h4,"HM_ID_WT"::float w1,"HM_ID2_WT"::float w2,
       "HM_ID3_WT"::float w3,"HM_ID4_WT"::float w4`,
      );
      expect(line).toEqual({
        lbr: 'L001',
        h1: 'ABCDEFGHIJ',
        h2: 'HM2',
        h3: 'HM3',
        h4: 'HM4',
        w1: 1.111,
        w2: 2.222,
        w3: 3.333,
        w4: 4.444,
      });
    });

    it('SRT-215: a card refund is legs 20 and 21 between the party and the card account (:13314, Ac_Ledr.cs:1361-1368)', async () => {
      const vchNo = await create({ taxRatePct: 0, cardAmt: 1000, cardAc: 'CARDAC' });
      const legs = await rows<Record<string, any>>(
        `SELECT btrim("AC_CODE") ac,btrim("LD_CODE") ld,"DR_AMT"::float dr,"CR_AMT"::float cr FROM "AC_DATA"
        WHERE tenant_id=$1 AND "CO_BOOK"='SRT' AND "VCH_NO"=$2 AND 'CARDAC' IN ("AC_CODE","LD_CODE") ORDER BY "DR_AMT" DESC`,
        tenantId,
        vchNo,
      );
      expect(legs).toEqual([
        { ac: 'CUST', ld: 'CARDAC', dr: 1000, cr: 0 },
        { ac: 'CARDAC', ld: 'CUST', dr: 0, cr: 1000 },
      ]);
    });

    it('SRT-272, 278: the copy captions and the cheque number on the credit note (:15086-15102, :15073-15075)', async () => {
      const vchNo = await create({ chequeAmt: 500, bankAc: 'BANK1', chequeNo: 'CH778899' });
      const print = async (copy: string) => {
        const page = await call(
          'GET',
          `/sales-returns/${vchNo}/print?coBook=SRT&coYear=${YEAR}&format=html${copy}`,
        );
        expect(page.statusCode, page.body).toBe(200);
        return page.body;
      };
      await sql(`UPDATE "BOOK_DATA" SET "BOOK_TYPE"='T' WHERE tenant_id=$1`, tenantId);
      try {
        const original = await print('');
        expect(original).toContain('ORIGINAL FOR RECIPIENT');
        // U439: the section is hidden by the sale's own CHQ_AMT at 0 (SalesRtnA4Gst.xml:2284), as on a plain return.
        expect(original).not.toContain('Chq No : CH778899');
        await sql(
          `UPDATE "SL_DATA" SET "CHQ_AMT"=1 WHERE tenant_id=$1 AND "CO_BOOK"='SRT' AND "VCH_NO"=$2`,
          tenantId,
          vchNo,
        );
        expect(await print('')).toMatch(
          /Chq No : CH778899 Chq Amount :<\/td><td class="r">500\.00</,
        );
        expect(await print('&copy=D')).toContain('DUPLICATE FOR SUPPLIER');
        expect(await print('&copy=T')).toContain('TRIPLICATE FOR TRANSPORTER');
      } finally {
        await sql(`UPDATE "BOOK_DATA" SET "BOOK_TYPE"=NULL WHERE tenant_id=$1`, tenantId);
      }
    });

    it('SRT-245: a return on or before the lock date is not deleted (:14934-14945)', async () => {
      const vchNo = await create();
      const url = `/sales-returns/${vchNo}?coBook=SRT&coYear=${YEAR}`;
      const { version } = (await call('GET', url)).json();
      const remove = () => call('DELETE', `${url}&expectedVersion=${version}`);
      await sql(`UPDATE "CO_SET" SET "LOCK_DATE"=$2::date WHERE tenant_id=$1`, tenantId, DAY);
      try {
        const refused = await remove();
        expect(refused.statusCode, refused.body).toBe(400);
        expect(refused.json().message).toContain('You Cant Save and Delete This Voucher');
        expect(await header(vchNo, '1 AS kept')).toEqual({ kept: 1 });
      } finally {
        await sql(`UPDATE "CO_SET" SET "LOCK_DATE"=NULL WHERE tenant_id=$1`, tenantId);
      }
      expect((await remove()).statusCode).toBe(200);
      expect(await header(vchNo, '1 AS kept')).toBeUndefined();
    });
  },
);
