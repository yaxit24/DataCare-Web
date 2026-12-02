import { PrismaClient, withTenant } from '@datacare/db';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { accountOpeningBalance } from '../../src/modules/finance/acBalance.js';
import { deleteReceipt, postReceipt } from '../../src/modules/finance/cashBank.js';
import { deletePartyOpening, savePartyOpening } from '../../src/modules/finance/partyOpening.js';
import { deleteKarigar, issueKarigar } from '../../src/modules/manufacturing/karigar.js';
import { seedCompany } from '../../src/modules/ops/seedCompany.js';
import { createPurchase } from '../../src/modules/purchase/purchase.js';
import { createSale, deleteSale, editSale, getSale } from '../../src/modules/sales/sales.js';
import { createLabourInvoice, deleteLabourInvoice } from '../../src/modules/sales/labourInvoice.js';
import { createSaleReturn } from '../../src/modules/sales/salesReturn.js';
import { createSalesOrder } from '../../src/modules/sales/salesOrder.js';
import { applyLastDayLock } from '../../src/modules/shared/lastDayLock.js';
import { createStockIn, deleteStockIn } from '../../src/modules/stock/stockInout.js';
import { formatVoucherNo } from '../../src/modules/vouchers/numbering.js';
import { assertIsolatedTestDatabase } from './isolatedDatabase.js';
import { tenantTables } from './tenantSnapshot.js';

/**
 * B37, B41 (WP-X3): every voucher row carries the shop's day and wall clock, whatever zone the API process runs in.
 *
 * Desktop: the voucher date defaults to today (MsSysDate = Now, MS_OPNCOMP.cs:1366; TR_SALE.cs:14012); VCH_TIME is
 * "<voucher date> <HH:mm:ss of Now>" stamped at the first save (TR_SALE.cs:14013, :15054, :15331) and kept when the
 * voucher is reopened and saved again (TR_SALE.cs:14242); AC_DATA.ENTRY_TIME is the voucher's VCH_TIME (Ac_Ledr.cs:64);
 * DELETE_DATA stamps DELETE_DATE / DELETE_TIME with Now (TR_SALE.cs:16320); USER_DATA stamps EDIT_DATE and ENTRY_TIME
 * with Now and VCH_DATE with the voucher date (TR_SALE.cs:16220, TR_SALE_RTN.cs:13541). The shop is in India
 * (UTC+05:30, no daylight saving), so the expected stamps are the frozen UTC instant plus 5 h 30 min.
 * Synthetic data only.
 */
// 00:53:45.678 IST on Tuesday 1 December 2026 (still 30 November in UTC): the business test of B37 saved at 00:53.
const SAVE_AT = new Date('2026-11-30T19:23:45.678Z');
const SAVE_DAY = '2026-12-01';
const SAVE_STAMP = '2026-12-01 00:53:45.678';
// 01:45:30 IST on 1 December 2026 (20:15:30 UTC on 30 November): a later edit or delete the same night.
const LATER_AT = new Date('2026-11-30T20:15:30.000Z');
const LATER_STAMP = '2026-12-01 01:45:30.000';

const CO = '01';
const LC = '01';
const YEAR = '2026-2027';

type Stamps = Record<string, string[]>;

export function businessClockSuite(tenant: string, processZone: string): void {
  const run = process.env.RUN_DB_INTEGRITY_TESTS === '1';
  (run ? describe : describe.skip)(`business clock, API process in ${processZone}`, () => {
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
    const at = (instant: Date) => vi.setSystemTime(instant);

    /**
     * Every VCH_DATE, VCH_TIME and ENTRY_TIME the voucher wrote, per `table.column`, in every table that is keyed by
     * CO_BOOK and VCH_NO: a timestamp as `YYYY-MM-DD HH24:MI:SS.MS`, a date as `YYYY-MM-DD`.
     */
    let stampColumns: Array<{ table: string; column: string; timestamp: boolean }> = [];
    const stampsOf = async (coBook: string, vchNo: number | string): Promise<Stamps> => {
      const stamps: Stamps = {};
      for (const { table, column, timestamp } of stampColumns) {
        if (table === 'DELETE_DATA' || table === 'USER_DATA') continue;
        const value = timestamp
          ? `to_char("${column}",'YYYY-MM-DD HH24:MI:SS.MS')`
          : `"${column}"::text`;
        const rows = await query(
          `SELECT DISTINCT ${value} AS v FROM "${table}"
            WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 AND "${column}" IS NOT NULL`,
          tenant,
          coBook,
          formatVoucherNo(vchNo),
        );
        if (rows.length) stamps[`${table}.${column}`] = rows.map((row) => row.v).sort();
      }
      return stamps;
    };
    /** The stamps every row must carry: the voucher's day, and the clock of its first save on timestamps. */
    const expectStamped = (stamps: Stamps, day: string, clock: string) => {
      const timestamp = new Set(
        stampColumns.filter((c) => c.timestamp).map((c) => `${c.table}.${c.column}`),
      );
      const expected = Object.fromEntries(
        Object.keys(stamps).map((key) => [key, [timestamp.has(key) ? `${day} ${clock}` : day]]),
      );
      expect(stamps).toEqual(expected);
    };

    beforeAll(async () => {
      assertIsolatedTestDatabase();
      // Assert the zone actually in effect, not only the TZ string: a Vitest worker may ignore a late TZ change, so a
      // string check would pass while Dates stayed UTC. India Standard Time is UTC+05:30 (−330 min), UTC is 0.
      expect(process.env.TZ).toBe(processZone);
      expect(new Date('2026-01-01T00:00:00Z').getTimezoneOffset()).toBe(
        processZone === 'UTC' ? 0 : -330,
      );
      stampColumns = (
        await owner.$queryRawUnsafe<
          Array<{ table_name: string; column_name: string; data_type: string }>
        >(
          `SELECT c.table_name, c.column_name, c.data_type FROM information_schema.columns c
            WHERE c.table_schema='public' AND c.column_name IN ('VCH_DATE','VCH_TIME','ENTRY_TIME')
              AND c.data_type IN ('date','timestamp without time zone')
              AND EXISTS (SELECT 1 FROM information_schema.columns k WHERE k.table_schema='public'
                           AND k.table_name=c.table_name AND k.column_name='CO_BOOK')
              AND EXISTS (SELECT 1 FROM information_schema.columns k WHERE k.table_schema='public'
                           AND k.table_name=c.table_name AND k.column_name='VCH_NO')
              AND EXISTS (SELECT 1 FROM information_schema.columns k WHERE k.table_schema='public'
                           AND k.table_name=c.table_name AND k.column_name='tenant_id')
            ORDER BY 1,2`,
        )
      ).map((c) => ({
        table: c.table_name,
        column: c.column_name,
        timestamp: c.data_type.startsWith('timestamp'),
      }));
      expect(stampColumns.length).toBeGreaterThan(20);
      await wipe();
      vi.useFakeTimers({ toFake: ['Date'] });
      at(SAVE_AT);
      await seedCompany(runtime, tenant, CO, { coName: 'Business Clock', lcCode: LC });
      // The fiscal year the vouchers are dated in (seedCompany opens the year around "today").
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
         VALUES ($1,'01','01','TZCUST','Clock Customer','L','10'),($1,'01','01','TZSUPP','Clock Supplier','L','10'),
                ($1,'01','01','TZPARTY','Clock Party','L','10')`,
      );
      await exec(
        `INSERT INTO "GROUP_MAST"(tenant_id,"CO_CODE","GR_CODE","GR_NAME","SALE_AC","PURC_AC")
         VALUES ($1,'01','TZG','Clock Gold','SALES','PURCHASE')`,
      );
      await exec(
        `INSERT INTO "PRODUCT_MAST"(tenant_id,"CO_CODE","PR_CODE","PR_NAME") VALUES ($1,'01','TZ','Clock Product')`,
      );
      await exec(
        `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE","PR_CODE")
         VALUES ($1,'01','TZGL','Clock Gold 22','G','TZG','TZ')`,
      );
      // A branch location for the Stock In family.
      await exec(
        `INSERT INTO "LOCT_MAST"(tenant_id,"CO_CODE","LC_CODE","LC_NAME") VALUES ($1,'01','03','Clock Workshop')`,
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
      itCode: 'TZGL',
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
        mainUser: 'clock',
        acCode: 'TZCUST',
        acName: 'Clock Customer',
        vchDate: SAVE_DAY,
        taxRatePct: 3,
        taxCode: '10',
        interState: false,
        ...overrides,
      }) as any;

    it('B37/B41: a sale dated 1 December and saved at 00:53 IST carries 1 December and 00:53:45 in every row', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      at(SAVE_AT);
      const saved = await createSale(runtime, sale(), [LINE] as any);
      const stamps = await stampsOf('SL', saved.vchNo);
      expect(Object.keys(stamps)).toEqual(
        expect.arrayContaining(['SL_DATA.VCH_TIME', 'SL_DETL.VCH_TIME', 'AC_DATA.ENTRY_TIME']),
      );
      expectStamped(stamps, SAVE_DAY, '00:53:45.678');
    });

    it('a sale with no date is dated today in India (MsSysDate), not the UTC day', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      at(SAVE_AT);
      const saved = await createSale(runtime, sale({ vchDate: undefined }), [LINE] as any);
      expectStamped(await stampsOf('SL', saved.vchNo), SAVE_DAY, '00:53:45.678');
    });

    it('an edit keeps the saved clock; USER_DATA and DELETE_DATA stamp the day and clock of the edit and delete', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      at(SAVE_AT);
      // A voucher dated three days earlier, so the stamps of the edit cannot be confused with the voucher date.
      const saved = await createSale(runtime, sale({ vchDate: '2026-11-28' }), [LINE] as any);
      at(LATER_AT);
      const version = async () =>
        String((await getSale(runtime, scope('SL'), saved.vchNo)).version);
      await editSale(
        runtime,
        sale({ vchDate: '2026-11-28', acName: 'Clock Customer Renamed' }),
        [LINE] as any,
        saved.vchNo,
        await version(),
      );
      // TR_SALE.cs:14242 reloads the saved time; :15054 stamps Now only for a new voucher.
      expectStamped(await stampsOf('SL', saved.vchNo), '2026-11-28', '00:53:45.678');
      const trail = await query(
        `SELECT DISTINCT "VCH_DATE"::text AS "vchDate","EDIT_DATE"::text AS "editDate",
                to_char("ENTRY_TIME",'YYYY-MM-DD HH24:MI:SS.MS') AS "entryTime"
           FROM "USER_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='SL' AND "VCH_NO"=$2`,
        tenant,
        formatVoucherNo(saved.vchNo),
      );
      expect(trail).toEqual([
        { vchDate: '2026-11-28', editDate: SAVE_DAY, entryTime: LATER_STAMP },
      ]);

      await deleteSale(runtime, {
        scope: scope('SL'),
        vchNo: saved.vchNo,
        deleteUser: 'clock',
        expectedVersion: await version(),
      });
      const audit = await query(
        `SELECT DISTINCT "VCH_DATE"::text AS "vchDate",to_char("VCH_TIME",'YYYY-MM-DD HH24:MI:SS.MS') AS "vchTime",
                "DELETE_DATE"::text AS "deleteDate",to_char("DELETE_TIME",'YYYY-MM-DD HH24:MI:SS.MS') AS "deleteTime"
           FROM "DELETE_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='SL' AND "VCH_NO"=$2`,
        tenant,
        formatVoucherNo(saved.vchNo),
      );
      expect(audit).toEqual([
        {
          vchDate: '2026-11-28',
          vchTime: '2026-11-28 00:53:45.678',
          deleteDate: SAVE_DAY,
          deleteTime: LATER_STAMP,
        },
      ]);
    });

    it('a cash receipt (the shared finance lifecycle) is stamped and deleted on the shop clock', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      at(SAVE_AT);
      const saved = await postReceipt(runtime, {
        scope: scope('RCT'),
        partyAc: 'TZPARTY',
        amount: 500,
        mode: 'cash',
        vchDate: SAVE_DAY,
        mainUser: 'clock',
      } as any);
      const stamps = await stampsOf('RCT', saved.vchNo);
      expect(Object.keys(stamps)).toEqual(
        expect.arrayContaining(['CASH_DATA.VCH_TIME', 'AC_DATA.ENTRY_TIME']),
      );
      expectStamped(stamps, SAVE_DAY, '00:53:45.678');

      // The balance a new voucher opens with is read before the shop's Now (DC_Main.MsAcBal, DC_Main.cs:1463-1486).
      at(LATER_AT);
      const opening = await accountOpeningBalance(
        runtime,
        { tenantId: tenant, coCode: CO, lcCode: LC, coYear: YEAR },
        'TZPARTY',
        SAVE_DAY,
      );
      expect(opening.asOf).toBe('2026-12-01 01:45:30.000');
      expect(opening.amount).toBe(500);

      await deleteReceipt(runtime, {
        scope: scope('RCT'),
        vchNo: saved.vchNo,
        deleteUser: 'clock',
      });
      const audit = await query(
        `SELECT DISTINCT "VCH_DATE"::text AS "vchDate",to_char("VCH_TIME",'YYYY-MM-DD HH24:MI:SS.MS') AS "vchTime",
                "DELETE_DATE"::text AS "deleteDate",to_char("DELETE_TIME",'YYYY-MM-DD HH24:MI:SS.MS') AS "deleteTime"
           FROM "DELETE_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='RCT' AND "VCH_NO"=$2`,
        tenant,
        formatVoucherNo(saved.vchNo),
      );
      expect(audit).toEqual([
        { vchDate: SAVE_DAY, vchTime: SAVE_STAMP, deleteDate: SAVE_DAY, deleteTime: LATER_STAMP },
      ]);
    });

    it('B41: a Sales Order typed 01/12/2026 is stored on 1 December, header and ledger', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      at(SAVE_AT);
      const saved = await createSalesOrder(runtime, {
        scope: scope('SOR'),
        vchDate: SAVE_DAY,
        mainUser: 'clock',
        acCode: 'TZCUST',
        acName: 'Clock Customer',
        taxRatePct: 0,
        advanceAmount: 1000,
        cashAc: 'CASH',
        lines: [
          {
            srNo: 1,
            itCode: 'TZGL',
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
          },
        ],
      } as any);
      const stamps = await stampsOf('SOR', saved.vchNo);
      expect(Object.keys(stamps)).toEqual(
        expect.arrayContaining([
          'SL_ORD_DATA.VCH_DATE',
          'SL_ORD_DATA.VCH_TIME',
          'AC_DATA.VCH_DATE',
        ]),
      );
      expectStamped(stamps, SAVE_DAY, '00:53:45.678');
    });

    it('B37: a Sales Return saved without a date at 00:53 IST is dated 1 December', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      at(SAVE_AT);
      const saved = await createSaleReturn(
        runtime,
        {
          scope: scope('SRT'),
          mainUser: 'clock',
          acCode: 'TZCUST',
          acName: 'Clock Customer',
          taxRatePct: 3,
          interState: false,
        } as any,
        [LINE] as any,
      );
      const stamps = await stampsOf('SRT', saved.vchNo);
      expect(Object.keys(stamps)).toEqual(expect.arrayContaining(['SL_DATA.VCH_TIME']));
      expectStamped(stamps, SAVE_DAY, '00:53:45.678');
    });

    it('a purchase dated 1 December and saved at 00:53 IST carries 1 December and 00:53:45 in every row', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      at(SAVE_AT);
      const saved = await createPurchase(
        runtime,
        {
          scope: scope('PR'),
          acCode: 'TZSUPP',
          acName: 'Clock Supplier',
          vchDate: SAVE_DAY,
          taxRatePct: 3,
          taxCode: '10',
          interState: false,
        } as any,
        [
          {
            itCode: 'TZGL',
            pcs: 1,
            grossWt: 2,
            netWt: 2,
            touch: 90,
            metalAmount: 1000,
            metal: 'G',
          },
        ] as any,
      );
      const stamps = await stampsOf('PR', saved.vchNo);
      expect(Object.keys(stamps)).toEqual(
        expect.arrayContaining(['PR_DATA.VCH_TIME', 'AC_DATA.ENTRY_TIME']),
      );
      expectStamped(stamps, SAVE_DAY, '00:53:45.678');
    });

    /**
     * One create + delete per remaining writer family, each stamping through `businessNow()`. A family's first-save
     * VCH_TIME is the voucher day and the save clock (voucherTimestamp); its delete, run later the same night, stamps
     * DELETE_DATA.DELETE_DATE / DELETE_TIME with the delete's day and clock (businessNow). This proves the shop clock
     * reaches the delete audit in finance (party opening), sales (labour invoice), manufacturing (karigar) and stock
     * (stock in), the four module areas the clock adoption touched beyond the cases above. Families whose delete needs
     * a version token or extra books/tags (sale, cash receipt, sales order, sales return, purchase) are covered above.
     */
    type Family = {
      name: string;
      book: string;
      create: () => Promise<number | string>;
      headerClock: (vchNo: string) => Promise<string | undefined>;
      remove: (vchNo: number | string) => Promise<void>;
      deleteStamp: (vchNo: string) => Promise<{ d: string; t: string } | undefined>;
    };
    const vchTimeOf = (table: string, book: string) => async (vchNo: string) => {
      const rows = await query(
        `SELECT to_char("VCH_TIME",'YYYY-MM-DD HH24:MI:SS.MS') AS t FROM "${table}"
          WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 AND "VCH_TIME" IS NOT NULL LIMIT 1`,
        tenant,
        book,
        vchNo,
      );
      return rows[0]?.t as string | undefined;
    };
    const deleteStamp = async (where: string, ...params: unknown[]) => {
      const rows = await query(
        `SELECT "DELETE_DATE"::text AS d,to_char("DELETE_TIME",'YYYY-MM-DD HH24:MI:SS.MS') AS t
           FROM "DELETE_DATA" WHERE tenant_id=$1 AND ${where} LIMIT 1`,
        tenant,
        ...params,
      );
      return rows[0] as { d: string; t: string } | undefined;
    };
    /** A family keyed by CO_BOOK + VCH_NO reads its delete audit by the voucher number. */
    const deleteStampByVoucher = (book: string) => (no: string) =>
      deleteStamp(`"CO_BOOK"='${book}' AND "VCH_NO"=$2`, no);

    const families: Family[] = [
      {
        name: 'party opening (finance)',
        book: '017',
        create: async () => {
          await savePartyOpening(runtime, {
            scope: { tenantId: tenant, coCode: CO, lcCode: LC, coYear: YEAR },
            acCode: 'TZPARTY',
            amount: 700,
            sign: 'C',
          } as any);
          return 'TZPARTY';
        },
        headerClock: async () => undefined, // OP_DATA has no VCH_TIME; its delete carries the clock
        remove: async () =>
          void (await deletePartyOpening(
            runtime,
            { tenantId: tenant, coCode: CO, lcCode: LC, coYear: YEAR } as any,
            'TZPARTY',
            'clock',
          )),
        deleteStamp: () => deleteStamp(`"AC_CODE"=$2 AND "VCH_TYPE"='OPBAL'`, 'TZPARTY'),
      },
      {
        name: 'labour invoice (sales)',
        book: 'LBR',
        create: async () =>
          (
            await createLabourInvoice(runtime, {
              scope: scope('LBR'),
              acCode: 'TZCUST',
              acName: 'Clock Customer',
              vchDate: SAVE_DAY,
              mainUser: 'clock',
              lines: [{ itCode: 'TZGL', pcs: 1, netWt: 2, metalAmount: 200, labourAmount: 40 }],
            } as any)
          ).vchNo,
        headerClock: vchTimeOf('LBR_DATA', 'LBR'),
        remove: async (vchNo) =>
          void (await deleteLabourInvoice(runtime, {
            scope: scope('LBR'),
            vchNo,
            deleteUser: 'clock',
          })),
        deleteStamp: deleteStampByVoucher('LBR'),
      },
      {
        name: 'karigar issue (manufacturing)',
        book: 'KRI',
        create: async () =>
          (
            await issueKarigar(runtime, {
              scope: scope('KRI'),
              karigarAc: 'TZPARTY',
              karigarName: 'Clock Party',
              vchDate: SAVE_DAY,
              mainUser: 'clock',
              lines: [{ itCode: 'TZGL', pcs: 1, grossWt: 11, netWt: 10, touch: 90 }],
            } as any)
          ).vchNo,
        headerClock: vchTimeOf('KR_DATA', 'KRI'),
        remove: async (vchNo) =>
          void (await deleteKarigar(runtime, {
            scope: scope('KRI'),
            vchNo,
            deleteUser: 'clock',
          })),
        deleteStamp: deleteStampByVoucher('KRI'),
      },
      {
        name: 'stock in (stock)',
        book: 'SIN',
        create: async () =>
          (
            await createStockIn(runtime, {
              scope: scope('SIN'),
              vchDate: SAVE_DAY,
              fromLcCode: '03',
              mainUser: 'clock',
              lines: [{ itCode: 'TZGL', pcs: 1, netWt: 2, fineWt: 1.8, rate: 0, amount: 100 }],
            } as any)
          ).vchNo,
        headerClock: vchTimeOf('INOUT_DATA', 'SIN'),
        remove: async (vchNo) =>
          void (await deleteStockIn(runtime, {
            scope: scope('SIN'),
            vchNo,
            deleteUser: 'clock',
          })),
        deleteStamp: deleteStampByVoucher('SIN'),
      },
    ];

    it.each(families)(
      '$name: first save stamps the shop clock, delete stamps DELETE_DATA on the shop clock',
      async (family) => {
        vi.useFakeTimers({ toFake: ['Date'] });
        at(SAVE_AT);
        const vchNo = await family.create();
        // A numeric voucher number is padded to five digits; a keyed family (party opening) returns its own id.
        const no = /^\d+$/.test(String(vchNo)) ? formatVoucherNo(vchNo as any) : String(vchNo);
        const header = await family.headerClock(no);
        if (header !== undefined) expect(header).toBe(SAVE_STAMP);

        at(LATER_AT);
        await family.remove(vchNo);
        expect(await family.deleteStamp(no)).toEqual({ d: SAVE_DAY, t: LATER_STAMP });
      },
    );

    // 00:22 IST on Monday 2 June 2025 (18:52 UTC on Sunday 1 June). A day long past, so the database's own clock
    // (current_date - 1, what the lock read before) can never produce the expected 1 June by chance.
    const OPEN_AT = new Date('2025-06-01T18:52:00.000Z');

    it("company open locks yesterday in the shop (MS_OPNCOMP.cs:1505), not the database's yesterday", async () => {
      const [before] = await query(
        `SELECT "LAST_DAY_LOCK" f,"LOCK_DATE" d FROM "CO_SET" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        tenant,
      );
      await exec(
        `UPDATE "CO_SET" SET "LAST_DAY_LOCK"='Y',"LOCK_DATE"=NULL WHERE tenant_id=$1 AND "CO_CODE"='01'`,
      );
      try {
        vi.useFakeTimers({ toFake: ['Date'] });
        at(OPEN_AT);
        expect(await applyLastDayLock(runtime, tenant, CO)).toEqual({
          applied: true,
          lockDate: '2025-06-01',
        });
        vi.useRealTimers();
        const [row] = await query(
          `SELECT "LOCK_DATE"::text AS d FROM "CO_SET" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
          tenant,
        );
        expect(row).toEqual({ d: '2025-06-01' });
      } finally {
        vi.useRealTimers();
        await exec(
          `UPDATE "CO_SET" SET "LAST_DAY_LOCK"=$2,"LOCK_DATE"=$3 WHERE tenant_id=$1 AND "CO_CODE"='01'`,
          before?.f ?? null,
          before?.d ?? null,
        );
      }
    });

    it('a company provisioned at 00:22 IST on 1 April opens the new fiscal year (seedCompany)', async () => {
      // A company of its own: the suite's company already has its year.
      const fresh = `${tenant}-fy`;
      const clear = async () => {
        for (const table of await tenantTables(owner))
          await owner.$executeRawUnsafe(`DELETE FROM "${table}" WHERE tenant_id=$1`, fresh);
      };
      await clear();
      try {
        vi.useFakeTimers({ toFake: ['Date'] });
        at(new Date('2027-03-31T18:52:00.000Z')); // 00:22 IST on 1 April 2027; UTC is still 31 March
        await seedCompany(runtime, fresh, CO, { coName: 'Clock Year', lcCode: LC });
        vi.useRealTimers();
        const years = await withTenant(owner, fresh, (tx: any) =>
          tx.$queryRawUnsafe(
            `SELECT "CO_YEAR" y,"OP_DATE"::date::text op,"CL_DATE"::date::text cl FROM "YEAR_MAST" WHERE tenant_id=$1`,
            fresh,
          ),
        );
        expect(years).toEqual([{ y: '2027-2028', op: '2027-04-01', cl: '2028-03-31' }]);
      } finally {
        vi.useRealTimers();
        await clear();
      }
    });
  });
}
