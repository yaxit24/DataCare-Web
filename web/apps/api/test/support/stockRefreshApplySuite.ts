import { createHash } from 'node:crypto';
import { PrismaClient, withTenant } from '@datacare/db';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { hashPassword } from '../../src/modules/auth/password.js';
import '../../src/modules/utilities/dataRefreshOps.js';
import { applyRepair, previewRepair } from '../../src/modules/utilities/dataRepair.js';
import { undoRun } from '../../src/modules/utilities/dataRefreshUndo.js';
import {
  checkStockAreaTx,
  completeStockScope,
  stockCheck,
  stockSettingsTx,
} from '../../src/modules/utilities/stockRefresh.js';
import { STOCK_AREAS } from '../../src/modules/utilities/stockRefreshSpecs.js';
import { STOCK_REFRESH_VERIFIED } from '../../src/modules/utilities/stockRefreshApply.js';
import { assertIsolatedTestDatabase } from './isolatedDatabase.js';

/**
 * Data Refresh > Stock APPLY (WP-D5, G47), as a suite run once with the API process in UTC and once in Asia/Kolkata.
 *
 * Wrong rows are seeded and the apply must leave exactly the rows the desktop builder writes. Those rows are written out
 * by hand from the builders' SELECT lists (Sale_Stk, Ac_Stock.cs:114-117; Tag_Opbl_Stk, Ac_Stock.cs:29) and the
 * corrections of the Stock button (MS_UPDATE.cs:2695, :2896, :3047), never read from the check's output. Apply is off
 * for every area until the real-year replay (D11), so the suite switches the two areas on to prove what Apply would do.
 */
export function stockRefreshApplySuite(T: string, OTHER: string): void {
  const run = process.env.RUN_DB_INTEGRITY_TESTS === '1';
  const y = 2026;
  const YEAR = `${y}-${y + 1}`;
  const D = `${y}-06-10`;
  const CO = '01';
  const OPERATOR = 'stockadmin';
  const PASSWORD = 'stock-apply-pass-1';
  const scope = { tenantId: T, coCode: CO, lcCode: '01', coYear: YEAR };
  const BOOKS: Array<[string, string, string, string]> = [
    ['SL', 'SALES', 'O', 'SL'],
    ['TO', 'OPSTK', 'I', 'IOP'],
    ['WS', 'WH SALES', 'O', 'WHSL'],
    ['PU', 'PURCHASE', 'I', 'PURC'],
    ['SO', 'SALES ORDER', 'I', 'SORD'],
  ];

  /** The areas Lite can apply, read before the suite switches others on. */
  const LIVE_AREAS = [...STOCK_REFRESH_VERIFIED].sort();

  (run ? describe : describe.skip)('Data Refresh stock apply', () => {
    const owner = new PrismaClient({
      datasources: { db: { url: process.env.MIGRATE_DATABASE_URL ?? '' } },
    });
    const runtime = new PrismaClient();
    const exec = (tenant: string, sql: string, ...args: unknown[]) =>
      withTenant(owner, tenant, (tx: any) => tx.$executeRawUnsafe(sql, tenant, ...args));
    const query = (sql: string, ...args: unknown[]): Promise<any[]> =>
      withTenant(owner, T, (tx: any) => tx.$queryRawUnsafe(sql, T, ...args));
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
      await ins('CO_SET', { CO_CODE: CO }, tenant);
      await ins('YEAR_MAST', { CO_CODE: CO, CO_YEAR: YEAR, OP_DATE: `${y}-04-01` }, tenant);
      for (const [code, main, inout, sname] of BOOKS)
        await ins(
          'BOOK_DATA',
          {
            CO_CODE: CO,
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
      await ins(
        'LOGIN_MAST',
        {
          CO_CODE: CO,
          LOGIN_NAME: OPERATOR,
          LOGIN_PWD: await hashPassword(PASSWORD),
          LOGIN_CATG: 'ADMIN',
        },
        tenant,
      );
    };

    const line = (book: string, vch: string, extra: Record<string, unknown> = {}) => ({
      CO_CODE: CO,
      LC_CODE: '01',
      CO_YEAR: YEAR,
      CO_BOOK: book,
      VCH_NO: vch,
      SR_NO: 1,
      VCH_DATE: D,
      VCH_TIME: `${D} 10:30:00`,
      STK_DATE: D,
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
      DATA_TYPE: 'A',
      WITH_STOCK: 'Y',
      RATE_TYPE: 'G',
      ...extra,
    });

    /** A MAIN_STOCK row as the desktop's INSERT leaves it: every one of its 49 columns. */
    const stock = (book: string, vch: string, extra: Record<string, unknown>) => ({
      CO_CODE: CO,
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
      ENTRY_TIME: `${D}T10:30:00`,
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

    /** Sale_Stk SR_NO 3 (Ac_Stock.cs:114) for the tagged line, SR_NO 4 (:116) for the old-gold line. */
    const saleRows = (vch = '00001') => [
      stock('SL', vch, {
        SR_NO: 3,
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
      stock('SL', vch, {
        SR_NO: 4,
        VCH_TYPE: 'SL',
        BOOK_NAME: 'SALES',
        IT_CODE: 'OG',
        // Ac_Stock.cs:117 writes '' and MS_UPDATE.cs:3047 gives a row with no table code the table '001'.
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
    const seedSale = async (vch = '00001', lineExtra: Record<string, unknown> = {}) => {
      await ins('SL_DETL', line('SL', vch, lineExtra));
      await ins(
        'SL_PR_DETL',
        line('SL', vch, {
          IT_CODE: 'OG',
          ITM_GWT: 1.5,
          ITM_NWT: 1.4,
          ITM_TOUCH: 80,
          ITM_FINE: 1.12,
          ITM_RATE: 6000,
          NET_AMT: 8400,
        }),
      );
      for (const row of saleRows(vch)) await ins('MAIN_STOCK', row);
    };

    /** Tag_Opbl_Stk ISR_NO 1 (Ac_Stock.cs:29) of the opening tag below, its fine as MS_UPDATE.cs:2695 recomputes it. */
    const openingRow = () =>
      stock('TO', '00001', {
        SR_NO: 1,
        ISR_NO: 1,
        VCH_TYPE: 'TAGOP',
        BOOK_NAME: 'TAG OPBL',
        AC_CODE: '',
        TAG_NO: 'T1',
        VCH_SRNO: 77,
        TBL_CODE: '001',
        TR_TYPE: 'P',
        ITM_SIGN: '+',
        ITM_QTY: 1,
        ITM_PCS: 1,
        ITM_GWT: 2,
        ITM_NWT: 1.9,
        ITM_TOUCH: 90,
        ITM_WEST: 0,
        // 1.9 x (90 + 0) / 100: the stored fine of 0 is recomputed first (MS_UPDATE.cs:2686-2695).
        ITM_FINE: 1.71,
        ITM_RATE: 5000,
        ITM_AMT: 9500,
        LBR_RATE: 10,
        LBR_AMT: 100,
        OTH_AMT: 5,
        ITM_MRP: 0,
        NET_AMT: 0,
        KR_NWT: 1.9,
        KR_TOUCH: 91,
        KR_WEST: 1,
        KR_FINE: 1.7,
        KR_LBR_AMT: 0,
        KR_OTH_AMT: 0,
        KR_COST: 8000,
        EMP_CODE: '',
        DESIGN_NO: 'D1',
        ITM_SIZE: 'S',
        ITM_DESC: '',
        GHT_PRC: 0,
        ITM_LOT: '',
        ITM_DISC: '0',
      });

    /** A rebuilt row: the columns the desktop's INSERT leaves out take the table default (NULL). */
    const rebuilt = (row: Record<string, unknown>) => ({
      ...row,
      GRID_SCROLL: null,
      ITM_COLOR: null,
      OTH_FINE: null,
    });
    const storedStock = async (book: string, vch: string, tenant = T): Promise<any[]> =>
      (
        (await withTenant(owner, tenant, (tx: any) =>
          tx.$queryRawUnsafe(
            `SELECT to_jsonb(t) - 'row_id' - 'tenant_id' AS r FROM "MAIN_STOCK" t
              WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY "SR_NO","ISR_NO"`,
            tenant,
            book,
            vch,
          ),
        )) as any[]
      ).map((x: any) => x.r);
    const rowIds = async (book: string, vch: string) =>
      (
        await query(
          `SELECT row_id::text id FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY row_id`,
          book,
          vch,
        )
      ).map((r) => r.id);
    const statusOf = async (areaId: string, vch: string) =>
      (await stockCheck(runtime, areaId, scope, { limit: 100, status: undefined })).vouchers.find(
        (v) => v.vchNo === vch,
      )?.status ?? 'match';

    const backup = async () => {
      const checksum = createHash('sha256')
        .update(`${T}:${Math.random()}:${Date.now()}`)
        .digest('hex');
      await exec(
        T,
        `INSERT INTO "company_backup_run"(tenant_id,co_code,checksum,document_version,generated_at,table_count,row_count,operator)
         VALUES ($1,$2,$3,1,now(),1,0,$4)`,
        CO,
        checksum,
        OPERATOR,
      );
      return checksum;
    };
    const authority = async (op: string) => ({
      operator: OPERATOR,
      confirmation: `${op} ${CO}`,
      reason: 'rebuild the stock rows of vouchers that differ',
      operatorPassword: PASSWORD,
      backupReference: await backup(),
    });
    const applyArea = async (areaId: string) => {
      const op = `data-refresh-stock-${areaId}`;
      const preview = await previewRepair(runtime, op, scope, OPERATOR);
      expect(preview.completionText).toBe('Stock Refresh Process Complete.'); // MS_UPDATE.cs:2827
      return applyRepair(runtime, op, scope, {
        previewHash: preview.previewHash,
        ...(await authority(op)),
      });
    };

    beforeAll(async () => {
      assertIsolatedTestDatabase();
      await wipe();
    });
    beforeEach(async () => {
      (STOCK_REFRESH_VERIFIED as Set<string>).add('sales');
      (STOCK_REFRESH_VERIFIED as Set<string>).add('tag-opening');
      await wipe();
      await seedMasters();
    });
    afterAll(async () => {
      (STOCK_REFRESH_VERIFIED as Set<string>).delete('sales');
      (STOCK_REFRESH_VERIFIED as Set<string>).delete('tag-opening');
      await wipe();
      await runtime.$disconnect();
      await owner.$disconnect();
    });

    it('is off for every area until the real-year replay (D11): preview works, apply is refused', async () => {
      (STOCK_REFRESH_VERIFIED as Set<string>).delete('sales');
      await seedSale();
      await exec(T, `UPDATE "MAIN_STOCK" SET "ITM_NWT"=2.5 WHERE tenant_id=$1 AND "SR_NO"=3`);
      const op = 'data-refresh-stock-sales';
      const preview = await previewRepair(runtime, op, scope, OPERATOR);
      expect(preview.applyAvailable).toBe(false);
      expect(preview.blockedReason).toContain('real year');
      expect(preview.diffs).toEqual([{ table: 'MAIN_STOCK', insert: 0, update: 1, delete: 0 }]);
      await expect(
        applyRepair(runtime, op, scope, {
          previewHash: preview.previewHash,
          ...(await authority(op)),
        }),
      ).rejects.toMatchObject({ code: 'preview-only' });
      expect((await storedStock('SL', '00001'))[0].ITM_NWT).toBe(2.5);
    });

    it('rebuilds a sale with a wrong weight, a missing row and an extra row to the Sale_Stk rows, and records the run', async () => {
      await seedSale();
      await exec(T, `UPDATE "MAIN_STOCK" SET "ITM_NWT"=2.5 WHERE tenant_id=$1 AND "SR_NO"=3`);
      await exec(T, `DELETE FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "SR_NO"=4`);
      await ins(
        'MAIN_STOCK',
        stock('SL', '00001', { SR_NO: 9, TR_TYPE: 'O', ITM_SIGN: '-', VCH_TYPE: 'SL' }),
      );
      // A matching sale, an orphan row and another tenant's wrong row stay exactly as they are.
      await seedSale('00002');
      const untouched = await rowIds('SL', '00002');
      await ins('MAIN_STOCK', stock('SL', '00009', { SR_NO: 3, TR_TYPE: 'S', ITM_SIGN: '-' }));
      await seedMasters(OTHER);
      await ins('SL_DETL', line('SL', '00001'), OTHER);
      await ins('MAIN_STOCK', stock('SL', '00001', { SR_NO: 3, ITM_NWT: 7 }), OTHER);

      expect(await statusOf('sales', '00001')).toBe('differs');
      const result = await applyArea('sales');
      expect(result.deduplicated).toBe(false);
      expect(result.applied).toEqual([{ table: 'MAIN_STOCK', insert: 1, update: 1, delete: 1 }]);

      expect(await storedStock('SL', '00001')).toEqual(saleRows().map(rebuilt));
      expect(await statusOf('sales', '00001')).toBe('match');
      expect(await rowIds('SL', '00002')).toEqual(untouched);
      expect(await statusOf('sales', '00009')).toBe('orphan');
      expect((await storedStock('SL', '00001', OTHER))[0].ITM_NWT).toBe(7);

      const runs = await query(
        `SELECT state, operation_id, co_year, applied_counts, before_rows IS NOT NULL AS kept FROM "data_repair_run"
          WHERE tenant_id=$1 AND state='applied'`,
      );
      expect(runs).toEqual([
        {
          state: 'applied',
          operation_id: 'data-refresh-stock-sales',
          co_year: YEAR,
          applied_counts: [{ table: 'MAIN_STOCK', insert: 1, update: 1, delete: 1 }],
          kept: true,
        },
      ]);
      // A second preview is clean: nothing left to rebuild.
      const again = await previewRepair(runtime, 'data-refresh-stock-sales', scope, OPERATOR);
      expect(again.diffs).toEqual([]);
    });

    /** What `line` gives every row of a tagged line, in the stock row's columns. */
    const LINE_CELLS = {
      TAG_NO: 'T1',
      VCH_SRNO: 77,
      TBL_CODE: '002',
      ITM_PCS: 1,
      ITM_GWT: 2,
      ITM_NWT: 1.9,
      ITM_TOUCH: 90,
      ITM_WEST: 2,
      ITM_FINE: 1.75,
      ITM_RATE: 5000,
      ITM_AMT: 9500,
      LBR_RATE: 10,
      LBR_AMT: 100,
      OTH_AMT: 5,
      ITM_MRP: 9999,
      NET_AMT: 9605,
      KR_NWT: 1.8,
      KR_TOUCH: 91,
      KR_WEST: 1,
      KR_FINE: 1.7,
      KR_COST: 8000,
      EMP_CODE: 'E1',
      DESIGN_NO: 'D1',
      ITM_SIZE: 'S',
    };
    /** Every column has a value of its own, so a column filled from its neighbour shows. */
    const distinct = {
      TBL_CODE: '002',
      ITM_WEST_PRC: 2,
      ITM_FINE: 1.75,
      ITM_MRP: 9999,
      KR_NET_WT: 1.8,
      ITM_GHT_PRC: 4,
      ITM_REMARK: 'remark',
    };
    /**
     * W11: Apply is on in Lite for these three areas only. Each voucher has its lines and no stock row, Apply writes the
     * rows, and every column stands as the desktop's INSERT gives it (line numbers of the NextDm Ac_Stock.cs).
     */
    const LITE_EXAMPLES: Array<{
      area: string;
      seed: () => Promise<void>;
      book: string;
      rows: () => Array<Record<string, unknown>>;
    }> = [
      {
        area: 'wholesale',
        book: 'WS',
        seed: async () => {
          await ins('RATE_CUT_ISU', line('WS', '00001', { ...distinct, ISU_NO: 'AI-1' }));
          await ins('RATE_CUT_REC', line('WS', '00001', { ...distinct, IT_CODE: 'R' }));
        },
        rows: () => [
          // :144, the line goes out.
          stock('WS', '00001', {
            ...LINE_CELLS,
            SR_NO: 1,
            VCH_TYPE: 'WHSL',
            BOOK_NAME: 'WH SALES',
            TR_TYPE: 'S',
            ITM_SIGN: '-',
            ITM_DESC: 'remark',
            ITM_LOT: 'L1',
          }),
          // :146, the received line comes in untagged, its cost weights the line's own.
          stock('WS', '00001', {
            ...LINE_CELLS,
            SR_NO: 2,
            VCH_TYPE: 'WHSL',
            BOOK_NAME: 'WH SALES',
            IT_CODE: 'R',
            TAG_NO: 'N',
            VCH_SRNO: 0,
            TR_TYPE: 'P',
            ITM_SIGN: '+',
            ITM_MRP: 0,
            KR_NWT: 1.9,
            KR_TOUCH: 90,
            KR_WEST: 2,
            KR_FINE: 1.75,
            KR_COST: 0,
            ITM_DESC: 'remark',
          }),
          // :150, a line billed from an approval comes back in first.
          stock('WS', '00001', {
            ...LINE_CELLS,
            SR_NO: 7,
            VCH_TYPE: 'APRTN',
            BOOK_NAME: 'WH SALES',
            TR_TYPE: 'I',
            ITM_SIGN: '+',
            EMP_CODE: '',
            ITM_DESC: 'remark',
            ITM_LOT: 'L1',
          }),
        ],
      },
      {
        area: 'purchase',
        book: 'PU',
        seed: async () => {
          await ins(
            'PR_DETL',
            line('PU', '00001', {
              ...distinct,
              TAG_NO: 'N',
              VCH_SRNO: 0,
              RATE_TYPE: 'P',
              ITM_PCS: 5,
              ITM_GWT: 20,
              ITM_NWT: 19,
              ITM_FINE: 17.5,
              FINE_CUT_PCS: 1,
              FINE_CUT_GWT: 2,
              FINE_CUT_NWT: 3,
              FINE_CUT_FINE: 0.5,
            }),
          );
          await ins(
            'BAR_DETL',
            line('PU', '00001', { ...distinct, KR_LBR_AMT: 11, KR_OTH_AMT: 12 }),
          );
        },
        rows: () => [
          // :131, the line comes in less its fine cut; the cost weights are the full line's.
          stock('PU', '00001', {
            ...LINE_CELLS,
            SR_NO: 1,
            VCH_TYPE: 'PURC',
            BOOK_NAME: 'PURCHASE',
            TAG_NO: 'N',
            VCH_SRNO: 0,
            TR_TYPE: 'P',
            ITM_SIGN: '+',
            ITM_PCS: 4,
            ITM_GWT: 18,
            ITM_NWT: 16,
            ITM_FINE: 17,
            ITM_MRP: 0,
            KR_NWT: 19,
            KR_TOUCH: 90,
            KR_WEST: 2,
            KR_FINE: 17.5,
            KR_COST: 9605,
            EMP_CODE: '',
            ITM_SIZE: '',
            GHT_PRC: 4,
            ITM_LOT: 'L1',
          }),
          // :133, one row per purchased tag, net amount 0.
          stock('PU', '00001', {
            ...LINE_CELLS,
            SR_NO: 2,
            VCH_TYPE: 'PURC',
            BOOK_NAME: 'PURCHASE',
            TR_TYPE: 'P',
            ITM_SIGN: '+',
            NET_AMT: 0,
            KR_LBR_AMT: 11,
            KR_OTH_AMT: 12,
            EMP_CODE: '',
            GHT_PRC: 4,
          }),
        ],
      },
      {
        area: 'sales-order',
        book: 'SO',
        seed: async () => {
          await ins('SL_PR_DETL', line('SO', '00001', { ...distinct, IT_CODE: 'OG' }));
          await ins('SL_ORD_DETL', line('SO', '00001', { ...distinct, TAG_STK_LESS: 'Y' }));
          // A line that keeps its tag in stock posts nothing.
          await ins('SL_ORD_DETL', line('SO', '00001', { SR_NO: 2, TAG_STK_LESS: 'N' }));
        },
        rows: () => [
          // :86, the old gold given as an advance comes in; the amount is the net amount.
          stock('SO', '00001', {
            SR_NO: 1,
            VCH_TYPE: 'SORD',
            BOOK_NAME: 'SALES ORDER',
            IT_CODE: 'OG',
            TBL_CODE: '001', // written blank, then filled (NextDm MS_UPDATE.cs:3022)
            TR_TYPE: 'P',
            ITM_SIGN: '+',
            ITM_PCS: 1,
            ITM_GWT: 2,
            ITM_NWT: 1.9,
            ITM_TOUCH: 90,
            ITM_FINE: 1.75,
            ITM_RATE: 5000,
            ITM_AMT: 9605,
            NET_AMT: 9605,
            KR_NWT: 1.9,
            KR_TOUCH: 90,
            KR_FINE: 1.75,
          }),
          // :88, the ordered tag leaves stock.
          stock('SO', '00001', {
            ...LINE_CELLS,
            SR_NO: 2,
            VCH_TYPE: 'SORD',
            BOOK_NAME: 'SALES ORDER',
            TR_TYPE: 'O',
            ITM_SIGN: '-',
            ITM_WEST: 0,
            GHT_PRC: 4,
          }),
        ],
      },
    ];
    it('has an example for every area whose apply is on', () => {
      expect(LITE_EXAMPLES.map((e) => e.area).sort()).toEqual(LIVE_AREAS);
    });
    it.each(LITE_EXAMPLES)(
      'writes every stock column of a $area voucher as the desktop does (W11)',
      async ({ area, book, seed, rows }) => {
        await seed();
        expect(await statusOf(area, '00001')).toBe('missing');
        const result = await applyArea(area);
        expect(result.applied).toEqual([
          { table: 'MAIN_STOCK', insert: rows().length, update: 0, delete: 0 },
        ]);
        expect(await storedStock(book, '00001')).toEqual(rows().map(rebuilt));
        expect(await statusOf(area, '00001')).toBe('match');
      },
    );

    it('gives the same fingerprint when the database returns the same rows in another order', async () => {
      await seedSale();
      await exec(T, `UPDATE "MAIN_STOCK" SET "ITM_NWT"=2.5 WHERE tenant_id=$1 AND "SR_NO"=3`);
      const area = STOCK_AREAS.find((a) => a.id === 'sales')!;
      let reversed = 0;
      const check = (backwards: boolean) =>
        withTenant(owner, T, async (tx: any) => {
          const reader = {
            $queryRawUnsafe: async (sql: string, ...args: unknown[]) => {
              const rows = await tx.$queryRawUnsafe(sql, ...args);
              if (!backwards || rows.length < 2 || !('r' in rows[0])) return rows;
              reversed += 1;
              return [...rows].reverse();
            },
          } as any;
          const settings = await stockSettingsTx(reader, scope);
          return checkStockAreaTx(reader, area, completeStockScope(scope), settings, true);
        });
      const forwards = await check(false);
      const backwards = await check(true);
      expect(reversed).toBeGreaterThan(0);
      expect(forwards.vouchers.map((v) => v.status)).toEqual(['differs']);
      expect(backwards.fingerprint).toBe(forwards.fingerprint);
    });

    it("writes the desktop's line correction back before rebuilding (SL_DETL.TBL_CODE, MS_UPDATE.cs:2896)", async () => {
      await seedSale('00001', { TBL_CODE: '' });
      await exec(T, `UPDATE "MAIN_STOCK" SET "TBL_CODE"='' WHERE tenant_id=$1 AND "SR_NO"=3`);
      expect(await statusOf('sales', '00001')).not.toBe('match');
      const result = await applyArea('sales');
      expect(result.applied).toContainEqual({ table: 'SL_DETL', insert: 0, update: 1, delete: 0 });
      const [lineRow] = await query(`SELECT "TBL_CODE" t FROM "SL_DETL" WHERE tenant_id=$1`);
      expect(lineRow.t).toBe('001');
      expect(await storedStock('SL', '00001')).toEqual(saleRows().map(rebuilt));
    });

    it('recomputes a missing tag fine on the tag and its opening stock row (MS_UPDATE.cs:2695, Ac_Stock.cs:29)', async () => {
      await ins('BAR_DETL', line('TO', '00001', { ITM_FINE: 0 }));
      // The stock row as it was built from the uncorrected tag: fine 0.
      await ins('MAIN_STOCK', { ...openingRow(), ITM_FINE: 0 });
      expect(await statusOf('tag-opening', '00001')).toBe('differs');
      const result = await applyArea('tag-opening');
      expect(result.applied).toEqual([
        { table: 'MAIN_STOCK', insert: 0, update: 1, delete: 0 },
        { table: 'BAR_DETL', insert: 0, update: 1, delete: 0 },
      ]);
      const [tag] = await query(`SELECT "ITM_FINE"::float8 f FROM "BAR_DETL" WHERE tenant_id=$1`);
      expect(tag.f).toBe(1.71);
      expect(await storedStock('TO', '00001')).toEqual([rebuilt(openingRow())]);
    });

    it('undoes an applied run exactly, once, and refuses when the voucher changed since', async () => {
      await ins('BAR_DETL', line('TO', '00001', { ITM_FINE: 0 }));
      await ins('MAIN_STOCK', { ...openingRow(), ITM_FINE: 0, ITM_COLOR: 'RED' });
      const beforeStock = await query(
        `SELECT to_jsonb(t) r FROM "MAIN_STOCK" t WHERE tenant_id=$1 ORDER BY row_id`,
      );
      await applyArea('tag-opening');
      const [run] = await query(
        `SELECT row_id::text id FROM "data_repair_run" WHERE tenant_id=$1 AND state='applied'`,
      );
      const op = 'data-refresh-stock-tag-opening';
      const undo = async () =>
        undoRun(runtime, run.id, scope, {
          ...(await authority(op)),
          confirmation: `undo ${op} ${CO}`,
        });
      const result = await undo();
      expect(result.restored).toEqual([
        { table: 'MAIN_STOCK', insert: 1, update: 0, delete: 1 },
        { table: 'BAR_DETL', insert: 0, update: 1, delete: 0 },
      ]);
      expect(
        await query(`SELECT to_jsonb(t) r FROM "MAIN_STOCK" t WHERE tenant_id=$1 ORDER BY row_id`),
      ).toEqual(beforeStock);
      const [tag] = await query(`SELECT "ITM_FINE"::float8 f FROM "BAR_DETL" WHERE tenant_id=$1`);
      expect(tag.f).toBe(0);
      await expect(undo()).rejects.toMatchObject({ code: 'already-undone' });

      // Apply again, then change the rebuilt row: the undo must refuse and change nothing.
      await applyArea('tag-opening');
      const [second] = await query(
        `SELECT r.row_id::text id FROM "data_repair_run" r WHERE r.tenant_id=$1 AND r.state='applied'
            AND NOT EXISTS (SELECT 1 FROM "data_repair_run" u WHERE u.undoes_run_id=r.row_id)`,
      );
      await exec(T, `UPDATE "MAIN_STOCK" SET "ITM_GWT"=3 WHERE tenant_id=$1`);
      await expect(
        undoRun(runtime, second.id, scope, {
          ...(await authority(op)),
          confirmation: `undo ${op} ${CO}`,
        }),
      ).rejects.toMatchObject({ code: 'changed-since' });
      expect((await storedStock('TO', '00001'))[0].ITM_GWT).toBe(3);
    });

    it('refuses the whole apply when a voucher lies in a locked period, and changes nothing', async () => {
      await seedSale();
      await exec(T, `UPDATE "MAIN_STOCK" SET "ITM_NWT"=2.5 WHERE tenant_id=$1 AND "SR_NO"=3`);
      await exec(T, `UPDATE "CO_SET" SET "LOCK_DATE"=$2 WHERE tenant_id=$1`, `${y}-06-30`);
      await expect(applyArea('sales')).rejects.toMatchObject({ code: 'period-locked' });
      expect((await storedStock('SL', '00001'))[0].ITM_NWT).toBe(2.5);
      expect(
        await query(`SELECT 1 FROM "data_repair_run" WHERE tenant_id=$1 AND state='applied'`),
      ).toEqual([]);
    });
  });
}
