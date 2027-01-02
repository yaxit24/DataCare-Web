import { PrismaClient, withTenant } from '@datacare/db';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { postReceipt } from '../../src/modules/finance/cashBank.js';
import { seedCompany } from '../../src/modules/ops/seedCompany.js';
import { createPurchase } from '../../src/modules/purchase/purchase.js';
import { createSale } from '../../src/modules/sales/sales.js';
import { createSalesOrder } from '../../src/modules/sales/salesOrder.js';
import { createSaleReturn } from '../../src/modules/sales/salesReturn.js';
import { formatVoucherNo } from '../../src/modules/vouchers/numbering.js';
import { assertIsolatedTestDatabase } from './isolatedDatabase.js';

/**
 * B37 / B41: one business clock (Asia/Kolkata) for the voucher date, VCH_TIME and ENTRY_TIME of every writer.
 *
 * The desktop stamps a voucher with the PC's wall clock: VCH_TIME = "<voucher date> <clock>" (TR_SALE.cs:15331) and
 * the ledger's ENTRY_TIME from it; a new voucher's date defaults to today. The instant used is 19:23:45 UTC on 30 Nov,
 * which is already 00:53:45 IST on 1 Dec, so:
 *   - a voucher saved without a date is dated 1 Dec (the IST day), not 30 Nov (the UTC day);
 *   - a typed date is stored as that calendar day, never shifted to the day before or after;
 *   - every VCH_TIME / ENTRY_TIME carries the IST wall clock 00:53:45 on the voucher's own date.
 * Expected values are written from that rule, not read back from the writers. Synthetic data only. The suite runs
 * twice: with the process in UTC (the production servers) and in Asia/Kolkata (the local machines).
 */
export function businessClockFamiliesSuite(tenant: string) {
  const run = process.env.RUN_DB_INTEGRITY_TESTS === '1';
  (run ? describe : describe.skip)(
    `business clock across voucher families, process TZ=${process.env.TZ ?? 'unset'}`,
    () => {
      const CO = '01';
      const LC = '01';
      const owner = new PrismaClient({
        datasources: {
          db: { url: process.env.MIGRATE_DATABASE_URL ?? process.env.DATABASE_URL ?? '' },
        },
      });
      const runtime = new PrismaClient();
      const real = new Date();
      const y = real.getUTCMonth() + 1 >= 4 ? real.getUTCFullYear() : real.getUTCFullYear() - 1;
      const YEAR = `${y}-${y + 1}`;
      const INSTANT = new Date(`${y}-11-30T19:23:45.000Z`); // 00:53:45 IST on 1 Dec
      const IST_DAY = `${y}-12-01`;
      const TYPED_DAY = `${y}-11-28`;
      const CLOCK = '00:53:45';
      const scope = (coBook: string) => ({
        tenantId: tenant,
        coCode: CO,
        lcCode: LC,
        coYear: YEAR,
        coBook,
      });
      const query = (sql: string, ...p: unknown[]): Promise<any[]> =>
        withTenant(owner, tenant, (tx: any) => tx.$queryRawUnsafe(sql, tenant, ...p));
      const wipe = async () => {
        const tables: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
          `SELECT DISTINCT table_name FROM information_schema.columns
            WHERE table_schema='public' AND column_name='tenant_id'`,
        );
        await withTenant(owner, tenant, async (tx: any) => {
          await tx.$executeRawUnsafe(`SET LOCAL "app.allow_repair_purge"='on'`);
          for (const { table_name } of tables)
            await tx.$executeRawUnsafe(`DELETE FROM "${table_name}" WHERE tenant_id=$1`, tenant);
        });
      };

      /** Run a writer as if the server clock read INSTANT. */
      const at = async <T>(write: () => Promise<T>): Promise<T> => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(INSTANT);
        try {
          return await write();
        } finally {
          vi.useRealTimers();
        }
      };

      /**
       * Every row a voucher wrote, in the tables that carry a date or a wall clock, as text: VCH_DATE must be `day`;
       * VCH_TIME and AC_DATA.ENTRY_TIME must be `day 00:53:45`.
       */
      const stamps = async (coBook: string, vchNo: number, tables: string[]) => {
        const out: Array<{ table: string; d: string | null; t: string | null }> = [];
        for (const table of tables) {
          const time = table === 'AC_DATA' ? 'ENTRY_TIME' : 'VCH_TIME';
          const rows = await query(
            `SELECT "VCH_DATE"::text d, date_trunc('second',"${time}")::text t FROM "${table}"
              WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
            coBook,
            formatVoucherNo(vchNo),
          );
          for (const r of rows) out.push({ table, d: r.d, t: r.t });
        }
        return out;
      };
      const expectStamped = (
        rows: Array<{ table: string; d: string | null; t: string | null }>,
        tables: string[],
        day: string,
      ) => {
        for (const table of tables)
          expect(
            rows.some((r) => r.table === table),
            `${table} has the voucher's rows`,
          ).toBe(true);
        expect(rows).toEqual(rows.map((r) => ({ table: r.table, d: day, t: `${day} ${CLOCK}` })));
      };

      beforeAll(async () => {
        assertIsolatedTestDatabase();
        await wipe();
        await seedCompany(runtime, tenant, CO, { coName: 'Business Clock', lcCode: LC });
        await withTenant(owner, tenant, async (tx: any) => {
          await tx.$executeRawUnsafe(
            `UPDATE "CO_SET" SET "LOCK_DATE"=NULL,"CASH_LIMIT"=NULL WHERE tenant_id=$1 AND "CO_CODE"=$2`,
            tenant,
            CO,
          );
          await tx.$executeRawUnsafe(
            `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GST_TYPE","AC_GR")
             VALUES ($1,$2,$3,'BCCUST','Clock Customer','L','20'),($1,$2,$3,'BCSUPP','Clock Supplier','L','20')`,
            tenant,
            CO,
            LC,
          );
          await tx.$executeRawUnsafe(
            `INSERT INTO "GROUP_MAST"(tenant_id,"CO_CODE","GR_CODE","GR_NAME","SALE_AC","PURC_AC")
             VALUES ($1,$2,'BC1','Clock Gold','SALES','PURCHASE')`,
            tenant,
            CO,
          );
          await tx.$executeRawUnsafe(
            `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE")
             VALUES ($1,$2,'BCGLD','Clock Gold 22','G','BC1')`,
            tenant,
            CO,
          );
        });
      }, 120_000);
      afterEach(() => vi.useRealTimers());
      afterAll(async () => {
        if (run) await wipe();
        await owner.$disconnect();
        await runtime.$disconnect();
      });

      const saleLine = {
        itCode: 'BCGLD',
        pcs: 1,
        grossWt: 2,
        netWt: 2,
        touch: 91.6,
        rate: 6000,
        labourType: 'per_gram' as const,
        labourRate: 100,
      };
      const sale = (vchDate?: string) =>
        at(() =>
          createSale(
            runtime,
            {
              scope: scope('SL'),
              mainUser: 'clock',
              acCode: 'BCCUST',
              acName: 'Clock Customer',
              vchDate,
              taxRatePct: 3,
              taxCode: '10',
              interState: false,
            } as any,
            [saleLine] as any,
          ),
        );
      const SALE_TABLES = ['SL_DATA', 'SL_DETL', 'AC_DATA'];

      it('Sales: no date is today in IST; a typed date is kept; clock is IST', async () => {
        const today = await sale(undefined);
        expectStamped(await stamps('SL', today.vchNo, SALE_TABLES), SALE_TABLES, IST_DAY);
        const typed = await sale(TYPED_DAY);
        expectStamped(await stamps('SL', typed.vchNo, SALE_TABLES), SALE_TABLES, TYPED_DAY);
      });

      it('Sales Order: the typed 1 Dec is stored as 1 Dec with the IST clock (B41)', async () => {
        const order = (vchDate: string) =>
          at(() =>
            createSalesOrder(runtime, {
              scope: scope('SOR'),
              mainUser: 'clock',
              acCode: 'BCCUST',
              acName: 'Clock Customer',
              vchDate,
              taxRatePct: 3,
              advanceAmount: 100,
              lines: [
                {
                  itCode: 'BCGLD',
                  pcs: 1,
                  grossWt: 2,
                  netWt: 2,
                  touch: 100,
                  rate: 100,
                  making: 10,
                },
              ],
            } as any),
          );
        const tables = ['SL_ORD_DATA', 'SL_ORD_DETL', 'AC_DATA'];
        const first = await order(IST_DAY);
        expectStamped(await stamps('SOR', first.vchNo, tables), tables, IST_DAY);
        const second = await order(TYPED_DAY);
        expectStamped(await stamps('SOR', second.vchNo, tables), tables, TYPED_DAY);
      });

      it('Sales Return: no date is today in IST, not the UTC day (B37); a typed date is kept', async () => {
        const bill = await sale(TYPED_DAY);
        const ret = (vchDate?: string) =>
          at(() =>
            createSaleReturn(
              runtime,
              {
                scope: scope('SRT'),
                mainUser: 'clock',
                acCode: 'BCCUST',
                acName: 'Clock Customer',
                origBook: 'SL',
                origVchNo: bill.vchNo,
                vchDate,
                taxRatePct: 3,
                interState: false,
              } as any,
              [
                { itCode: 'BCGLD', pcs: 1, grossWt: 1, netWt: 1, touch: 91.6, metalAmount: 100 },
              ] as any,
            ),
          );
        const tables = ['SL_DATA', 'SL_DETL_RTN', 'AC_DATA'];
        const today = await ret(undefined);
        expectStamped(await stamps('SRT', today.vchNo, tables), tables, IST_DAY);
        const typed = await ret(TYPED_DAY);
        expectStamped(await stamps('SRT', typed.vchNo, tables), tables, TYPED_DAY);
      });

      it('Purchase: no date is today in IST; a typed date is kept; clock is IST', async () => {
        const purchase = (vchDate?: string) =>
          at(() =>
            createPurchase(
              runtime,
              {
                scope: scope('PR'),
                mainUser: 'clock',
                acCode: 'BCSUPP',
                acName: 'Clock Supplier',
                vchDate,
                taxRatePct: 0,
                interState: false,
              } as any,
              [
                {
                  itCode: 'BCGLD',
                  pcs: 1,
                  grossWt: 5,
                  netWt: 5,
                  touch: 90,
                  metalAmount: 20000,
                  metal: 'G',
                },
              ] as any,
            ),
          );
        const tables = ['PR_DATA', 'PR_DETL', 'AC_DATA'];
        const today = await purchase(undefined);
        expectStamped(await stamps('PR', today.vchNo, tables), tables, IST_DAY);
        const typed = await purchase(TYPED_DAY);
        expectStamped(await stamps('PR', typed.vchNo, tables), tables, TYPED_DAY);
      });

      it('Cash/Bank receipt: no date is today in IST; a typed date is kept; clock is IST', async () => {
        const receipt = (vchDate?: string) =>
          at(() =>
            postReceipt(runtime, {
              scope: scope('RCT'),
              mainUser: 'clock',
              partyAc: 'BCCUST',
              partyName: 'Clock Customer',
              amount: 500,
              mode: 'cash',
              vchDate,
            } as any),
          );
        const tables = ['CASH_DATA', 'AC_DATA'];
        const today = await receipt(undefined);
        expectStamped(await stamps('RCT', today.vchNo, tables), tables, IST_DAY);
        const typed = await receipt(TYPED_DAY);
        expectStamped(await stamps('RCT', typed.vchNo, tables), tables, TYPED_DAY);
      });
    },
  );
}
