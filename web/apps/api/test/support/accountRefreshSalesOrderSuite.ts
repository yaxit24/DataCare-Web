import { PrismaClient, withTenant } from '@datacare/db';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createSalesOrder, createTourOrder } from '../../src/modules/sales/salesOrder.js';
import {
  accountCheck,
  ACCOUNT_REFRESH_VERIFIED,
} from '../../src/modules/utilities/accountRefresh.js';
import { applyRepair, previewRepair } from '../../src/modules/utilities/dataRepair.js';
import { assertIsolatedTestDatabase } from './isolatedDatabase.js';

/**
 * Sales Order account check (Order_Ledr Ac_Ledr.cs:28-58, Order_Rojmel Ac_Rojmel.cs:9-26, both order books): orders
 * saved through the writer check clean, the one-sided rate-cut leg 11 included (D16); damaged postings differ; what
 * the stored rows cannot settle is unverified; apply is refused while the family is preview-only. No replay claim.
 */
export function salesOrderRefreshSuite(tenant: string) {
  const run = process.env.RUN_DB_INTEGRITY_TESTS === '1';
  (run ? describe : describe.skip)(`Sales Order account preview ${tenant}`, () => {
    const owner = new PrismaClient({
      datasources: { db: { url: process.env.MIGRATE_DATABASE_URL ?? '' } },
    });
    const runtime = new PrismaClient();
    const YEAR = '2024-2025';
    const scope = { tenantId: tenant, coCode: '01', lcCode: '01', coYear: YEAR };
    const exec = (sql: string, ...args: unknown[]) =>
      withTenant(owner, tenant, (tx: any) => tx.$executeRawUnsafe(sql, tenant, ...args));
    const query = (sql: string, ...args: unknown[]): Promise<any[]> =>
      withTenant(owner, tenant, (tx: any) => tx.$queryRawUnsafe(sql, tenant, ...args));
    const wipe = async () => {
      const tables: any[] = await owner.$queryRawUnsafe(
        `SELECT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
      );
      await withTenant(owner, tenant, async (tx: any) => {
        await tx.$executeRawUnsafe(`SET LOCAL "app.allow_repair_purge"='on'`);
        for (const { table_name } of tables)
          await tx.$executeRawUnsafe(`DELETE FROM "${table_name}" WHERE tenant_id=$1`, tenant);
      });
    };
    beforeAll(() => assertIsolatedTestDatabase());
    beforeEach(async () => {
      await wipe();
      await exec(`INSERT INTO "CO_SET"(tenant_id,"CO_CODE","LOCK_DATE") VALUES($1,'01',NULL)`);
      await exec(
        `INSERT INTO "CO_SET_NEW"(tenant_id,"CO_CODE","LBR_WITH_GHT") VALUES($1,'01','N')`,
      );
      await exec(
        `INSERT INTO "YEAR_MAST"(tenant_id,"CO_CODE","CO_YEAR","OP_DATE","CL_DATE") VALUES($1,'01',$2,'2024-04-01','2025-03-31')`,
        YEAR,
      );
      // SOR: an 'O' Sales Order book; SOI: an 'I' one (old metal legs 07-10, rate-cut leg 11); 510: a Tour Order book.
      await exec(
        `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","BOOK_SNAME","MAIN_BOOK","BOOK_INOUT","CUR_USE","BOOK_TBL_NAME","DATA_TYPE")
         VALUES($1,'01','01','SOR','Sales Order','SORD','SALES ORDER','O','Y','SL_ORD_DATA','A'),
               ($1,'01','01','SOI','Order Booking','SORI','SALES ORDER','I','Y','SL_ORD_DATA','A'),
               ($1,'01','01','510','Tour Order','TUROD','TOUR ORDER','I','Y','SL_ORD_DATA','A')`,
      );
      for (const [book, main, inout] of [
        ['SOR', 'SALES ORDER', 'O'],
        ['SOI', 'SALES ORDER', 'I'],
        ['510', 'TOUR ORDER', 'I'],
      ])
        await exec(
          `INSERT INTO "BOOK_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","SR_NO","AC_CODE","MAIN_BOOK","BOOK_INOUT") VALUES($1,'01','01',$2,1,'CASH',$3,$4)`,
          book,
          main,
          inout,
        );
      await exec(
        `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME")
         VALUES($1,'01','01','PARTY','Order customer'),($1,'01','01','CASH','Cash'),($1,'01','01','BANK1','Bank'),
               ($1,'01','01','CARD1','Card'),($1,'01','01','UPI1','Upi bank'),($1,'01','01','PURCHASE','Gold purchase')`,
      );
      await exec(
        `INSERT INTO "GROUP_MAST"(tenant_id,"CO_CODE","GR_CODE","GR_NAME","PURC_AC") VALUES($1,'01','E1','Gold','PURCHASE')`,
      );
      await exec(
        `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE","PR_CODE") VALUES($1,'01','GL','Gold','G','E1','01')`,
      );
      await exec(
        `INSERT INTO "PRODUCT_MAST"(tenant_id,"CO_CODE","PR_CODE","PR_NAME") VALUES($1,'01','01','Gold product')`,
      );
    });
    afterAll(async () => {
      if (run) await wipe();
      await runtime.$disconnect();
      await owner.$disconnect();
    });
    const line = {
      srNo: 1,
      itCode: 'GL',
      designNo: 'D1',
      designImageId: 'N',
      pcs: 1,
      grossWt: 2,
      netWt: 2,
      touch: 100,
      rate: 100,
      labourAmount: 0,
      labourRate: 0,
      labourPct: 0,
      components: [],
    };
    const input = (coBook: string, extra: Record<string, unknown> = {}) => ({
      scope: { ...scope, coBook },
      vchDate: '2024-07-10',
      vchTime: '11:22:33',
      mainUser: 'clerk',
      acCode: 'PARTY',
      acName: 'Order customer',
      vchDesc: 'refresh check',
      taxRatePct: 0,
      advanceAmount: 1000,
      cashAc: 'CASH',
      lines: [line],
      ...extra,
    });
    const order = (coBook: string, extra: Record<string, unknown> = {}) =>
      createSalesOrder(runtime, input(coBook, extra) as any);
    const gold = {
      itCode: 'GL',
      pcs: 1,
      grossWt: 10.5,
      otherWt: 0.5,
      touch: 91.6,
      rateType: 'F',
      netAmt: 2000,
    };
    const check = () => accountCheck(runtime, 'sales-order', scope, { limit: 100 });
    const all = async () => [
      ...(await check()).vouchers,
      ...(await accountCheck(runtime, 'sales-order', scope, { status: 'match' })).vouchers,
    ];
    const source = () =>
      query(
        `SELECT to_jsonb(t) - 'row_id' r FROM "SL_ORD_DATA" t WHERE tenant_id=$1 ORDER BY "CO_BOOK","VCH_NO"`,
      );

    it.each([
      ['cash advance', 'SOR', {}],
      [
        'cash, cheque and card',
        'SOR',
        {
          chequeAmount: 500,
          bankAc: 'BANK1',
          chequeNo: '000123',
          cardAmount: 300,
          cardAc: 'CARD1',
        },
      ],
      [
        'UPI rows',
        'SOR',
        { upiRows: [{ upiAc: 'UPI1', upiType: 'GPAY', upiId: 'refresh@upi', amount: 250 }] },
      ],
      ['old gold on an O book', 'SOR', { oldMetalRows: [gold] }],
      ['old gold on an I book (legs 07/08)', 'SOI', { oldMetalRows: [gold] }],
      [
        'fine-only old gold on an I book (leg 09)',
        'SOI',
        { oldMetalRows: [{ ...gold, netAmt: 0 }] },
      ],
      [
        'rate cut on an I book (one-sided leg 11, D16)',
        'SOI',
        { rateCutRate: 6000, rateCutFine: 0.3 },
      ],
      ['no tender at all', 'SOR', { advanceAmount: 0 }],
    ])('writer %s checks clean', async (_label, book, extra) => {
      await order(book, extra);
      const before = await source();
      expect((await all()).map((v) => [v.status, v.reason ?? ''])).toEqual([['match', '']]);
      expect(await source()).toEqual(before);
    });

    it('checks a Tour Order with a rate cut clean', async () => {
      await createTourOrder(
        runtime,
        input('510', { advanceAmount: 2500, rateCutRate: 6500, rateCutFine: 0.412 }) as any,
      );
      expect((await all()).map((v) => [v.coBook, v.status, v.reason ?? ''])).toEqual([
        ['510', 'match', ''],
      ]);
    });

    it.each(['AC_DATA', 'ROJ_MEL_DATA'])('detects damaged %s', async (table) => {
      await order('SOR', { chequeAmount: 500, bankAc: 'BANK1', chequeNo: '1' });
      await exec(`DELETE FROM "${table}" WHERE tenant_id=$1 AND substr("LEDR_KEY",22,2)='02'`);
      const [v] = (await check()).vouchers;
      expect(v?.status).toBe('differs');
      expect(v?.tables.map((t) => t.table)).toEqual([table]);
    });

    it('detects a changed amount and refuses apply for this preview-only family', async () => {
      await order('SOR');
      await exec(`UPDATE "AC_DATA" SET "DR_AMT"="DR_AMT"+1 WHERE tenant_id=$1 AND "DR_AMT">0`);
      expect((await check()).vouchers[0]?.status).toBe('differs');
      expect(ACCOUNT_REFRESH_VERIFIED.has('sales-order')).toBe(false);
      const p = await previewRepair(runtime, 'data-refresh-account-sales-order', scope, 'test');
      const before = await query(
        `SELECT to_jsonb(t) r FROM "AC_DATA" t WHERE tenant_id=$1 ORDER BY "LEDR_KEY"`,
      );
      await expect(
        applyRepair(runtime, 'data-refresh-account-sales-order', scope, {
          previewHash: p.previewHash,
          operator: 'test',
          confirmation: 'data-refresh-account-sales-order 01',
          reason: 'must refuse',
        } as any),
      ).rejects.toMatchObject({ code: 'preview-only' });
      expect(
        await query(`SELECT to_jsonb(t) r FROM "AC_DATA" t WHERE tenant_id=$1 ORDER BY "LEDR_KEY"`),
      ).toEqual(before);
    });

    it('a dropped one-sided rate-cut leg is reported', async () => {
      await order('SOI', { rateCutRate: 6000, rateCutFine: 0.3 });
      await exec(`DELETE FROM "AC_DATA" WHERE tenant_id=$1 AND "LD_CODE"='00008'`);
      const [v] = (await check()).vouchers;
      expect(v?.status).toBe('differs');
      expect(v?.tables[0]?.onlyExpected).toHaveLength(1);
    });

    const unverified: Array<[string, string, string]> = [
      ['scheme amount', `UPDATE "SL_ORD_DATA" SET "SCHM_AMT"=10 WHERE tenant_id=$1`, 'scheme'],
      ['UPI disagreement', `UPDATE "SL_ORD_DATA" SET "UPI_AMT"=10 WHERE tenant_id=$1`, 'UPI'],
      [
        'cheque without bank',
        `UPDATE "SL_ORD_DATA" SET "CHQ_AMT"=10,"BANK_AC"='' WHERE tenant_id=$1`,
        'cheque',
      ],
      ['missing party', `UPDATE "SL_ORD_DATA" SET "AC_CODE"='' WHERE tenant_id=$1`, 'party'],
    ];
    it.each(unverified)('%s is unverified and not a repair target', async (_n, sql, reason) => {
      await order('SOR');
      await exec(sql);
      const [v] = (await check()).vouchers;
      expect(v?.status).toBe('unverified');
      expect(v?.reason).toContain(reason);
      expect(
        (await previewRepair(runtime, 'data-refresh-account-sales-order', scope, 'test')).diffs,
      ).toEqual([]);
    });

    it('old gold whose group lost its purchase account is unverified', async () => {
      await order('SOI', { oldMetalRows: [gold] });
      await exec(`UPDATE "GROUP_MAST" SET "PURC_AC"=NULL WHERE tenant_id=$1`);
      expect((await check()).vouchers[0]?.reason).toContain('old metal');
    });

    it('still checks an order of a book retired afterwards (CUR_USE N), as Order_Ledr does', async () => {
      await order('SOR');
      await exec(`UPDATE "BOOK_DATA" SET "CUR_USE"='N' WHERE tenant_id=$1`);
      expect((await all()).map((v) => v.status)).toEqual(['match']);
    });

    it('an order dated before the opening date expects no ledger and no day book (Ac_Ledr.cs:30-57)', async () => {
      await order('SOR', { chequeAmount: 500, bankAc: 'BANK1', chequeNo: '1' });
      await exec(`UPDATE "YEAR_MAST" SET "OP_DATE"='2024-08-01' WHERE tenant_id=$1`);
      const [v] = (await check()).vouchers;
      expect(v?.status).toBe('differs');
      expect(v?.tables.every((t) => t.onlyExpected.length === 0 && t.onlyStored.length > 0)).toBe(
        true,
      );
      await exec(`DELETE FROM "AC_DATA" WHERE tenant_id=$1`);
      await exec(`DELETE FROM "ROJ_MEL_DATA" WHERE tenant_id=$1`);
      expect((await all()).map((v) => v.status)).toEqual(['match']);
    });

    it('keeps the stored wall clock on a non-UTC server', async () => {
      await order('SOR');
      const late = '2024-07-10 23:59:47';
      await exec(`UPDATE "SL_ORD_DATA" SET "VCH_TIME"=$2::timestamp WHERE tenant_id=$1`, late);
      await exec(`UPDATE "AC_DATA" SET "ENTRY_TIME"=$2::timestamp WHERE tenant_id=$1`, late);
      expect((await all()).map((v) => v.status)).toEqual(['match']);
    });
  });
}
