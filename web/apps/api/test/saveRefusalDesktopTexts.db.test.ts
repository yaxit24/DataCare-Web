import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * U100 (WP-A2F): the Sales and Purchase saves refuse an empty bill with the desktop's MsgBox texts, verbatim.
 *
 * - TR_SALE BtnSave_Click: a blank party is "Please Insert Party and try" (TR_SALE.cs:15076-15081); after
 *   MSG_TOT_FILL a bill whose item value is 0 is "Please Insert Item Value Nat Amount  = 0 and try"
 *   (TR_SALE.cs:15090-15094, two spaces before "=").
 * - TR_PURC BtnSave_Click: a blank party is "Please Insert Party and try" (TR_PURC.cs:12845-12851); after
 *   MSG_TOT_FILL a voucher whose item totals are 0 is "Please Insert Party Entry And Try....." (TR_PURC.cs:12897-12904).
 *
 * The party check comes before the item check on both forms, as in the writers. Nothing is written on a refusal.
 * Every value below is synthetic.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'save-refusal-texts';
const LOGIN = 'counter';
const PASSWORD = 'Save-Refusal-Texts!2026';
const SECRET = 'save-refusal-desktop-texts-route-test-signing-secret';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const YEAR = `${startYear}-${startYear + 1}`;
// The year's first day is never after today, so no date guard of the save path depends on when the test runs.
const DAY = `${startYear}-04-01`;
const LINE = { itCode: 'GLD01', pcs: 1, grossWt: 10.25, netWt: 10, touch: 91.6, rate: 6000 };
const PARTY = 'CUST01';
const SUPPLIER = 'SUPP01';

const NO_PARTY = 'Please Insert Party and try';
const SALE_NO_ITEM_VALUE = 'Please Insert Item Value Nat Amount  = 0 and try';
const PURCHASE_NO_ITEM_VALUE = 'Please Insert Party Entry And Try.....';

(enabled ? describe : describe.skip)(
  'U100: Sales and Purchase refuse an empty bill with the desktop texts',
  () => {
    let owner: PrismaClient;
    let runtime: PrismaClient;
    let app: FastifyInstance;
    let cookie = '';
    const exec = (sql: string, ...params: unknown[]) => owner.$executeRawUnsafe(sql, ...params);
    const rows = <T = Record<string, unknown>>(sql: string, ...params: unknown[]) =>
      owner.$queryRawUnsafe(sql, ...params) as Promise<T[]>;
    const wipe = async () => {
      const tables: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
        `SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
      );
      for (const row of tables)
        await owner.$executeRawUnsafe(
          `DELETE FROM "${row.table_name}" WHERE tenant_id=$1`,
          tenantId,
        );
    };
    const post = (url: string, payload: unknown) =>
      app.inject({ method: 'POST', url, headers: { cookie }, payload: payload as any });
    /** Every row a sale or a purchase could write: its header, lines, ledger, day book, GST register and stock. */
    const footprint = async () =>
      (
        await rows<Record<string, number>>(
          `SELECT (SELECT count(*) FROM "SL_DATA" WHERE tenant_id=$1)::int sl,
                (SELECT count(*) FROM "SL_DETL" WHERE tenant_id=$1)::int sl_detl,
                (SELECT count(*) FROM "PR_DATA" WHERE tenant_id=$1)::int pr,
                (SELECT count(*) FROM "PR_DETL" WHERE tenant_id=$1)::int pr_detl,
                (SELECT count(*) FROM "AC_DATA" WHERE tenant_id=$1)::int ac,
                (SELECT count(*) FROM "ROJ_MEL_DATA" WHERE tenant_id=$1)::int rojmel,
                (SELECT count(*) FROM "TAX_DATA" WHERE tenant_id=$1)::int tax,
                (SELECT count(*) FROM "MAIN_STOCK" WHERE tenant_id=$1)::int stock`,
          tenantId,
        )
      )[0];
    const refused = async (url: string, payload: Record<string, unknown>) => {
      const before = await footprint();
      const response = await post(url, payload);
      return {
        status: response.statusCode,
        message: response.json().message,
        before,
        after: await footprint(),
      };
    };
    const sale = (acCode: string, lines: unknown[]) => ({
      coBook: 'SL',
      acCode,
      vchDate: DAY,
      taxRatePct: 3,
      interState: false,
      lines,
    });
    const purchase = (acCode: string, lines: unknown[]) => ({
      coBook: 'PR',
      acCode,
      vchDate: DAY,
      taxRatePct: 3,
      interState: false,
      lines,
    });

    beforeAll(async () => {
      assertIsolatedTestDatabase();
      owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
      runtime = new PrismaClient();
      await wipe();
      await seedCompany(runtime, tenantId, '01');
      const [newSettings] = await rows<{ n: number }>(
        `SELECT count(*)::int n FROM "CO_SET_NEW" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        tenantId,
      );
      if (!newSettings?.n)
        await exec(`INSERT INTO "CO_SET_NEW"(tenant_id,"CO_CODE") VALUES ($1,'01')`, tenantId);
      await exec(
        `INSERT INTO "GROUP_MAST"(tenant_id,"CO_CODE","GR_CODE","GR_NAME","SALE_AC","PURC_AC") VALUES ($1,'01','E1','E2E GOLD','SALES','PURCHASE')`,
        tenantId,
      );
      await exec(
        `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE") VALUES ($1,'01','GLD01','GOLD 22K ORNAMENT','G','E1')`,
        tenantId,
      );
      for (const [code, name] of [
        [PARTY, 'LOCAL CUSTOMER'],
        [SUPPLIER, 'LOCAL SUPPLIER'],
      ])
        await exec(
          `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GST_TYPE","AC_GR") VALUES ($1,'01','01',$2,$3,'L','20')`,
          tenantId,
          code,
          name,
        );
      await exec(
        `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
       VALUES($1,'01',$2,$3,'USER','Y','Y','Y','N')`,
        tenantId,
        LOGIN,
        await hashPassword(PASSWORD),
      );
      for (const sub of ['Sales Invoice', 'Purchase Invoice'])
        await exec(
          `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
         VALUES($1,'01','01',$2,'Transaction',$3,'Y','Y','Y','Y')`,
          tenantId,
          LOGIN,
          sub,
        );
      app = await buildApp({ prisma: runtime, secret: SECRET, secureCookies: false });
      const response = await app.inject({
        method: 'POST',
        url: '/auth/login',
        headers: { 'x-tenant-id': tenantId },
        payload: { coCode: '01', lcCode: '01', coYear: YEAR, loginName: LOGIN, password: PASSWORD },
      });
      expect(response.statusCode, response.body).toBe(200);
      const value = response.headers['set-cookie'];
      cookie = (Array.isArray(value) ? value : [value ?? ''])
        .map((part) => part.split(';', 1)[0])
        .join('; ');
    }, 60_000);
    afterAll(async () => {
      if (app) await app.close();
      if (owner) {
        await wipe();
        await owner.$disconnect();
      }
      if (runtime) await runtime.$disconnect();
    });

    it('Sales: a blank party is "Please Insert Party and try" (TR_SALE.cs:15076-15081), before the item check', async () => {
      for (const lines of [[LINE], []]) {
        const answer = await refused('/sales', sale('', lines));
        expect(answer).toMatchObject({ status: 400, message: NO_PARTY });
        expect(answer.after).toEqual(answer.before);
      }
    });

    it('Sales: a bill with no item value is "Please Insert Item Value Nat Amount  = 0 and try" (TR_SALE.cs:15090-15094)', async () => {
      const answer = await refused('/sales', sale(PARTY, []));
      expect(answer).toMatchObject({ status: 400, message: SALE_NO_ITEM_VALUE });
      expect(answer.after).toEqual(answer.before);
    });

    it('Purchase: a blank party is "Please Insert Party and try" (TR_PURC.cs:12845-12851), before the item check', async () => {
      for (const lines of [[LINE], []]) {
        const answer = await refused('/purchases', purchase('', lines));
        expect(answer).toMatchObject({ status: 400, message: NO_PARTY });
        expect(answer.after).toEqual(answer.before);
      }
    });

    it('Purchase: a voucher with no item value is "Please Insert Party Entry And Try....." (TR_PURC.cs:12897-12904)', async () => {
      const answer = await refused('/purchases', purchase(SUPPLIER, []));
      expect(answer).toMatchObject({ status: 400, message: PURCHASE_NO_ITEM_VALUE });
      expect(answer.after).toEqual(answer.before);
    });
  },
);
