import { PrismaClient, withTenant } from '@datacare/db';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPurchase, editPurchase, getPurchase } from '../../src/modules/purchase/purchase.js';
import { createSale, editSale, getSale } from '../../src/modules/sales/sales.js';
import { stockCheck } from '../../src/modules/utilities/stockRefresh.js';
import { applyStockAreaTx } from '../../src/modules/utilities/stockRefreshApply.js';
import { STOCK_AREAS } from '../../src/modules/utilities/stockRefreshSpecs.js';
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
    /** Every ENTRY_TIME the tenant's stock rows hold, as the database stores it. */
    const entryTimes = async (): Promise<string[]> => {
      const rows: Array<{ d: string }> = await withTenant(owner, tenant, (tx: any) =>
        tx.$queryRawUnsafe(
          `SELECT DISTINCT coalesce(to_char("ENTRY_TIME",'YYYY-MM-DD HH24:MI:SS'),'NULL') AS d FROM "MAIN_STOCK" WHERE tenant_id=$1`,
          tenant,
        ),
      );
      return rows.map((row) => row.d);
    };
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
    return { owner, runtime, scope, exec, entryTimes, wipe, everyVoucher, close };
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
     * The sale writer writes the desktop's stock rows in every cell, ENTRY_TIME included: Sale_Stk copies the line's time
     * (A.VCH_TIME, Ac_Stock.cs:114 and :116) and the web column holds its date (plan B131, WP-X3F), whatever zone the
     * server runs in. The old-gold row keeps the blank table code of Sale_Stk SR_NO 4 (Ac_Stock.cs:117), as the desktop's
     * own save does; a desktop Stock Refresh then gives it the table '001' (MS_UPDATE.cs:3047), a blank it fills, so that
     * cell is `minor`.
     */
    it('matches a sale in every cell, the entry time included, and a sale with old gold but for the blank table code a Stock Refresh fills: Sale_Stk SR_NO 3 and 4', async () => {
      await save();
      await save({
        oldGold: [{ metal: 'G', itCode: 'OG', netWt: 1, touch: 100, rate: 6000, amount: 6000 }],
      });
      const vouchers = await h.everyVoucher('sales');
      expect(vouchers.map((v) => [v.vchNo, v.status, v.storedRows, cells(v)])).toEqual([
        ['00001', 'match', 1, []],
        ['00002', 'minor', 2, ['4/1 TBL_CODE blank']],
      ]);
      expect(vouchers.flatMap((v) => v.changed.map((c) => [c.stored, c.expected]))).toEqual([
        ['', '001'],
      ]);
      // The line's VCH_TIME: the voucher's date and the shop's clock, not the night it was saved on (1 December in India).
      expect(await h.entryTimes()).toEqual([`${y}-06-10 00:53:45`]);
    });

    it('matches a sale billed in cash and one with an unfixed rate', async () => {
      await save({ cashAmt: 200 });
      await save({ rateUnfix: true });
      const vouchers = await h.everyVoucher('sales');
      expect(vouchers.map((v) => [v.status, cells(v)])).toEqual([
        ['match', []],
        ['match', []],
      ]);
    });

    /** MAIN_STOCK ITM_DISC of the tenant's sale stock rows (SR_NO 3), by voucher and line. */
    const itmDisc = async (): Promise<Array<[string, number, string | null]>> => {
      const rows: Array<{ v: string; i: number; d: string | null }> = await withTenant(
        h.owner,
        h.scope.tenantId,
        (tx: any) =>
          tx.$queryRawUnsafe(
            `SELECT "VCH_NO" v,"ISR_NO"::int i,"ITM_DISC" d FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "SR_NO"=3
              ORDER BY "VCH_NO","ISR_NO"`,
            h.scope.tenantId,
          ),
      );
      return rows.map((r) => [r.v, r.i, r.d]);
    };
    const spread = async (): Promise<number[]> => {
      const rows: Array<{ n: string; s: string }> = await withTenant(
        h.owner,
        h.scope.tenantId,
        (tx: any) =>
          tx.$queryRawUnsafe(
            `SELECT "NET_AMT"::text n,"IT_DISC_AMT"::text s FROM "SL_DETL" WHERE tenant_id=$1 ORDER BY "VCH_NO","SR_NO"`,
            h.scope.tenantId,
          ),
      );
      return rows.flatMap((r) => [Number(r.n), Number(r.s)]);
    };
    const applySales = () =>
      withTenant(h.runtime, h.scope.tenantId, (tx: any) =>
        applyStockAreaTx(
          tx,
          STOCK_AREAS.find((a) => a.id === 'sales')!,
          h.scope,
        ),
      );

    /**
     * U25. The desktop SAVE posts the stock (TR_SALE.cs:16127) before it spreads the header discount into
     * SL_DETL.IT_DISC_AMT (:16166-16193), and its SL_DETL insert leaves IT_DISC_AMT at its default 0 (:15376-15489;
     * MS_UPDATE.cs:19797), so Sale_Stk's `A.IT_DISC_AMT + A.DISC_AMT` (Ac_Stock.cs:114) stores the line's own DISC_AMT.
     * A Stock Refresh (Sale_Stk("", ""), MS_UPDATE.cs:2961) reads the spread value and stores IT_DISC_AMT + DISC_AMT.
     *
     * Hand-derived. Line 1: 2 g x 5,000 = 10,000 + labour 2 x 100 = 200 + Oth Amt 50 -> NET 10,250. Line 2: 1 g x 5,000
     * + labour 100 -> NET 5,100. Bill net 15,350, header discount 100: IT_DISC_AMT = Math.Round(NET x 100 / 15,350, 2):
     * 10,250 -> 66.775... = 66.78; 5,100 -> 33.224... = 33.22. Neither line has its own discount, so the save stores 0
     * on both rows; the refresh stores 66.78 and 33.22.
     */
    it('a header discount: the save stores the line discount (0), an edit too, and the Stock Refresh stores the spread', async () => {
      const line2 = { ...line, grossWt: 1, netWt: 1, otherAmount: 0 };
      const created = await save({ cashAmt: 200, discountAmount: 100 }, [line, line2]);
      expect(await spread()).toEqual([10250, 66.78, 5100, 33.22]);
      expect(await itmDisc()).toEqual([
        ['00001', 1, '0'],
        ['00001', 2, '0'],
      ]);
      // An edit deletes and re-inserts SL_DETL before Sale_Stk (TR_SALE.cs:15168), so it stores the same.
      const view: any = await getSale(h.runtime, { ...h.scope, coBook: 'TX' }, created.vchNo);
      await editSale(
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
          cashAmt: 200,
          discountAmount: 100,
        } as any,
        [line, line2] as any,
        created.vchNo,
        view.version,
      );
      expect(await spread()).toEqual([10250, 66.78, 5100, 33.22]);
      expect(await itmDisc()).toEqual([
        ['00001', 1, '0'],
        ['00001', 2, '0'],
      ]);
      // The Stock check names what a desktop Stock Refresh would change, and the rebuild writes it.
      const [v] = await h.everyVoucher('sales');
      expect([
        v!.status,
        v!.changed.map((c) => [c.key, c.col, c.stored, Number(c.expected), c.kind]),
      ]).toEqual([
        'differs',
        [
          ['3/1', 'ITM_DISC', '0', 66.78, 'value'],
          ['3/2', 'ITM_DISC', '0', 33.22, 'value'],
        ],
      ]);
      await applySales();
      expect((await itmDisc()).map(([vch, i, d]) => [vch, i, Number(d)])).toEqual([
        ['00001', 1, 66.78],
        ['00001', 2, 33.22],
      ]);
      const after = await h.everyVoucher('sales');
      expect(after.map((x) => [x.status, cells(x)])).toEqual([['match', []]]);
    });

    /**
     * U25. A line discount (grid column 32 -> SL_DETL.DISC_AMT, TR_SALE.cs:15429) of 20 on a one-line bill with a header
     * discount of 100: the save stores the line's 20; the spread on the only line is Math.Round(NET x 100 / NET, 2) =
     * 100, so the Stock Refresh stores 100 + 20 = 120.
     */
    it('a line discount: the save stores it alone, the Stock Refresh adds the header spread', async () => {
      await save({ cashAmt: 200, discountAmount: 100 }, [{ ...line, discountAmount: 20 }]);
      expect(await itmDisc()).toEqual([['00001', 1, '20']]);
      const [v] = await h.everyVoucher('sales');
      expect(v!.changed.map((c) => [c.key, c.col, c.stored, Number(c.expected)])).toEqual([
        ['3/1', 'ITM_DISC', '20', 120],
      ]);
      await applySales();
      expect((await itmDisc()).map(([vch, i, d]) => [vch, i, Number(d)])).toEqual([
        ['00001', 1, 120],
      ]);
    });

    /** SL_DETL IT_TAX_AMT of the tenant's sale lines, by voucher and line. */
    const lineTax = async (): Promise<number[]> => {
      const rows: Array<{ t: string }> = await withTenant(h.owner, h.scope.tenantId, (tx: any) =>
        tx.$queryRawUnsafe(
          `SELECT "IT_TAX_AMT"::text t FROM "SL_DETL" WHERE tenant_id=$1 ORDER BY "VCH_NO","SR_NO"`,
          h.scope.tenantId,
        ),
      );
      return rows.map((r) => Number(r.t));
    };

    /**
     * U25, Hallmark Sale. TR_SALE_HM's after-save spread writes SL_DETL.IT_TAX_AMT only (TR_SALE_HM.cs:11660-11683) and
     * nothing in the form writes IT_DISC_AMT (no reference in TR_SALE_HM.cs, main or NextDm), so its SL_DETL insert
     * leaves the column at its default 0 (MS_UPDATE.cs:19797). Sale_Stk runs inside the save (TR_SALE_HM.cs:11650) and a
     * Stock Refresh runs it again (MS_UPDATE.cs:2961); both store `A.IT_DISC_AMT + A.DISC_AMT` (Ac_Stock.cs:114) =
     * 0 + DISC_AMT.
     *
     * Hand-derived, the same bill as the Sales Invoice case above: lines NET 10,250 and 5,100, header discount 100.
     * IT_DISC_AMT is 0 on both lines (the Sales Invoice would store 66.78 / 33.22); neither line has its own discount, so
     * ITM_DISC is 0 at the save and 0 + 0 = 0 after the refresh: the Stock check finds a match and the rebuild changes
     * nothing. The tax is still spread, as the Sales Invoice spreads it (TR_SALE_HM.cs:11672-11677 = TR_SALE.cs:16151).
     */
    it('a Hallmark Sale with a header discount: IT_DISC_AMT stays 0, the save and the Stock Refresh store DISC_AMT', async () => {
      const line2 = { ...line, grossWt: 1, netWt: 1, otherAmount: 0 };
      const created = await save({ cashAmt: 200, discountAmount: 100, hallmarkForm: true }, [
        line,
        line2,
      ]);
      expect(await spread()).toEqual([10250, 0, 5100, 0]);
      expect(await itmDisc()).toEqual([
        ['00001', 1, '0'],
        ['00001', 2, '0'],
      ]);
      // The tax spread is the Sales Invoice's: the same bill saved as a Sales Invoice stores the same IT_TAX_AMT.
      await save({ cashAmt: 200, discountAmount: 100 }, [line, line2]);
      const [hm1, hm2, sl1, sl2] = await lineTax();
      expect([hm1, hm2]).toEqual([sl1, sl2]);
      expect(hm1! + hm2!).toBeGreaterThan(0);
      expect(await spread()).toEqual([10250, 0, 5100, 0, 10250, 66.78, 5100, 33.22]);
      // An edit from the Hallmark Sale deletes and re-inserts SL_DETL (TR_SALE_HM.cs:11039): still 0.
      const view: any = await getSale(h.runtime, { ...h.scope, coBook: 'TX' }, created.vchNo);
      await editSale(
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
          cashAmt: 200,
          discountAmount: 100,
          hallmarkForm: true,
        } as any,
        [line, line2] as any,
        created.vchNo,
        view.version,
      );
      expect((await spread()).slice(0, 4)).toEqual([10250, 0, 5100, 0]);
      const vouchers = await h.everyVoucher('sales');
      expect(vouchers.map((v) => [v.vchNo, v.status, cells(v)])).toEqual([
        ['00001', 'match', []],
        ['00002', 'differs', ['3/1 ITM_DISC value', '3/2 ITM_DISC value']],
      ]);
      await applySales();
      expect((await itmDisc()).map(([vch, i, d]) => [vch, i, Number(d)])).toEqual([
        ['00001', 1, 0],
        ['00001', 2, 0],
        ['00002', 1, 66.78],
        ['00002', 2, 33.22],
      ]);
    });

    /**
     * U25, Hallmark Sale with a line discount of 20 (SL_DETL.DISC_AMT) and a header discount of 100: IT_DISC_AMT 0, so
     * the save and the Stock Refresh both store 0 + 20 = 20 (the Sales Invoice's refresh stores 120, above).
     */
    it('a Hallmark Sale line discount: the save and the Stock Refresh store it alone', async () => {
      await save({ cashAmt: 200, discountAmount: 100, hallmarkForm: true }, [
        { ...line, discountAmount: 20 },
      ]);
      expect(await spread()).toEqual([10250, 0]);
      expect(await itmDisc()).toEqual([['00001', 1, '20']]);
      const [v] = await h.everyVoucher('sales');
      expect([v!.status, cells(v!)]).toEqual(['match', []]);
      await applySales();
      expect((await itmDisc()).map(([vch, i, d]) => [vch, i, Number(d)])).toEqual([
        ['00001', 1, 20],
      ]);
    });

    /**
     * U25. A Sales Invoice bill reopened and saved in the Hallmark Sale: TR_SALE_HM deletes and re-inserts SL_DETL
     * (TR_SALE_HM.cs:11039) without IT_DISC_AMT, so the spread the Sales Invoice wrote is gone. Reopened and saved in the
     * Sales Invoice again, TR_SALE spreads it back (TR_SALE.cs:16166-16187).
     */
    it('a Sales Invoice bill saved again in the Hallmark Sale loses its IT_DISC_AMT spread, and gets it back in Sales', async () => {
      const line2 = { ...line, grossWt: 1, netWt: 1, otherAmount: 0 };
      const created = await save({ cashAmt: 200, discountAmount: 100 }, [line, line2]);
      expect(await spread()).toEqual([10250, 66.78, 5100, 33.22]);
      const header = {
        scope: { ...h.scope, coBook: 'TX' },
        mainUser: 'tester',
        acCode: 'CUST',
        acName: 'Synthetic Customer',
        vchDate: `${y}-06-10`,
        taxRatePct: 3,
        taxCode: '10',
        interState: false,
        cashAmt: 200,
        discountAmount: 100,
      };
      const edit = async (hallmarkForm: boolean) => {
        const view: any = await getSale(h.runtime, { ...h.scope, coBook: 'TX' }, created.vchNo);
        await editSale(
          h.runtime,
          { ...header, hallmarkForm } as any,
          [line, line2] as any,
          created.vchNo,
          view.version,
        );
      };
      await edit(true);
      expect(await spread()).toEqual([10250, 0, 5100, 0]);
      await edit(false);
      expect(await spread()).toEqual([10250, 66.78, 5100, 33.22]);
    });

    it('flags a stock row that was changed after the sale was saved', async () => {
      await save();
      await h.exec(`UPDATE "MAIN_STOCK" SET "ITM_FINE"="ITM_FINE"+1 WHERE tenant_id=$1`);
      const [v] = await h.everyVoucher('sales');
      expect(v).toMatchObject({ status: 'differs' });
      expect(cells(v!)).toEqual(['3/1 ITM_FINE value']);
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

      const purchaseInput = {
        scope: { ...h.scope, coBook: 'PUR' },
        acCode: 'SUP',
        vchDate: `${y}-06-10`,
        taxRatePct: 3,
        taxCode: '10',
        interState: false,
      } as any;
      const purchaseLines = (withStock?: string) =>
        [{ itCode: 'G', pcs: 1, netWt: 1, touch: 100, metalAmount: 100, withStock }] as any;
      const save = (withStock?: string) =>
        createPurchase(h.runtime, purchaseInput, purchaseLines(withStock));

      /**
       * With WITH_STOCK Y (TR_PURC.cs:13151-13167) the purchase writer's stock row is the desktop's row in every cell but
       * one: the blank table code of a line typed without one, which a desktop Stock Refresh gives the table '001'
       * (MS_UPDATE.cs:3047), so it is `minor`: an empty cell the desktop would fill, never a match. ITM_DISC is '0' as
       * Purc_Stk writes it at the save and at the refresh alike (Ac_Stock.cs:140; plan U25), ITM_LOT '' as the desktop
       * writes it (WP-T1); ENTRY_TIME is the line's time (A.VCH_TIME, Ac_Stock.cs:140; plan B131).
       */
      const minorPurchase = async () => {
        const vouchers = await h.everyVoucher('purchase');
        expect(
          vouchers.map((v) => [v.status, v.storedRows, v.changed.map((c) => `${c.col} ${c.kind}`)]),
          JSON.stringify(vouchers),
        ).toEqual([['minor', 1, ['TBL_CODE blank']]]);
        expect(await h.entryTimes()).toEqual([`${y}-06-10 00:53:45`]);
        const disc: Array<{ d: string | null }> = await withTenant(
          h.owner,
          h.scope.tenantId,
          (tx: any) =>
            tx.$queryRawUnsafe(
              `SELECT "ITM_DISC" d FROM "MAIN_STOCK" WHERE tenant_id=$1`,
              h.scope.tenantId,
            ),
        );
        expect(disc.map((r) => r.d)).toEqual(['0']);
      };
      it('differs from a purchase line the way the desktop saves it only in one empty cell: WITH_STOCK Y', async () => {
        await save('Y');
        await minorPurchase();
      });

      /**
       * B130 (WP-T1): a blank WITH_STOCK cell is saved 'Y' as the desktop saves it (TR_PURC.cs:13151-13155), so the voucher
       * checks the same as one typed Y: no extra stock row against the desktop's rebuild (Purc_Stk, Ac_Stock.cs:140-141).
       */
      it('a purchase line saved with a blank WITH_STOCK checks like WITH_STOCK Y', async () => {
        await save();
        await minorPurchase();
      });

      /** U25: an edit re-runs Purc_Stk (TR_PURC.cs:13667-13682), which writes ITM_DISC 0 again (Ac_Stock.cs:140). */
      it('an edited purchase keeps ITM_DISC 0', async () => {
        const created = await save('Y');
        const view: any = await getPurchase(h.runtime, purchaseInput.scope, created.vchNo);
        await editPurchase(
          h.runtime,
          purchaseInput,
          purchaseLines('Y'),
          created.vchNo,
          view.version,
        );
        await minorPurchase();
      });
    },
  );
}
