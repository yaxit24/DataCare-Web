import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { COMPANY_CLONE_TABLES } from '../src/modules/masters/companyClone.js';
import {
  TEMPLATE_GOLD_BOOK_SLOTS,
  TEMPLATE_GOLD_GROUPS,
  TEMPLATE_GOLD_TRADE_TYPES,
} from '../src/modules/masters/companyGoldLinks.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * The repair B376: a company made on the Company screen with no old company chosen copies company 01's default rows as
 * the desktop does (MS_YEAR.cs:1557-1591: settings, column setup, print and tax masters, account groups, trade types, books,
 * the default groups, items and products), and provisioning adds what 01 lacks. Where the installer's template links the
 * gold pair 00003 SALES GOLD A/C / 00008 PURCHASE GOLD A/C (GROUP_MAST.json 916/FGL/GO/ORD, BAL_GR.json GO, BOOK_DETL.json
 * gold book slots) and the copy brought the web's old default SALES / PURCHASE (an older 01: O7 left its links there), the
 * template's account is written, so a gold sale posts Cr 00003 and a gold purchase Dr 00008 as on the desktop (D7). Any
 * other value is the shop's own and comes across, as on the desktop. A chosen old company is copied as it stands.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'b376-gold-links';
const PASSWORD = 'B376-Gold-Links!2026';
const SECRET = 'b376-company-gold-links-route-test-signing-secret';
const LOGIN = 'owner';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const YEAR = `${startYear}-${startYear + 1}`;
const DAY = `${startYear}-06-15`;
/** The shop's own account on one gold group: a choice the repair must not touch. */
const OWN_ACCOUNT = '00090';
/** MS_YEAR.cs:1557-1591, the rows of 01 the blank old-company branch copies (companyClone.ts defaultFilters). */
const NUMERIC_BELOW_101 = `CASE WHEN "AC_CODE" ~ '^[0-9]+$' THEN "AC_CODE"::numeric < 101 ELSE false END`;
const DEFAULT_ROWS: Record<string, string> = {
  AC_MAST: ` AND "LC_CODE"='01' AND ${NUMERIC_BELOW_101}`,
  BOOK_DATA: ` AND "LC_CODE"='01'`,
  BOOK_DETL: ` AND "LC_CODE"='01'`,
  EMP_MAST: ` AND "EMP_CODE"='001'`,
  GROUP_MAST: ` AND "GR_CODE" IN ('916','DM','EM','FGL','FSL','GO','OG','ORD','OS','OT','SL','SN')`,
  ITEM_MAST: ` AND "IT_CODE" IN ('999','DM','EM','FSL','HM','OG','ORG','ORS','OS','OT','RD','SN')`,
  LOCT_MAST: ` AND "LC_CODE"='01'`,
  PRODUCT_MAST: ` AND "PR_CODE" IN ('DM','EM','FN','HM','OD','OG','OR','OS','OT','RD','SN')`,
  TABLE_MAST: ` AND "TABLE_CODE"='001'`,
};
const ACCOUNT_COLUMNS = [
  'AC_CODE',
  'LC_CODE',
  'AC_NAME',
  'AC_SHORT',
  'AC_MAIN_GR',
  'AC_GR',
  'AC_GST_TYPE',
];
const COMPANY_01_TABLES = [
  'AC_MAST',
  'BAL_GR',
  'BOOK_DATA',
  'BOOK_DETL',
  'COL_MAST',
  'CO_SET',
  'CO_SET_NEW',
  'GROUP_MAST',
  'ITEM_MAST',
  'LOCT_MAST',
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
    /** The gold links of a company, at the places the installer's template gives the gold pair. */
    const goldLinks = async (co: string) => {
      const groups = await rows(
        `SELECT 'GROUP_MAST '||btrim("GR_CODE") k,btrim("SALE_AC")||'/'||btrim("PURC_AC") v FROM "GROUP_MAST"
          WHERE tenant_id=$1 AND "CO_CODE"=$2 AND btrim("GR_CODE") = ANY($3::text[])
         UNION ALL
         SELECT 'BAL_GR '||btrim("TRAD_TYPE"),btrim("SALE_AC")||'/'||btrim("PURC_AC") FROM "BAL_GR"
          WHERE tenant_id=$1 AND "CO_CODE"=$2 AND btrim("TRAD_TYPE") = ANY($4::text[])`,
        tenantId,
        co,
        TEMPLATE_GOLD_GROUPS,
        TEMPLATE_GOLD_TRADE_TYPES,
      );
      const slots = await rows(
        `SELECT 'BOOK_DETL '||btrim("CO_BOOK")||' '||"SR_NO" k,btrim("AC_CODE")||' '||coalesce("AC_NAME",'') v
           FROM "BOOK_DETL" WHERE tenant_id=$1 AND "CO_CODE"=$2`,
        tenantId,
        co,
      );
      const wanted = new Set(TEMPLATE_GOLD_BOOK_SLOTS.map(([b, n]) => `BOOK_DETL ${b} ${n}`));
      return Object.fromEntries(
        [...groups, ...slots.filter((r) => wanted.has(r.k))].map((r) => [r.k, r.v]),
      );
    };
    const templateLinks = (ownOrd: string) => ({
      ...Object.fromEntries(
        TEMPLATE_GOLD_GROUPS.map((g) => [
          `GROUP_MAST ${g}`,
          g === 'ORD' ? `${ownOrd}/00008` : '00003/00008',
        ]),
      ),
      ...Object.fromEntries(TEMPLATE_GOLD_TRADE_TYPES.map((t) => [`BAL_GR ${t}`, '00003/00008'])),
      ...Object.fromEntries(
        TEMPLATE_GOLD_BOOK_SLOTS.map(([b, n, ac]) => [
          `BOOK_DETL ${b} ${n}`,
          ac === '00003' ? '00003 SALES GOLD A/C' : '00008 PURCHASE GOLD A/C',
        ]),
      ),
    });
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
    /** A company's rows of one copied table, on the columns the copy writes (MS_YEAR.cs:1557-1591). */
    const copiedRows = async (table: string, co: string, filter: string) => {
      const spec = COMPANY_CLONE_TABLES.find((t) => t.table === table)!;
      const columns = table === 'AC_MAST' ? ACCOUNT_COLUMNS : spec.columns;
      return (
        await rows(
          `SELECT ${columns.map((c) => `"${c}"`).join(',')} FROM "${table}" WHERE tenant_id=$1 AND "CO_CODE"=$2${filter}`,
          tenantId,
          co,
        )
      ).map((r) =>
        JSON.stringify(
          Object.fromEntries(
            columns.map((c) => [c, typeof r[c] === 'string' ? r[c].trim() : (r[c] ?? null)]),
          ),
        ),
      );
    };
    /** The repair's rule applied to one of 01's rows: a gold link on the old default takes the template's account. */
    const mended = (table: string, json: string) => {
      const r = JSON.parse(json);
      const sale = (v: string) => (v === 'SALES' ? '00003' : v);
      const purc = (v: string) => (v === 'PURCHASE' ? '00008' : v);
      if (table === 'GROUP_MAST' && TEMPLATE_GOLD_GROUPS.includes(r.GR_CODE)) {
        r.SALE_AC = sale(r.SALE_AC);
        r.PURC_AC = purc(r.PURC_AC);
      }
      if (table === 'BAL_GR' && TEMPLATE_GOLD_TRADE_TYPES.includes(r.TRAD_TYPE)) {
        r.SALE_AC = sale(r.SALE_AC);
        r.PURC_AC = purc(r.PURC_AC);
      }
      const slot = TEMPLATE_GOLD_BOOK_SLOTS.find(([b, n]) => b === r.CO_BOOK && n === r.SR_NO);
      if (
        table === 'BOOK_DETL' &&
        slot &&
        r.AC_CODE === (slot[2] === '00003' ? 'SALES' : 'PURCHASE')
      ) {
        r.AC_CODE = slot[2];
        r.AC_NAME = slot[2] === '00003' ? 'SALES GOLD A/C' : 'PURCHASE GOLD A/C';
      }
      return JSON.stringify(r);
    };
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
    const one = async (sql: string) => (await rows(sql, tenantId))[0];
    let company01Before: Record<string, string[]>;
    let hiddenColumn: { BOOK_NAME: string; COL_NAME: string };

    beforeAll(async () => {
      assertIsolatedTestDatabase();
      owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
      runtime = new PrismaClient();
      await wipe();
      // A shop made on the web before O7: company 01 has no 00003 / 00008 and its gold groups, trade type and books name
      // SALES / PURCHASE. The shop has also made choices of its own: a renamed group, Duplicate print, a hidden column,
      // the employee rule and its own sales account on one gold group.
      await seedCompany(runtime, tenantId, '01');
      await exec(
        `DELETE FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "AC_CODE" IN ('00003','00008')`,
        tenantId,
      );
      for (const table of ['GROUP_MAST', 'BAL_GR'])
        await exec(
          `UPDATE "${table}" SET "SALE_AC"=CASE WHEN "SALE_AC"='00003' THEN 'SALES' ELSE "SALE_AC" END,
                "PURC_AC"=CASE WHEN "PURC_AC"='00008' THEN 'PURCHASE' ELSE "PURC_AC" END
          WHERE tenant_id=$1 AND "CO_CODE"='01'`,
          tenantId,
        );
      await exec(
        `UPDATE "BOOK_DETL" SET "AC_CODE"=CASE "AC_CODE" WHEN '00003' THEN 'SALES' ELSE 'PURCHASE' END,
                "AC_NAME"=CASE "AC_CODE" WHEN '00003' THEN 'SALES A/C' ELSE 'PURCHASE A/C' END
        WHERE tenant_id=$1 AND "CO_CODE"='01' AND "AC_CODE" IN ('00003','00008')`,
        tenantId,
      );
      await exec(
        `UPDATE "GROUP_MAST" SET "GR_NAME"='SHOP 01 GOLD' WHERE tenant_id=$1 AND "CO_CODE"='01' AND "GR_CODE"='GO'`,
        tenantId,
      );
      await exec(
        `UPDATE "CO_SET" SET "DUP_PRINT"='Y',"EMP_CODE_MANDATORY"='Y' WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        tenantId,
      );
      hiddenColumn = (await one(
        `SELECT "BOOK_NAME","COL_NAME" FROM "COL_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "YES_NO"='Y'
          ORDER BY row_id LIMIT 1`,
      )) as typeof hiddenColumn;
      await exec(
        `UPDATE "COL_MAST" SET "YES_NO"='N' WHERE tenant_id=$1 AND "CO_CODE"='01' AND "BOOK_NAME"=$2 AND "COL_NAME"=$3`,
        tenantId,
        hiddenColumn.BOOK_NAME,
        hiddenColumn.COL_NAME,
      );
      await exec(
        `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR","AC_MAIN_GR","AC_GST_TYPE")
         VALUES ($1,'01','01',$2,'SHOP ORDER GOLD SALES','25','3','L')`,
        tenantId,
        OWN_ACCOUNT,
      );
      await exec(
        `UPDATE "GROUP_MAST" SET "SALE_AC"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01' AND "GR_CODE"='ORD'`,
        tenantId,
        OWN_ACCOUNT,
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

    it("the repair's list is where provisioning puts the gold pair (installer template)", async () => {
      await seedCompany(runtime, tenantId, '09');
      const provisioned = await rows(
        `SELECT btrim("CO_BOOK") b,"SR_NO" n,btrim("AC_CODE") ac FROM "BOOK_DETL"
          WHERE tenant_id=$1 AND "CO_CODE"='09' AND "AC_CODE" IN ('00003','00008') ORDER BY 1,2`,
        tenantId,
      );
      expect(provisioned.map((r) => [r.b, r.n, r.ac])).toEqual(
        [...TEMPLATE_GOLD_BOOK_SLOTS].map((s) => [...s]),
      );
      const groups = await rows(
        `SELECT btrim("GR_CODE") g FROM "GROUP_MAST" WHERE tenant_id=$1 AND "CO_CODE"='09'
          AND ("SALE_AC"='00003' OR "PURC_AC"='00008') ORDER BY 1`,
        tenantId,
      );
      expect(groups.map((r) => r.g)).toEqual([...TEMPLATE_GOLD_GROUPS]);
      const trades = await rows(
        `SELECT btrim("TRAD_TYPE") t FROM "BAL_GR" WHERE tenant_id=$1 AND "CO_CODE"='09'
          AND ("SALE_AC"='00003' OR "PURC_AC"='00008') ORDER BY 1`,
        tenantId,
      );
      expect(trades.map((r) => r.t)).toEqual([...TEMPLATE_GOLD_TRADE_TYPES]);
    });

    it("links the gold groups, trade type and gold book slots to 00003 / 00008, but the shop's own account", async () => {
      await create('02', '');
      expect(await goldLinks('02')).toEqual(templateLinks(OWN_ACCOUNT));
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
    });

    it("holds 01's default rows, but for those links and what 01 lacks (MS_YEAR.cs:1557-1591)", async () => {
      for (const { table } of COMPANY_CLONE_TABLES) {
        const filter = DEFAULT_ROWS[table] ?? '';
        const source = (await copiedRows(table, '01', filter)).map((r) => mended(table, r)).sort();
        // What 01 lacks (the gold pair, from provisioning) is checked below.
        const own =
          table === 'AC_MAST'
            ? ` AND "AC_CODE" IN (SELECT "AC_CODE" FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01')`
            : '';
        const copy = (await copiedRows(table, '02', filter + own)).sort();
        expect(copy, table).toEqual(source);
      }
      // What 01 lacks comes from provisioning: the gold pair, and the location's branch account.
      const extra = await rows(
        `SELECT btrim(n."AC_CODE") ac FROM "AC_MAST" n WHERE n.tenant_id=$1 AND n."CO_CODE"='02'
          AND NOT EXISTS (SELECT 1 FROM "AC_MAST" o WHERE o.tenant_id=$1 AND o."CO_CODE"='01' AND o."AC_CODE"=n."AC_CODE")
          ORDER BY 1`,
        tenantId,
      );
      expect(extra.map((r) => r.ac)).toEqual(['00003', '00008']);
      expect(
        await one(`SELECT "AC_CODE" FROM "LOCT_MAST" WHERE tenant_id=$1 AND "CO_CODE"='02'`),
      ).toEqual({ AC_CODE: 'BRANCH' });
    });

    it("carries the shop's own choices: a hidden column, the employee rule, Duplicate print, a renamed group", async () => {
      expect(
        await rows(
          `SELECT "YES_NO" FROM "COL_MAST" WHERE tenant_id=$1 AND "CO_CODE"='02' AND "BOOK_NAME"=$2 AND "COL_NAME"=$3`,
          tenantId,
          hiddenColumn.BOOK_NAME,
          hiddenColumn.COL_NAME,
        ),
      ).toEqual([{ YES_NO: 'N' }]);
      expect(
        await one(
          `SELECT "EMP_CODE_MANDATORY","DUP_PRINT" FROM "CO_SET" WHERE tenant_id=$1 AND "CO_CODE"='02'`,
        ),
      ).toEqual({ EMP_CODE_MANDATORY: 'Y', DUP_PRINT: 'Y' });
      expect(
        await one(
          `SELECT "GR_NAME",btrim("SALE_AC") sale FROM "GROUP_MAST" WHERE tenant_id=$1 AND "CO_CODE"='02' AND "GR_CODE" IN ('GO','ORD') ORDER BY "GR_CODE"`,
        ),
      ).toEqual({ GR_NAME: 'SHOP 01 GOLD', sale: '00003' });
      expect(
        (await goldLinks('02'))['GROUP_MAST ORD'],
        "the shop's own account on a gold group stays",
      ).toBe(`${OWN_ACCOUNT}/00008`);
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
        empCode: '001',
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
        empCode: '001',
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
      const links = await goldLinks('03');
      expect(links['GROUP_MAST GO']).toBe('SALES/PURCHASE');
      expect(links['GROUP_MAST ORD']).toBe(`${OWN_ACCOUNT}/PURCHASE`);
      expect(links['BAL_GR GO']).toBe('SALES/PURCHASE');
      expect(links['BOOK_DETL SL 1']).toBe('SALES SALES A/C');
      expect(links['BOOK_DETL 041 1']).toBe('PURCHASE PURCHASE A/C');
    });

    it("leaves company 01's rows as they were", async () => {
      expect(await company01()).toEqual(company01Before);
    });
  },
);
