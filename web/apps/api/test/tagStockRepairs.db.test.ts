import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * Tag Stock (RP_TAG), WP-FX16, over HTTP on the isolated database with forced RLS: the other boxes of the difference
 * panel (RTG-046, RP_TAG.cs:9875-10110), Adjust (RTG-047, :9746-9857), F1 in TagNo (RTG-009, :10669-10692) and the
 * order of a clicked column in the Excel and CSV files (RTG-028). Expected rows are written by hand from the seed.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'tag-stock-repairs';
const PASSWORD = 'Tag-Stock-Repairs!2026';
const YEAR = '2026-2027';
const SEEDED_ON = new Date('2026-12-01T05:00:00.000Z');

(enabled ? describe : describe.skip)(
  'Tag Stock checks and repairs (RP_TAG difference panel)',
  () => {
    let owner: PrismaClient;
    let runtime: PrismaClient;
    let app: FastifyInstance;
    const cookies = new Map<string, string>();
    const exec = (sql: string, ...params: unknown[]) => owner.$executeRawUnsafe(sql, ...params);
    const rows = (sql: string, ...params: unknown[]) =>
      owner.$queryRawUnsafe<Array<Record<string, unknown>>>(sql, tenantId, ...params);
    const wipe = async () => {
      const tables: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
        `SELECT DISTINCT table_name FROM information_schema.columns
        WHERE table_schema='public' AND column_name='tenant_id'`,
      );
      for (const { table_name } of tables)
        await exec(`DELETE FROM "${table_name}" WHERE tenant_id=$1`, tenantId);
    };
    const call = (user: string, method: 'GET' | 'POST', url: string, payload?: object) =>
      app.inject({
        method,
        url,
        headers: { cookie: cookies.get(user) ?? '', origin: 'http://localhost:3000' },
        ...(payload ? { payload } : {}),
      });
    const check = async (query: string) => {
      const response = await call('editor', 'GET', `/reports/tag-stock/checks?check=${query}`);
      expect(response.statusCode, response.body).toBe(200);
      return response.json() as {
        columns: Array<{ header: string }>;
        rows: Array<Record<string, unknown>>;
        totals: Record<string, number>;
      };
    };
    const adjust = async (payload: object) => {
      const response = await call('editor', 'POST', '/reports/tag-stock/adjust', payload);
      expect(response.statusCode, response.body).toBe(200);
      return response.json() as {
        changed: Array<Record<string, string>>;
        left: Array<Record<string, string>>;
      };
    };

    interface Move {
      tag: string;
      id: number;
      sign: '+' | '-';
      book?: string;
      vch: string;
      date?: string;
      item?: string;
      pcs?: number;
      gwt?: number;
      nwt?: number;
      year?: string;
    }
    const move = (m: Move) =>
      exec(
        `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","VCH_TYPE",
         "BOOK_NAME","IT_CODE","TAG_NO","ITM_SIGN","ITM_PCS","ITM_GWT","ITM_NWT","VCH_SRNO","DATA_TYPE")
       VALUES ($1,'01','01',$2,$3::text,$4,1,$5::date,'X',$3::text,$6,$7,$8,$9,$10,$11,$12,'A')`,
        tenantId,
        m.year ?? YEAR,
        m.book ?? (m.sign === '+' ? 'TOP' : 'ZSL'),
        m.vch,
        m.date ?? (m.sign === '+' ? '2026-04-05' : '2026-05-10'),
        m.item ?? 'GR',
        m.tag,
        m.sign,
        m.pcs ?? 1,
        m.gwt ?? 10,
        m.nwt ?? 9,
        m.id,
      );
    /** A tag as Tag Opening leaves it: its BAR_DETL entry and its '+' movement. */
    const entry = async (tag: string, id: number, more: Partial<Move> = {}) => {
      await exec(
        `INSERT INTO "BAR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","STK_DATE","VCH_TYPE",
         "IT_CODE","TAG_NO","ITM_PCS","ITM_GWT","ITM_NWT","VCH_SRNO","DATA_TYPE")
       VALUES ($1,'01','01',$2,'TOP',$3,'2026-04-05','2026-04-05','TO','GR',$4,1,10,9,$5,'A')`,
        tenantId,
        YEAR,
        `E${id}`,
        tag,
        id,
      );
      await move({ tag, id, sign: '+', vch: `E${id}`, ...more });
    };
    /** A sale line and its '-' movement. */
    const sale = async (m: Omit<Move, 'sign'>) => {
      await exec(
        `INSERT INTO "SL_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","IT_CODE","TAG_NO","VCH_SRNO")
       VALUES ($1,'01','01',$2,'ZSL',$3,1,'2026-05-10','GR',$4,$5)`,
        tenantId,
        m.year ?? YEAR,
        m.vch,
        m.tag,
        m.id,
      );
      await move({ ...m, sign: '-' });
    };
    const saleTag = async (vch: string, year = YEAR) =>
      (
        await rows(
          `SELECT d."TAG_NO" AS tag, d."VCH_SRNO"::float8 AS id, m."TAG_NO" AS "stockTag", m."VCH_SRNO"::float8 AS "stockId"
           FROM "SL_DETL" d JOIN "MAIN_STOCK" m ON m.tenant_id=d.tenant_id AND m."CO_BOOK"=d."CO_BOOK"
            AND m."VCH_NO"=d."VCH_NO" AND m."CO_YEAR"=d."CO_YEAR"
          WHERE d.tenant_id=$1 AND d."VCH_NO"=$2 AND d."CO_YEAR"=$3`,
          vch,
          year,
        )
      ).map((r) => [r.tag, r.id, r.stockTag, r.stockId]);

    beforeAll(async () => {
      assertIsolatedTestDatabase();
      owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
      runtime = new PrismaClient();
      await wipe();
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(SEEDED_ON);
      try {
        await seedCompany(runtime, tenantId, '01');
      } finally {
        vi.useRealTimers();
      }
      const hash = await hashPassword(PASSWORD);
      app = await buildApp({
        prisma: runtime,
        secret: 'tag-stock-repairs-signing-secret-thirty-two',
      });
      for (const [user, edit] of [
        ['editor', 'Y'],
        ['viewer', 'N'],
      ] as const) {
        await exec(
          `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
         VALUES ($1,'01',$2,$3,'USER',$4,'N','Y','N')`,
          tenantId,
          user,
          hash,
          edit,
        );
        await exec(
          `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
         VALUES ($1,'01','01',$2,'Desktop','Tag Stock','Y',$3,'N','Y')`,
          tenantId,
          user,
          edit,
        );
        const response = await app.inject({
          method: 'POST',
          url: '/auth/login',
          headers: { 'x-tenant-id': tenantId },
          payload: {
            coCode: '01',
            lcCode: '01',
            coYear: YEAR,
            loginName: user,
            password: PASSWORD,
          },
        });
        expect(response.statusCode, response.body).toBe(200);
        const set = response.headers['set-cookie'];
        cookies.set(
          user,
          (Array.isArray(set) ? set : [set ?? '']).map((part) => part.split(';', 1)[0]).join('; '),
        );
      }
      for (const [book, main, table] of [
        ['ZSL', 'SALES', 'SL_DATA'],
        ['ZTC', 'TAG CANCEL', 'BAR_CAN_DATA'],
      ])
        await exec(
          `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","MAIN_BOOK","BOOK_TBL_NAME","CUR_USE")
         VALUES ($1,'01','01',$2,$3,$4,$5,'Y')`,
          tenantId,
          book,
          `BOOK ${book}`,
          main,
          table,
        );

      // T1: sold under a tag id nobody has; its one entry is in stock. The same number was sold in another year too.
      await entry('T1', 11);
      await sale({ tag: 'T1', id: 99, vch: 'S1' });
      // T2: two entries in stock, so the right one is not known.
      await entry('T2', 21);
      await entry('T2', 22);
      await sale({ tag: 'T2', id: 98, vch: 'S2' });
      // T3: right.
      await entry('T3', 31);
      await sale({ tag: 'T3', id: 31, vch: 'S3', pcs: 2, gwt: 9.5 });
      // T4: its entry is of another item.
      await entry('T4', 41, { item: 'GC' });
      await sale({ tag: 'T4', id: 97, vch: 'S4' });
      // T5: came in and went out as two items.
      await entry('T5', 51);
      await sale({ tag: 'T5', id: 51, vch: 'S5', item: 'SB' });
      // G1: never came in. G2: the same on a Tag Cancel line.
      await sale({ tag: 'G1', id: 61, vch: 'S6' });
      await exec(
        `INSERT INTO "BAR_CAN_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","IT_CODE","TAG_NO","VCH_SRNO")
       VALUES ($1,'01','01',$2,'ZTC','C1',1,'2026-05-10','GR','G2',62)`,
        tenantId,
        YEAR,
      );
      await move({ tag: 'G2', id: 62, sign: '-', book: 'ZTC', vch: 'C1' });
      // D1: entered twice under one id.
      await entry('D1', 71);
      await entry('D1', 71);
    }, 120_000);

    afterAll(async () => {
      await app?.close();
      if (owner) await wipe();
      await runtime?.$disconnect();
      await owner?.$disconnect();
    });

    const list = (r: { rows: Array<Record<string, unknown>> }, ...keys: string[]) =>
      r.rows.map((row) => keys.map((k) => row[k]));

    it('lists each check as the desktop SELECT does', async () => {
      const idDiff = await check('tag-id-diff');
      expect(idDiff.columns.map((c) => c.header)).toEqual([
        'SrNo',
        'Book',
        'BookName',
        'VchNo',
        'VchDate',
        'TagNo',
        'Tag',
        'MainBook',
        'Pcs',
        'ITM_GWT',
      ]);
      expect(list(idDiff, 'srNo', 'tagNo', 'book', 'mainBook')).toEqual([
        [1, 'T1', 'ZSL', 'SALES'],
        [2, 'T2', 'ZSL', 'SALES'],
        [3, 'T4', 'ZSL', 'SALES'],
        [4, 'G1', 'ZSL', 'SALES'],
        [5, 'G2', 'ZTC', 'TAG CANCEL'],
      ]);
      expect(idDiff.totals).toEqual({ pcs: 5 });
      expect(list(await check('tag-not-in-detail'), 'tagNo', 'book')).toEqual([
        ['G1', 'ZSL'],
        ['G2', 'ZTC'],
      ]);
      expect(list(await check('item-diff'), 'tagNo', 'inItCode', 'slItCode')).toEqual([
        ['T5', 'GR', 'SB'],
      ]);
      expect(list(await check('pcs-diff'), 'tagNo', 'pcs', 'tagPcs')).toEqual([['T3', 2, 1]]);
      expect(list(await check('duplicate'), 'tagNo', 'tagId', 'record')).toEqual([['D1', 71, 2]]);
    });

    it('compares the weights of the Out list only', async () => {
      const refused = await call('editor', 'GET', '/reports/tag-stock/checks?check=wt-diff');
      expect(refused.statusCode).toBe(400);
      expect(refused.json().message).toBe('Please Select Outword Tag List First And Try....');
      const out = 'tab=out&fromDate=2026-05-01&toDate=2026-05-31&sysDate=2026-12-01';
      const diff = await check(`wt-diff&${out}`);
      expect(list(diff, 'tagNo', 'stkGwt', 'slGwt', 'gDiff', 'nDiff')).toEqual([
        ['T3', 10, 9.5, 0.5, 0],
      ]);
      const other = out.replace('2026-05-01', '2026-06-01').replace('2026-05-31', '2026-06-30');
      expect((await check(`wt-diff&${other}`)).rows).toEqual([]);
    });

    it('needs the Edit right for a repair and changes nothing without it', async () => {
      const response = await call('viewer', 'POST', '/reports/tag-stock/adjust', {
        check: 'tag-id-diff',
      });
      expect(response.statusCode).toBe(403);
      expect(await saleTag('S1')).toEqual([['T1', 99, 'T1', 99]]);
      expect((await call('editor', 'POST', '/reports/tag-stock/adjust', {})).statusCode).toBe(400);
    });

    it('Adjust gives a wrong id the one entry in stock and leaves what it cannot decide', async () => {
      const result = await adjust({ check: 'tag-id-diff' });
      expect(result.changed).toEqual([{ tagNo: 'T1', book: 'ZSL', vchNo: 'S1' }]);
      expect(result.left.map((r) => [r.tagNo, r.reason])).toEqual([
        ['G1', 'no entry of this tag in stock'],
        ['G2', 'no entry of this tag in stock'],
        ['T2', 'more than one entry in stock'],
        ['T4', 'no entry of this tag in stock'],
      ]);
      expect(await saleTag('S1')).toEqual([['T1', 11, 'T1', 11]]);
      expect(await saleTag('S2')).toEqual([['T2', 98, 'T2', 98]]);
      expect(await saleTag('S3')).toEqual([['T3', 31, 'T3', 31]]);
      expect((await adjust({ check: 'tag-id-diff' })).changed).toEqual([]);
    });

    it('F1 in TagNo repairs that tag only, in its own year', async () => {
      await entry('T6', 81);
      await sale({ tag: 'T6', id: 96, vch: 'S7' });
      await entry('T7', 82);
      await sale({ tag: 'T7', id: 95, vch: 'S8' });
      // The same voucher number and tag in the year before: the desktop's Adjust reads no year.
      await exec(
        `INSERT INTO "SL_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","IT_CODE","TAG_NO","VCH_SRNO")
       VALUES ($1,'01','01','2025-2026','ZSL','S7',1,'2025-05-10','GR','T6',96)`,
        tenantId,
      );
      expect(await adjust({ tagNo: 't6' })).toEqual({
        changed: [{ tagNo: 'T6', book: 'ZSL', vchNo: 'S7' }],
        left: [],
      });
      expect(await saleTag('S7')).toEqual([['T6', 81, 'T6', 81]]);
      expect(await saleTag('S8')).toEqual([['T7', 95, 'T7', 95]]);
      expect(
        await rows(
          `SELECT "VCH_SRNO"::float8 AS id FROM "SL_DETL" WHERE tenant_id=$1 AND "CO_YEAR"='2025-2026'`,
        ),
      ).toEqual([{ id: 96 }]);
    });

    it('Adjust takes the number off a sale of a tag that never came in and keeps a Tag Cancel line', async () => {
      const result = await adjust({ check: 'tag-not-in-detail' });
      expect(result.changed).toEqual([{ tagNo: 'G1', book: 'ZSL', vchNo: 'S6' }]);
      expect(result.left.map((r) => r.tagNo)).toEqual(['G2']);
      expect(await saleTag('S6')).toEqual([['N', 61, 'N', 61]]);
      expect(await rows(`SELECT "TAG_NO" AS tag FROM "BAR_CAN_DETL" WHERE tenant_id=$1`)).toEqual([
        { tag: 'G2' },
      ]);
    });

    it('writes the CSV in the order of the clicked column', async () => {
      const url = (sort: string) =>
        `/reports/tag-stock.csv?tab=out&view=tag&fromDate=2026-05-01&toDate=2026-05-31&sysDate=2026-12-01${sort}`;
      const tags = async (sort: string) =>
        [...(await call('editor', 'GET', url(sort))).body.matchAll(/\bT[1-7]\b/g)].map((m) => m[0]);
      const up = await tags('&sort=tagNo&dir=asc');
      expect(up).toEqual([...up].sort());
      expect(up.length).toBeGreaterThan(3);
      expect(await tags('&sort=tagNo&dir=desc')).toEqual([...up].reverse());
      expect((await tags('&sort=grossWt&dir=asc'))[0]).toBe('T3');
      expect((await call('editor', 'GET', url('&sort=nothing'))).statusCode).toBe(400);
    });
  },
);
