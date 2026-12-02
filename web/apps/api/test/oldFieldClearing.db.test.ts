import { PrismaClient, withTenant } from '@datacare/db';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { postBatchReceipt } from '../src/modules/finance/batchReceipt.js';
import { settleBills } from '../src/modules/finance/billToBill.js';
import { dataRefreshOperationIds } from '../src/modules/utilities/dataRefreshOps.js';
import { undoRun } from '../src/modules/utilities/dataRefreshUndo.js';
import {
  applyRepair,
  previewRepair,
  repairHistory,
  undoAdapterFor,
} from '../src/modules/utilities/dataRepair.js';
import { scanOldFieldTx } from '../src/modules/utilities/oldFieldScan.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';
import { diffTenant, snapshotTenant } from './support/tenantSnapshot.js';

/**
 * Old Field's clearing dates on the Data Refresh screen, with undo (WP-D3F, G109 item 5, review of PR #405).
 *
 * The desktop's Old Field gives every cash and bank voucher line with no clearing date its voucher date
 * (`MS_UPDATE.cs:21551`, `UPDATE CASH_DATA SET CLR_DATE = VCH_DATE WHERE CLR_DATE Is NULL`), and so does its Account
 * button before it rebuilds the ledger (`MS_UPDATE.cs:2336`). Such lines exist: Bill Wise Rec saves its receipt with no
 * clearing date (`TR_BILL_TO.cs:4775-4802` sets none), and the web's Multi-Party Receipt leaves an empty clearing cell
 * empty where Cash Received writes the voucher date (`TR_CASH.cs:3022-3029`). The web fills them from the Old Field
 * panel, for the session's company, location and year only, and keeps what it changed so the fill can be undone.
 */
const RUN = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const d = RUN ? describe : describe.skip;
const T = 'old-field-clearing-db';
const OTHER = 'old-field-clear-oth-db';
const ID = 'data-refresh-clearing-date';
const CO = '01';
const LC = '01';
const y = 2026;
const YEAR = `${y}-${y + 1}`;
const D = `${y}-06-10`;
const FROZEN = new Date(`${y}-06-15T06:00:00.000Z`);
const PARTY = '00050';
const CASH = '00001';
const KASAR = '00057';

d('Old Field clearing dates, filled with undo', () => {
  const owner = new PrismaClient({
    datasources: {
      db: { url: process.env.MIGRATE_DATABASE_URL ?? process.env.DATABASE_URL ?? '' },
    },
  });
  const runtime = new PrismaClient();
  const scope = { tenantId: T, coCode: CO, lcCode: LC, coYear: YEAR };
  const exec = (tenant: string, sql: string, ...p: unknown[]) =>
    withTenant(owner, tenant, (tx: any) => tx.$executeRawUnsafe(sql, tenant, ...p));
  const scan21551 = async () =>
    (await withTenant(runtime, T, (tx: any) => scanOldFieldTx(tx, scope))).find(
      (r) => r.line === 21551,
    )!;
  const clearing = async (tenant = T) =>
    (await withTenant(owner, tenant, (tx: any) =>
      tx.$queryRawUnsafe(
        `SELECT "CO_CODE" co,"LC_CODE" lc,"CO_YEAR" yr,"CO_BOOK" book,"VCH_NO" vch,"SR_NO"::int sr,
                "VCH_DATE"::date::text vch_date,"CLR_DATE"::date::text clr
           FROM "CASH_DATA" WHERE tenant_id=$1 ORDER BY 1,2,3,4,5,6`,
        tenant,
      ),
    )) as Array<Record<string, unknown>>;

  const wipe = async () => {
    const tables: any[] = await owner.$queryRawUnsafe(
      `SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    for (const tenant of [T, OTHER])
      await withTenant(owner, tenant, async (tx: any) => {
        await tx.$executeRawUnsafe(`SET LOCAL "app.allow_repair_purge"='on'`);
        for (const { table_name } of tables)
          await tx.$executeRawUnsafe(`DELETE FROM "${table_name}" WHERE tenant_id=$1`, tenant);
      });
  };

  /** A company that saves Bill Wise Rec and Multi-Party Receipt vouchers (the fixtures of their own suites). */
  async function seed() {
    await exec(
      T,
      `INSERT INTO "CO_MAST"(tenant_id,"CO_CODE","CO_NAME") VALUES ($1,$2,'Clearing Co')`,
      CO,
    );
    await exec(
      T,
      `INSERT INTO "YEAR_MAST"(tenant_id,"CO_CODE","CO_YEAR","OP_DATE","CL_DATE") VALUES ($1,$2,$3,$4,$5)`,
      CO,
      YEAR,
      `${y}-04-01`,
      `${y + 1}-03-31`,
    );
    await exec(
      T,
      `INSERT INTO "CO_SET"(tenant_id,"CO_CODE","CASH_LIMIT","FINE_STK_TYPE") VALUES ($1,$2,0,'F')`,
      CO,
    );
    await exec(T, `INSERT INTO "CO_SET_NEW"(tenant_id,"CO_CODE") VALUES ($1,$2)`, CO);
    for (const [code, name] of [
      [PARTY, 'CUSTOMER A'],
      [CASH, 'CASH ON HAND'],
      [KASAR, 'KASAR A/C'],
    ])
      await exec(
        T,
        `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GST_TYPE") VALUES ($1,$2,$3,$4,$5,'L')`,
        CO,
        LC,
        code,
        name,
      );
    for (const [book, name, sname, main] of [
      ['210', 'Bill Receipt', 'BILRC', 'BILL REC'],
      ['001', 'Cash Received', 'CREC', 'CASH REC'],
    ])
      await exec(
        T,
        `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","BOOK_SNAME","MAIN_BOOK","BOOK_INOUT","CUR_USE","BOOK_TBL_NAME")
         VALUES ($1,$2,$3,$4,$5,$6,$7,'I','Y','CASH_DATA')`,
        CO,
        LC,
        book,
        name,
        sname,
        main,
      );
    for (const [slot, ac] of [
      [1, CASH],
      [2, KASAR],
    ] as const)
      await exec(
        T,
        `INSERT INTO "BOOK_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","SR_NO","AC_CODE","BOOK_NAME","MAIN_BOOK","BOOK_INOUT")
         VALUES ($1,$2,$3,'001',$4,$5,'Cash Received','CASH REC','I')`,
        CO,
        LC,
        slot,
        ac,
      );
    await exec(
      T,
      `INSERT INTO "BILL_OS_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","AC_CODE","BILL_AMT","REC_AMT","KASAR_AMT","VCH_DATE")
       VALUES ($1,$2,$3,$4,'032','00001',1,$5,5000,0,0,$6::date)`,
      CO,
      LC,
      YEAR,
      PARTY,
      `${y}-04-05`,
    );
  }
  /** Lines with no clearing date outside the session's company, location, year and tenant: never touched. */
  async function sentinels() {
    for (const [tenant, co, lc, yr] of [
      // The first is in the session's scope: it is filled, and counted, like the saved lines.
      [T, CO, LC, YEAR],
      [T, '02', LC, YEAR],
      [T, CO, '02', YEAR],
      [T, CO, LC, `${y - 1}-${y}`],
      [OTHER, CO, LC, YEAR],
    ] as [string, string, string, string][])
      await exec(
        tenant,
        `INSERT INTO "CASH_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","CLR_DATE","REC_AMT")
         VALUES ($1,$2,$3,$4,'001','09999',1,$5::date,NULL,1)`,
        co,
        lc,
        yr,
        D,
      );
  }
  /** One Bill Wise Rec receipt and one Multi-Party Receipt of two lines, one with a clearing date. */
  async function save() {
    await settleBills(runtime, {
      scope: { ...scope, coBook: '210' },
      acCode: PARTY,
      mode: 'cash',
      cashAc: CASH,
      vchDate: D,
      allocations: [{ coBook: '032', vchNo: '00001', recAmt: 2000 }],
    } as never);
    await postBatchReceipt(runtime, {
      scope: { ...scope, coBook: '001' },
      vchDate: D,
      lines: [
        { partyAc: PARTY, amount: 100, mode: 'cash' },
        { partyAc: PARTY, amount: 50, mode: 'cash', clearDate: `${y}-06-12` },
      ],
    } as never);
  }
  const latestRun = async (state: string) =>
    (
      (await withTenant(owner, T, (tx: any) =>
        tx.$queryRawUnsafe(
          `SELECT row_id::text id FROM "data_repair_run" WHERE tenant_id=$1 AND operation_id=$2 AND state=$3 ORDER BY row_id DESC LIMIT 1`,
          T,
          ID,
          state,
        ),
      )) as Array<{ id: string }>
    )[0]?.id;
  const fill = async () => {
    const preview = await previewRepair(runtime, ID, scope, 'tester');
    const applied = await applyRepair(runtime, ID, scope, {
      previewHash: preview.previewHash,
      operator: 'tester',
    });
    return { preview, applied, runId: (await latestRun('applied'))! };
  };

  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(FROZEN);
    assertIsolatedTestDatabase();
    await wipe();
  });
  beforeEach(async () => {
    await wipe();
    await seed();
    await sentinels();
    await save();
  });
  afterAll(async () => {
    await wipe();
    vi.useRealTimers();
    await runtime.$disconnect();
    await owner.$disconnect();
  });

  it('is an action of the Data Refresh screen that can be undone', () => {
    expect(dataRefreshOperationIds()).toContain(ID);
    expect(undoAdapterFor(ID)).toBeDefined();
  });

  it('finds the lines Bill Wise Rec and Multi-Party Receipt save with no clearing date (MS_UPDATE.cs:21551)', async () => {
    const mine = (await clearing()).filter((r) => r.co === CO && r.lc === LC && r.yr === YEAR);
    // The Bill Wise Rec receipt and the first receipt line have none; the second line keeps the date it was given.
    expect(mine.filter((r) => r.vch !== '09999').map((r) => [r.book, r.sr, r.clr])).toEqual([
      ['001', 1, null],
      ['001', 2, `${y}-06-12`],
      ['210', 1, null],
    ]);
    // Old Field counts them, and the line of the same scope planted above.
    expect(await scan21551()).toMatchObject({ status: 'changes', rows: 3 });
    const preview = await previewRepair(runtime, ID, scope, 'tester');
    expect(preview.applyAvailable).toBe(true);
    expect(preview.diffs).toEqual([{ table: 'CASH_DATA', insert: 0, update: 3, delete: 0 }]);
    expect(preview.samples[0]).toBe(
      '3 cash and bank voucher line(s) have no clearing date. Each gets its voucher date, as the desktop does.',
    );
    for (const line of preview.samples) expect(line, line).not.toMatch(/[A-Z]+_[A-Z_]+|\.cs\b/);
  });

  it('gives each its voucher date in the session scope only, and Old Field then finds none', async () => {
    const before = await snapshotTenant(owner, T);
    const otherBefore = await snapshotTenant(owner, OTHER);
    const { applied } = await fill();
    expect(applied.applied).toEqual([{ table: 'CASH_DATA', insert: 0, update: 3, delete: 0 }]);
    const net = diffTenant(before, await snapshotTenant(owner, T));
    expect(Object.keys(net.added).sort()).toEqual(['CASH_DATA', 'data_repair_run']);
    expect(Object.keys(net.removed)).toEqual(['CASH_DATA']);
    // Only the clearing date of the three lines moved, to the voucher date.
    const changed = net.added.CASH_DATA!.map((row: any) => [row.CO_BOOK, row.VCH_NO, row.SR_NO]);
    expect(changed.sort()).toEqual(
      net.removed.CASH_DATA!.map((row: any) => [row.CO_BOOK, row.VCH_NO, row.SR_NO]).sort(),
    );
    for (const row of net.added.CASH_DATA as any[]) {
      const was = (net.removed.CASH_DATA as any[]).find((r) => r.row_id === row.row_id)!;
      expect({ ...was, CLR_DATE: row.CLR_DATE }).toEqual(row);
      expect(String(row.CLR_DATE).slice(0, 10)).toBe(String(row.VCH_DATE).slice(0, 10));
    }
    expect(await scan21551()).toMatchObject({ status: 'clean', rows: 0 });
    // The lines of another company, location, year and tenant still have none.
    expect(
      (await clearing())
        .filter((r) => r.vch === '09999' && !(r.co === CO && r.lc === LC && r.yr === YEAR))
        .map((r) => r.clr),
    ).toEqual([null, null, null]);
    expect(await snapshotTenant(owner, OTHER)).toEqual(otherBefore);
    // A second look finds nothing, and the same preview applied again repeats nothing.
    const again = await previewRepair(runtime, ID, scope, 'tester');
    expect(again.diffs).toEqual([]);
  });

  it('puts the empty clearing dates back on undo, once, and the history offers it', async () => {
    const { runId } = await fill();
    const history = await repairHistory(runtime, {
      tenantId: T,
      coCode: CO,
      lcCode: LC,
      coYear: YEAR,
      operationIds: [ID],
    } as any);
    expect(history.find((r: any) => r.run_id === runId)).toMatchObject({ can_undo: true });
    const undone = await undoRun(runtime, runId, scope, { operator: 'tester' });
    expect(undone.restored).toEqual([{ table: 'CASH_DATA', insert: 0, update: 3, delete: 0 }]);
    expect((await clearing()).filter((r) => r.clr === null)).toHaveLength(6);
    expect(await scan21551()).toMatchObject({ status: 'changes', rows: 3 });
    await expect(undoRun(runtime, runId, scope, { operator: 'tester' })).rejects.toMatchObject({
      code: 'already-undone',
    });
  });

  it('refuses the undo when a filled line was changed since, and changes nothing', async () => {
    const { runId } = await fill();
    await exec(
      T,
      `UPDATE "CASH_DATA" SET "CLR_DATE"=$2::date WHERE tenant_id=$1 AND "CO_BOOK"='210'`,
      `${y}-06-20`,
    );
    const before = await clearing();
    await expect(undoRun(runtime, runId, scope, { operator: 'tester' })).rejects.toMatchObject({
      code: 'changed-since',
    });
    expect(await clearing()).toEqual(before);
  });
});
