import { PrismaClient, withTenant } from '@datacare/db';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  deleteOrderCancel,
  editOrderCancel,
  getOrderCancel,
  postOrderCancel,
} from '../../src/modules/sales/orderCancel.js';
import { REMARKS_ID } from '../../src/modules/utilities/accountFollowUps.js';
import {
  accountCheck,
  ACCOUNT_REFRESH_VERIFIED,
  NOTHING_POSTED,
} from '../../src/modules/utilities/accountRefresh.js';
import { previewRepair } from '../../src/modules/utilities/dataRepair.js';
import { proveAccountRepair } from './accountRefreshApply.js';
import { assertIsolatedTestDatabase } from './isolatedDatabase.js';

/**
 * Order Cancel account check (Order_Adj_Ledr Ac_Ledr.cs:928-937, Order_Adj_Rojmel Ac_Rojmel.cs:392-400): vouchers saved
 * through the writer check clean, damaged postings differ, what the stored rows cannot settle is unverified, and the
 * apply is refused while the family is preview-only. No replay claim.
 */
export function orderCancelRefreshSuite(tenant: string) {
  const run = process.env.RUN_DB_INTEGRITY_TESTS === '1';
  (run ? describe : describe.skip)(`Order Cancel account preview ${tenant}`, () => {
    const owner = new PrismaClient({
      datasources: { db: { url: process.env.MIGRATE_DATABASE_URL ?? '' } },
    });
    const runtime = new PrismaClient();
    const YEAR = '2024-2025';
    const scope = { tenantId: tenant, coCode: '01', lcCode: '00', coYear: YEAR };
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
      await exec(`INSERT INTO "CO_SET"(tenant_id,"CO_CODE") VALUES ($1,'01')`);
      await exec(
        `INSERT INTO "YEAR_MAST"(tenant_id,"CO_CODE","CO_YEAR","OP_DATE","CL_DATE") VALUES ($1,'01',$2,'2024-04-01','2025-03-31')`,
        YEAR,
      );
      for (const [code, name] of [
        ['CUSTA', 'ORDER CUSTOMER A'],
        ['CUSTB', 'ORDER CUSTOMER B'],
        ['00001', 'CASH ON HAND'],
        ['CASH2', 'SECOND CASH'],
        ['BANK', 'HDFC BANK'],
        ['KASAR', 'KASAR JAVK A/C'],
        ['KASAR2', 'OTHER KASAR'],
      ])
        await exec(
          `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GST_TYPE") VALUES ($1,'01','00',$2,$3,'L')`,
          code,
          name,
        );
      await exec(
        `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","BOOK_SNAME","MAIN_BOOK","BOOK_INOUT","CUR_USE","BOOK_TBL_NAME")
         VALUES ($1,'01','00','SOR','Sales Order','SORD','SALES ORDER','O','Y','SL_ORD_DATA'),
                ($1,'01','00','ORC','Order Cancel','SADJ','ORDER CANCEL','O','Y','SL_ORD_ADJ')`,
      );
      await exec(
        `INSERT INTO "BOOK_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","SR_NO","AC_CODE","MAIN_BOOK","BOOK_INOUT")
         VALUES ($1,'01','00','ORC',1,'00001','ORDER CANCEL','O'),($1,'01','00','ORC',2,'KASAR','ORDER CANCEL','O')`,
      );
      for (const [no, ac, name, adv] of [
        ['00007', 'CUSTA', 'ORDER CUSTOMER A', 1000],
        ['00008', 'CUSTB', 'ORDER CUSTOMER B', 2000],
      ] as const)
        await exec(
          `INSERT INTO "SL_ORD_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","HD_VCH_NO","AC_CODE","AC_NAME","ADV_AMT","TOT_AMT")
           VALUES ($1,'01','00',$2,'SOR',$3,'2024-04-10',$3,$4,$5,$6,5000)`,
          YEAR,
          no,
          ac,
          name,
          adv,
        );
    });
    afterAll(async () => {
      if (run) await wipe();
      await runtime.$disconnect();
      await owner.$disconnect();
    });
    const cancel = (rows: any[]) =>
      postOrderCancel(runtime, {
        scope: { ...scope, coBook: 'ORC' },
        rows,
        vchDate: '2024-05-01',
        mainUser: 'clerk',
        empCode: '',
      });
    const rowA = {
      ordNo: '00007',
      ordYear: YEAR,
      ordBook: 'SOR',
      adjAmt: 1000,
      kasarAmt: 100,
      paidAc: '00001',
      itDesc: 'dropped',
    };
    const rowB = {
      ordNo: '00008',
      ordYear: YEAR,
      ordBook: 'SOR',
      adjAmt: 1500,
      kasarAmt: 0,
      paidAc: 'BANK',
    };
    const check = () => accountCheck(runtime, 'order-cancel', scope, { limit: 100 });
    const all = async () => [
      ...(await check()).vouchers,
      ...(await accountCheck(runtime, 'order-cancel', scope, { status: 'match' })).vouchers,
    ];
    const source = () =>
      query(
        `SELECT to_jsonb(t) - 'row_id' r FROM "SL_ORD_ADJ" t WHERE tenant_id=$1 ORDER BY "CO_BOOK","VCH_NO","SR_NO"`,
      );

    it.each([
      ['cash refund with kasar', [rowA]],
      ['bank refund (its day-book row is kept)', [rowB]],
      ['two orders, cash and bank', [rowA, rowB]],
      ['kasar only', [{ ...rowA, kasarAmt: 1000 }]],
    ])('writer %s checks clean', async (_label, rows) => {
      await cancel(rows);
      const before = await source();
      const vouchers = await all();
      expect(vouchers.map((v) => [v.status, v.reason ?? ''])).toEqual([['match', '']]);
      expect((await check()).summary).toMatchObject({ total: 1, match: 1 });
      expect(await source()).toEqual(before);
    });

    /**
     * Vch_Remark, line-table branch (Ac_Tax.cs:707): TR_SL_ORD_ADJ writes no REMARK_DATA row; on the desktop only Data
     * Refresh > Account does (MS_UPDATE.cs:2354-2379). The web has no Data Refresh (owner decision, 2 Jan 2027), so the
     * save writes one row per described line, the edit rewrites them and the delete removes them.
     */
    it("a line's description is the ledger remark from the save on, through edit and delete", async () => {
      const remarks = () =>
        query(
          `SELECT btrim("VCH_NO") v,"SR_NO"::int sr,"VCH_DATE"::date::text d,"AC_CODE" ac,"AC_NAME" n,"MAIN_BOOK" m,
                  "VCH_REMARK" r FROM "REMARK_DATA" WHERE tenant_id=$1 ORDER BY 1,2`,
        );
      const clean = async () =>
        expect((await previewRepair(runtime, REMARKS_ID, scope, 'test')).diffs).toEqual([]);
      const voucherScope = { ...scope, coBook: 'ORC' };
      const { vchNo } = await cancel([rowA, { ...rowB, itDesc: 'bank back' }]);
      const vch = String(vchNo).padStart(5, '0');
      expect(await remarks()).toEqual([
        {
          v: vch,
          sr: 1,
          d: '2024-05-01',
          ac: 'CUSTA',
          n: 'ORDER CUSTOMER A',
          m: 'ORDER CANCEL',
          r: 'dropped',
        },
        {
          v: vch,
          sr: 2,
          d: '2024-05-01',
          ac: 'CUSTB',
          n: 'ORDER CUSTOMER B',
          m: 'ORDER CANCEL',
          r: 'bank back',
        },
      ]);
      await clean();
      const opened: any = await getOrderCancel(runtime, voucherScope, vchNo);
      await editOrderCancel(
        runtime,
        {
          scope: voucherScope,
          rows: [{ ...rowA, itDesc: 'changed' }],
          vchDate: '2024-05-01',
          mainUser: 'clerk',
          empCode: '',
          expectedVersion: opened.version,
        },
        vchNo,
      );
      expect((await remarks()).map((row: any) => [row.sr, row.r])).toEqual([[1, 'changed']]);
      await clean();
      const reopened: any = await getOrderCancel(runtime, voucherScope, vchNo);
      await deleteOrderCancel(runtime, {
        scope: voucherScope,
        vchNo,
        expectedVersion: reopened.version,
      });
      expect(await remarks()).toEqual([]);
      await clean();
    });

    describe("B289: a cancel book without account slots, as the desktop's own (081)", () => {
      beforeEach(async () => {
        await exec(`DELETE FROM "BOOK_DETL" WHERE tenant_id=$1`);
        await exec(
          `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GST_TYPE") VALUES ($1,'01','00','00042','KASAR A/C','L')`,
        );
      });
      it('a cancel posts kasar to 00042 and leaves the cash refund row out of the day book', async () => {
        await cancel([rowA, rowB]);
        const legs = await query(
          `SELECT right(rtrim("LEDR_KEY"),3) k,"AC_CODE" ac,"DR_AMT"::float8 dr,"CR_AMT"::float8 cr FROM "AC_DATA"
            WHERE tenant_id=$1 AND "AC_CODE" IN ('00001','00042') ORDER BY k`,
        );
        expect(legs).toEqual([
          { k: '102', ac: '00001', dr: 0, cr: 900 },
          { k: '104', ac: '00042', dr: 0, cr: 100 },
        ]);
        const dayBook = await query(
          `SELECT "AC_CODE" ac FROM "ROJ_MEL_DATA" WHERE tenant_id=$1 AND "AC_CODE" IN ('00001','00042','BANK') ORDER BY ac`,
        );
        expect(dayBook).toEqual([{ ac: '00042' }, { ac: 'BANK' }]);
        expect((await all()).map((v) => [v.status, v.reason ?? ''])).toEqual([['match', '']]);
      });
      it('a desktop voucher with SR_NO 0 checks clean, a negative kasar too', async () => {
        await cancel([{ ...rowA, kasarAmt: -200 }]);
        await exec(`UPDATE "SL_ORD_ADJ" SET "SR_NO"=0 WHERE tenant_id=$1`);
        // The ledger key ends in STR(SR_NO) and the leg, the day-book key in STR(SR_NO).
        await exec(
          `UPDATE "AC_DATA" SET "LEDR_KEY"=regexp_replace("LEDR_KEY",' 1([0-9]{2})$',' 0\\1') WHERE tenant_id=$1`,
        );
        await exec(
          `UPDATE "ROJ_MEL_DATA" SET "LEDR_KEY"=regexp_replace("LEDR_KEY",' 1$',' 0') WHERE tenant_id=$1`,
        );
        expect((await all()).map((v) => [v.status, v.reason ?? '', v.tables])).toEqual([
          ['match', '', []],
        ]);
      });
      it('without the account 00042 a kasar is refused and nothing is written', async () => {
        await exec(`DELETE FROM "AC_MAST" WHERE tenant_id=$1 AND "AC_CODE"='00042'`);
        await expect(cancel([rowA])).rejects.toThrow(/kasar/i);
        expect(await source()).toEqual([]);
      });
    });

    it.each(['AC_DATA', 'ROJ_MEL_DATA'])('detects damaged %s', async (table) => {
      await cancel([rowA, rowB]);
      await exec(`DELETE FROM "${table}" WHERE tenant_id=$1 AND right(rtrim("LEDR_KEY"),1)='1'`);
      const [v] = (await check()).vouchers;
      expect(v?.status).toBe('differs');
      expect(v?.tables.map((t) => t.table)).toEqual([table]);
    });

    it('detects a changed amount', async () => {
      await cancel([rowA]);
      await exec(`UPDATE "AC_DATA" SET "DR_AMT"="DR_AMT"+1 WHERE tenant_id=$1 AND "DR_AMT">0`);
      const [v] = (await check()).vouchers;
      expect(v?.status).toBe('differs');
      expect(v?.tables[0]?.changed.map((c) => c.col)).toEqual(['DR_AMT', 'DR_AMT']);
      expect(ACCOUNT_REFRESH_VERIFIED.has('order-cancel')).toBe(true);
    });

    it('the repair leaves right vouchers alone and puts damaged ones back', async () => {
      await cancel([rowA]);
      await proveAccountRepair({
        runtime,
        owner,
        scope,
        family: 'order-cancel',
        damage: async () => {
          await exec(
            `UPDATE "AC_DATA" SET "DR_AMT"="DR_AMT"+1 WHERE tenant_id=$1 AND "DR_AMT">0
               AND "VCH_NO"=(SELECT min("VCH_NO") FROM "AC_DATA" WHERE tenant_id=$1)`,
          );
          await exec(`DELETE FROM "ROJ_MEL_DATA" WHERE tenant_id=$1`);
        },
      });
    });

    it('a voucher with missing postings is reported missing', async () => {
      await cancel([rowA]);
      await exec(`DELETE FROM "AC_DATA" WHERE tenant_id=$1`);
      await exec(`DELETE FROM "ROJ_MEL_DATA" WHERE tenant_id=$1`);
      const lost = (await check()).vouchers[0]!;
      expect(lost.status).toBe('missing');
      // B297: a desktop save that broke off looks the same as lost postings, so the operator is told before Apply.
      expect(lost.warnings).toEqual([NOTHING_POSTED]);
    });

    it('a voucher with some of its postings carries no such warning', async () => {
      await cancel([rowA]);
      await exec(`DELETE FROM "ROJ_MEL_DATA" WHERE tenant_id=$1`);
      const part = (await check()).vouchers[0]!;
      expect([part.status, part.warnings]).toEqual(['differs', undefined]);
    });

    const unverified: Array<[string, string, string]> = [
      [
        'kasar slot changed after the save',
        `UPDATE "BOOK_DETL" SET "AC_CODE"='KASAR2' WHERE tenant_id=$1 AND "SR_NO"=2`,
        'configuration drift: kasar',
      ],
      [
        'kasar slot removed',
        `DELETE FROM "BOOK_DETL" WHERE tenant_id=$1 AND "SR_NO"=2`,
        'kasar account not settled',
      ],
      [
        'refund without its account',
        `UPDATE "SL_ORD_ADJ" SET "PAID_AC"='' WHERE tenant_id=$1`,
        'paid account',
      ],
      [
        'rows of one voucher disagree on the time',
        `UPDATE "SL_ORD_ADJ" SET "VCH_TIME"="VCH_TIME"+interval '1 minute' WHERE tenant_id=$1 AND "SR_NO"=2`,
        'rows disagree',
      ],
    ];
    it.each(unverified)('%s is unverified and not a repair target', async (_n, sql, reason) => {
      await cancel([rowA, rowB]);
      await exec(sql);
      const [v] = (await check()).vouchers;
      expect(v?.status).toBe('unverified');
      expect(v?.reason).toContain(reason);
      expect(
        (await previewRepair(runtime, 'data-refresh-account-order-cancel', scope, 'test')).diffs,
      ).toEqual([]);
    });

    it('still checks a voucher of a book retired afterwards (CUR_USE N), as Order_Adj_Ledr does', async () => {
      await cancel([rowA]);
      await exec(`UPDATE "BOOK_DATA" SET "CUR_USE"='N' WHERE tenant_id=$1 AND "CO_BOOK"='ORC'`);
      expect((await all()).map((v) => v.status)).toEqual(['match']);
    });

    // Ac_Rojmel.cs:396 leaves out the refund row for PAID_AC = '00001' (a literal); the writer leaves it out for slot 1.
    it('a cancel book whose slot 1 is not 00001 is unverified when a refund names either account', async () => {
      await exec(
        `UPDATE "BOOK_DETL" SET "AC_CODE"='CASH2' WHERE tenant_id=$1 AND "CO_BOOK"='ORC' AND "SR_NO"=1`,
      );
      await cancel([{ ...rowA, paidAc: 'CASH2' }]);
      const [v] = (await check()).vouchers;
      expect([v?.status, v?.reason]).toEqual(['unverified', expect.stringContaining('00001')]);
    });

    it('a cancel book whose slot 1 is not 00001 still checks a bank refund', async () => {
      await exec(
        `UPDATE "BOOK_DETL" SET "AC_CODE"='CASH2' WHERE tenant_id=$1 AND "CO_BOOK"='ORC' AND "SR_NO"=1`,
      );
      await cancel([rowB]);
      expect((await all()).map((v) => v.status)).toEqual(['match']);
    });

    it('a voucher dated before the opening date expects its ledger and no day book (Ac_Rojmel.cs:392-400)', async () => {
      await cancel([rowA]);
      await exec(`UPDATE "YEAR_MAST" SET "OP_DATE"='2024-06-01' WHERE tenant_id=$1`);
      const [v] = (await check()).vouchers;
      // The desktop's rebuild would drop the day book; the web leaves the voucher alone.
      expect([v?.status, v?.reason]).toEqual([
        'unverified',
        expect.stringContaining('dated before the year opens'),
      ]);
      await exec(`DELETE FROM "ROJ_MEL_DATA" WHERE tenant_id=$1`);
      expect((await all()).map((v) => v.status)).toEqual(['match']);
    });

    it('keeps the stored wall clock on a non-UTC server', async () => {
      await cancel([rowA]);
      const late = '2024-05-01 23:59:47';
      await exec(`UPDATE "SL_ORD_ADJ" SET "VCH_TIME"=$2::timestamp WHERE tenant_id=$1`, late);
      await exec(`UPDATE "AC_DATA" SET "ENTRY_TIME"=$2::timestamp WHERE tenant_id=$1`, late);
      expect((await all()).map((v) => v.status)).toEqual(['match']);
    });

    it('a broken builder variant would fail: a swapped leg side is reported', async () => {
      await cancel([rowA]);
      await exec(
        `UPDATE "AC_DATA" SET "DR_AMT"="CR_AMT","CR_AMT"="DR_AMT" WHERE tenant_id=$1 AND right(rtrim("LEDR_KEY"),2)='04'`,
      );
      expect((await check()).vouchers[0]?.status).toBe('differs');
    });
  });
}
