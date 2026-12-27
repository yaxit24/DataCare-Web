import { PrismaClient, withTenant } from '@datacare/db';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createFineSalePurchase } from '../../src/modules/bullion/fineSalePurchase.js';
import { fineInout } from '../../src/modules/inout/fineInout.js';
import { issueKarigar } from '../../src/modules/manufacturing/karigar.js';
import { seedCompany } from '../../src/modules/ops/seedCompany.js';
import { counterTransfer } from '../../src/modules/stock/stock.js';
import { createStockIn } from '../../src/modules/stock/stockInout.js';
import { itemLot, tagOpening } from '../../src/modules/stock/stockVoucherLifecycle.js';
import { tagWeightDiff } from '../../src/modules/stock/tagOps.js';
import { formatVoucherNo } from '../../src/modules/vouchers/numbering.js';
import { assertIsolatedTestDatabase } from './isolatedDatabase.js';
import { tenantTables } from './tenantSnapshot.js';

/**
 * B131 (WP-X3F): the writers outside the 49 Lite menus whose stock rows go through the shared posting layer with no
 * ENTRY_TIME of their own. The Lite writers are driven through their routes in stockEntryTimeRoutesSuite.ts.
 *
 * Desktop: the stock builders copy the time of the line they post, `A.VCH_TIME` (Kr_Isu_Stk Ac_Stock.cs:195, InWord_Stk
 * :375, Fan_InWord_Stk :768, Fine_CUT_Stk :564, Tag_Wt_Diff_Stk :217-221, Tag_Counter_trfr_Stk :551-553), written as the
 * voucher date and the time of day (`mVchDate.Text + " " + mTime.Text`, TR_KR_ISU.cs:5211, TR_INOUT.cs:8648,
 * TR_FN_INOUT.cs:5258, TR_FINE_SL_PR.cs:4564, :4594, :4649); Item_Lot_Stk copies the line's date, `A.VCH_DATE` (:42),
 * as ITM_LOT_DETL has no VCH_TIME. Every case expects the voucher date.
 *
 * Where the web writer stores the voucher time on its source rows (Karigar Issue, Stock In, Fine In/Out) the stock row
 * carries that time. Where it does not (Item Lot as the desktop; Fine Sale, which leaves CUT_DATA, CUT_DETL and
 * CUT_STK_DETL without the time the desktop writes; Counter Trfr and Tag Wt Change, which post no source row at all) the
 * stock row takes its own VCH_DATE, the date part of the desktop's VCH_TIME. Run with the API process in UTC and in
 * Asia/Kolkata, on a frozen clock. Synthetic data only.
 */
// 00:53:45.678 IST on Tuesday 1 December 2026, still 30 November in UTC.
const SAVE_AT = new Date('2026-11-30T19:23:45.678Z');
// A voucher dated three days before the night it is saved, so its date cannot be taken for the day of the save.
const DAY = '2026-11-28';
const CO = '01';
const LC = '01';
const YEAR = '2026-2027';

/** The source tables whose VCH_TIME a stock row copies: a closed list, each with its own static query. */
const SOURCE_TABLES = ['KR_DETL', 'INOUT_DETL'] as const;
type SourceTable = (typeof SOURCE_TABLES)[number];
const SOURCE_TIMES: Readonly<Record<SourceTable, string>> = Object.freeze(
  Object.fromEntries(
    SOURCE_TABLES.map((table) => [
      table,
      `SELECT DISTINCT coalesce("VCH_TIME"::text,'NULL') AS d FROM "${table}"
        WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY 1`,
    ]),
  ) as Record<SourceTable, string>,
);

interface Family {
  name: string;
  book: string;
  /** The source rows whose VCH_TIME the stock rows copy; absent when the writer stores none. */
  source?: SourceTable;
  create: () => Promise<number>;
}

export function stockEntryTimeSuite(tenant: string, processZone: string): void {
  const run = process.env.RUN_DB_INTEGRITY_TESTS === '1';
  (run ? describe : describe.skip)(
    `MAIN_STOCK.ENTRY_TIME is the voucher time (B131), API process in ${processZone}`,
    () => {
      const owner = new PrismaClient({
        datasources: { db: { url: process.env.MIGRATE_DATABASE_URL ?? '' } },
      });
      const runtime = new PrismaClient();
      const scope = (coBook: string) => ({
        tenantId: tenant,
        coCode: CO,
        lcCode: LC,
        coYear: YEAR,
        coBook,
      });
      const query = (sql: string, ...args: unknown[]): Promise<any[]> =>
        withTenant(owner, tenant, (tx: any) => tx.$queryRawUnsafe(sql, ...args));
      const exec = (sql: string, ...args: unknown[]) =>
        withTenant(owner, tenant, (tx: any) => tx.$executeRawUnsafe(sql, tenant, ...args));
      const wipe = async () => {
        for (const table of await tenantTables(owner))
          await owner.$executeRawUnsafe(`DELETE FROM "${table}" WHERE tenant_id=$1`, tenant);
      };
      const saveNight = () => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(SAVE_AT);
      };

      /** The voucher's stock rows' ENTRY_TIME and VCH_DATE, in key order. */
      const stockOf = async (coBook: string, vchNo: number | string) =>
        (await query(
          `SELECT coalesce("ENTRY_TIME"::text,'NULL') AS entry, "VCH_DATE"::text AS day
             FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3
            ORDER BY "SR_NO","ISR_NO"`,
          tenant,
          coBook,
          formatVoucherNo(vchNo),
        )) as Array<{ entry: string; day: string }>;
      const sourceTimes = async (table: SourceTable, coBook: string, vchNo: number | string) => {
        const sql = SOURCE_TIMES[table];
        if (!sql) throw new Error(`${table} is not a stock source table`);
        return (await query(sql, tenant, coBook, formatVoucherNo(vchNo))).map(
          (row) => row.d as string,
        );
      };

      beforeAll(async () => {
        assertIsolatedTestDatabase();
        // The zone in effect, not only the TZ string: India Standard Time is UTC+05:30 (−330 min), UTC is 0.
        expect(process.env.TZ).toBe(processZone);
        expect(new Date('2026-01-01T00:00:00Z').getTimezoneOffset()).toBe(
          processZone === 'UTC' ? 0 : -330,
        );
        await wipe();
        saveNight();
        await seedCompany(runtime, tenant, CO, { coName: 'Stock Entry Time', lcCode: LC });
        await exec(
          `INSERT INTO "YEAR_MAST"(tenant_id,"CO_CODE","CO_YEAR","OP_DATE","CL_DATE")
           SELECT $1::text,'01','2026-2027','2026-04-01'::timestamp,'2027-03-31'::timestamp
            WHERE NOT EXISTS (SELECT 1 FROM "YEAR_MAST" WHERE tenant_id=$1::text AND "CO_CODE"='01'
                                AND "CO_YEAR"='2026-2027')`,
        );
        await exec(
          `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GST_TYPE","AC_GR")
           VALUES ($1,'01','01','ETPARTY','Entry Party','L','10')`,
        );
        await exec(
          `INSERT INTO "GROUP_MAST"(tenant_id,"CO_CODE","GR_CODE","GR_NAME","SALE_AC","PURC_AC")
           VALUES ($1,'01','ETG','Entry Gold','SALES','PURCHASE')`,
        );
        await exec(
          `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE")
           VALUES ($1,'01','ETGL','Entry Gold 22','G','ETG')`,
        );
        // The branch a Stock In comes from.
        await exec(
          `INSERT INTO "LOCT_MAST"(tenant_id,"CO_CODE","LC_CODE","LC_NAME") VALUES ($1,'01','03','Entry Workshop')`,
        );
        // The tag a Tag Wt Change adjusts.
        await tagOpening(runtime, {
          scope: scope('IOP'),
          mainUser: 'entry',
          vchDate: DAY,
          lines: [{ tagNo: 'ETWD1', itCode: 'ETGL', pcs: 1, grossWt: 10, netWt: 10, touch: 90 }],
        } as any);
        vi.useRealTimers();
      }, 120_000);
      afterEach(() => {
        vi.useRealTimers();
      });
      afterAll(async () => {
        if (run) await wipe();
        await runtime.$disconnect();
        await owner.$disconnect();
      });

      const families: Family[] = [
        {
          name: 'Karigar Issue (Kr_Isu_Stk, Ac_Stock.cs:195)',
          book: 'KRI',
          source: 'KR_DETL',
          create: async () =>
            (
              await issueKarigar(runtime, {
                scope: scope('KRI'),
                karigarAc: 'ETPARTY',
                karigarName: 'Entry Party',
                vchDate: DAY,
                mainUser: 'entry',
                lines: [{ itCode: 'ETGL', pcs: 1, grossWt: 11, netWt: 10, touch: 90 }],
              } as any)
            ).vchNo,
        },
        {
          name: 'Stock In (InWord_Stk, Ac_Stock.cs:375)',
          book: 'SIN',
          source: 'INOUT_DETL',
          create: async () =>
            (
              await createStockIn(runtime, {
                scope: scope('SIN'),
                vchDate: DAY,
                fromLcCode: '03',
                mainUser: 'entry',
                lines: [{ itCode: 'ETGL', pcs: 1, netWt: 2, fineWt: 1.8, rate: 0, amount: 100 }],
              } as any)
            ).vchNo,
        },
        {
          name: 'Fine In/Out (Fan_InWord_Stk, Ac_Stock.cs:768)',
          book: 'FIO',
          source: 'INOUT_DETL',
          create: async () =>
            (
              await fineInout(runtime, {
                scope: scope('FIO'),
                vchDate: DAY,
                direction: 'IN',
                mainUser: 'entry',
                lines: [{ itCode: 'ETGL', pcs: 1, grossWt: 2, netWt: 2, touch: 100 }],
              })
            ).vchNo,
        },
        {
          // ITM_LOT_DETL has no VCH_TIME, and Item_Lot_Stk copies the line's date (A.VCH_DATE): the desktop's own rule.
          name: 'Item Lot (Item_Lot_Stk, Ac_Stock.cs:42)',
          book: 'ILT',
          create: async () =>
            (
              await itemLot(runtime, {
                scope: scope('ILT'),
                mainUser: 'entry',
                vchDate: DAY,
                acCode: 'ETPARTY',
                lines: [
                  {
                    itCode: 'ETGL',
                    lotNo: 'ET-LOT',
                    pcs: 1,
                    grossWt: 2,
                    netWt: 2,
                    touch: 90,
                    rate: 500,
                    making: 10,
                  },
                ],
              } as any)
            ).vchNo,
        },
        {
          // Fine_CUT_Stk copies CUT_STK_DETL.VCH_TIME (Ac_Stock.cs:564), which the desktop writes (TR_FINE_SL_PR.cs:4649)
          // and the web writer does not: the stock row takes the voucher date, that time's date.
          name: 'Fine Sale (Fine_CUT_Stk, Ac_Stock.cs:564; no VCH_TIME stored)',
          book: 'FSL',
          create: async () =>
            (
              await createFineSalePurchase(runtime, {
                scope: scope('FSL'),
                side: 'SALE',
                partyAc: 'ETPARTY',
                itType: 'G',
                taxPct: 0,
                vchDate: DAY,
                lines: [{ fineWt: 2, fineRate: 6000 }],
              } as any)
            ).vchNo,
        },
        {
          // Tag_Counter_trfr_Stk copies BAR_CAN_DETL.VCH_TIME (Ac_Stock.cs:551-553); the web posts no BAR_CAN_DETL row.
          name: 'Counter Trfr (Tag_Counter_trfr_Stk, Ac_Stock.cs:551; no source row)',
          book: 'CTR',
          create: async () =>
            (
              await counterTransfer(runtime, {
                scope: scope('CTR'),
                vchDate: DAY,
                lines: [
                  {
                    itCode: 'ETGL',
                    fromCounter: '001',
                    toCounter: '002',
                    pcs: 1,
                    grossWt: 2,
                    netWt: 2,
                    touch: 90,
                  },
                ],
              } as any)
            ).vchNo,
        },
        {
          // Tag_Wt_Diff_Stk copies LBR_ISU_DETL / LBR_REC_DETL.VCH_TIME (Ac_Stock.cs:217-221); the web posts neither.
          name: 'Tag Wt Change (Tag_Wt_Diff_Stk, Ac_Stock.cs:217; no source row)',
          book: 'TWD',
          create: async () =>
            (
              await tagWeightDiff(runtime, {
                scope: scope('TWD'),
                vchDate: DAY,
                lines: [
                  { tagNo: 'ETWD1', itCode: 'ETGL', oldNetWt: 10, newNetWt: 10.5, touch: 90 },
                ],
              } as any)
            ).vchNo,
        },
      ];

      it.each(families)('$name: every stock row carries the voucher date', async (family) => {
        saveNight();
        const vchNo = await family.create();
        const stock = await stockOf(family.book, vchNo);
        expect(stock.length).toBeGreaterThan(0);
        const entry = family.source ? stock[0]!.entry : `${DAY} 00:00:00`;
        expect(stock).toEqual(stock.map(() => ({ entry, day: DAY })));
        expect(entry.slice(0, 10)).toBe(DAY);
        if (family.source)
          expect(await sourceTimes(family.source, family.book, vchNo)).toEqual([entry]);
      });
    },
  );
}
