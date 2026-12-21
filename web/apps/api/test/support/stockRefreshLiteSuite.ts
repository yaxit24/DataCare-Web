import { PrismaClient, withTenant } from '@datacare/db';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  buildAreaRowsTx,
  stockCheck,
  stockSettingsTx,
  TARGET_COLUMNS,
} from '../../src/modules/utilities/stockRefresh.js';
import { STOCK_AREAS } from '../../src/modules/utilities/stockRefreshSpecs.js';
import { assertIsolatedTestDatabase } from './isolatedDatabase.js';

/**
 * The Stock check for every Lite voucher type (WP-D3F, G109), as a suite run once with the API process in UTC and once
 * in Asia/Kolkata. Every expected row and value here is derived by hand from the desktop source and cites it: the
 * stone (DM_DATA) and lot (LOT_DETL) builders of `Ac_Stock.cs`, and the corrections the Stock button makes to the
 * voucher lines first (`MS_UPDATE.cs:2680-2898`) and to the rebuilt rows after (`:2829`, `:2830`, `:3047`). The data
 * is fixed, not read from the clock. Nothing in the check writes.
 */
export function stockRefreshLiteSuite(T: string): void {
  const run = process.env.RUN_DB_INTEGRITY_TESTS === '1';
  const y = 2026;
  const YEAR = `${y}-${y + 1}`;
  const D = `${y}-06-10`;
  const scope = { tenantId: T, coCode: '01', lcCode: '01', coYear: YEAR };

  // BOOK_DATA: code, MAIN_BOOK, BOOK_INOUT, BOOK_SNAME
  const BOOKS: Array<[string, string, string, string]> = [
    ['SL', 'SALES', 'O', 'SL'],
    ['SR', 'SALES RETURNE', 'I', 'SRT'],
    ['WS', 'WH SALES', 'O', 'WHS'],
    ['VP', 'VP PARCEL', 'O', 'VPP'],
    ['WR', 'WH RTN', 'I', 'WHR'],
    ['SO', 'SALES ORDER', 'I', 'SOR'],
    ['PU', 'PURCHASE', 'I', 'PR'],
    ['PT', 'PURC RETURN', 'O', 'PRT'],
    ['AI', 'APR ISU', 'O', 'TUR'],
    ['AR', 'APR RTN', 'I', 'TRR'],
    ['000', 'OPSTK', 'I', 'IOP'],
    ['TG', 'TAG GEN', 'I', 'TGN'],
    ['TC', 'TAG CANCEL', 'O', 'TGC'],
    ['SA', 'STOCK ADJUST', 'O', 'SAJ'],
  ];

  (run ? describe : describe.skip)('Data Refresh stock check of the Lite voucher types', () => {
    const owner = new PrismaClient({
      datasources: { db: { url: process.env.MIGRATE_DATABASE_URL ?? '' } },
    });
    const runtime = new PrismaClient();
    const exec = (sql: string, ...args: unknown[]) =>
      withTenant(owner, T, (tx: any) => tx.$executeRawUnsafe(sql, T, ...args));

    const columnsOf = new Map<string, Set<string>>();
    async function ins(table: string, row: Record<string, unknown>) {
      if (!columnsOf.has(table)) {
        const cols: any[] = await owner.$queryRawUnsafe(
          `SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name=$1`,
          table,
        );
        columnsOf.set(table, new Set(cols.map((c) => c.column_name)));
      }
      const keys = Object.keys(row).filter((k) => columnsOf.get(table)!.has(k));
      await exec(
        `INSERT INTO "${table}"(tenant_id,${keys.map((k) => `"${k}"`).join(',')}) VALUES ($1,${keys.map((_, i) => `$${i + 2}`).join(',')})`,
        ...keys.map((k) => row[k]),
      );
    }
    const wipe = async () => {
      const tables: any[] = await owner.$queryRawUnsafe(
        `SELECT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
      );
      await withTenant(owner, T, async (tx: any) => {
        await tx.$executeRawUnsafe(`SET LOCAL "app.allow_repair_purge"='on'`);
        for (const { table_name } of tables)
          await tx.$executeRawUnsafe(`DELETE FROM "${table_name}" WHERE tenant_id=$1`, T);
      });
    };
    beforeAll(async () => {
      assertIsolatedTestDatabase();
      await wipe();
    });
    beforeEach(async () => {
      await wipe();
      await ins('CO_SET', { CO_CODE: '01' });
      await ins('YEAR_MAST', { CO_CODE: '01', CO_YEAR: YEAR, OP_DATE: `${y}-04-01` });
      for (const [code, main, inout, sname] of BOOKS)
        await ins('BOOK_DATA', {
          CO_CODE: '01',
          LC_CODE: '01',
          CO_BOOK: code,
          BOOK_NAME: main,
          BOOK_SNAME: sname,
          MAIN_BOOK: main,
          BOOK_INOUT: inout,
          CUR_USE: 'Y',
          DATA_TYPE: 'A',
        });
      // A stone item (OTH_DETL_POSTING 'Y') and a metal item.
      await ins('ITEM_MAST', {
        CO_CODE: '01',
        IT_CODE: 'DM',
        OTH_DETL_POSTING: 'Y',
        AC_ITEM: 'DM',
      });
      await ins('ITEM_MAST', { CO_CODE: '01', IT_CODE: 'G', OTH_DETL_POSTING: 'N', AC_ITEM: 'G' });
    });
    afterAll(async () => {
      await wipe();
      await runtime.$disconnect();
      await owner.$disconnect();
    });

    /** A voucher line: SR_NO and OLD_SRNO 1 unless said otherwise. */
    const line = (book: string, vch: string, extra: Record<string, unknown> = {}) => ({
      CO_CODE: '01',
      LC_CODE: '01',
      CO_YEAR: YEAR,
      CO_BOOK: book,
      VCH_NO: vch,
      SR_NO: 1,
      OLD_SRNO: 1,
      VCH_DATE: D,
      STK_DATE: D,
      VCH_TIME: `${D} 10:30:00`,
      AC_CODE: 'CUST',
      IT_CODE: 'G',
      TAG_NO: 'TAG001',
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
      MAIN_USER: 'u1',
      DATA_TYPE: 'A',
      WITH_STOCK: 'Y',
      ...extra,
    });
    /** A stone line (`*_IDTL`) of the detail line with OLD_SRNO 1. */
    const stoneLine = (book: string, vch: string, extra: Record<string, unknown> = {}) => ({
      CO_CODE: '01',
      LC_CODE: '01',
      CO_YEAR: YEAR,
      CO_BOOK: book,
      VCH_NO: vch,
      SR_NO: 1,
      ISR_NO: 1,
      VCH_DATE: D,
      AC_CODE: 'CUST',
      IT_CODE: 'DM',
      DM_CODE: 'D01',
      DM_ORIGIN: 'OR',
      DM_REMARK: 'RM',
      DM_SIZE: 'SZ',
      DM_COLOR: 'CL',
      IT_PCS: 2,
      IT_GWT: 0.2,
      IT_RATE: 1000,
      IT_AMT: 200,
      TAG_NO: '',
      VCH_SRNO: 77,
      ...extra,
    });

    /** The rows the check builds for one voucher, as the target table would store them, by table. */
    const built = async (area: string, voucher: string, table: string) =>
      withTenant(runtime, T, async (tx: any) => {
        const settings = await stockSettingsTx(tx, scope);
        const a = STOCK_AREAS.find((x) => x.id === area)!;
        const rows = (await buildAreaRowsTx(tx, a, scope, settings)).get(voucher) ?? [];
        return rows.filter((r: any) => r.__table === table);
      });
    /** Store what the check builds for the voucher (tables named), so that a single cell can then be broken. */
    const storeBuilt = async (
      area: string,
      voucher: string,
      tables = ['MAIN_STOCK', 'DM_DATA', 'LOT_DETL'],
    ) => {
      for (const table of tables)
        for (const row of await built(area, voucher, table))
          await ins(
            table,
            Object.fromEntries(
              TARGET_COLUMNS[table as keyof typeof TARGET_COLUMNS].map((c) => [c, row[c]]),
            ),
          );
    };
    const voucher = async (area: string, key: string) => {
      const pages = await Promise.all(
        ['match', 'minor', 'differs', 'missing', 'orphan', 'unverified'].map((status) =>
          stockCheck(runtime, area, scope, { status, limit: 100 }),
        ),
      );
      return pages.flatMap((p) => p.vouchers).find((v) => `${v.coBook}/${v.vchNo}` === key);
    };

    // ---- DM_DATA: the stones of the Lite vouchers ---------------------------------------------------------------
    /** Dm_Sale_Detl, Ac_Stock.cs:801, for the stone line above of a sale line D (TBL_CODE '001', item G). */
    const saleStone = {
      CO_CODE: '01',
      LC_CODE: '01',
      CO_YEAR: YEAR,
      CO_BOOK: 'SL',
      VCH_NO: '00001',
      MAIN_SRNO: 1,
      SR_NO: 1,
      ISR_NO: 1,
      VCH_DATE: D,
      ENTRY_TYPE: 'S',
      BOOK_NAME: 'SL',
      AC_CODE: 'CUST',
      IT_CODE: 'DM',
      DM_CODE: 'D01',
      DM_ORIGIN: 'OR',
      DM_REMARK: 'RM',
      DM_SIZE: 'SZ',
      DM_COLOR: 'CL',
      DM_LOT_NO: '',
      DM_PCS: 2,
      DM_WT: 0.2,
      DM_SIGN: '-',
      DM_RATE: 1000,
      DM_AMT: 200,
      EMP_CODE: '',
      // CASE WHEN A.TAG_NO = '' THEN 'N' ELSE A.TAG_NO END
      TAG_NO: 'N',
      VCH_SRNO: 77,
      MAIN_IT_CODE: 'G',
      INOUT_TYPE: 'S',
      TBL_CODE: '001',
    };

    it('builds the stones of a sale line from SL_IDTL (Dm_Sale_Detl, Ac_Stock.cs:801)', async () => {
      await ins('SL_DETL', line('SL', '00001'));
      await ins('SL_IDTL', stoneLine('SL', '00001'));
      const [stone, ...more] = await built('sales', 'SL/00001', 'DM_DATA');
      expect(more).toEqual([]);
      expect(stone).toMatchObject(saleStone);
      await storeBuilt('sales', 'SL/00001');
      expect(await voucher('sales', 'SL/00001')).toMatchObject({ status: 'match' });
      // A changed stone weight is a difference of the stone row, named by its key.
      await exec(`UPDATE "DM_DATA" SET "DM_WT"=0.3 WHERE tenant_id=$1`);
      const v = await voucher('sales', 'SL/00001');
      expect(v).toMatchObject({ status: 'differs' });
      expect(v!.changed).toEqual([
        {
          key: 'DM_DATA 1/1/1',
          table: 'DM_DATA',
          col: 'DM_WT',
          stored: 0.3,
          expected: 0.2,
          kind: 'value',
        },
      ]);
    });

    it('posts no stones for an item that does not post them, so a stored stone row is extra', async () => {
      await ins('SL_DETL', line('SL', '00001'));
      await ins('SL_IDTL', stoneLine('SL', '00001'));
      await storeBuilt('sales', 'SL/00001');
      await exec(
        `UPDATE "ITEM_MAST" SET "OTH_DETL_POSTING"='N' WHERE tenant_id=$1 AND "IT_CODE"='DM'`,
      );
      const v = await voucher('sales', 'SL/00001');
      expect(v).toMatchObject({ status: 'differs', onlyStored: ['DM_DATA 1/1/1'] });
    });

    it('builds the stones of a purchase line and of a purchased tag (Dm_Purc_Detl, Ac_Stock.cs:783, :785)', async () => {
      await ins('PR_DETL', line('PU', '00001', { IT_CODE: 'DM', TAG_NO: 'N', VCH_SRNO: 0 }));
      await ins('BAR_DETL', line('PU', '00001', { SR_NO: 2, OLD_SRNO: 1 }));
      await ins('BAR_IDTL', stoneLine('PU', '00001', { TAG_NO: 'TAG001' }));
      const stones = await built('purchase', 'PU/00001', 'DM_DATA');
      expect(stones.map((r: any) => [r.MAIN_SRNO, r.SR_NO, r.ISR_NO]).sort()).toEqual([
        [1, 1, 1],
        [2, 1, 1],
      ]);
      // :783 the line itself as a stone: its own item, '+', in 'P', its table, no tag.
      expect(stones.find((r: any) => r.MAIN_SRNO === 1)).toMatchObject({
        ENTRY_TYPE: 'L',
        BOOK_NAME: 'PR',
        IT_CODE: 'DM',
        DM_CODE: 'DM',
        DM_PCS: 1,
        DM_WT: 2,
        DM_SIGN: '+',
        DM_RATE: 5000,
        DM_AMT: 9500,
        TAG_NO: 'N',
        VCH_SRNO: 0,
        MAIN_IT_CODE: 'DM',
        INOUT_TYPE: 'P',
        TBL_CODE: '001',
      });
      // :785 the tag's stone, from BAR_IDTL under the tag row D.
      expect(stones.find((r: any) => r.MAIN_SRNO === 2)).toMatchObject({
        ENTRY_TYPE: 'S',
        DM_CODE: 'D01',
        DM_SIGN: '+',
        TAG_NO: 'TAG001',
        VCH_SRNO: 77,
        MAIN_IT_CODE: 'G',
        INOUT_TYPE: 'P',
      });
      // A line kept without stock posts no stone (:783 `A.WITH_STOCK = 'Y'`).
      await exec(`UPDATE "PR_DETL" SET "WITH_STOCK"='N' WHERE tenant_id=$1`);
      expect((await built('purchase', 'PU/00001', 'DM_DATA')).map((r: any) => r.MAIN_SRNO)).toEqual(
        [2],
      );
    });

    it('builds the stones of approvals, tag opening, tag cancel and the other covered books with the desktop key and sign', async () => {
      // area, detail table, stone table, book, MAIN_SRNO, ENTRY_TYPE, DM_SIGN, INOUT_TYPE (Ac_Stock.cs:743-892)
      const cases: Array<[string, string, string, string, number, string, string, string]> = [
        ['approval', 'APR_DETL', 'APR_IDTL', 'AI', 1, 'S', '-', 'O'],
        ['approval', 'APR_DETL', 'APR_IDTL', 'AR', 2, 'S', '+', 'I'],
        ['tag-opening', 'BAR_DETL', 'BAR_IDTL', '000', 1, 'S', '+', 'P'],
        ['tag-opening', 'BAR_DETL', 'BAR_IDTL', 'TG', 1, 'S', '+', 'P'],
        ['tag-cancel', 'BAR_CAN_DETL', 'BAR_CAN_IDTL', 'TC', 1, 'S', '-', 'O'],
        ['sales-return', 'SL_DETL', 'SL_IDTL', 'SR', 1, 'S', '-', 'S'],
        ['sales-return', 'BAR_DETL', 'BAR_IDTL', 'SR', 2, 'S', '+', 'I'],
        ['wholesale', 'RATE_CUT_ISU', 'SL_IDTL', 'WS', 1, 'S', '-', 'S'],
      ];
      for (const [area, detail, stones, book, main, entry, sign, inout] of cases) {
        await wipeVouchers();
        await ins(detail, line(book, '00001', { BOOK_NAME: book }));
        await ins(stones, stoneLine(book, '00001', { TAG_NO: 'TAG001' }));
        const rows = await built(area, `${book}/00001`, 'DM_DATA');
        expect(rows.length, `${area} ${book}`).toBe(1);
        expect(rows[0], `${area} ${book}`).toMatchObject({
          MAIN_SRNO: main,
          SR_NO: 1,
          ISR_NO: 1,
          ENTRY_TYPE: entry,
          DM_SIGN: sign,
          INOUT_TYPE: inout,
          DM_CODE: 'D01',
          MAIN_IT_CODE: 'G',
          TBL_CODE: '001',
        });
      }
    });

    it('builds the stones of an item opening, dated the day before the year opens (Dm_Itm_Opbl_Detl, Ac_Stock.cs:737)', async () => {
      await ins('ITM_OPBL', { ...line('000', 'G', { IT_CODE: 'DM' }), DATA_TYPE: 'A' });
      const [stone] = await built('item-opening', '000/G', 'DM_DATA');
      expect(stone).toMatchObject({
        MAIN_SRNO: 1,
        SR_NO: 1,
        ISR_NO: 1,
        VCH_DATE: `${y}-03-31`,
        ENTRY_TYPE: 'L',
        BOOK_NAME: 'ITOBL',
        AC_CODE: '00000',
        IT_CODE: 'DM',
        DM_CODE: 'DM',
        DM_PCS: 1,
        DM_WT: 2,
        DM_SIGN: '+',
        DM_RATE: 5000,
        DM_AMT: 9500,
        TAG_NO: 'N',
        VCH_SRNO: 0,
        MAIN_IT_CODE: '',
        INOUT_TYPE: 'P',
        TBL_CODE: '',
      });
    });

    // ---- LOT_DETL ---------------------------------------------------------------------------------------------------
    it('builds the lot of a purchase line (PrKr_Lot, Ac_Stock.cs:625)', async () => {
      await ins('PR_DATA', { ...line('PU', '00001'), EMP_CODE: 'E9', AC_CODE: 'SUP' });
      await ins('AC_MAST', { CO_CODE: '01', LC_CODE: '01', AC_CODE: 'SUP', AC_SHORT: 'SP' });
      await ins('PR_DETL', line('PU', '00001', { LOT_NO: 'LOT1', IT_TYPE: 'G', PR_CODE: 'GL' }));
      const [lot, ...more] = await built('purchase', 'PU/00001', 'LOT_DETL');
      expect(more).toEqual([]);
      expect(lot).toMatchObject({
        CO_CODE: '01',
        LC_CODE: '01',
        CO_YEAR: YEAR,
        CO_BOOK: 'PU',
        VCH_NO: '00001',
        SR_NO: 1,
        VCH_DATE: D,
        VCH_TYPE: 'PR',
        INOUT_TYPE: 'I',
        ENTRY_TYPE: 'L',
        BOOK_NAME: 'PURCHASE',
        AC_CODE: 'CUST',
        IT_CODE: 'G',
        IT_TYPE: 'G',
        LOT_NO: 'LOT1',
        IT_PCS: 1,
        IT_GWT: 2,
        IT_NWT: 1.9,
        IT_SIGN: '+',
        HD_VCH_NO: '00001',
        MAIN_USER: 'u1',
        DATA_TYPE: 'A',
        DATA_TRFR: 'N',
        TAG_NO: '',
        VCH_SRNO: 0,
        TAG_IT_CODE: '',
        EMP_CODE: 'E9',
        PR_CODE: 'GL',
        KR_CODE: 'SP',
      });
      // No lot number, no lot row (`A.LOT_NO <> ''`).
      await exec(`UPDATE "PR_DETL" SET "LOT_NO"='' WHERE tenant_id=$1`);
      expect(await built('purchase', 'PU/00001', 'LOT_DETL')).toEqual([]);
    });

    it('builds the lot of a generated tag and of a stock adjust line (TagGen_Lot :639, StkAdj_Lot :645)', async () => {
      await ins('BAR_DATA', { ...line('TG', '00001'), STK_IT_CODE: 'GS' });
      await ins(
        'BAR_DETL',
        line('TG', '00001', { LOT_NO: 'LOT2', IT_TYPE: 'G', PR_CODE: 'GL', KR_NAME: 'KR' }),
      );
      const [tagLot] = await built('tag-opening', 'TG/00001', 'LOT_DETL');
      expect(tagLot).toMatchObject({
        VCH_TYPE: 'TGN',
        INOUT_TYPE: 'I',
        ENTRY_TYPE: 'T',
        BOOK_NAME: 'TAG GEN',
        IT_CODE: 'GS',
        IT_TYPE: 'G',
        LOT_NO: 'LOT2',
        IT_SIGN: '-',
        TAG_NO: 'TAG001',
        VCH_SRNO: 77,
        TAG_IT_CODE: 'G',
        PR_CODE: 'GL',
        KR_CODE: 'KR',
      });
      // TagGen_Lot writes no EMP_CODE: the column is not compared for its row.
      expect(Object.keys(tagLot!)).not.toContain('EMP_CODE');

      await ins('BAR_CAN_DATA', { ...line('SA', '00001'), EMP_CODE: 'E7' });
      await ins(
        'BAR_CAN_DETL',
        line('SA', '00001', { LOT_NO: 'LOT3', IT_TYPE: 'G', ITM_SIGN: '-' }),
      );
      const [adjustLot] = await built('tag-cancel', 'SA/00001', 'LOT_DETL');
      expect(adjustLot).toMatchObject({
        VCH_TYPE: 'SAJ',
        INOUT_TYPE: 'O',
        ENTRY_TYPE: 'L',
        BOOK_NAME: 'STOCK ADJUST',
        LOT_NO: 'LOT3',
        IT_SIGN: '-',
        TAG_NO: '',
        VCH_SRNO: 0,
        EMP_CODE: 'E7',
        PR_CODE: '',
        KR_CODE: '',
      });
    });

    it('reports lot or stone rows of a book no builder fills as rows the desktop would remove', async () => {
      // Sales Order has no stone or lot builder; StockRefresh deletes those tables first (MS_UPDATE.cs:2865-2869).
      await ins('SL_ORD_DETL', line('SO', '00001', { TAG_STK_LESS: 'Y' }));
      await storeBuilt('sales-order', 'SO/00001');
      expect(await voucher('sales-order', 'SO/00001')).toMatchObject({ status: 'match' });
      await ins('LOT_DETL', {
        CO_CODE: '01',
        LC_CODE: '01',
        CO_YEAR: YEAR,
        CO_BOOK: 'SO',
        VCH_NO: '00001',
        SR_NO: 1,
      });
      expect(await voucher('sales-order', 'SO/00001')).toMatchObject({
        status: 'differs',
        onlyStored: ['LOT_DETL 1'],
      });
    });

    // ---- The corrections the desktop makes first --------------------------------------------------------------------
    it('recomputes a missing tag fine and its karigar weights before it builds (MS_UPDATE.cs:2695, :2715, :2721)', async () => {
      // 10 x (91.6 + 1.5) / 100 = 9.31; the karigar fine is then 0 or less, so :2721 copies the tag's net, touch,
      // wastage and fine into the karigar columns.
      await ins(
        'BAR_DETL',
        line('000', '00001', {
          ITM_NWT: 10,
          ITM_TOUCH: 91.6,
          ITM_WEST_PRC: 1.5,
          ITM_FINE: 0,
          KR_NET_WT: 0,
          KR_FINE: 0,
        }),
      );
      const [row] = await built('tag-opening', '000/00001', 'MAIN_STOCK');
      expect(row).toMatchObject({
        ITM_NWT: 10,
        ITM_FINE: 9.31,
        KR_NWT: 10,
        KR_TOUCH: 91.6,
        KR_WEST: 1.5,
        KR_FINE: 9.31,
      });
      // The stock stored from the uncorrected tag differs; the desktop would rewrite it.
      await ins('MAIN_STOCK', {
        ...Object.fromEntries(TARGET_COLUMNS.MAIN_STOCK.map((c) => [c, (row as any)[c]])),
        ITM_FINE: 0,
        KR_FINE: 0,
      });
      const v = await voucher('tag-opening', '000/00001');
      expect(v).toMatchObject({ status: 'differs' });
      expect(v!.changed.map((c) => c.col).sort()).toEqual(['ITM_FINE', 'KR_FINE']);
    });

    it('gives a sales return line the fine recomputed for its tag (MS_UPDATE.cs:2697)', async () => {
      await ins(
        'BAR_DETL',
        line('000', '00001', { ITM_NWT: 10, ITM_TOUCH: 90, ITM_WEST_PRC: 0, ITM_FINE: 0 }),
      );
      await ins('SL_DETL_RTN', line('SR', '00001', { ITM_FINE: 5.5 }));
      const rows = await built('sales-return', 'SR/00001', 'MAIN_STOCK');
      // SaleReturn_Stk SR_NO 2 (Ac_Stock.cs:248): ITM_FINE and KR_FINE are the line's fine, now 10 x 90 / 100.
      expect(rows.find((r: any) => r.SR_NO === 2)).toMatchObject({ ITM_FINE: 9, KR_FINE: 9 });
    });

    it("turns a tag number 'Y' into 'N' and fills a blank data type, and calls a stored blank minor (NextDm MS_UPDATE.cs:2689, :2746)", async () => {
      // The Lite button's statement is TAG_NO = 'N' WHERE TAG_NO = 'Y' (B153); the unified blank-to-'N' (:2705) is not
      // the Lite build's, so a blank tag number stays blank.
      await ins('BAR_DETL', line('000', '00001', { TAG_NO: 'Y', DATA_TYPE: null }));
      await ins('BAR_DETL', line('000', '00002', { TAG_NO: '' }));
      const [row] = await built('tag-opening', '000/00001', 'MAIN_STOCK');
      expect(row).toMatchObject({ TAG_NO: 'N', DATA_TYPE: 'A' });
      const [blank] = await built('tag-opening', '000/00002', 'MAIN_STOCK');
      expect(blank).toBeDefined();
      expect(String(blank?.TAG_NO ?? '').trim()).toBe('');
      await ins('MAIN_STOCK', {
        ...Object.fromEntries(TARGET_COLUMNS.MAIN_STOCK.map((c) => [c, (row as any)[c]])),
        TAG_NO: 'N',
        DATA_TYPE: null,
      });
      const v = await voucher('tag-opening', '000/00001');
      expect(v).toMatchObject({ status: 'minor' });
      expect(v!.changed.map((c) => [c.col, c.kind]).sort()).toEqual([['DATA_TYPE', 'blank']]);
    });

    it("keeps a sale line's and a wholesale line's own karigar fine: the Lite button copies none from the tag (B152)", async () => {
      // NextDm MS_UPDATE.cs:2700-2709 has no KR_FINE update into SL_DETL / RATE_CUT_ISU (unified :2726, :2728).
      await ins('BAR_DETL', line('000', '00001', { CO_YEAR: '2025-2026', KR_FINE: 1.65 }));
      await ins('SL_DETL', line('SL', '00001', { KR_FINE: 1.7 }));
      await ins('RATE_CUT_ISU', line('WS', '00001', { KR_FINE: 1.7 }));
      const [sale] = (await built('sales', 'SL/00001', 'MAIN_STOCK')).filter(
        (r: any) => r.SR_NO === 3,
      );
      expect(sale).toMatchObject({ KR_FINE: 1.7 });
      const [wholesale] = (await built('wholesale', 'WS/00001', 'MAIN_STOCK')).filter(
        (r: any) => r.SR_NO === 1,
      );
      expect(wholesale).toMatchObject({ KR_FINE: 1.7 });
      // A second tag row with another karigar fine no longer makes the sale unverified.
      await ins('BAR_DETL', line('000', '00002', { CO_YEAR: '2024-2025', KR_FINE: 1.6 }));
      expect((await voucher('sales', 'SL/00001'))?.status).not.toBe('unverified');
    });

    it('fills blank tag numbers of approval and tag cancel lines (MS_UPDATE.cs:2749, :2751, :2752)', async () => {
      await ins('APR_DETL', line('AI', '00001', { TAG_NO: '', BOOK_NAME: 'APR ISU' }));
      expect((await built('approval', 'AI/00001', 'MAIN_STOCK'))[0]).toMatchObject({ TAG_NO: 'N' });
      // A tag cancel line whose tag has 5 characters or fewer counts as untagged.
      await ins('BAR_CAN_DETL', line('TC', '00001', { TAG_NO: 'AB12', ITM_SIGN: '-' }));
      expect((await built('tag-cancel', 'TC/00001', 'MAIN_STOCK'))[0]).toMatchObject({
        TAG_NO: 'N',
      });
    });

    it('gives a sale line whose stock row has serial 0 the serial of its tag (MS_UPDATE.cs:2771-2781)', async () => {
      await ins('BAR_DETL', line('000', '00001', { VCH_SRNO: 55 }));
      await ins('SL_DETL', line('SL', '00001', { VCH_SRNO: 0, BOOK_NAME: 'SALES' }));
      await ins('MAIN_STOCK', {
        CO_CODE: '01',
        LC_CODE: '01',
        CO_YEAR: YEAR,
        CO_BOOK: 'SL',
        VCH_NO: '00001',
        SR_NO: 3,
        ISR_NO: 1,
        TAG_NO: 'TAG001',
        ITM_GWT: 2,
        ITM_SIGN: '-',
        VCH_SRNO: 0,
        BOOK_NAME: 'SALES',
      });
      const [sale] = (await built('sales', 'SL/00001', 'MAIN_STOCK')).filter(
        (r: any) => r.SR_NO === 3,
      );
      expect(sale).toMatchObject({ VCH_SRNO: 55 });
    });

    it("takes the tag's weights for a sale line without them when the stock view is NEW (MS_UPDATE.cs:2809, :2811)", async () => {
      await exec(`UPDATE "CO_SET" SET "STOCK_RPT_TYPE"='NEW' WHERE tenant_id=$1`);
      await ins('SL_DETL', line('SL', '00001', { TAG_GWT: 0, TAG_NWT: 0 }));
      const [sale] = (await built('sales', 'SL/00001', 'MAIN_STOCK')).filter(
        (r: any) => r.SR_NO === 3,
      );
      // NEW posts the tag weights (Ac_Stock.cs:112-113), which the desktop first sets to the line's when they are 0.
      expect(sale).toMatchObject({ ITM_GWT: 2, ITM_NWT: 1.9 });
    });

    it("gives a sale line, and every stock row, with no table code the table '001' (MS_UPDATE.cs:2896, :3047)", async () => {
      await ins('SL_DETL', line('SL', '00001', { TBL_CODE: '', TAG_NO: 'N' }));
      await ins('SL_PR_DETL', line('SL', '00001', { IT_CODE: 'OG' }));
      const rows = await built('sales', 'SL/00001', 'MAIN_STOCK');
      expect(rows.map((r: any) => [r.SR_NO, r.TBL_CODE]).sort()).toEqual([
        [3, '001'],
        [4, '001'],
      ]);
      // A NULL size and design number become blank after the rebuild (MS_UPDATE.cs:2829-2830).
      await exec(`UPDATE "SL_DETL" SET "ITM_SIZE"=NULL,"DESIGN_NO"=NULL WHERE tenant_id=$1`);
      const [line3] = (await built('sales', 'SL/00001', 'MAIN_STOCK')).filter(
        (r: any) => r.SR_NO === 3,
      );
      expect(line3).toMatchObject({ ITM_SIZE: '', DESIGN_NO: '' });
    });

    // ---- What the corrections leave unsettled: never a match, never a guess -----------------------------------------
    it('does not check a voucher whose tag serial the desktop would renumber first (MS_UPDATE.cs:2760, :2898)', async () => {
      await ins('BAR_DETL', line('000', '00001', { VCH_SRNO: 0 }));
      await storeBuilt('tag-opening', '000/00001');
      const v = await voucher('tag-opening', '000/00001');
      expect(v).toMatchObject({ status: 'unverified' });
      expect(v!.reason).toContain('renumbers a tag serial');
      expect(v!.desktop).toEqual(['MS_UPDATE.cs:2760,2898']);
      expect(v!.reason).not.toMatch(/\.cs|MS_UPDATE/);
    });

    it('does not check a tag the desktop would correct from another row of the same tag and serial (MS_UPDATE.cs:2695)', async () => {
      await ins('BAR_DETL', line('000', '00001', { ITM_FINE: 0 }));
      await ins('BAR_DETL', line('SR', '00001', { ITM_FINE: 1.71 }));
      expect(await voucher('tag-opening', '000/00001')).toMatchObject({ status: 'unverified' });
    });

    it('does not check approvals while tour returns exist, which reset them first (MS_UPDATE.cs:2797, :2801)', async () => {
      await ins('APR_DETL', line('AI', '00001', { BOOK_NAME: 'APR ISU' }));
      await storeBuilt('approval', 'AI/00001');
      expect(await voucher('approval', 'AI/00001')).toMatchObject({ status: 'match' });
      await ins('APR_DETL', line('ER', '00001', { BOOK_NAME: 'EMP REC', TAG_NO: 'TAG009' }));
      expect(await voucher('approval', 'AI/00001')).toMatchObject({ status: 'unverified' });
    });

    it('does not check a generated tag lot whose product or item type the desktop refills first (MS_UPDATE.cs:2765)', async () => {
      await ins('BAR_DATA', { ...line('TG', '00001'), STK_IT_CODE: 'GS' });
      await ins('BAR_DETL', line('TG', '00001', { LOT_NO: 'LOT2', IT_TYPE: 'G', PR_CODE: '' }));
      const v = await voucher('tag-opening', 'TG/00001');
      expect(v).toMatchObject({ status: 'unverified' });
      expect(v!.desktop).toEqual(['MS_UPDATE.cs:2760,2765']);
    });

    // ---- The item opening ----------------------------------------------------------------------------------------------
    it('does not compare an opening carried from the previous year, for which the web keeps no stock rows', async () => {
      await ins('ITM_OPBL', { ...line('000', 'G'), DATA_TYPE: 'A', CARRIED_FROM: '2025-2026' });
      const v = await voucher('item-opening', '000/G');
      expect(v).toMatchObject({ status: 'unverified', expectedRows: 0 });
      expect(v!.reason).toContain('carried from the previous year');
      // A hand-keyed line next to it is compared as usual.
      await ins('ITM_OPBL', { ...line('000', 'G', { SR_NO: 2, IT_CODE: 'S' }), DATA_TYPE: 'A' });
      expect(await voucher('item-opening', '000/G')).toMatchObject({
        status: 'missing',
        expectedRows: 1,
      });
    });

    it("keeps the item opening's rows of book 000 out of the tag opening of the same book", async () => {
      await ins('ITM_OPBL', { ...line('000', 'G', { IT_CODE: 'DM' }), DATA_TYPE: 'A' });
      await storeBuilt('item-opening', '000/G');
      expect(await voucher('item-opening', '000/G')).toMatchObject({ status: 'match' });
      // Book 000 is an OPSTK book here: its ITM OPBL stock rows and ITOBL stone rows are not tag-opening orphans.
      expect(await voucher('tag-opening', '000/G')).toBeUndefined();
    });

    /** Remove the vouchers of one case, keeping the books and items. */
    async function wipeVouchers() {
      for (const table of [
        'APR_DETL',
        'APR_IDTL',
        'BAR_DETL',
        'BAR_IDTL',
        'BAR_CAN_DETL',
        'BAR_CAN_IDTL',
        'SL_DETL',
        'SL_IDTL',
        'RATE_CUT_ISU',
        'RATE_CUT_REC',
        'MAIN_STOCK',
        'DM_DATA',
      ])
        await withTenant(owner, T, async (tx: any) => {
          await tx.$executeRawUnsafe(`SET LOCAL "app.allow_repair_purge"='on'`);
          await tx.$executeRawUnsafe(`DELETE FROM "${table}" WHERE tenant_id=$1`, T);
        });
    }
  });
}
