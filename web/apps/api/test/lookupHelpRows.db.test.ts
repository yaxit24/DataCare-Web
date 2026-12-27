import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { autoItemGroups } from '../src/modules/masters/autoItem.js';
import { bookAccounts } from '../src/modules/masters/booksMaster.js';
import { employeeAccounts } from '../src/modules/masters/employeeMaster.js';
import { groupAccounts, groupTradeTypes } from '../src/modules/masters/groupMaster.js';
import { itemGroups, itemProducts } from '../src/modules/masters/itemMaster.js';
import { lookup, lookupRowLimit, requestedRows } from '../src/modules/masters/lookup.js';
import { taxAccounts } from '../src/modules/masters/taxMaster.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * U125: F1 in a code box opens MS_HELP over the box's whole help query, and the help searches those rows
 * (MS_HELP.cs:1745-1852). The desktop puts no limit on a help query: the party help lists every account in scope
 * (TR_PURC.cs:14632-14657), the product and group helps every row (MS_ITEM.cs:3094-3100, :3410-3418).
 *
 * - A request with `help=Y` is the help: every row (no LIMIT), in the desktop query's ORDER BY. Any other request is the
 *   type-ahead (20) or a report selector (50) and keeps its cap of 50 (500 for the Books slot accounts).
 * - The party help (accounts, customers) is the desktop query: AcName, AcCode, Group (AC_GROUP's name), Area, Address,
 *   City, Mobile, with the desktop's location rule: with CO_SET_NEW.BRANCH_ALL_AC_SHOW 'Y' every account of the company by
 *   location and name; at a location other than 00 the company's codes below 100 and the location's codes from 200, by
 *   name; at location 00 the location's accounts, by name (TR_PURC.cs:14632-14643; MS_OPNCOMP.cs:997). A code that is not
 *   a number is listed at its own location (the desktop's CAST would fail; partyMaster.ts lists it the same way).
 */
describe('lookupRowLimit and requestedRows', () => {
  it('the help asks for every row; LIMIT null', () => {
    expect(requestedRows({ help: 'Y' })).toBeNull();
    expect(requestedRows({ help: 'Y', limit: '20' })).toBeNull();
    expect(lookupRowLimit(null)).toBeNull();
  });
  it('any other request keeps its count, 20 when missing, the default of the caller otherwise', () => {
    expect(requestedRows({ limit: '50' })).toBe(50);
    expect(requestedRows({})).toBe(20);
    expect(requestedRows({ help: 'N', limit: 'x' })).toBe(20);
    expect(requestedRows({}, 200)).toBe(200);
  });
  it('the type-ahead and the report selectors keep the cap of 50', () => {
    expect(lookupRowLimit(20)).toBe(20);
    expect(lookupRowLimit(50)).toBe(50);
    expect(lookupRowLimit(60)).toBe(50);
    expect(lookupRowLimit(600, 500)).toBe(500);
    expect(lookupRowLimit(300, 500)).toBe(300);
  });
  it('a missing, zero, negative or non-numeric count is 20 (a negative LIMIT is a SQL error)', () => {
    for (const limit of [undefined, 0, -5, Number.NaN, 'x']) expect(lookupRowLimit(limit)).toBe(20);
    expect(lookupRowLimit(2.7)).toBe(2);
  });
});

const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const TENANT = 'lookup-help-rows';
const OTHER_TENANT = 'lookup-help-rows-b';
/** Companies of their own, nothing provisioned, so every row is the test's: the party rule and the custom sources. */
const CO = '93';
const SOURCES_CO = '95';
const PASSWORD = 'Lookup-Help-Rows!2026';
const SECRET = 'lookup-help-rows-test-signing-secret-over-thirty-two';
const ADMIN = 'lhadmin';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const YEAR = `${startYear}-${startYear + 1}`;

(enabled ? describe : describe.skip)(
  'the F1 help reads the whole desktop help query (U125)',
  () => {
    let owner: PrismaClient;
    let runtime: PrismaClient;
    let app: FastifyInstance;
    let cookie = '';
    const exec = (sql: string, ...params: unknown[]) => owner.$executeRawUnsafe(sql, ...params);
    const count = async (sql: string, ...params: unknown[]) =>
      ((await owner.$queryRawUnsafe(sql, ...params)) as Array<{ n: number }>)[0]!.n;
    const wipe = async () => {
      const tables: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
        `SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
      );
      for (const { table_name } of tables)
        await owner.$executeRawUnsafe(
          `DELETE FROM "${table_name}" WHERE tenant_id IN ($1,$2)`,
          TENANT,
          OTHER_TENANT,
        );
    };
    const account = (
      co: string,
      lc: string,
      code: string,
      name: string,
      extra: { gr?: string; tid?: string } = {},
    ) =>
      exec(
        `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR","AC_AREA","AC_ADD1","AC_CITY","AC_MOBILE","AC_GST_TYPE")
       VALUES($1,$2,$3,$4,$5,$6,'RING ROAD','12 MAIN ST','SURAT','9000000000','L')`,
        extra.tid ?? TENANT,
        co,
        lc,
        code,
        name,
        extra.gr ?? 'E9',
      );
    const partyHelp = (lcCode: string) =>
      lookup(runtime, TENANT, 'accounts', '', CO, null, { lcCode, help: true });
    /** The party rows the rule keeps, by name (the location rule's own rows). */
    const RULE = {
      lowOther: { lc: '02', code: '00012', name: 'B LOW CODE AT 02' },
      midOwn: { lc: '01', code: '00150', name: 'C MID CODE AT 01' },
      highOwn: { lc: '01', code: '00250', name: 'D HIGH CODE AT 01' },
      highOther: { lc: '02', code: '00260', name: 'E HIGH CODE AT 02' },
      textOwn: { lc: '01', code: 'TXT01', name: 'F TEXT CODE AT 01' },
      textOther: { lc: '02', code: 'TXT02', name: 'G TEXT CODE AT 02' },
      headOffice: { lc: '00', code: '00300', name: 'A HEAD OFFICE' },
    };
    const helpParties = Array.from({ length: 60 }, (_, i) => ({
      code: `H${String(i + 1).padStart(4, '0')}`,
      name: `HELP PARTY ${String(i + 1).padStart(2, '0')}`,
    }));

    beforeAll(async () => {
      assertIsolatedTestDatabase();
      owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
      runtime = new PrismaClient();
      await wipe();
      // Company 93: the party rule, the labour help and the custom sources, every row the test's own.
      await exec(
        `INSERT INTO "AC_GROUP"(tenant_id,"CO_CODE","AC_GR","AC_GR_NAME") VALUES($1,$2,'E9','E2E HELP DEBTORS')`,
        TENANT,
        CO,
      );
      for (const p of helpParties) await account(CO, '01', p.code, p.name);
      for (const r of Object.values(RULE)) await account(CO, r.lc, r.code, r.name);
      await account('92', '01', 'H9001', 'OTHER COMPANY PARTY');
      await account(CO, '01', 'H9002', 'OTHER TENANT PARTY', { tid: OTHER_TENANT });
      // 55 rows of each custom source in company 95: products, item groups, trade types, and accounts of groups 12, 25,
      // 30 and 09 (a product code has two characters).
      await exec(
        `INSERT INTO "PRODUCT_MAST"(tenant_id,"CO_CODE","PR_CODE","PR_NAME")
       SELECT $1,$2,chr(65+(i-1)/26)||chr(65+(i-1)%26),'PRODUCT '||lpad(i::text,2,'0') FROM generate_series(1,55) i`,
        TENANT,
        SOURCES_CO,
      );
      await exec(
        `INSERT INTO "GROUP_MAST"(tenant_id,"CO_CODE","GR_CODE","GR_NAME","GR_TYPE","TRAD_TYPE","HSN_CODE")
       SELECT $1,$2,'G'||lpad(i::text,2,'0'),'GROUP '||lpad(i::text,2,'0'),'G','GO','7113' FROM generate_series(1,55) i`,
        TENANT,
        SOURCES_CO,
      );
      await exec(
        `INSERT INTO "BAL_GR"(tenant_id,"CO_CODE","TRAD_TYPE","TRAD_NAME")
       SELECT $1,$2,'T'||lpad(i::text,2,'0'),'TRADE '||lpad(i::text,2,'0') FROM generate_series(1,55) i`,
        TENANT,
        SOURCES_CO,
      );
      await exec(
        `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR")
       SELECT $1,$2,'01',g||lpad(i::text,3,'0'),'ACCOUNT '||g||' '||lpad(i::text,3,'0'),g
         FROM generate_series(1,55) i, unnest(ARRAY['12','25','30','09']) g`,
        TENANT,
        SOURCES_CO,
      );
      // 520 accounts in company 94 for the Books slot help, whose cap is 500.
      await exec(
        `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR")
       SELECT $1,'94','01','B'||lpad(i::text,4,'0'),'BOOK ACCOUNT '||lpad(i::text,4,'0'),'E9' FROM generate_series(1,520) i`,
        TENANT,
      );
      await exec(
        `INSERT INTO "LBR_MAST"(tenant_id,"CO_CODE","LBR_CODE","LBR_CATG","LBR_VAL")
       VALUES($1,$2,'L2','BANGLE',12.5),($1,$2,'L1','RING',350),($1,$2,'L3','BANGLE',8)`,
        TENANT,
        CO,
      );
      // Company 01 of the same tenant, provisioned, for the routes: an administrator signs in at location 01.
      await seedCompany(runtime, TENANT, '01');
      await exec(
        `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR")
       SELECT $1,'01','01','R'||g||lpad(i::text,3,'0'),'ROUTE ACCOUNT '||g||' '||lpad(i::text,3,'0'),g
         FROM generate_series(1,130) i, unnest(ARRAY['12','25','30','09']) g`,
        TENANT,
      );
      await exec(
        `INSERT INTO "PRODUCT_MAST"(tenant_id,"CO_CODE","PR_CODE","PR_NAME")
       SELECT $1,'01','Q'||lpad(i::text,1,'0'),'ROUTE PRODUCT '||lpad(i::text,2,'0') FROM generate_series(1,9) i
       UNION ALL SELECT $1,'01',chr(64+i)||chr(64+j),'ROUTE PRODUCT '||chr(64+i)||chr(64+j)
         FROM generate_series(1,3) i, generate_series(1,20) j`,
        TENANT,
      );
      await exec(
        `INSERT INTO "GROUP_MAST"(tenant_id,"CO_CODE","GR_CODE","GR_NAME","GR_TYPE","TRAD_TYPE")
       SELECT $1,'01','R'||lpad(i::text,2,'0'),'ROUTE GROUP '||lpad(i::text,2,'0'),'G','GO' FROM generate_series(1,60) i`,
        TENANT,
      );
      await exec(
        `INSERT INTO "BAL_GR"(tenant_id,"CO_CODE","TRAD_TYPE","TRAD_NAME")
       SELECT $1,'01','R'||lpad(i::text,2,'0'),'ROUTE TRADE '||lpad(i::text,2,'0') FROM generate_series(1,60) i`,
        TENANT,
      );
      await exec(
        `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
       VALUES ($1,'01',$2,$3,'ADMIN','Y','Y','Y','N')`,
        TENANT,
        ADMIN,
        await hashPassword(PASSWORD),
      );
      app = await buildApp({ prisma: runtime, secret: SECRET, secureCookies: false });
      const login = await app.inject({
        method: 'POST',
        url: '/auth/login',
        headers: { 'x-tenant-id': TENANT },
        payload: { coCode: '01', lcCode: '01', coYear: YEAR, loginName: ADMIN, password: PASSWORD },
      });
      expect(login.statusCode, login.body).toBe(200);
      const setCookie = login.headers['set-cookie'];
      cookie = (Array.isArray(setCookie) ? setCookie : [setCookie ?? ''])
        .map((part) => part.split(';', 1)[0])
        .join('; ');
    });
    afterAll(async () => {
      await app?.close();
      if (owner) await wipe();
      await runtime?.$disconnect();
      await owner?.$disconnect();
    });

    describe('the party help is the desktop query (TR_PURC.cs:14632-14657)', () => {
      it('at location 01: the codes below 100 of every location, the location codes from 200 and its text codes, by name', async () => {
        const rows = await partyHelp('01');
        const codes = rows.map((r) => r.code);
        expect(codes).toEqual([
          RULE.lowOther.code,
          RULE.highOwn.code,
          RULE.textOwn.code,
          ...helpParties.map((p) => p.code),
        ]);
        for (const r of [RULE.midOwn, RULE.highOther, RULE.textOther, RULE.headOffice])
          expect(codes).not.toContain(r.code);
      });
      it('carries the desktop columns: the group name, area, address, city and mobile, with the type-ahead fields', async () => {
        const [first] = await partyHelp('01');
        expect(first).toMatchObject({
          code: RULE.lowOther.code,
          name: RULE.lowOther.name,
          group: 'E2E HELP DEBTORS',
          area: 'RING ROAD',
          address: '12 MAIN ST',
          AC_CITY: 'SURAT',
          AC_MOBILE: '9000000000',
          AC_GST_TYPE: 'L',
        });
      });
      it('at location 00: that location only', async () => {
        expect((await partyHelp('00')).map((r) => r.code)).toEqual([RULE.headOffice.code]);
      });
      it('with BRANCH_ALL_AC_SHOW: every account of the company, by location and name', async () => {
        await exec(
          `INSERT INTO "CO_SET_NEW"(tenant_id,"CO_CODE","BRANCH_ALL_AC_SHOW") VALUES($1,$2,'Y')`,
          TENANT,
          CO,
        );
        try {
          const rows = await partyHelp('01');
          const at = (lc: string) =>
            Object.values(RULE)
              .filter((r) => r.lc === lc)
              .sort((a, b) => a.name.localeCompare(b.name))
              .map((r) => r.code);
          expect(rows.map((r) => r.code)).toEqual([
            ...at('00'),
            ...at('01').slice(0, 3),
            ...helpParties.map((p) => p.code),
            ...at('02'),
          ]);
        } finally {
          await exec(`DELETE FROM "CO_SET_NEW" WHERE tenant_id=$1 AND "CO_CODE"=$2`, TENANT, CO);
        }
      });
      it('the type-ahead stays company-wide by code and keeps its cap', async () => {
        const typeAhead = await lookup(runtime, TENANT, 'accounts', '', CO, 60, { lcCode: '01' });
        expect(typeAhead).toHaveLength(50);
        expect(
          (await lookup(runtime, TENANT, 'accounts', '00260', CO, 20, { lcCode: '01' })).map(
            (r) => r.code,
          ),
        ).toEqual([RULE.highOther.code]);
      });
    });

    describe('every row of the other helps', () => {
      it('the labour help: LbrCode, Category, Value by category and code (MS_STK_LIMIT.cs:1330-1335)', async () => {
        const rows = await lookup(runtime, TENANT, 'labour', '', CO, null, { help: true });
        expect(rows.map((r) => [r.code, r.name, r.LBR_VAL])).toEqual([
          ['L2', 'BANGLE', 12.5],
          ['L3', 'BANGLE', 8],
          ['L1', 'RING', 350],
        ]);
      });
      it('the item help: ItemName, ItCode and the group name by item name (TR_PURC.cs:10463-10471)', async () => {
        await exec(
          `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","GR_CODE","IT_TYPE")
         VALUES($1,$2,'I1','RING','G01','G'),($1,$2,'I2','BANGLE','G02','G')`,
          TENANT,
          SOURCES_CO,
        );
        const rows = await lookup(runtime, TENANT, 'items', '', SOURCES_CO, null, { help: true });
        expect(rows.map((r) => [r.code, r.name, r.group])).toEqual([
          ['I2', 'BANGLE', 'GROUP 02'],
          ['I1', 'RING', 'GROUP 01'],
        ]);
      });
      it('the Book help of the reports: the books of the session location only, by name (RP_ALL.cs:7230-7236)', async () => {
        await exec(
          `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","MAIN_BOOK")
         VALUES($1,$2,'01','LB1','ZED','SALES'),($1,$2,'01','LB2','ALFA','SALES'),($1,$2,'02','LB3','MID','SALES')`,
          TENANT,
          SOURCES_CO,
        );
        const books = async (term: string, help: boolean) =>
          (
            await lookup(runtime, TENANT, 'location-books', term, SOURCES_CO, help ? null : 20, {
              help,
              lcCode: '01',
            })
          ).map((r) => r.code);
        expect(await books('', true)).toEqual(['LB2', 'LB1']);
        expect(await books('LB3', false)).toEqual([]);
      });
      it('the group help carries the type and trade type (MS_ITEM.cs:3410-3416), by name', async () => {
        const rows = await lookup(runtime, TENANT, 'groups', '', SOURCES_CO, null, { help: true });
        expect(rows).toHaveLength(55);
        expect(rows[0]).toMatchObject({
          code: 'G01',
          name: 'GROUP 01',
          GR_TYPE: 'G',
          TRAD_TYPE: 'GO',
        });
      });
      const scope = { tenantId: TENANT, coCode: SOURCES_CO, lcCode: '01', coYear: YEAR } as any;
      const scope93 = { ...scope, coCode: CO };
      const sources: Array<[string, (limit: number | null) => Promise<unknown[]>, number]> = [
        ['Item master products (MS_ITEM.cs:3094)', (n) => itemProducts(runtime, scope, '', n), 55],
        ['Item master groups (MS_ITEM.cs:3410)', (n) => itemGroups(runtime, scope, '', n), 55],
        [
          'Auto Item groups (MS_AUTO_ITEM.cs:3259)',
          (n) => autoItemGroups(runtime, scope, '', n),
          55,
        ],
        [
          'Tax header accounts (MS_TAX.cs:2039)',
          (n) => taxAccounts(runtime, scope, 'header', '', n),
          55,
        ],
        [
          'Tax component accounts (MS_TAX.cs:1252)',
          (n) => taxAccounts(runtime, scope, 'component', '', n),
          55 * 4,
        ],
        [
          'Group Sales Ac (MS_GROUP.cs:2208)',
          (n) => groupAccounts(runtime, scope, 'sale', '', n),
          55,
        ],
        [
          'Group Purchase Ac (MS_GROUP.cs:2246)',
          (n) => groupAccounts(runtime, scope, 'purchase', '', n),
          55,
        ],
        ['Group Trade Type (MS_GROUP.cs:2284)', (n) => groupTradeTypes(runtime, scope, '', n), 55],
        ['Employee account (MS_EMP.cs:1644)', (n) => employeeAccounts(runtime, scope, '', n), 55],
      ];
      for (const [name, read, rows] of sources)
        it(`${name}: all ${rows} rows for the help, 50 for the type-ahead`, async () => {
          expect(await read(null)).toHaveLength(rows);
          expect(await read(60)).toHaveLength(50);
        });
      it('Books slot accounts (MS_BOOK.cs:2318): all 520 rows for the help, 500 at most otherwise', async () => {
        const books = { ...scope, coCode: '94' };
        expect(await bookAccounts(runtime, books, '', null)).toHaveLength(520);
        expect(await bookAccounts(runtime, books, '', 600)).toHaveLength(500);
      });
      it('the Tax component and Books helps carry the group name (MS_TAX.cs:1252 GrNameL, MS_BOOK.cs:2318 GrNameL)', async () => {
        const [first] = await taxAccounts(runtime, scope93, 'component', 'B LOW', null);
        expect(first).toMatchObject({ code: RULE.lowOther.code, groupName: 'E2E HELP DEBTORS' });
        const [book] = await bookAccounts(runtime, scope93, RULE.lowOther.code, null);
        expect(book).toMatchObject({ code: RULE.lowOther.code, groupName: 'E2E HELP DEBTORS' });
      });
    });

    describe('the routes pass help=Y on', () => {
      const get = async (url: string) => {
        const response = await app.inject({ method: 'GET', url, headers: { cookie } });
        expect(response.statusCode, response.body).toBe(200);
        return response.json() as unknown[];
      };
      const at01 = (sql: string) => count(sql, TENANT);
      it('/lookup/accounts: the party help of location 01, more than 50 rows', async () => {
        const rows = await get('/lookup/accounts?q=&help=Y');
        expect(rows.length).toBeGreaterThan(500);
        expect(rows).toContainEqual(expect.objectContaining({ code: 'R12130' }));
        expect(await get('/lookup/accounts?q=&limit=60')).toHaveLength(50);
      });
      const routes: Array<[string, string]> = [
        [
          '/masters/item-master/products?q=&help=Y',
          `SELECT count(*)::int n FROM "PRODUCT_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        ],
        [
          '/masters/item-master/groups?q=&help=Y',
          `SELECT count(*)::int n FROM "GROUP_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        ],
        [
          '/masters/auto-item/groups?q=&help=Y',
          `SELECT count(*)::int n FROM "GROUP_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        ],
        [
          '/masters/tax-master/accounts?kind=header&q=&help=Y',
          `SELECT count(*)::int n FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND ("AC_GR"='12' OR "AC_CODE" IN ('00013','TDS'))`,
        ],
        [
          '/masters/group-master/accounts?kind=sale&q=&help=Y',
          `SELECT count(*)::int n FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "AC_GR"='25' AND "AC_CODE"<>'00099'`,
        ],
        [
          '/masters/group-master/trade-types?q=&help=Y',
          `SELECT count(*)::int n FROM "BAL_GR" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        ],
        [
          '/masters/employee-master/accounts?q=&help=Y',
          `SELECT count(*)::int n FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "AC_GR" IN ('09','10','45') AND "AC_CODE"<>'00020'`,
        ],
        [
          '/masters/books-master/accounts?q=&help=Y',
          `SELECT count(*)::int n FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        ],
      ];
      for (const [url, sql] of routes)
        it(url.split('?')[0]!, async () => {
          const expected = await at01(sql);
          expect(expected).toBeGreaterThan(50);
          expect(await get(url)).toHaveLength(expected);
        });
    });
  },
);
