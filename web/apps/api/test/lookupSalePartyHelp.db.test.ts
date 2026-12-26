import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { lookup } from '../src/modules/masters/lookup.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * B142: the Sales screen's party help is TR_SALE's own query, not the Purchase one (TR_SALE.cs:17695-17740).
 *
 * - Columns: the Purchase party help plus PanNo (`PanNoL`, ColWidth 110), so a Sales row carries `panNo`; Area and City are
 *   narrower on the screen (web/lib/lookupHelp.ts SALE_PARTY_PATH, a width, not a row).
 * - Rows: outside the Standard edition (MsSoftType 'S') the query adds `AND A.AC_GR <> '15'` (loans and advances) to the
 *   accounts of the company (every branch, :17705), of location 00 (:17713) and of the location (the second SELECT of the
 *   UNION, :17709). The company's codes below 100 are the first SELECT of that UNION and keep every group.
 * - The type-ahead is not the help: a typed code is looked up exactly with no group condition (`AC_CODE = <typed>`,
 *   :17699-17701), so a group-15 account is still found by its code.
 * - The edition is the running one (APP_EDITION, default Lite); a request without `form=sale` is the Purchase help.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const TENANT = 'lookup-sale-party';
const CO = '96';
const PASSWORD = 'Lookup-Sale-Party!2026';
const SECRET = 'lookup-sale-party-test-signing-secret-over-thirty-two';
const ADMIN = 'lspadmin';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const YEAR = `${startYear}-${startYear + 1}`;
const LOANS = '15';

(enabled ? describe : describe.skip)(
  'the Sales party help is TR_SALE.cs:17695-17740 (B142)',
  () => {
    let owner: PrismaClient;
    let runtime: PrismaClient;
    const apps: FastifyInstance[] = [];
    const exec = (sql: string, ...params: unknown[]) => owner.$executeRawUnsafe(sql, ...params);
    const wipe = async () => {
      const tables: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
        `SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
      );
      for (const { table_name } of tables)
        await owner.$executeRawUnsafe(`DELETE FROM "${table_name}" WHERE tenant_id=$1`, TENANT);
    };
    const account = (
      co: string,
      lc: string,
      code: string,
      name: string,
      gr: string,
      pan: string | null = null,
    ) =>
      exec(
        `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR","AC_AREA","AC_ADD1","AC_CITY","AC_MOBILE","AC_GST_TYPE","AC_PANNO")
       VALUES($1,$2,$3,$4,$5,$6,'RING ROAD','12 MAIN ST','SURAT','9000000000','L',$7)`,
        TENANT,
        co,
        lc,
        code,
        name,
        gr,
        pan,
      );
    /** The rows the rule keeps, by name: the Purchase help at location 01 lists A, B, C and D. */
    const ROWS = {
      commonLoan: { lc: '02', code: '00012', name: 'A COMMON LOAN', gr: LOANS },
      debtor: { lc: '01', code: '00250', name: 'B DEBTOR', gr: 'E9', pan: 'ABCDE1234F' },
      ownLoan: { lc: '01', code: '00251', name: 'C OWN LOAN', gr: LOANS },
      textLoan: { lc: '01', code: 'TXT15', name: 'D TEXT LOAN', gr: LOANS },
      otherLocation: { lc: '02', code: '00260', name: 'E OTHER LOCATION', gr: 'E9' },
      headDebtor: { lc: '00', code: '00300', name: 'F HEAD DEBTOR', gr: 'E9' },
      headLoan: { lc: '00', code: '00301', name: 'G HEAD LOAN', gr: LOANS },
    };
    const codes = (rows: Array<Record<string, unknown>>) => rows.map((r) => r.code);
    const sale = (lcCode: string, edition?: string) =>
      lookup(runtime, TENANT, 'accounts', '', CO, null, {
        lcCode,
        help: true,
        form: 'sale',
        edition,
      });
    const purchase = (lcCode: string) =>
      lookup(runtime, TENANT, 'accounts', '', CO, null, { lcCode, help: true });

    beforeAll(async () => {
      assertIsolatedTestDatabase();
      owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
      runtime = new PrismaClient();
      await wipe();
      await exec(
        `INSERT INTO "AC_GROUP"(tenant_id,"CO_CODE","AC_GR","AC_GR_NAME") VALUES($1,$2,'E9','E2E DEBTORS'),($1,$2,$3,'LOANS AND ADVANCES ASSETS')`,
        TENANT,
        CO,
        LOANS,
      );
      for (const r of Object.values(ROWS))
        await account(CO, r.lc, r.code, r.name, r.gr, 'pan' in r ? r.pan : null);

      // Company 01, provisioned, for the route: an administrator signs in at location 01 and asks as the browser does.
      await seedCompany(runtime, TENANT, '01');
      await account('01', '01', 'ZLOAN', 'Z ROUTE LOAN', LOANS);
      await account('01', '01', 'ZDEBT', 'Z ROUTE DEBTOR', '04', 'ZZZZZ9999Z');
      await exec(
        `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
       VALUES ($1,'01',$2,$3,'ADMIN','Y','Y','Y','N')`,
        TENANT,
        ADMIN,
        await hashPassword(PASSWORD),
      );
    });
    afterAll(async () => {
      for (const app of apps) await app.close();
      if (owner) await wipe();
      await runtime?.$disconnect();
      await owner?.$disconnect();
    });

    describe('the rows', () => {
      it('at location 01 the Purchase help lists every group; the Sales help drops the location group-15 accounts', async () => {
        expect(codes(await purchase('01'))).toEqual([
          ROWS.commonLoan.code,
          ROWS.debtor.code,
          ROWS.ownLoan.code,
          ROWS.textLoan.code,
        ]);
        // The common account below 100 is the UNION's first SELECT, which has no group condition (TR_SALE.cs:17709).
        expect(codes(await sale('01'))).toEqual([ROWS.commonLoan.code, ROWS.debtor.code]);
      });
      it('the Standard edition (MsSoftType S) keeps every group: the same rows as the Purchase help', async () => {
        expect(codes(await sale('01', 'S'))).toEqual(codes(await purchase('01')));
      });
      it('Lite, Basic and every other edition drop group 15, and so does no configured edition', async () => {
        for (const edition of [undefined, 'L', 'B', 'U', 'P', 'A', 'E'])
          expect(codes(await sale('01', edition))).toEqual([
            ROWS.commonLoan.code,
            ROWS.debtor.code,
          ]);
      });
      it('at location 00 the location accounts without group 15 (:17713)', async () => {
        expect(codes(await purchase('00'))).toEqual([ROWS.headDebtor.code, ROWS.headLoan.code]);
        expect(codes(await sale('00'))).toEqual([ROWS.headDebtor.code]);
      });
      it('with BRANCH_ALL_AC_SHOW every account of the company without group 15, by location and name (:17705)', async () => {
        await exec(
          `INSERT INTO "CO_SET_NEW"(tenant_id,"CO_CODE","BRANCH_ALL_AC_SHOW") VALUES($1,$2,'Y')`,
          TENANT,
          CO,
        );
        try {
          expect(codes(await sale('01'))).toEqual([
            ROWS.headDebtor.code,
            ROWS.debtor.code,
            ROWS.otherLocation.code,
          ]);
          expect(codes(await purchase('01'))).toEqual([
            ROWS.headDebtor.code,
            ROWS.headLoan.code,
            ROWS.debtor.code,
            ROWS.ownLoan.code,
            ROWS.textLoan.code,
            ROWS.commonLoan.code,
            ROWS.otherLocation.code,
          ]);
        } finally {
          await exec(`DELETE FROM "CO_SET_NEW" WHERE tenant_id=$1 AND "CO_CODE"=$2`, TENANT, CO);
        }
      });
    });

    it('AIS-009: the Approval help drops group 15 in every edition, without PanNo (TR_APR_ISU.cs:7376-7387)', async () => {
      const approval = (lcCode: string, edition?: string) =>
        lookup(runtime, TENANT, 'accounts', '', CO, null, {
          ...{ lcCode, help: true, form: 'approval', edition },
        });
      for (const edition of ['L', 'S'])
        expect(codes(await approval('01', edition))).toEqual([
          ROWS.commonLoan.code,
          ROWS.debtor.code,
        ]);
      const head = await approval('00');
      expect(codes(head)).toEqual([ROWS.headDebtor.code]);
      expect(head[0]).not.toHaveProperty('panNo');
    });

    describe('the columns', () => {
      it('a Sales row carries PanNo; a Purchase row does not', async () => {
        const [, debtor] = await sale('01');
        expect(debtor).toMatchObject({
          code: ROWS.debtor.code,
          name: ROWS.debtor.name,
          group: 'E2E DEBTORS',
          area: 'RING ROAD',
          address: '12 MAIN ST',
          AC_CITY: 'SURAT',
          AC_MOBILE: '9000000000',
          AC_GST_TYPE: 'L',
          panNo: 'ABCDE1234F',
        });
        const [first] = await sale('01');
        expect(first).toMatchObject({ code: ROWS.commonLoan.code, panNo: '' });
        for (const row of await purchase('01')) expect(row).not.toHaveProperty('panNo');
      });
    });

    describe('the type-ahead is not the help', () => {
      it('a group-15 account is still found by its code, as the desktop looks the typed code up (:17699-17701)', async () => {
        const rows = await lookup(runtime, TENANT, 'accounts', ROWS.ownLoan.code, CO, 20, {
          lcCode: '01',
          form: 'sale',
        });
        expect(codes(rows)).toContain(ROWS.ownLoan.code);
      });
    });

    describe('the route carries form=sale and the running edition', () => {
      const login = async (app: FastifyInstance) => {
        const response = await app.inject({
          method: 'POST',
          url: '/auth/login',
          headers: { 'x-tenant-id': TENANT },
          payload: {
            coCode: '01',
            lcCode: '01',
            coYear: YEAR,
            loginName: ADMIN,
            password: PASSWORD,
          },
        });
        expect(response.statusCode, response.body).toBe(200);
        const setCookie = response.headers['set-cookie'];
        return (Array.isArray(setCookie) ? setCookie : [setCookie ?? ''])
          .map((part) => part.split(';', 1)[0])
          .join('; ');
      };
      const get = async (app: FastifyInstance, cookie: string, url: string) => {
        const response = await app.inject({ method: 'GET', url, headers: { cookie } });
        expect(response.statusCode, response.body).toBe(200);
        return response.json() as Array<Record<string, unknown>>;
      };

      it('without an edition (the harness) and under Lite the Sales help drops group 15 and shows PanNo', async () => {
        for (const edition of [undefined, { code: 'L' as const, beta: false }]) {
          const app = await buildApp({
            prisma: runtime,
            secret: SECRET,
            secureCookies: false,
            ...(edition ? { edition } : {}),
          });
          apps.push(app);
          const cookie = await login(app);
          const help = await get(app, cookie, '/lookup/accounts?q=&help=Y&form=sale');
          expect(codes(help)).not.toContain('ZLOAN');
          expect(help).toContainEqual(
            expect.objectContaining({ code: 'ZDEBT', panNo: 'ZZZZZ9999Z' }),
          );
          // The Purchase help of the same company lists it, with no PanNo.
          const purchaseHelp = await get(app, cookie, '/lookup/accounts?q=&help=Y');
          expect(codes(purchaseHelp)).toContain('ZLOAN');
          for (const row of purchaseHelp) expect(row).not.toHaveProperty('panNo');
          // The exact typed code is found whatever its group (the type-ahead of the same box).
          expect(
            codes(await get(app, cookie, '/lookup/accounts?form=sale&q=ZLOAN&limit=20')),
          ).toContain('ZLOAN');
        }
      });
      it('under the Standard edition the Sales help lists group 15', async () => {
        const app = await buildApp({
          prisma: runtime,
          secret: SECRET,
          secureCookies: false,
          edition: { code: 'S', beta: false },
        });
        apps.push(app);
        const cookie = await login(app);
        const help = await get(app, cookie, '/lookup/accounts?q=&help=Y&form=sale');
        expect(codes(help)).toContain('ZLOAN');
        expect(help).toContainEqual(
          expect.objectContaining({ code: 'ZDEBT', panNo: 'ZZZZZ9999Z' }),
        );
      });
    });
  },
);
