import { PrismaClient, withTenant } from '@datacare/db';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import '../../src/modules/utilities/dataRefreshOps.js';
import { applyRepair, previewRepair } from '../../src/modules/utilities/dataRepair.js';
import {
  buildAreaRowsTx,
  stockCheck,
  stockSettingsTx,
  TARGET_COLUMNS,
} from '../../src/modules/utilities/stockRefresh.js';
import { STOCK_AREAS } from '../../src/modules/utilities/stockRefreshSpecs.js';
import { assertIsolatedTestDatabase } from './isolatedDatabase.js';
import { diffTenant, snapshotTenant } from './tenantSnapshot.js';

/**
 * Data Refresh > Stock check (WP-D3, G47), as a suite run once with the API process in UTC and once in Asia/Kolkata.
 *
 * The expected stock rows of the sales and purchase cases are derived by hand from the SELECT lists of Ac_Stock.cs
 * (Sale_Stk :114-117, Purc_Stk :141-143), never from the check's own output, so those cases prove the check reads the
 * desktop's builder and not itself. The "every area" cases below them are smoke tests: they take the rows from the check
 * to prove each area's statements run and the status logic holds; that each statement IS the desktop's is proved
 * separately, verbatim, by stockRefreshSpecs.test.ts. Independent per-area fixtures and a replay of a real year are what
 * Apply (G109) still needs. The data is fixed, not read from the clock. Nothing in the check writes.
 */
export function stockRefreshSuite(T: string, OTHER: string): void {
  const run = process.env.RUN_DB_INTEGRITY_TESTS === '1';
  // A fixed year: nothing here reads the clock.
  const y = 2026;
  const YEAR = `${y}-${y + 1}`;
  const D = `${y}-06-10`;
  const scope = { tenantId: T, coCode: '01', lcCode: '01', coYear: YEAR };

  // BOOK_DATA: code, MAIN_BOOK, BOOK_INOUT, BOOK_SNAME
  const BOOKS: Array<[string, string, string, string]> = [
    ['SL', 'SALES', 'O', 'SL'],
    ['SR', 'SALES RETURNE', 'I', 'SRT'],
    ['WS', 'WH SALES', 'O', 'WHS'],
    ['WR', 'WH RTN', 'I', 'WHR'],
    ['SO', 'SALES ORDER', 'I', 'SOR'],
    ['OC', 'ORDER CANCEL', 'I', 'ORC'],
    ['PU', 'PURCHASE', 'I', 'PR'],
    ['PT', 'PURC RETURN', 'O', 'PRT'],
    ['AI', 'APR ISU', 'O', 'TUR'],
    ['AR', 'APR RTN', 'I', 'TRR'],
    ['TO', 'OPSTK', 'I', 'IOP'],
    ['TG', 'TAG GEN', 'I', 'TGN'],
    ['TC', 'TAG CANCEL', 'O', 'TGC'],
    ['SA', 'STOCK ADJUST', 'O', 'SAJ'],
  ];

  (run ? describe : describe.skip)('Data Refresh stock check', () => {
    const owner = new PrismaClient({
      datasources: { db: { url: process.env.MIGRATE_DATABASE_URL ?? '' } },
    });
    const runtime = new PrismaClient();
    const exec = (tenant: string, sql: string, ...args: unknown[]) =>
      withTenant(owner, tenant, (tx: any) => tx.$executeRawUnsafe(sql, tenant, ...args));
    const query = (sql: string, ...args: unknown[]): Promise<any[]> =>
      withTenant(owner, T, (tx: any) => tx.$queryRawUnsafe(sql, T, ...args));

    /** INSERT of one object into a table of the tenant; columns the table does not have are left out. */
    const columnsOf = new Map<string, Set<string>>();
    async function ins(table: string, row: Record<string, unknown>, tenant = T) {
      if (!columnsOf.has(table)) {
        const cols: any[] = await owner.$queryRawUnsafe(
          `SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name=$1`,
          table,
        );
        columnsOf.set(table, new Set(cols.map((c) => c.column_name)));
      }
      const keys = Object.keys(row).filter((k) => columnsOf.get(table)!.has(k));
      await exec(
        tenant,
        `INSERT INTO "${table}"(tenant_id,${keys.map((k) => `"${k}"`).join(',')}) VALUES ($1,${keys.map((_, i) => `$${i + 2}`).join(',')})`,
        ...keys.map((k) => row[k]),
      );
    }
    const wipe = async () => {
      const tables: any[] = await owner.$queryRawUnsafe(
        `SELECT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
      );
      for (const tenant of [T, OTHER])
        await withTenant(owner, tenant, async (tx: any) => {
          await tx.$executeRawUnsafe(`SET LOCAL "app.allow_repair_purge"='on'`);
          for (const { table_name } of tables)
            await tx.$executeRawUnsafe(`DELETE FROM "${table_name}" WHERE tenant_id=$1`, tenant);
        });
    };
    const seedMasters = async (tenant = T) => {
      await ins('CO_SET', { CO_CODE: '01' }, tenant);
      await ins('YEAR_MAST', { CO_CODE: '01', CO_YEAR: YEAR, OP_DATE: `${y}-04-01` }, tenant);
      for (const [code, main, inout, sname] of BOOKS)
        await ins(
          'BOOK_DATA',
          {
            CO_CODE: '01',
            LC_CODE: '01',
            CO_BOOK: code,
            BOOK_NAME: main,
            BOOK_SNAME: sname,
            MAIN_BOOK: main,
            BOOK_INOUT: inout,
            CUR_USE: 'Y',
            DATA_TYPE: 'A',
          },
          tenant,
        );
    };

    /** A source line. SR_NO 1 unless said otherwise; weights and money kept to three places. */
    const line = (book: string, vch: string, extra: Record<string, unknown> = {}) => ({
      CO_CODE: '01',
      LC_CODE: '01',
      CO_YEAR: YEAR,
      CO_BOOK: book,
      VCH_NO: vch,
      SR_NO: 1,
      VCH_DATE: D,
      VCH_TIME: `${D} 10:30:00`,
      AC_CODE: 'CUST',
      IT_CODE: 'G',
      TAG_NO: 'T1',
      VCH_SRNO: 77,
      TBL_CODE: '001',
      ITM_PCS: 1,
      ITM_GWT: 2,
      ITM_NWT: 1.9,
      TAG_GWT: 2,
      TAG_NWT: 1.9,
      ITM_TOUCH: 90,
      ITM_WEST_PRC: 0,
      ITM_FINE: 1.71,
      ITM_RATE: 5000,
      ITM_AMT: 9500,
      LBR_RATE: 10,
      LBR_AMT: 100,
      OTH_AMT: 5,
      ITM_MRP: 0,
      NET_AMT: 9605,
      KR_NET_WT: 1.9,
      KR_TOUCH: 91,
      KR_WEST_PRC: 1,
      KR_FINE: 1.7,
      TAG_COST: 8000,
      EMP_CODE: 'E1',
      DESIGN_NO: 'D1',
      ITM_SIZE: 'S',
      ITM_GHT_PRC: 0,
      ITM_LOT: 'L1',
      IT_DISC_AMT: 3,
      DISC_AMT: 2,
      MAIN_USER: 'u1',
      KR_LBR_AMT: 0,
      KR_OTH_AMT: 0,
      KR_COST: 8000,
      FINE_CUT_PCS: 0,
      FINE_CUT_GWT: 0,
      FINE_CUT_NWT: 0,
      FINE_CUT_FINE: 0,
      WITH_STOCK: 'Y',
      RATE_TYPE: 'G',
      ...extra,
    });

    /** A MAIN_STOCK row as the desktop's INSERT leaves it: every one of its 49 columns, zero or blank unless set. */
    const stock = (book: string, vch: string, extra: Record<string, unknown>) => ({
      CO_CODE: '01',
      LC_CODE: '01',
      CO_YEAR: YEAR,
      CO_BOOK: book,
      VCH_NO: vch,
      SR_NO: 0,
      ISR_NO: 1,
      VCH_DATE: D,
      STK_DATE: D,
      VCH_TYPE: '',
      BOOK_NAME: '',
      AC_CODE: 'CUST',
      IT_CODE: 'G',
      TAG_NO: 'N',
      VCH_SRNO: 0,
      TBL_CODE: '',
      TR_TYPE: '',
      ITM_SIGN: '',
      ITM_QTY: 1,
      ITM_PCS: 0,
      ITM_GWT: 0,
      ITM_NWT: 0,
      ITM_TOUCH: 0,
      ITM_WEST: 0,
      ITM_FINE: 0,
      ITM_RATE: 0,
      ITM_AMT: 0,
      LBR_RATE: 0,
      LBR_AMT: 0,
      OTH_AMT: 0,
      ITM_MRP: 0,
      NET_AMT: 0,
      KR_NWT: 0,
      KR_TOUCH: 0,
      KR_WEST: 0,
      KR_FINE: 0,
      KR_LBR_AMT: 0,
      KR_OTH_AMT: 0,
      KR_COST: 0,
      EMP_CODE: '',
      // The desktop copies the voucher's time (A.VCH_TIME, Ac_Stock.cs:115); the web column holds the date only.
      ENTRY_TIME: D,
      MAIN_USER: 'u1',
      DATA_TYPE: 'A',
      DESIGN_NO: '',
      ITM_SIZE: '',
      ITM_DESC: '',
      GHT_PRC: 0,
      ITM_LOT: '',
      ITM_DISC: '0',
      ...extra,
    });

    const area = async (id: string, options: Record<string, unknown> = {}) =>
      stockCheck(runtime, id, scope, { limit: 100, ...options });
    const allVouchers = async (id: string) => {
      const everything = await Promise.all(
        ['match', 'minor', 'differs', 'missing', 'orphan', 'unverified'].map((status) =>
          area(id, { status }),
        ),
      );
      return everything.flatMap((page) => page.vouchers);
    };
    const business = async () =>
      query(
        `SELECT * FROM (
         SELECT 'MAIN_STOCK' t, to_jsonb(t)::text r FROM "MAIN_STOCK" t WHERE tenant_id=$1
         UNION ALL SELECT 'SL_DETL', to_jsonb(t)::text FROM "SL_DETL" t WHERE tenant_id=$1
         UNION ALL SELECT 'BAR_DETL', to_jsonb(t)::text FROM "BAR_DETL" t WHERE tenant_id=$1
         UNION ALL SELECT 'PR_DETL', to_jsonb(t)::text FROM "PR_DETL" t WHERE tenant_id=$1
         UNION ALL SELECT 'SL_PR_DETL', to_jsonb(t)::text FROM "SL_PR_DETL" t WHERE tenant_id=$1) q
       ORDER BY t, r`,
      );

    beforeAll(async () => {
      assertIsolatedTestDatabase();
      await wipe();
    });
    beforeEach(async () => {
      await wipe();
      await seedMasters();
    });
    afterAll(async () => {
      await wipe();
      await runtime.$disconnect();
      await owner.$disconnect();
    });

    // ---- Sales, desktop-derived rows ---------------------------------------------------------------------------------
    /** Sale_Stk SR_NO 3 (Ac_Stock.cs:114) for the line above, and SR_NO 4 (:116) for an old-gold line. */
    const saleRows = () => [
      stock('SL', '00001', {
        SR_NO: 3,
        ISR_NO: 1,
        VCH_TYPE: 'SL',
        BOOK_NAME: 'SALES',
        TAG_NO: 'T1',
        VCH_SRNO: 77,
        TBL_CODE: '001',
        TR_TYPE: 'S',
        ITM_SIGN: '-',
        ITM_PCS: 1,
        ITM_GWT: 2,
        ITM_NWT: 1.9,
        ITM_TOUCH: 90,
        ITM_FINE: 1.71,
        ITM_RATE: 5000,
        ITM_AMT: 9500,
        LBR_RATE: 10,
        LBR_AMT: 100,
        OTH_AMT: 5,
        NET_AMT: 9605,
        KR_NWT: 1.9,
        KR_TOUCH: 91,
        KR_WEST: 1,
        KR_FINE: 1.7,
        KR_COST: 8000,
        EMP_CODE: 'E1',
        DESIGN_NO: 'D1',
        ITM_SIZE: 'S',
        ITM_LOT: 'L1',
        ITM_DISC: '5',
      }),
      stock('SL', '00001', {
        SR_NO: 4,
        ISR_NO: 1,
        VCH_TYPE: 'SL',
        BOOK_NAME: 'SALES',
        IT_CODE: 'OG',
        // Ac_Stock.cs:117 writes '' and MS_UPDATE.cs:3047 then gives a row with no table code the table '001'.
        TBL_CODE: '001',
        TR_TYPE: 'P',
        ITM_SIGN: '+',
        ITM_PCS: 1,
        ITM_GWT: 1.5,
        ITM_NWT: 1.4,
        ITM_TOUCH: 80,
        ITM_FINE: 1.12,
        ITM_RATE: 6000,
        ITM_AMT: 8400,
        NET_AMT: 8400,
        KR_NWT: 1.4,
        KR_TOUCH: 80,
        KR_FINE: 1.12,
        KR_COST: 8400,
      }),
    ];
    const seedSale = async () => {
      await ins('SL_DETL', line('SL', '00001'));
      await ins(
        'SL_PR_DETL',
        line('SL', '00001', {
          IT_CODE: 'OG',
          ITM_GWT: 1.5,
          ITM_NWT: 1.4,
          ITM_TOUCH: 80,
          ITM_FINE: 1.12,
          ITM_RATE: 6000,
          NET_AMT: 8400,
        }),
      );
      for (const row of saleRows()) await ins('MAIN_STOCK', row);
    };

    it('checks a sale clean when its stock rows are the desktop rows (Sale_Stk SR_NO 3 and 4)', async () => {
      await seedSale();
      const before = await business();
      const [v] = await allVouchers('sales');
      expect(v).toMatchObject({
        coBook: 'SL',
        vchNo: '00001',
        status: 'match',
        storedRows: 2,
        expectedRows: 2,
      });
      expect(await business()).toEqual(before);
    });

    it('lists a changed weight, a missing row and an extra row of a sale', async () => {
      await seedSale();
      await exec(T, `UPDATE "MAIN_STOCK" SET "ITM_NWT"=2.5 WHERE tenant_id=$1 AND "SR_NO"=3`);
      let [v] = await allVouchers('sales');
      expect(v!.status).toBe('differs');
      expect(v!.changed).toEqual([
        {
          key: '3/1',
          table: 'MAIN_STOCK',
          col: 'ITM_NWT',
          stored: 2.5,
          expected: 1.9,
          kind: 'value',
        },
      ]);

      await exec(T, `DELETE FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "SR_NO"=4`);
      [v] = await allVouchers('sales');
      expect(v!.onlyExpected).toEqual(['4/1']);

      await ins(
        'MAIN_STOCK',
        stock('SL', '00001', { SR_NO: 9, ISR_NO: 1, TR_TYPE: 'O', ITM_SIGN: '-' }),
      );
      [v] = await allVouchers('sales');
      expect(v!.onlyStored).toEqual(['9/1']);
    });

    it('reports a voucher with lines and no stock rows as missing, and stock rows with no lines as orphan', async () => {
      await ins('SL_DETL', line('SL', '00001'));
      let [v] = await allVouchers('sales');
      expect(v).toMatchObject({ status: 'missing', storedRows: 0, expectedRows: 1 });
      await exec(T, `DELETE FROM "SL_DETL" WHERE tenant_id=$1`);
      await ins('MAIN_STOCK', stock('SL', '00009', { SR_NO: 3, TR_TYPE: 'S', ITM_SIGN: '-' }));
      [v] = await allVouchers('sales');
      expect(v).toMatchObject({ vchNo: '00009', status: 'orphan' });
      expect(v!.reason).toContain('never deleted');
    });

    it('never calls a different entry time a match: blank or another time is minor (plan B131)', async () => {
      await seedSale();
      await exec(T, `UPDATE "MAIN_STOCK" SET "ENTRY_TIME"=NULL WHERE tenant_id=$1 AND "SR_NO"=3`);
      let [v] = await allVouchers('sales');
      // The desktop copies the voucher's time (Ac_Stock.cs:115); an empty cell is what the web writers stored before B131.
      expect(v).toMatchObject({ status: 'minor' });
      // MAIN_STOCK.ENTRY_TIME is a date column in the web (a deviation from the desktop's datetime), so the date is compared.
      expect(v!.changed).toEqual([
        {
          key: '3/1',
          table: 'MAIN_STOCK',
          col: 'ENTRY_TIME',
          stored: null,
          expected: D,
          kind: 'entry-time',
        },
      ]);
      await exec(
        T,
        `UPDATE "MAIN_STOCK" SET "ENTRY_TIME"='${y}-06-11' WHERE tenant_id=$1 AND "SR_NO"=3`,
      );
      [v] = await allVouchers('sales');
      expect(v).toMatchObject({ status: 'minor' });
      expect(v!.changed.map((c) => [c.col, c.kind])).toEqual([['ENTRY_TIME', 'entry-time']]);
      await exec(T, `UPDATE "MAIN_STOCK" SET "ENTRY_TIME"='${D}' WHERE tenant_id=$1 AND "SR_NO"=3`);
      expect((await allVouchers('sales'))[0]).toMatchObject({ status: 'match' });
    });

    it('never calls an empty cell equal to 0 or blank: it is minor, in both directions', async () => {
      await seedSale();
      // The stored cell is empty where the desktop writes 0 ...
      await exec(T, `UPDATE "MAIN_STOCK" SET "KR_LBR_AMT"=NULL WHERE tenant_id=$1 AND "SR_NO"=3`);
      let [v] = await allVouchers('sales');
      expect(v).toMatchObject({ status: 'minor' });
      expect(v!.changed).toEqual([
        {
          key: '3/1',
          table: 'MAIN_STOCK',
          col: 'KR_LBR_AMT',
          stored: null,
          expected: 0,
          kind: 'blank',
        },
      ]);
      // ... and 0 or blank where the line has no value, for a number and for a text.
      await exec(
        T,
        `UPDATE "MAIN_STOCK" SET "KR_LBR_AMT"=0, "OTH_AMT"=0, "DESIGN_NO"='' WHERE tenant_id=$1 AND "SR_NO"=3`,
      );
      await exec(T, `UPDATE "SL_DETL" SET "OTH_AMT"=NULL, "DESIGN_NO"=NULL WHERE tenant_id=$1`);
      [v] = await allVouchers('sales');
      expect(v).toMatchObject({ status: 'minor' });
      // KR_LBR_AMT is back to the desktop's 0, so only the cell whose line has no value remains: a NULL design number
      // is blank after the desktop's rebuild (MS_UPDATE.cs:2830), as the stored row holds it.
      expect(v!.changed.map((c) => [c.col, c.kind]).sort()).toEqual([['OTH_AMT', 'blank']]);
    });

    it('keeps a real difference a difference whatever else is empty', async () => {
      await seedSale();
      await exec(
        T,
        `UPDATE "MAIN_STOCK" SET "KR_LBR_AMT"=NULL, "ENTRY_TIME"=NULL, "ITM_NWT"=2.5 WHERE tenant_id=$1 AND "SR_NO"=3`,
      );
      const [v] = await allVouchers('sales');
      expect(v).toMatchObject({ status: 'differs' });
      expect(v!.changed.map((c) => [c.col, c.kind]).sort()).toEqual([
        ['ENTRY_TIME', 'entry-time'],
        ['ITM_NWT', 'value'],
        ['KR_LBR_AMT', 'blank'],
      ]);
    });

    it("takes a sale's weights from the stock view: NEW posts the tag's own weights (Ac_Stock.cs:112-113)", async () => {
      await ins(
        'SL_DETL',
        line('SL', '00001', { ITM_GWT: 2, ITM_NWT: 1.9, TAG_GWT: 2.5, TAG_NWT: 2.4 }),
      );
      await ins('MAIN_STOCK', stock('SL', '00001', saleRows()[0]!));
      // OLD (the installed default) posts the line's own weights, which is what the row holds.
      expect((await allVouchers('sales'))[0]!.status).toBe('match');
      await exec(T, `UPDATE "CO_SET" SET "STOCK_RPT_TYPE"='NEW' WHERE tenant_id=$1`);
      const [v] = await allVouchers('sales');
      expect(v!.status).toBe('differs');
      expect(v!.changed.map((c) => [c.col, c.stored, c.expected, c.kind])).toEqual([
        ['ITM_GWT', 2, 2.5, 'value'],
        ['ITM_NWT', 1.9, 2.4, 'value'],
      ]);
    });

    it('adds the tag-weight difference rows only when SL_TAG_WT_DIFF is Y (Ac_Stock.cs:125-130)', async () => {
      await ins('SL_DETL', line('SL', '00001', { TAG_GWT: 2.6, TAG_NWT: 2.4 }));
      await ins(
        'MAIN_STOCK',
        stock('SL', '00001', { ...saleRows()[0]!, ITM_GWT: 2, ITM_NWT: 1.9 }),
      );
      // Off: no difference rows are expected.
      await ins('CO_SET_NEW', { CO_CODE: '01', SL_TAG_WT_DIFF: 'N' });
      expect((await allVouchers('sales'))[0]!.status).toBe('match');
      await exec(T, `UPDATE "CO_SET_NEW" SET "SL_TAG_WT_DIFF"='Y' WHERE tenant_id=$1`);
      // On: (2+1.9)-(2.6+2.4) < 0, so SR_NO 7 takes the tag's extra weight back out, with VCH_SRNO 111.
      const [v] = await allVouchers('sales');
      expect(v).toMatchObject({ status: 'differs', onlyExpected: ['7/1'] });
      expect(v!.changed).toEqual([]);
    });

    it('builds the sale of a company of type P its own way (Ac_Stock.cs:104-110)', async () => {
      await seedSale();
      await ins('CO_MAST', { CO_CODE: '01', CO_TYPE: 'P' });
      await ins('ITEM_MAST', { CO_CODE: '01', IT_CODE: 'G', AC_ITEM: 'GA' });
      // Sale_Stk of a type-P company: SR_NO 1, the line out as the item's account item with no tag (:107), and
      // SR_NO 2, the old metal in, with no cost (:109). The rows stored are those of the general branch (SR_NO 3, 4).
      const [v] = await allVouchers('sales');
      expect(v).toMatchObject({ status: 'differs', storedRows: 2, expectedRows: 2 });
      expect(v!.onlyExpected.sort()).toEqual(['1/1', '2/1']);
      expect(v!.onlyStored.sort()).toEqual(['3/1', '4/1']);
      await exec(T, `DELETE FROM "MAIN_STOCK" WHERE tenant_id=$1`);
      await ins(
        'MAIN_STOCK',
        stock('SL', '00001', {
          ...saleRows()[0]!,
          SR_NO: 1,
          IT_CODE: 'GA',
          TAG_NO: '',
          VCH_SRNO: 0,
          ITM_MRP: 0,
          KR_COST: 0,
          EMP_CODE: '',
          ITM_LOT: '',
        }),
      );
      await ins('MAIN_STOCK', stock('SL', '00001', { ...saleRows()[1]!, SR_NO: 2, KR_COST: 0 }));
      expect((await allVouchers('sales'))[0]).toMatchObject({ status: 'match' });
      expect((await allVouchers('purchase')).length).toBe(0);
    });

    it('does not check the opening-date builders of a year with no opening date', async () => {
      await ins('APR_DETL', line('AI', '00001', { BOOK_NAME: 'APR ISU', OLD_SRNO: 1 }));
      expect((await allVouchers('approval'))[0]!.status).toBe('missing');
      await exec(T, `DELETE FROM "YEAR_MAST" WHERE tenant_id=$1`);
      const [v] = await allVouchers('approval');
      expect(v).toMatchObject({ status: 'unverified' });
      expect(v!.reason).toContain('opening date');
    });

    // ---- Purchase -----------------------------------------------------------------------------------------------------
    it('checks a purchase clean: Purc_Stk SR_NO 1 (a stocked PR_DETL line) and SR_NO 2 (a purchased tag)', async () => {
      await ins('PR_DETL', line('PU', '00001', { TAG_NO: 'N', VCH_SRNO: 0, RATE_TYPE: 'P' }));
      await ins('BAR_DETL', line('PU', '00001', { SR_NO: 1, DATA_TYPE: 'A' }));
      const base = { VCH_TYPE: 'PR', BOOK_NAME: 'PURCHASE', TR_TYPE: 'P', ITM_SIGN: '+' };
      await ins(
        'MAIN_STOCK',
        stock('PU', '00001', {
          ...base,
          SR_NO: 1,
          ISR_NO: 1,
          TAG_NO: 'N',
          TBL_CODE: '001',
          ITM_PCS: 1,
          ITM_GWT: 2,
          ITM_NWT: 1.9,
          ITM_TOUCH: 90,
          ITM_FINE: 1.71,
          ITM_RATE: 5000,
          ITM_AMT: 9500,
          LBR_RATE: 10,
          LBR_AMT: 100,
          OTH_AMT: 5,
          NET_AMT: 9605,
          KR_NWT: 1.9,
          KR_TOUCH: 90,
          KR_WEST: 0,
          KR_FINE: 1.71,
          KR_COST: 9605,
          DESIGN_NO: 'D1',
          ITM_LOT: 'L1',
        }),
      );
      await ins(
        'MAIN_STOCK',
        stock('PU', '00001', {
          ...base,
          SR_NO: 2,
          ISR_NO: 1,
          TAG_NO: 'T1',
          VCH_SRNO: 77,
          TBL_CODE: '001',
          ITM_PCS: 1,
          ITM_GWT: 2,
          ITM_NWT: 1.9,
          ITM_TOUCH: 90,
          ITM_FINE: 1.71,
          ITM_RATE: 5000,
          ITM_AMT: 9500,
          LBR_RATE: 10,
          LBR_AMT: 100,
          OTH_AMT: 5,
          NET_AMT: 0,
          KR_NWT: 1.9,
          KR_TOUCH: 91,
          KR_WEST: 1,
          KR_FINE: 1.7,
          KR_COST: 8000,
          DESIGN_NO: 'D1',
          ITM_SIZE: 'S',
        }),
      );
      const [v] = await allVouchers('purchase');
      expect(v, JSON.stringify(v)).toMatchObject({
        status: 'match',
        storedRows: 2,
        expectedRows: 2,
      });
    });

    // ---- Every area: the statements run, and the status logic holds --------------------------------------------------
    const FIXTURES: Array<[string, string, string, Record<string, unknown>]> = [
      // area, source table, book, extra columns
      ['sales', 'SL_DETL', 'SL', {}],
      ['sales-return', 'SL_DETL_RTN', 'SR', { TAG_LBR_CODE: '' }],
      ['wholesale', 'RATE_CUT_ISU', 'WS', {}],
      ['wholesale-return', 'RATE_CUT_REC', 'WR', { TAG_NO: 'N' }],
      ['sales-order', 'SL_ORD_DETL', 'SO', { TAG_STK_LESS: 'Y' }],
      ['order-cancel', 'BAR_CAN_DETL', 'OC', { ITM_SIGN: '+' }],
      ['purchase', 'PR_DETL', 'PU', {}],
      ['purchase-return', 'PR_DETL', 'PT', {}],
      ['approval', 'APR_DETL', 'AI', {}],
      ['tag-opening', 'BAR_DETL', 'TO', {}],
      ['tag-cancel', 'BAR_CAN_DETL', 'TC', { ITM_SIGN: '-' }],
      ['item-opening', 'ITM_OPBL', 'IO', { DATA_TYPE: 'A' }],
    ];

    it('runs every statement of every area against an empty company', async () => {
      for (const a of STOCK_AREAS) {
        const page = await area(a.id);
        expect(page.summary.total, a.id).toBe(0);
      }
    });

    it.each(FIXTURES)(
      '%s (smoke): missing, match, differs and orphan',
      async (id, table, book, extra) => {
        await ins(table, line(book, '00001', extra));
        const [built] = await allVouchers(id);
        expect(built, id).toMatchObject({ status: 'missing' });
        expect(built!.onlyExpected.length, id).toBeGreaterThan(0);
        // Store exactly the rows the check says are missing: the voucher then matches.
        const rows = built!.onlyExpected;
        const expected: any[] = await withTenant(runtime, T, async (tx: any) => {
          const settings = await stockSettingsTx(tx, scope);
          const a = STOCK_AREAS.find((x) => x.id === id)!;
          return (await buildAreaRowsTx(tx, a, scope, settings)).get(`${book}/00001`) ?? [];
        });
        expect(expected.length).toBe(rows.length);
        for (const row of expected) {
          const table = row.__table as keyof typeof TARGET_COLUMNS;
          await ins(table, Object.fromEntries(TARGET_COLUMNS[table].map((c) => [c, row[c]])));
        }
        expect((await allVouchers(id))[0]!.status, id).toBe('match');
        await exec(
          T,
          `UPDATE "MAIN_STOCK" SET "ITM_NWT"=coalesce("ITM_NWT",0)+1 WHERE tenant_id=$1 AND row_id=(SELECT min(row_id) FROM "MAIN_STOCK" WHERE tenant_id=$1)`,
        );
        expect((await allVouchers(id))[0]!.status, id).toBe('differs');
        await exec(T, `DELETE FROM "${table}" WHERE tenant_id=$1`);
        expect((await allVouchers(id))[0]!.status, id).toBe('orphan');
      },
    );

    // ---- The operation ------------------------------------------------------------------------------------------------
    it('previews the Stock operation with the check and its coverage, writes no row at all, and refuses apply', async () => {
      await seedSale();
      await exec(T, `UPDATE "MAIN_STOCK" SET "ITM_NWT"=2.5 WHERE tenant_id=$1 AND "SR_NO"=3`);
      const before = await snapshotTenant(owner, T);
      const preview = await previewRepair(runtime, 'data-refresh-stock', scope, 'tester');
      expect(preview.applyAvailable).toBe(false);
      expect(preview.diffs).toEqual([{ table: 'MAIN_STOCK', insert: 0, update: 1, delete: 0 }]);
      expect(preview.samples.join('\n')).toContain(
        'Sales SL/00001 does not match (1 stock row(s) changed (net weight))',
      );
      expect((preview.detail as any).stock.areas).toHaveLength(STOCK_AREAS.length);
      // What the check does not read is part of every result.
      const coverage = (preview.detail as any).stock.coverage;
      expect(coverage.builders).toEqual({ total: 74, checked: 27, notLite: 47 });
      expect(coverage.notLite.length).toBe(48);
      expect(coverage.corrections.groups.length).toBe(11);
      expect(preview.samples[0]).toContain(
        'for the vouchers the Lite edition makes (27 of its 74 steps)',
      );
      expect(preview.blockedReason).toBe(
        'The stock check only reports differences. It does not change any stock row.',
      );
      // Not even the audit row: a check that cannot be applied records nothing.
      expect(diffTenant(before, await snapshotTenant(owner, T))).toEqual({
        added: {},
        removed: {},
      });
      await expect(
        applyRepair(runtime, 'data-refresh-stock', scope, {
          previewHash: preview.previewHash,
          operator: 'tester',
        }),
      ).rejects.toMatchObject({ code: 'preview-only' });
      expect(diffTenant(before, await snapshotTenant(owner, T))).toEqual({
        added: {},
        removed: {},
      });
    });

    it('counts a voucher that differs only in empty cells or the entry time as a stock row to update', async () => {
      await seedSale();
      await exec(T, `UPDATE "MAIN_STOCK" SET "ENTRY_TIME"=NULL WHERE tenant_id=$1`);
      const preview = await previewRepair(runtime, 'data-refresh-stock', scope, 'tester');
      expect(preview.diffs).toEqual([{ table: 'MAIN_STOCK', insert: 0, update: 2, delete: 0 }]);
      expect(preview.samples.join('\n')).toContain(
        'Sales SL/00001 differs only in empty cells or the entry time (empty or entry time: entry time)',
      );
      expect((await area('sales')).summary).toMatchObject({
        minor: 1,
        match: 0,
        differs: 0,
        total: 1,
      });
    });

    it('is clean when every stock row matches, and ignores the stock of another company in the same database', async () => {
      await seedSale();
      await seedMasters(OTHER);
      await ins('SL_DETL', line('SL', '00001'), OTHER);
      expect((await previewRepair(runtime, 'data-refresh-stock', scope, 'tester')).clean).toBe(
        true,
      );
      // The other company's sale has no stock rows. That is a finding for it alone: this one sees one voucher.
      expect((await area('sales')).summary).toMatchObject({ total: 1, match: 1 });
    });

    it('pages an area and filters by status', async () => {
      for (let i = 1; i <= 3; i++) await ins('SL_DETL', line('SL', `0000${i}`));
      const first = await area('sales', { limit: 2 });
      expect(first).toMatchObject({ total: 3, offset: 0 });
      expect(first.vouchers).toHaveLength(2);
      const second = await area('sales', { limit: 2, offset: 2 });
      expect(second.vouchers.map((v) => v.vchNo)).toEqual(['00003']);
      expect((await area('sales', { status: 'match' })).total).toBe(0);
      await expect(stockCheck(runtime, 'no-such-area', scope)).rejects.toMatchObject({
        code: 'unknown-operation',
      });
    });
  });
}
