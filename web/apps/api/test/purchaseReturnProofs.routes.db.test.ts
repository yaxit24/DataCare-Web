import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * Proofs for rows of docs/parity/functions/purchase-return.md that no test had read, through HTTP. Every expected value is
 * worked from the desktop line named beside it (TR_KR_ISU.cs unless another file is named).
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'prt-proofs-route';
const PASSWORD = 'Purchase-Return-Proofs!2026';
const SECRET = 'purchase-return-proofs-signing-secret-over-thirty-two-chars';
const FULL = 'figfull';
const NOPRINT = 'fignoprint';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const YEAR = `${startYear}-${startYear + 1}`;
const DAY = `${startYear}-06-15`;
const BOOK = '348';
const Q = `coBook=${BOOK}&coYear=${YEAR}&lcCode=01`;
const LINE = {
  itCode: 'GOLD',
  pcs: 1,
  grossWt: 5.2,
  netWt: 5,
  touch: 80,
  rate: 1500,
  labourType: 'per_gram',
  labourRate: 40,
};

(enabled ? describe : describe.skip)(
  'Purchase Return functions proved against the desktop lines',
  () => {
    let owner: PrismaClient;
    let runtime: PrismaClient;
    let app: FastifyInstance;
    const cookies: Record<string, string> = {};
    const exec = (sql: string, ...params: unknown[]) => owner.$executeRawUnsafe(sql, ...params);
    const query = <T>(sql: string, ...params: unknown[]) =>
      owner.$queryRawUnsafe(sql, ...params) as Promise<T>;
    const wipe = async () => {
      const rows: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
        `SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
      );
      for (const row of rows)
        await owner.$executeRawUnsafe(
          `DELETE FROM "${row.table_name}" WHERE tenant_id=$1`,
          tenantId,
        );
    };
    const request = (
      user: string,
      method: 'GET' | 'POST' | 'PUT' | 'DELETE',
      url: string,
      payload?: unknown,
    ) =>
      app.inject({
        method,
        url,
        headers: { cookie: cookies[user] ?? '' },
        ...(payload === undefined ? {} : { payload: payload as any }),
      });
    const create = async (overrides: Record<string, unknown> = {}) => {
      const saved = await request(FULL, 'POST', '/purchase-returns', {
        coBook: BOOK,
        vchDate: DAY,
        acCode: 'SUPP01',
        acName: 'Return Supplier',
        billNo: 'RB-77',
        taxRatePct: 3,
        interState: false,
        lines: [LINE],
        ...overrides,
      });
      expect(saved.statusCode, saved.body).toBe(201);
      return String(saved.json().vchNo).padStart(5, '0');
    };
    const read = async (vchNo: string) => {
      const response = await request(FULL, 'GET', `/purchase-returns/${vchNo}?${Q}`);
      expect(response.statusCode, response.body).toBe(200);
      return response.json() as Record<string, any>;
    };
    const detail = (vchNo: string) =>
      query<Array<Record<string, any>>>(
        `SELECT "IT_CODE" it,"TAG_NO"::text tag,"ITM_AMT"::float amt,"ITM_RATE"::float rate,"RATE_TYPE" rt,"LBR_TYPE" lt,
                "LBR_AMT"::float lbr,"ITM_FINE"::float fine,"NET_AMT"::float net,"ITM_MRP"::float mrp,"LBR_PRC"::float prc
           FROM "PR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY "SR_NO"`,
        tenantId,
        BOOK,
        vchNo,
      );
    const header = async (vchNo: string) =>
      (
        await query<Array<Record<string, any>>>(
          `SELECT * FROM "PR_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
          tenantId,
          BOOK,
          vchNo,
        )
      )[0]!;
    const setBookType = (type: string | null) =>
      exec(
        `UPDATE "BOOK_DATA" SET "BOOK_TYPE"=$3 WHERE tenant_id=$1 AND "CO_BOOK"=$2`,
        tenantId,
        BOOK,
        type,
      );

    beforeAll(async () => {
      assertIsolatedTestDatabase();
      owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
      runtime = new PrismaClient();
      await wipe();
      await seedCompany(runtime, tenantId, '01');
      // A new company has the installer's Debit Note 348 (WP-FX15); this file brings its own.
      for (const table of ['BOOK_DETL', 'BOOK_DATA'])
        await exec(`DELETE FROM "${table}" WHERE tenant_id=$1 AND "CO_BOOK"='348'`, tenantId);
      await exec(
        `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GST_TYPE","AC_GR")
       VALUES ($1,'01','01','SUPP01','Return Supplier','L','40')`,
        tenantId,
      );
      await exec(
        `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GST_TYPE","AC_GR")
       VALUES ($1,'01','01','SUPP02','Other State Supplier','I','40')`,
        tenantId,
      );
      await exec(
        `INSERT INTO "GROUP_MAST"(tenant_id,"CO_CODE","GR_CODE","GR_NAME","PURC_AC","HSN_CODE")
       VALUES ($1,'01','G01','Gold','PURCHASE','7113')`,
        tenantId,
      );
      await exec(
        `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE","OTH_DETL_POSTING")
       VALUES ($1,'01','GOLD','Gold Ornament','G','G01','Y')`,
        tenantId,
      );
      await exec(
        `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","BOOK_SNAME","MAIN_BOOK","BOOK_INOUT","CUR_USE","BOOK_TBL_NAME")
       VALUES ($1,'01','01','348','Purchase Return 348','P348','PURC RETURN','O','Y','PR_DATA')`,
        tenantId,
      );
      await exec(
        `INSERT INTO "BOOK_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","SR_NO","AC_CODE","MAIN_BOOK","BOOK_INOUT")
       VALUES ($1,'01','01','348',1,'PURCHASE','PURC RETURN','O'),
              ($1,'01','01','348',2,'CASH','PURC RETURN','O'),
              ($1,'01','01','348',3,'ROUNDOFF','PURC RETURN','O'),
              ($1,'01','01','348',5,'DISCOUNT','PURC RETURN','O')`,
        tenantId,
      );
      // Rate types P (per piece), 1 (per 10 g) and K (per kg), TR_KR_ISU.cs:3945-3955.
      for (const [code, type] of [
        ['PIECE', 'P'],
        ['TENG', '1'],
        ['PERKG', 'K'],
      ])
        await exec(
          `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE","RATE_TYPE")
         VALUES ($1,'01',$2,$2,'G','G01',$3)`,
          tenantId,
          code,
          type,
        );
      for (const [srNo, group] of [
        [0, null],
        [1, 'SGST'],
        [2, 'CGST'],
        [3, 'IGST'],
      ])
        await exec(
          `INSERT INTO "TAX_MAST"(tenant_id,"CO_CODE","TAX_CODE","TAX_NAME","TAX_PRC","SR_NO","TAX_GROUP")
         VALUES ($1,'01','09','GST 0%',0,$2,$3)`,
          tenantId,
          srNo,
          group,
        );
      for (const [login, print] of [
        [FULL, 'Y'],
        [NOPRINT, 'N'],
      ] as const) {
        await exec(
          `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
         VALUES($1,'01',$2,$3,'USER','Y','Y',$4,'N')`,
          tenantId,
          login,
          await hashPassword(PASSWORD),
          print,
        );
        await exec(
          `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
         VALUES($1,'01','01',$2,'Purchase','Purchase Return','Y','Y','Y',$3)`,
          tenantId,
          login,
          print,
        );
        // The cases that need stock buy it through the Purchase form.
        await exec(
          `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
         VALUES($1,'01','01',$2,'Purchase','Purchase Invoice','Y','Y','Y',$3)`,
          tenantId,
          login,
          print,
        );
      }
      app = await buildApp({ prisma: runtime, secret: SECRET, secureCookies: false });
      for (const login of [FULL, NOPRINT]) {
        const response = await app.inject({
          method: 'POST',
          url: '/auth/login',
          headers: { 'x-tenant-id': tenantId },
          payload: {
            coCode: '01',
            lcCode: '01',
            coYear: YEAR,
            loginName: login,
            password: PASSWORD,
          },
        });
        expect(response.statusCode, response.body).toBe(200);
        const value = response.headers['set-cookie'];
        cookies[login] = (Array.isArray(value) ? value : [value ?? ''])
          .map((part) => part.split(';', 1)[0])
          .join('; ');
      }
    }, 60_000);

    afterAll(async () => {
      if (app) await app.close();
      if (owner) await wipe();
      if (runtime) await runtime.$disconnect();
      if (owner) await owner.$disconnect();
    });

    const remove = async (vchNo: string, user = FULL) => {
      const { version } = await read(vchNo);
      return request(
        user,
        'DELETE',
        `/purchase-returns/${vchNo}?${Q}&expectedVersion=${encodeURIComponent(version)}`,
      );
    };
    const refusal = async (overrides: Record<string, unknown>) => {
      const answer = await request(FULL, 'POST', '/purchase-returns', {
        ...{ coBook: BOOK, vchDate: DAY, acCode: 'SUPP01', taxRatePct: 3, interState: false },
        ...{ lines: [LINE], ...overrides },
      });
      expect(answer.statusCode, answer.body).toBe(400);
      return answer.json().message as string;
    };
    const right = (column: string, value: string) =>
      exec(
        `UPDATE "USER_SET" SET "${column}"=$3 WHERE tenant_id=$1 AND "USER_NAME"=$2 AND "SUB_MENU"='Purchase Return'`,
        tenantId,
        NOPRINT,
        value,
      );
    const login = (column: string, value: string) =>
      exec(
        `UPDATE "LOGIN_MAST" SET "${column}"=$3 WHERE tenant_id=$1 AND "LOGIN_NAME"=$2`,
        tenantId,
        NOPRINT,
        value,
      );

    it('PRT-077, 090, 091: fine without a purity, and labour types K and P', async () => {
      const vchNo = await create({
        taxRatePct: 0,
        lines: [
          { itCode: 'GOLD', pcs: 1, grossWt: 5.2, netWt: 5, ghtWt: 0.25, touch: 0, rate: 0 },
          { ...LINE, ghtWt: 0.25, labourType: 'K', labourRate: 4000 },
          { ...LINE, pcs: 3, labourType: 'P', labourRate: 125 },
        ],
      });
      const lines = await detail(vchNo);
      expect(lines[0]!.fine).toBe(5.25); // :3917-3919: Net + Ghat
      expect(lines[1]!.lbr).toBe(21); // :3972-3974: (5 + 0.25) x 4,000 / 1,000
      expect(lines[2]!.lbr).toBe(375); // :3966-3968: 3 x 125
    });

    it('PRT-137, 216: a return on or before the lock date is neither saved nor deleted (:4922, :5305)', async () => {
      const vchNo = await create();
      const [old] = await query<Array<{ lock: string | null }>>(
        `SELECT "LOCK_DATE"::text lock FROM "CO_SET" WHERE tenant_id=$1`,
        tenantId,
      );
      const lock = (day: string | null) =>
        exec(`UPDATE "CO_SET" SET "LOCK_DATE"=$2::date WHERE tenant_id=$1`, tenantId, day);
      const text = /^You Cant Save and Delete This Voucher Becouse Lock Date is = /;
      await lock(DAY);
      try {
        expect(await refusal({})).toMatch(text);
        const kept = await remove(vchNo);
        expect(kept.statusCode, kept.body).toBe(400);
        expect(kept.json().message).toMatch(text);
      } finally {
        await lock(old?.lock ?? null);
      }
      expect((await remove(vchNo)).statusCode).toBe(200);
    });

    it('PRT-138: a blank party is refused with the desktop text (:4934)', async () => {
      expect(await refusal({ acCode: '' })).toBe('Please Insert Party and try');
    });

    it('PRT-139, 223: two returns saved at the same moment take two numbers (:4949-4960)', async () => {
      const [first, second] = (await Promise.all([create(), create()]))
        .map(Number)
        .sort((a, b) => a - b);
      expect(second).toBe(first! + 1);
    });

    it("PRT-159: AC_GST_TYPE is the party's own (:5032)", async () => {
      expect((await header(await create())).AC_GST_TYPE).toBe('L');
      expect((await header(await create({ acCode: 'SUPP02', interState: true }))).AC_GST_TYPE).toBe(
        'I',
      );
    });

    it('PRT-164: the status flags are N, also after an edit that USER_UPDATE had opened (:5057-5068)', async () => {
      const vchNo = await create();
      const flags = async () => {
        const h = await header(vchNo);
        return [h.DATA_TRFR, h.USER_UPDATE, h.USER_DELETE];
      };
      expect(await flags()).toEqual(['N', 'N', 'N']);
      await exec(
        `UPDATE "PR_DATA" SET "DATA_TRFR"='Y',"USER_UPDATE"='Y' WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
        tenantId,
        BOOK,
        vchNo,
      );
      const { version } = await read(vchNo);
      const edited = await request(FULL, 'PUT', `/purchase-returns/${vchNo}`, {
        ...{ coBook: BOOK, vchDate: DAY, acCode: 'SUPP01', taxRatePct: 3, interState: false },
        ...{ lines: [LINE], vchDesc: 'changed', expectedVersion: version },
      });
      expect(edited.statusCode, edited.body).toBe(200);
      expect(await flags()).toEqual(['N', 'N', 'N']);
    });

    it('PRT-179: a return posts no TCS leg, whatever the party (Ac_Ledr.cs:534)', async () => {
      const vchNo = await create();
      expect(Number((await header(vchNo)).TCS_AMT ?? 0)).toBe(0);
    });

    it('PRT-200, 201: a loose detail row for an item that posts other detail, with the counter of its line (Ac_Stock.cs:749)', async () => {
      const vchNo = await create({
        lines: [LINE, { ...LINE, itCode: 'PIECE', pcs: 2, rate: 100 }],
      });
      const [line] = await query<any[]>(
        `SELECT coalesce("TBL_CODE",'') tbl FROM "PR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 AND "SR_NO"=1`,
        tenantId,
        BOOK,
        vchNo,
      );
      const rows = await query<any[]>(
        `SELECT "SR_NO"::int sr,"ENTRY_TYPE" type,"IT_CODE" it,"DM_CODE" dm,"DM_PCS"::float pcs,"DM_WT"::float wt,"DM_SIGN" sign,
              "DM_RATE"::float rate,"DM_AMT"::float amt,"TAG_NO"::text tag,"INOUT_TYPE" io,coalesce("TBL_CODE",'') tbl
         FROM "DM_DATA" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
        tenantId,
        BOOK,
        vchNo,
      );
      // Only GOLD has OTH_DETL_POSTING Y; the weight is the gross one, the amount fine 4 x 1,500.
      expect(rows).toEqual([
        {
          ...{
            sr: 1,
            type: 'L',
            it: 'GOLD',
            dm: 'GOLD',
            pcs: 1,
            wt: 5.2,
            sign: '-',
            rate: 1500,
            amt: 6000,
          },
          ...{ tag: 'N', io: 'O', tbl: line!.tbl },
        },
      ]);
    });

    it('PRT-236, 242: delete and print need their rights, with the desktop texts (:5309-5311, :5376-5379)', async () => {
      const vchNo = await create();
      await right('FRM_DELETE', 'N');
      await login('USER_DELETE', 'N');
      const kept = await remove(vchNo, NOPRINT);
      expect(kept.statusCode, kept.body).toBe(403);
      expect(kept.json().message).toBe('You Have No Rights.....');
      const print = await request(NOPRINT, 'GET', `/purchase-returns/${vchNo}/print?${Q}`);
      expect(print.statusCode).toBe(403);
      expect(print.body).toContain('You Have No Print Rights.....');
      await right('FRM_DELETE', 'Y');
      expect((await remove(vchNo, NOPRINT)).statusCode).toBe(200);
    });

    it('PRT-033 to 035: the tag help lists the tags in stock, each serial on its own row, none that is with an employee (:3318-3397)', async () => {
      const put = async (tag: string, serial: number, employee: string, sold = false) => {
        await exec(
          `INSERT INTO "BAR_DETL"(tenant_id,"CO_CODE","LC_CODE","TAG_NO","VCH_SRNO","IT_CODE","ITM_PCS","ITM_GWT","ITM_NWT","ITM_MRP","DESIGN_NO","EMP_ISU")
         VALUES ($1,'01','01',$2,$3,'GOLD',1,5.5,5.25,1200,'D1',$4)`,
          tenantId,
          tag,
          serial,
          employee,
        );
        for (const sign of sold ? ['+', '-'] : ['+'])
          await exec(
            `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","IT_CODE","TAG_NO","VCH_SRNO","ITM_SIGN")
           VALUES ($1,'01','01',$2,'TOP',$3,1,$4::date,'GOLD',$5,$6,$7)`,
            tenantId,
            YEAR,
            `H${sign === '+' ? 1 : 2}${serial}`,
            DAY,
            tag,
            serial,
            sign,
          );
      };
      await put('HLP1', 71, 'N');
      await put('HLP2', 72, 'N');
      await put('HLP2', 73, 'N');
      await put('HLP3', 74, 'Y'); // with an employee
      await put('HLP4', 75, 'N', true); // sold
      const help = await request(FULL, 'GET', '/lookup/available-tags?form=by-item&help=Y&q=');
      expect(help.statusCode, help.body).toBe(200);
      const rows = (help.json() as Array<Record<string, any>>).filter((r) => /^HLP/.test(r.code));
      expect(rows.map((r) => [r.code, Number(r.VCH_SRNO)])).toEqual([
        ['HLP1', 71],
        ['HLP2', 72],
        ['HLP2', 73],
      ]);
      expect(rows[0]).toMatchObject({
        ...{ IT_NAME: 'Gold Ornament', IT_CODE: 'GOLD', DESIGN_NO: 'D1' },
        ...{ ITM_GWT: 5.5, ITM_NWT: 5.25, ITM_MRP: 1200 },
      });
    });

    it('PRT-255: DUP_PRINT Y starts the print menu on Duplicate (:5381-5383)', async () => {
      const asked = async () =>
        (await request(FULL, 'GET', `/purchase-returns/entry-helps?${Q}`)).json().duplicatePrint;
      const set = (value: string | null) =>
        exec(`UPDATE "CO_SET" SET "DUP_PRINT"=$2 WHERE tenant_id=$1`, tenantId, value);
      await set('Y');
      expect(await asked()).toBe(true);
      await set('N');
      expect(await asked()).toBe(false);
    });
  },
);
