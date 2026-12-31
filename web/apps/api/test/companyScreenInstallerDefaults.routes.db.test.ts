import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * B376 (owner decision, 31 Dec): a company made on the Company screen with no old company chosen takes the installer's
 * default masters, so its gold groups (916, FGL, GO, ORD ...) link 00003 SALES GOLD A/C / 00008 PURCHASE GOLD A/C and
 * slot 1 of its gold sales and purchase books carries them (installer GROUP_MAST.json, BOOK_DETL.json; D7 number 5 on
 * the running desktop). It used to copy company 01's masters, and an older 01 (O7 left its links on SALES / PURCHASE)
 * passed SALES / PURCHASE on: a gold sale posted Cr SALES where the desktop posts Cr 00003. A chosen old company is
 * still copied as it stands (MS_YEAR.cs:1508-1553). Walked through the routes the Company, Sales and Purchase screens call.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'b376-installer-defaults';
const PASSWORD = 'B376-Installer-Defaults!2026';
const SECRET = 'b376-company-installer-defaults-route-test-signing-secret';
const LOGIN = 'owner';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const YEAR = `${startYear}-${startYear + 1}`;
const DAY = `${startYear}-06-15`;
const GOLD_GROUPS = ['916', 'FGL', 'GO', 'ORD'];
const GOLD_SALES_BOOKS = ['SL', '032', 'SRT', '346'];
const GOLD_PURCHASE_BOOKS = ['PR', '041', '035'];
/** Company 01's masters that the old copy carried into the new company. */
const COMPANY_01_TABLES = [
  'AC_MAST',
  'GROUP_MAST',
  'BOOK_DATA',
  'BOOK_DETL',
  'ITEM_MAST',
  'CO_SET',
  'LOCT_MAST',
];
/**
 * Tables a company is provisioned with, compared row by row between the company the screen makes and one seedCompany
 * makes. Columns that name the company, the row or the moment are left out.
 */
const PROVISIONED_TABLES = [
  'AC_GROUP',
  'AC_MAST',
  'BAL_GR',
  'BOOK_DATA',
  'BOOK_DETL',
  'COL_MAST',
  'CONV_MAST',
  'CO_SET',
  'CO_SET_NEW',
  'EMP_MAST',
  'GROUP_MAST',
  'ITEM_MAST',
  'LOCT_MAST',
  'PRINT_MAST',
  'PRODUCT_MAST',
  'RATE_MAST',
  'SRNO_MAST',
  'TABLE_MAST',
  'TAX_MAST',
];
const VOLATILE = ['tenant_id', 'CO_CODE', 'row_id', 'created_at', 'updated_at', 'version'];

interface Context {
  contextEpoch: string;
}

(enabled ? describe : describe.skip)(
  'A new company with no old company takes the installer masters (B376)',
  () => {
    let owner: PrismaClient;
    let runtime: PrismaClient;
    let app: FastifyInstance;
    let cookie = '';
    let context: Context;
    const exec = (sql: string, ...params: unknown[]) => owner.$executeRawUnsafe(sql, ...params);
    const rows = async (sql: string, ...params: unknown[]) =>
      (await owner.$queryRawUnsafe(sql, ...params)) as Record<string, any>[];
    const wipe = () =>
      owner.$executeRawUnsafe(`
      DO $b376_cleanup$
      DECLARE candidate record;
      BEGIN
        PERFORM set_config('app.allow_repair_purge', 'on', true);
        FOR candidate IN
          SELECT DISTINCT table_name FROM information_schema.columns
           WHERE table_schema='public' AND column_name='tenant_id'
        LOOP
          EXECUTE format('DELETE FROM public.%I WHERE tenant_id=$1', candidate.table_name)
            USING '${tenantId}'::text;
        END LOOP;
      END
      $b376_cleanup$;
    `);
    const cookieOf = (response: { headers: Record<string, unknown> }) => {
      const value = response.headers['set-cookie'] as string | string[] | undefined;
      const fresh = (Array.isArray(value) ? value : [value ?? ''])
        .map((part) => part.split(';', 1)[0]!)
        .filter(Boolean);
      const jar = new Map(
        cookie
          .split('; ')
          .filter(Boolean)
          .map((c) => [c.split('=')[0], c]),
      );
      for (const c of fresh) jar.set(c.split('=')[0], c);
      return [...jar.values()].join('; ');
    };
    const inject = (method: 'POST' | 'GET', url: string, payload?: unknown) =>
      app.inject({ method, url, headers: { cookie }, payload: payload as any });
    const open = async (coCode: string) => {
      const response = await inject('POST', '/context/select', {
        coCode,
        expectedContextEpoch: context.contextEpoch,
        selectionId: randomUUID(),
      });
      expect(response.statusCode, response.body).toBe(200);
      cookie = cookieOf(response);
      context = response.json().context;
      return response.json() as { coCode: string; lcCode: string; coYear: string };
    };
    const create = async (code: string, sourceCoCode: string) => {
      const saved = await inject('POST', '/company-identity', {
        CO_CODE: code,
        CO_NAME: `SHOP ${code}`,
        CO_STATE_CODE: '24',
        CO_STATE: 'GUJARAT',
        sourceCoCode,
        importAllParties: true,
        firstYear: { coYear: YEAR },
      });
      expect(saved.statusCode, saved.body).toBe(200);
    };
    const groupLinks = async (co: string) =>
      Object.fromEntries(
        (
          await rows(
            `SELECT btrim("GR_CODE") gr,btrim("SALE_AC") sale,btrim("PURC_AC") purc FROM "GROUP_MAST"
            WHERE tenant_id=$1 AND "CO_CODE"=$2 AND btrim("GR_CODE") = ANY($3::text[])`,
            tenantId,
            co,
            GOLD_GROUPS,
          )
        ).map((r) => [r.gr, `${r.sale}/${r.purc}`]),
      );
    const slotOne = async (co: string, books: string[]) =>
      Object.fromEntries(
        (
          await rows(
            `SELECT btrim("CO_BOOK") book,btrim("AC_CODE") ac FROM "BOOK_DETL"
            WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "SR_NO"=1 AND btrim("CO_BOOK") = ANY($3::text[])`,
            tenantId,
            co,
            books,
          )
        ).map((r) => [r.book, r.ac]),
      );
    const same = (books: string[], ac: string) => Object.fromEntries(books.map((b) => [b, ac]));
    /** Every row of a company's table, without the columns that name the company, the row or the moment. */
    const tableRows = async (table: string, co: string) =>
      (
        await rows(
          `SELECT to_jsonb(t) j FROM "${table}" t WHERE tenant_id=$1 AND "CO_CODE"=$2`,
          tenantId,
          co,
        )
      )
        .map((r) => {
          const j = { ...r.j };
          for (const key of VOLATILE) delete j[key];
          return JSON.stringify(j, Object.keys(j).sort());
        })
        .sort();
    const company01 = async () =>
      Object.fromEntries(
        await Promise.all(
          COMPANY_01_TABLES.map(async (t) => [t, await tableRows(t, '01')] as const),
        ),
      );
    const ledger = async (co: string, book: string) =>
      (
        await rows(
          `SELECT btrim("AC_CODE") ac,btrim("LD_CODE") contra,("DR_AMT"-"CR_AMT")::float8 amt FROM "AC_DATA"
          WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "CO_BOOK"=$3 AND ("DR_AMT"<>0 OR "CR_AMT"<>0)`,
          tenantId,
          co,
          book,
        )
      )
        .map((r) => `${r.ac} ${r.contra} ${r.amt}`)
        .sort();
    let company01Before: Record<string, string[]>;

    beforeAll(async () => {
      assertIsolatedTestDatabase();
      owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
      runtime = new PrismaClient();
      await wipe();
      // A shop made on the web before O7: company 01 has no 00003 / 00008, its gold groups and books name SALES /
      // PURCHASE, and the operator has renamed a group and changed a setting (none of which the installer has).
      await seedCompany(runtime, tenantId, '01');
      await exec(
        `DELETE FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "AC_CODE" IN ('00003','00008')`,
        tenantId,
      );
      await exec(
        `UPDATE "GROUP_MAST" SET "SALE_AC"=CASE WHEN "SALE_AC"='00003' THEN 'SALES' ELSE "SALE_AC" END,
              "PURC_AC"=CASE WHEN "PURC_AC"='00008' THEN 'PURCHASE' ELSE "PURC_AC" END
        WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        tenantId,
      );
      await exec(
        `UPDATE "BOOK_DETL" SET "AC_CODE"=CASE "AC_CODE" WHEN '00003' THEN 'SALES' ELSE 'PURCHASE' END
        WHERE tenant_id=$1 AND "CO_CODE"='01' AND "AC_CODE" IN ('00003','00008')`,
        tenantId,
      );
      await exec(
        `UPDATE "GROUP_MAST" SET "GR_NAME"='SHOP 01 GOLD' WHERE tenant_id=$1 AND "CO_CODE"='01' AND "GR_CODE"='GO'`,
        tenantId,
      );
      await exec(
        `UPDATE "CO_SET" SET "DUP_PRINT"='Y' WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        tenantId,
      );
      await exec(
        `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
       VALUES($1,'01',$2,$3,'ADMIN','Y','Y','Y','N')`,
        tenantId,
        LOGIN,
        await hashPassword(PASSWORD),
      );
      company01Before = await company01();
      app = await buildApp({
        prisma: runtime,
        secret: SECRET,
        secureCookies: false,
        edition: { code: 'L', beta: false },
      });
      const response = await app.inject({
        method: 'POST',
        url: '/auth/login',
        headers: { 'x-tenant-id': tenantId },
        payload: { coCode: '01', lcCode: '01', coYear: YEAR, loginName: LOGIN, password: PASSWORD },
      });
      expect(response.statusCode, response.body).toBe(200);
      cookie = cookieOf(response);
      context = response.json().context;
    });
    afterAll(async () => {
      if (app) await app.close();
      if (owner) await wipe();
      if (runtime) await runtime.$disconnect();
      if (owner) await owner.$disconnect();
    });

    it('links the gold groups and slot 1 of the gold books to 00003 / 00008, as the installer does', async () => {
      await create('02', '');
      expect(await groupLinks('02')).toEqual(
        Object.fromEntries(GOLD_GROUPS.map((g) => [g, '00003/00008'])),
      );
      expect(await slotOne('02', GOLD_SALES_BOOKS)).toEqual(same(GOLD_SALES_BOOKS, '00003'));
      expect(await slotOne('02', GOLD_PURCHASE_BOOKS)).toEqual(same(GOLD_PURCHASE_BOOKS, '00008'));
      expect(
        await rows(
          `SELECT btrim("AC_CODE") ac,"AC_NAME" name FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"='02'
          AND "AC_CODE" IN ('00003','00008') ORDER BY 1`,
          tenantId,
        ),
      ).toEqual([
        { ac: '00003', name: 'SALES GOLD A/C' },
        { ac: '00008', name: 'PURCHASE GOLD A/C' },
      ]);
      // Nothing of company 01's own comes along: the installer's group name and setting.
      expect(
        (
          await rows(
            `SELECT "GR_NAME" FROM "GROUP_MAST" WHERE tenant_id=$1 AND "CO_CODE"='02' AND "GR_CODE"='GO'`,
            tenantId,
          )
        )[0]?.GR_NAME,
      ).not.toBe('SHOP 01 GOLD');
      expect(
        (
          await rows(
            `SELECT "DUP_PRINT" FROM "CO_SET" WHERE tenant_id=$1 AND "CO_CODE"='02'`,
            tenantId,
          )
        )[0]?.DUP_PRINT,
      ).not.toBe('Y');
    });

    it('holds the same masters, table by table, as a company provisioning makes', async () => {
      await seedCompany(runtime, tenantId, '09');
      for (const table of PROVISIONED_TABLES)
        expect(await tableRows(table, '02'), table).toEqual(await tableRows(table, '09'));
    });

    it('posts a gold sale Cr 00003 and a gold purchase Dr 00008, with the GST and party legs of the desktop', async () => {
      const scope = await open('02');
      await exec(
        `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GST_TYPE","AC_GR")
       VALUES ($1,'02',$2,'CUST01','B376 CUSTOMER','L','20'),($1,'02',$2,'SUPP01','B376 SUPPLIER','L','05')`,
        tenantId,
        scope.lcCode,
      );
      const tax = { taxRatePct: 3, taxCode: '10', interState: false };
      // D7: Sales 026/00041 Cr 00003 550 + Cr 00085 16.50, Dr party 566 (the bill rounded, as the desktop's).
      const sale = await inject('POST', '/sales', {
        coBook: 'SL',
        acCode: 'CUST01',
        vchDate: DAY,
        ...tax,
        lines: [{ itCode: 'ORG', pcs: 1, grossWt: 10, netWt: 10, rate: 55 }],
      });
      expect(sale.statusCode, sale.body).toBe(201);
      expect(await ledger('02', 'SL')).toEqual(
        ['00003 CUST01 -550', 'CUST01 00003 566', 'GST CUST01 -16.5'].sort(),
      );
      // D7: Purchase 041 Dr 00008 6,000 + Dr GST input 180, Cr party 6,180.
      const purchase = await inject('POST', '/purchases', {
        coBook: 'PR',
        acCode: 'SUPP01',
        vchDate: DAY,
        billNo: 'B376-1',
        ...tax,
        lines: [
          { itCode: 'ORG', pcs: 1, grossWt: 10, netWt: 10, touch: 100, rate: 600, withStock: 'Y' },
        ],
      });
      expect(purchase.statusCode, purchase.body).toBe(201);
      expect(await ledger('02', 'PR')).toEqual(
        ['00008 SUPP01 6000', 'GSTINPUT SUPP01 180', 'SUPP01 00008 -6180'].sort(),
      );
    });

    it('a chosen old company is copied with its links as they stand', async () => {
      await open('01');
      await create('03', '01');
      expect(await groupLinks('03')).toEqual(
        Object.fromEntries(GOLD_GROUPS.map((g) => [g, 'SALES/PURCHASE'])),
      );
      expect(await slotOne('03', GOLD_SALES_BOOKS)).toEqual(same(GOLD_SALES_BOOKS, 'SALES'));
      expect(await slotOne('03', GOLD_PURCHASE_BOOKS)).toEqual(
        same(GOLD_PURCHASE_BOOKS, 'PURCHASE'),
      );
    });

    it("leaves company 01's rows as they were", async () => {
      expect(await company01()).toEqual(company01Before);
    });
  },
);
