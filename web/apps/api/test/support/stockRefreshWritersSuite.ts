import { PrismaClient, withTenant } from '@datacare/db';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPurchase } from '../../src/modules/purchase/purchase.js';
import { createSale } from '../../src/modules/sales/sales.js';
import { stockCheck } from '../../src/modules/utilities/stockRefresh.js';
import { assertIsolatedTestDatabase } from './isolatedDatabase.js';

/**
 * The web's own writers against the desktop's stock builders (Ac_Stock.cs). A voucher saved through `createSale` or
 * `createPurchase` is checked with the Stock check, with no tolerance: every cell that is not the desktop's is named here
 * with its desktop line, so it can be settled (a writer fix, or a recorded adaptation in
 * docs/handbook/web/desktop-adaptations.md). Run with the API process in UTC and in Asia/Kolkata, on a frozen clock.
 */
export function stockWriterSuite(prefix: string): void {
  const run = process.env.RUN_DB_INTEGRITY_TESTS === '1';
  // The clock is frozen (below), never read: 00:53 on 1 December 2026 in India, still 30 November in UTC.
  const FROZEN = new Date('2026-11-30T19:23:45.678Z');
  const y = 2026;
  const YEAR = `${y}-${y + 1}`;

  function harness(tenant: string) {
    const owner = new PrismaClient({
      datasources: { db: { url: process.env.MIGRATE_DATABASE_URL ?? '' } },
    });
    const runtime = new PrismaClient();
    const scope = { tenantId: tenant, coCode: '01', lcCode: '01', coYear: YEAR };
    const exec = (sql: string, ...args: unknown[]) =>
      withTenant(owner, tenant, (tx: any) => tx.$executeRawUnsafe(sql, tenant, ...args));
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
    const everyVoucher = async (area: string) => {
      const pages = await Promise.all(
        ['match', 'minor', 'differs', 'missing', 'orphan', 'unverified'].map((status) =>
          stockCheck(runtime, area, scope, { status, limit: 100 }),
        ),
      );
      return pages.flatMap((p) => p.vouchers);
    };
    const close = async () => {
      await wipe();
      await runtime.$disconnect();
      await owner.$disconnect();
    };
    return { owner, runtime, scope, exec, wipe, everyVoucher, close };
  }

  (run ? describe : describe.skip)('Stock check of vouchers saved by the web sale writer', () => {
    const h = harness(`${prefix}-sale`);
    beforeAll(() => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(FROZEN);
      assertIsolatedTestDatabase();
    });
    beforeEach(async () => {
      await h.wipe();
      const { exec, scope } = h;
      await exec(`INSERT INTO "CO_SET"(tenant_id,"CO_CODE") VALUES ($1,'01')`);
      await exec(
        `INSERT INTO "YEAR_MAST"(tenant_id,"CO_CODE","CO_YEAR","OP_DATE","CL_DATE") VALUES ($1,'01',$2,$3,$4)`,
        scope.coYear,
        `${y}-04-01`,
        `${y + 1}-03-31`,
      );
      await exec(
        `INSERT INTO "CO_SET_NEW"(tenant_id,"CO_CODE","SL_TDS_TAX","SALES_WITH_HMTAX","TOT_AMT_ROF") VALUES ($1,'01','N','Y',0)`,
      );
      await exec(
        `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GST_TYPE")
       VALUES ($1,'01','01','CUST','Synthetic Customer','L')`,
      );
      await exec(
        `INSERT INTO "GROUP_MAST"(tenant_id,"CO_CODE","GR_CODE","SALE_AC","PURC_AC")
       VALUES ($1,'01','G01','SALEAC',NULL),($1,'01','G03',NULL,'OGPURC')`,
      );
      await exec(
        `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE")
       VALUES ($1,'01','G','Gold','G','G01'),($1,'01','OG','Old Gold','G','G03')`,
      );
      await exec(
        `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","BOOK_SNAME","MAIN_BOOK","BOOK_INOUT","CUR_USE","BOOK_TBL_NAME","BOOK_TYPE","ITM_TYPE")
       VALUES ($1,'01','01','TX','TX','TX','SALES','O','Y','SL_DATA','T','G')`,
      );
      for (const [i, ac] of ['CTRL', 'CASH', 'KASAR', 'ADVANCE', 'DISCAC'].entries())
        await exec(
          `INSERT INTO "BOOK_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","SR_NO","AC_CODE","MAIN_BOOK","BOOK_INOUT") VALUES ($1,'01','01','TX',$2,$3,'SALES','O')`,
          i + 1,
          ac,
        );
      await exec(
        `INSERT INTO "TAX_MAST"(tenant_id,"CO_CODE","TAX_CODE","SR_NO","TAX_GROUP","TAX_PRC","TAX_AC")
       VALUES ($1,'01','10',0,'GST',3,'GSTLED'),($1,'01','10',1,'SGST',1.5,'GSTLED'),($1,'01','10',2,'CGST',1.5,'GSTLED'),($1,'01','10',3,'IGST',3,'GSTLED')`,
      );
      await exec(
        `INSERT INTO "SRNO_MAST"(tenant_id,"CO_CODE","LC_CODE","VCH_SRNO","TAG_SRNO") VALUES ($1,'01','01',0,0)`,
      );
    });
    afterAll(async () => {
      await h.close();
      vi.useRealTimers();
    });

    const line = {
      itCode: 'G',
      pcs: 1,
      grossWt: 2,
      netWt: 2,
      touch: 90,
      rate: 5000,
      labourType: 'per_gram',
      labourRate: 100,
      otherAmount: 50,
    };
    const save = (overrides: Record<string, any> = {}, lines: any[] = [line]) =>
      createSale(
        h.runtime,
        {
          scope: { ...h.scope, coBook: 'TX' },
          mainUser: 'tester',
          acCode: 'CUST',
          acName: 'Synthetic Customer',
          vchDate: `${y}-06-10`,
          taxRatePct: 3,
          taxCode: '10',
          interState: false,
          ...overrides,
        } as any,
        lines,
      );

    /** `3/1 ENTRY_TIME entry-time`: one cell of one stock row that is not the desktop's, as the check names it. */
    const cells = (v: { changed: Array<{ key: string; col: string; kind: string }> }) =>
      v.changed.map((c) => `${c.key} ${c.col} ${c.kind}`);

    /**
     * The sale writer writes the desktop's stock rows in every cell except ENTRY_TIME. The desktop copies the voucher's
     * time (A.VCH_TIME, Ac_Stock.cs:115; the web column holds the date), the web writer leaves it empty: plan B131, which the
     * sale writer's owner (WP-T3) fixes. Until then every web sale is `minor` here. The old-gold row also keeps the blank
     * table code of Sale_Stk SR_NO 4 (Ac_Stock.cs:117), as the desktop's own save does; a desktop Stock Refresh then
     * gives it the table '001' (MS_UPDATE.cs:3047), a blank it fills, so that cell is `minor` too.
     */
    it('differs from a sale and a sale with old gold only in the entry time (plan B131) and a blank table code: Sale_Stk SR_NO 3 and 4', async () => {
      await save();
      await save({
        oldGold: [{ metal: 'G', itCode: 'OG', netWt: 1, touch: 100, rate: 6000, amount: 6000 }],
      });
      const vouchers = await h.everyVoucher('sales');
      expect(vouchers.map((v) => [v.vchNo, v.status, v.storedRows, cells(v)])).toEqual([
        ['00001', 'minor', 1, ['3/1 ENTRY_TIME entry-time']],
        [
          '00002',
          'minor',
          2,
          ['3/1 ENTRY_TIME entry-time', '4/1 TBL_CODE blank', '4/1 ENTRY_TIME entry-time'],
        ],
      ]);
      // The desktop's value is the voucher's date, whatever zone the server runs in.
      expect(vouchers.flatMap((v) => v.changed.map((c) => [c.stored, c.expected]))).toEqual([
        [null, `${y}-06-10`],
        [null, `${y}-06-10`],
        ['', '001'],
        [null, `${y}-06-10`],
      ]);
    });

    it('differs from a sale billed in cash, with a discount, and one with an unfixed rate only in the entry time', async () => {
      await save({ cashAmt: 200, discountAmount: 100 });
      await save({ rateUnfix: true });
      const vouchers = await h.everyVoucher('sales');
      expect(vouchers.map((v) => [v.status, cells(v)])).toEqual([
        ['minor', ['3/1 ENTRY_TIME entry-time']],
        ['minor', ['3/1 ENTRY_TIME entry-time']],
      ]);
    });

    it('flags a stock row that was changed after the sale was saved', async () => {
      await save();
      await h.exec(`UPDATE "MAIN_STOCK" SET "ITM_FINE"="ITM_FINE"+1 WHERE tenant_id=$1`);
      const [v] = await h.everyVoucher('sales');
      expect(v).toMatchObject({ status: 'differs' });
      // A real difference stays a difference beside the known entry-time gap.
      expect(v!.changed.filter((c) => c.kind === 'value').map((c) => c.col)).toEqual(['ITM_FINE']);
      expect(cells(v!)).toContain('3/1 ENTRY_TIME entry-time');
    });
  });

  (run ? describe : describe.skip)(
    'Stock check of vouchers saved by the web purchase writer',
    () => {
      const h = harness(`${prefix}-purc`);
      beforeAll(() => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(FROZEN);
        assertIsolatedTestDatabase();
      });
      beforeEach(async () => {
        await h.wipe();
        const { exec, scope } = h;
        await exec(
          `INSERT INTO "CO_SET"(tenant_id,"CO_CODE","PURC_WITH_LBR") VALUES ($1,'01','Y')`,
        );
        await exec(
          `INSERT INTO "YEAR_MAST"(tenant_id,"CO_CODE","CO_YEAR","OP_DATE","CL_DATE") VALUES ($1,'01',$2,$3,$4)`,
          scope.coYear,
          `${y}-04-01`,
          `${y + 1}-03-31`,
        );
        await exec(
          `INSERT INTO "CO_SET_NEW"(tenant_id,"CO_CODE","PR_TDS_TAX","PURC_WITH_HMTAX","TOT_AMT_ROF") VALUES ($1,'01','N','Y',0)`,
        );
        await exec(
          `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GST_TYPE") VALUES ($1,'01','01','SUP','Synthetic Supplier','L')`,
        );
        await exec(
          `INSERT INTO "GROUP_MAST"(tenant_id,"CO_CODE","GR_CODE","PURC_AC") VALUES ($1,'01','G01','PURAC')`,
        );
        await exec(
          `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE") VALUES ($1,'01','G','Gold','G','G01')`,
        );
        await exec(
          `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","BOOK_SNAME","MAIN_BOOK","BOOK_INOUT","CUR_USE","BOOK_TBL_NAME","ITM_TYPE","BOOK_TYPE") VALUES ($1,'01','01','PUR','PUR','PUR','PURCHASE','I','Y','PR_DATA','A','T')`,
        );
        for (const [i, ac] of ['CTRL', 'CASH', 'ROUND', 'LABOUR', 'DISCOUNT'].entries())
          await exec(
            `INSERT INTO "BOOK_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","SR_NO","AC_CODE","MAIN_BOOK","BOOK_INOUT") VALUES ($1,'01','01','PUR',$2,$3,'PURCHASE','I')`,
            i + 1,
            ac,
          );
        await exec(
          `INSERT INTO "TAX_MAST"(tenant_id,"CO_CODE","TAX_CODE","SR_NO","TAX_GROUP","TAX_PRC","TAX_AC") VALUES ($1,'01','10',0,'N',3,'GST'),($1,'01','10',1,'SGST',1.5,'SGST'),($1,'01','10',2,'CGST',1.5,'CGST'),($1,'01','10',3,'IGST',3,'IGST')`,
        );
        await exec(
          `INSERT INTO "SRNO_MAST"(tenant_id,"CO_CODE","LC_CODE","VCH_SRNO","TAG_SRNO") VALUES ($1,'01','01',0,0)`,
        );
      });
      afterAll(async () => {
        await h.close();
        vi.useRealTimers();
      });

      const save = (withStock?: string) =>
        createPurchase(
          h.runtime,
          {
            scope: { ...h.scope, coBook: 'PUR' },
            acCode: 'SUP',
            vchDate: `${y}-06-10`,
            taxRatePct: 3,
            taxCode: '10',
            interState: false,
          } as any,
          [{ itCode: 'G', pcs: 1, netWt: 1, touch: 100, metalAmount: 100, withStock }] as any,
        );

      /**
       * With WITH_STOCK Y (TR_PURC.cs:13151-13167) the purchase writer's stock row is the desktop's row in every cell but four:
       * ENTRY_TIME (plan B131, as for sales), ITM_LOT and ITM_DISC, which the writer leaves empty where the desktop writes
       * '' and '0' (plan U25, owned by WP-T1), and the blank table code of a line typed without one, which a desktop Stock
       * Refresh gives the table '001' (MS_UPDATE.cs:3047). Each is `minor`: an empty cell the desktop would fill, never a match.
       */
      it('differs from a purchase line the way the desktop saves it only in four empty cells: WITH_STOCK Y', async () => {
        await save('Y');
        const vouchers = await h.everyVoucher('purchase');
        expect(
          vouchers.map((v) => [v.status, v.storedRows, v.changed.map((c) => `${c.col} ${c.kind}`)]),
          JSON.stringify(vouchers),
        ).toEqual([
          [
            'minor',
            1,
            ['TBL_CODE blank', 'ENTRY_TIME entry-time', 'ITM_LOT blank', 'ITM_DISC blank'],
          ],
        ]);
      });

      /**
       * FINDING (plan B130, WP-T1 owns purchase.ts): the desktop writes WITH_STOCK 'Y' when the grid cell is blank
       * (TR_PURC.cs:13151-13167) and Purc_Stk builds a stock row only for 'Y' (Ac_Stock.cs:141); the web stores NULL for a
       * blank cell and still posts the stock row. The check says so, as it should: the voucher differs from the
       * desktop's rebuild by one row.
       */
      it('lists the stock row the web posts for a purchase line saved with a blank WITH_STOCK', async () => {
        await save();
        const [v] = await h.everyVoucher('purchase');
        expect(v).toMatchObject({
          status: 'differs',
          onlyStored: ['1/1'],
          onlyExpected: [],
          storedRows: 1,
        });
      });
    },
  );
}
