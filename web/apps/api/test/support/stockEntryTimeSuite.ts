import { PrismaClient, withTenant } from '@datacare/db';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createFineSalePurchase } from '../../src/modules/bullion/fineSalePurchase.js';
import { fineInout } from '../../src/modules/inout/fineInout.js';
import { issueKarigar } from '../../src/modules/manufacturing/karigar.js';
import { seedCompany } from '../../src/modules/ops/seedCompany.js';
import { createPurchase } from '../../src/modules/purchase/purchase.js';
import { createPurchaseReturn } from '../../src/modules/purchase/purchaseReturn.js';
import { createSale, editSale, getSale } from '../../src/modules/sales/sales.js';
import { createSaleReturn } from '../../src/modules/sales/salesReturn.js';
import { createStockIn } from '../../src/modules/stock/stockInout.js';
import { itemLot } from '../../src/modules/stock/stockVoucherLifecycle.js';
import { formatVoucherNo } from '../../src/modules/vouchers/numbering.js';
import { assertIsolatedTestDatabase } from './isolatedDatabase.js';
import { tenantTables } from './tenantSnapshot.js';

/**
 * B131 (WP-X3F): every stock row a web writer posts carries the voucher's time in MAIN_STOCK.ENTRY_TIME.
 *
 * Desktop: the stock builders copy the time of the line they post, `A.VCH_TIME`: Sale_Stk for the sale line and the
 * old gold (Ac_Stock.cs:114, :116), Purc_Stk (:140), SaleReturn_Stk (:247), Purc_Rtn_Stk (:331), Kr_Isu_Stk (:195),
 * InWord_Stk (:375), Fine_CUT_Stk (:564) and Fan_InWord_Stk (:768); Item_Lot_Stk copies the line's date, `A.VCH_DATE`
 * (:42). Every voucher form writes that time as the voucher date and the time of day, `mVchDate.Text + " " +
 * mTime.Text` (SL_DETL TR_SALE.cs:15472, SL_PR_DETL :15666, PR_DETL TR_PURC.cs:13148, TR_SALE_RTN.cs:13108,
 * TR_KR_ISU.cs:5211, TR_INOUT.cs:8648, TR_FINE_SL_PR.cs:4594, TR_FN_INOUT.cs:5258). The web column holds the date only
 * (MAIN_STOCK.ENTRY_TIME is a `date`), so the stored value is the voucher's date: never NULL, never the day the
 * voucher was saved on, whatever zone the API process runs in. Synthetic data only.
 */
// 00:53:45.678 IST on Tuesday 1 December 2026, still 30 November in UTC.
const SAVE_AT = new Date('2026-11-30T19:23:45.678Z');
const TODAY = '2026-12-01';
// A voucher dated three days before the night it is saved, so its date cannot be taken for the day of the save.
const DAY = '2026-11-28';
const CO = '01';
const LC = '01';
const YEAR = '2026-2027';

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

      /** The voucher's stock rows as `SR_NO/ISR_NO ENTRY_TIME`, in key order. */
      const stockOf = async (coBook: string, vchNo: number | string): Promise<string[]> =>
        (
          await query(
            `SELECT "SR_NO"::int || '/' || "ISR_NO"::int || ' ' || coalesce("ENTRY_TIME"::text,'NULL') AS r
               FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3
              ORDER BY "SR_NO","ISR_NO"`,
            tenant,
            coBook,
            formatVoucherNo(vchNo),
          )
        ).map((row) => row.r as string);
      /** The days of the VCH_TIME on the voucher's lines: the time the desktop's builders copy (A.VCH_TIME). */
      const lineDays = async (
        table: string,
        coBook: string,
        vchNo: number | string,
      ): Promise<string[]> =>
        (
          await query(
            `SELECT DISTINCT coalesce("VCH_TIME"::date::text,'NULL') AS d FROM "${table}"
              WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
            tenant,
            coBook,
            formatVoucherNo(vchNo),
          )
        ).map((row) => row.d as string);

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
          `UPDATE "CO_SET" SET "TAX_ROF"=NULL,"LBR_ROF"=NULL,"ITM_RATE_ROF"=NULL,"CASH_LIMIT"=NULL
            WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        );
        await exec(
          `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GST_TYPE","AC_GR")
           VALUES ($1,'01','01','ETCUST','Entry Customer','L','10'),($1,'01','01','ETSUPP','Entry Supplier','L','10'),
                  ($1,'01','01','ETPARTY','Entry Party','L','10')`,
        );
        await exec(
          `INSERT INTO "GROUP_MAST"(tenant_id,"CO_CODE","GR_CODE","GR_NAME","SALE_AC","PURC_AC")
           VALUES ($1,'01','ETG','Entry Gold','SALES','PURCHASE'),($1,'01','ETO','Entry Old Gold',NULL,'PURCHASE')`,
        );
        await exec(
          `INSERT INTO "PRODUCT_MAST"(tenant_id,"CO_CODE","PR_CODE","PR_NAME") VALUES ($1,'01','ET','Entry Product')`,
        );
        await exec(
          `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE","PR_CODE")
           VALUES ($1,'01','ETGL','Entry Gold 22','G','ETG','ET'),($1,'01','ETOG','Entry Old Gold','G','ETO','ET')`,
        );
        // The branch a Stock In comes from.
        await exec(
          `INSERT INTO "LOCT_MAST"(tenant_id,"CO_CODE","LC_CODE","LC_NAME") VALUES ($1,'01','03','Entry Workshop')`,
        );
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

      const LINE = {
        itCode: 'ETGL',
        pcs: 1,
        grossWt: 2,
        netWt: 2,
        touch: 91.6,
        rate: 6000,
        labourType: 'per_gram',
        labourRate: 100,
      };
      const sale = (overrides: Record<string, unknown> = {}) =>
        ({
          scope: scope('SL'),
          mainUser: 'entry',
          acCode: 'ETCUST',
          acName: 'Entry Customer',
          vchDate: DAY,
          taxRatePct: 3,
          taxCode: '10',
          interState: false,
          ...overrides,
        }) as any;
      const oldGold = [
        { metal: 'G', itCode: 'ETOG', netWt: 1, touch: 100, rate: 6000, amount: 6000 },
      ];

      it('Sales: the line (Sale_Stk SR_NO 3) and the old gold (SR_NO 4) carry the voucher date, not the save day', async () => {
        saveNight();
        const saved = await createSale(runtime, sale({ oldGold }), [LINE] as any);
        expect(await stockOf('SL', saved.vchNo)).toEqual([`3/1 ${DAY}`, `4/1 ${DAY}`]);
        // The value is the line's own time, as Ac_Stock.cs:114 and :116 copy it.
        expect(await lineDays('SL_DETL', 'SL', saved.vchNo)).toEqual([DAY]);
        expect(await lineDays('SL_PR_DETL', 'SL', saved.vchNo)).toEqual([DAY]);
      });

      it('Sales: a sale saved with no date is dated today in India, and so are its stock rows', async () => {
        saveNight();
        const saved = await createSale(runtime, sale({ vchDate: undefined }), [LINE] as any);
        expect(await stockOf('SL', saved.vchNo)).toEqual([`3/1 ${TODAY}`]);
      });

      it('Sales: a reopened sale saved again keeps the date; a new voucher date moves it', async () => {
        saveNight();
        const saved = await createSale(runtime, sale(), [LINE] as any);
        const version = async () =>
          String((await getSale(runtime, scope('SL'), saved.vchNo)).version);
        await editSale(runtime, sale(), [LINE] as any, saved.vchNo, await version());
        expect(await stockOf('SL', saved.vchNo)).toEqual([`3/1 ${DAY}`]);
        // VCH_TIME is the new date with the saved time of day (TR_SALE.cs:14242, :15472).
        await editSale(
          runtime,
          sale({ vchDate: '2026-11-29' }),
          [LINE] as any,
          saved.vchNo,
          await version(),
        );
        expect(await stockOf('SL', saved.vchNo)).toEqual(['3/1 2026-11-29']);
        expect(await lineDays('SL_DETL', 'SL', saved.vchNo)).toEqual(['2026-11-29']);
      });

      it('Purchase: the stock line (Purc_Stk SR_NO 1) carries the voucher date', async () => {
        saveNight();
        const saved = await createPurchase(
          runtime,
          {
            scope: scope('PR'),
            acCode: 'ETSUPP',
            acName: 'Entry Supplier',
            vchDate: DAY,
            taxRatePct: 3,
            taxCode: '10',
            interState: false,
          } as any,
          [
            {
              itCode: 'ETGL',
              pcs: 1,
              grossWt: 2,
              netWt: 2,
              touch: 90,
              metalAmount: 1000,
              metal: 'G',
              withStock: 'Y',
            },
          ] as any,
        );
        expect(await stockOf('PR', saved.vchNo)).toEqual([`1/1 ${DAY}`]);
        expect(await lineDays('PR_DETL', 'PR', saved.vchNo)).toEqual([DAY]);
      });

      it('Sales Return: the returned line (SaleReturn_Stk) carries the voucher date', async () => {
        saveNight();
        const saved = await createSaleReturn(
          runtime,
          {
            scope: scope('SRT'),
            mainUser: 'entry',
            acCode: 'ETCUST',
            acName: 'Entry Customer',
            vchDate: DAY,
            taxRatePct: 3,
            interState: false,
          } as any,
          [LINE] as any,
        );
        const stock = await stockOf('SRT', saved.vchNo);
        expect(stock.length).toBeGreaterThan(0);
        expect(stock.map((row) => row.split(' ')[1])).toEqual(stock.map(() => DAY));
        expect(await lineDays('SL_DETL_RTN', 'SRT', saved.vchNo)).toEqual([DAY]);
      });

      it('Purchase Return: the returned line (Purc_Rtn_Stk) carries the voucher date', async () => {
        saveNight();
        const saved = await createPurchaseReturn(
          runtime,
          {
            scope: scope('PRT'),
            acCode: 'ETSUPP',
            vchDate: DAY,
            taxRatePct: 3,
            interState: false,
            mainUser: 'entry',
          } as any,
          [{ itCode: 'ETGL', pcs: 1, netWt: 1, touch: 100, metalAmount: 100 }] as any,
        );
        const stock = await stockOf('PRT', saved.vchNo);
        expect(stock.length).toBeGreaterThan(0);
        expect(stock.map((row) => row.split(' ')[1])).toEqual(stock.map(() => DAY));
        expect(await lineDays('PR_DETL', 'PRT', saved.vchNo)).toEqual([DAY]);
      });

      /** The other writers whose stock rows go through the shared posting layer without an ENTRY_TIME of their own. */
      const families: Array<{ name: string; book: string; create: () => Promise<number> }> = [
        {
          name: 'Karigar Issue (Kr_Isu_Stk, Ac_Stock.cs:195)',
          book: 'KRI',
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
          // The item lot's rows carry no VCH_TIME: the stock row takes its date, as Item_Lot_Stk does (A.VCH_DATE).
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
          // A fine sale's rows carry no VCH_TIME either: the stock row takes its date (Fine_CUT_Stk, Ac_Stock.cs:564).
          name: 'Fine Sale (Fine_CUT_Stk, Ac_Stock.cs:564)',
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
      ];

      it.each(families)('$name: every stock row carries the voucher date', async (family) => {
        saveNight();
        const vchNo = await family.create();
        const stock = await stockOf(family.book, vchNo);
        expect(stock.length).toBeGreaterThan(0);
        expect(stock.map((row) => row.split(' ')[1])).toEqual(stock.map(() => DAY));
      });
    },
  );
}
