/**
 * Balance TrFr: Bill Os Trfr (G207), Bill Orna Isu (G208) and Item Lot Trfr (G209), WP-C1G, database layer.
 *
 * Bill Os Trfr.
 * Desktop (BtmSchm.cs): the button asks nothing and runs at once (`btnBillOs_Click`, :4651-4671). In the next year's
 * database it deletes the rows carried before (`DELETE FROM BILL_OS_DATA WHERE ... CO_YEAR <> <Transfer Year>`, :4671),
 * then reads the closing year's database (its own rows and those carried into it, so no year filter) for the bills still
 * owed (:4765: `GROUP BY B.BOOK_NAME, BILL_LC, BILL_YRCD, BILL_DBCD, BILL_NO, BILL_HD_VCH_NO, BILL_AMT HAVING (BILL_AMT) -
 * (SUM(REC_AMT)+SUM(KASAR_AMT)) > 0 ORDER BY BILL_LC, BILL_YRCD, BILL_DBCD, BILL_NO`) and copies every row of each such
 * bill (:4808) unchanged, its own CO_YEAR kept (the INSERT at :4758), ending with "Process Are Complete...." (:4849).
 *
 * Web (one database, every year kept): the rows of last year's open bills are already there with their own year, and the
 * reader that the desktop copy feeds, the bill-to-bill open-bill list (`TR_BILL_TO.Bill_OS`, TR_BILL_TO.cs:5102, no
 * CO_YEAR filter), is `listOpenBills`, which reads every year too; the session-year bill-wise outstanding (RP_OS.cs:5484
 * `{BILL_OS_DATA.CO_YEAR} = MCo_year`) does not show carried rows on either side. So the button runs the desktop selection
 * for the closing year, writes nothing and reports the open count; a copy would list each open bill twice.
 *
 * Bill Orna Isu. `BtnBillOrnaIsu_Click` (BtmSchm.cs:4987-5012) asks nothing and shows no message box: it deletes the next
 * year's carried SL_DATA and SL_DETL (`CO_YEAR <> <Transfer Year>`, :4989-4990), reads the closing year's SL_DATA of the
 * company and location with `ORNA_ISU = 'N'` (:4991), shows the caption "Orna Isu Panding" (:4995) and copies each bill
 * with its lines, their own year kept (:5002, :5004). The designer never hides the button (BtmSchm.cs:1664-1672, :1903;
 * Load only sets it visible for `MsOsBillOrnaIsu = 'N'`, :2081-2084), so every company sees it. In the one database the
 * bills stay with their year and flag; a copy of SL_DATA would count each sale twice in every sales reader. So the button
 * counts the pending bills and writes nothing.
 *
 * Item Lot Trfr. `btnLotTrfr_Click` (BtmSchm.cs:5415-5445) asks nothing: it deletes the next year's carried LOT_DETL
 * (`CO_YEAR <> <Transfer Year>`, :5418), reads the closing year's lots of the company and location, of the session's data
 * type unless it is C, up to the closing date (:5419: `GROUP BY LOT_NO, IT_CODE, IT_TYPE HAVING SUM(CASE WHEN IT_SIGN = '+'
 * THEN IT_PCS ELSE -IT_PCS END) > 0`), writes one LOTOP opening row per lot (:5432) and says "Process Are Complete...."
 * (:5443). The lot helps that read them have no year filter (Stock Adjust TR_TAG_CAN.cs:4094-4098, Tag Opening
 * TR_TAG_OPBL.cs:13193-13237); the web's Stock Adjust help (`stockAdjustLots`) reads every year too, so last year's open lot
 * is there in the new year and a copy would add its pieces again.
 *
 * Expected values are worked by hand from the desktop queries, not read from the web.
 */
import { PrismaClient } from '@datacare/db';
import { withTenant } from '@datacare/db';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import {
  openBills,
  openLots,
  pendingOrnamentBills,
} from '../src/modules/ops/balanceTransferSelect.js';
import { confirmImplicitCarry, type ImplicitDataset } from '../src/modules/ops/balanceTransfer.js';
import { listOpenBills } from '../src/modules/finance/billToBill.js';
import { billOutstanding } from '../src/modules/reports/reports.js';
import { stockAdjustLots } from '../src/modules/stock/stockAdjustLots.js';
import { diffTenant, snapshotTenant } from './support/tenantSnapshot.js';

const RUN = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const databaseDescribe = RUN ? describe : describe.skip;
const TENANT = 'wpc1g-balance-trfr-open';
const CO = '01';
const LC = '01';
const EARLIER = '2024-2025';
const FROM = '2025-2026';
const TO = '2026-2027';
const owner = new PrismaClient({
  datasources: { db: { url: process.env.MIGRATE_DATABASE_URL ?? process.env.DATABASE_URL ?? '' } },
});
const runtime = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL ?? '' } } });
const scope = { tenantId: TENANT, coCode: CO, lcCode: LC, coYear: FROM, clDate: '2026-03-31' };
const exec = (sql: string, ...p: unknown[]) =>
  withTenant(owner, TENANT, (tx) => tx.$executeRawUnsafe(sql, ...p));

async function wipe() {
  const rows = (await owner.$queryRawUnsafe(
    `SELECT table_name FROM information_schema.columns WHERE column_name='tenant_id' AND table_schema='public'`,
  )) as { table_name: string }[];
  for (const r of rows)
    await owner.$executeRawUnsafe(`DELETE FROM "${r.table_name}" WHERE tenant_id=$1`, TENANT);
}

/** Press the button twice: it checks the Transfer Year, counts, writes nothing, and answers the same both times. */
async function pressTwice(dataset: ImplicitDataset) {
  const before = await snapshotTenant(owner, TENANT);
  const first = await confirmImplicitCarry(runtime, scope, dataset, {
    toYear: TO,
    mainUser: 'TESTER',
  });
  const second = await confirmImplicitCarry(runtime, scope, dataset, {
    toYear: TO,
    mainUser: 'TESTER',
  });
  expect(second).toEqual(first);
  expect(first).toMatchObject({ dataset, rows: 0, fromYear: FROM, toYear: TO });
  expect(diffTenant(before, await snapshotTenant(owner, TENANT))).toEqual({
    added: {},
    removed: {},
  });
  return first;
}

interface BillRow {
  year: string;
  book: string;
  no: string;
  sr?: number;
  lc?: string;
  ac?: string;
  billYear?: string;
  billBook?: string;
  billNo?: string;
  billAmt: number;
  rec: number;
  kasar?: number | null;
  date?: string;
}
/** One BILL_OS_DATA row: a bill (its own key in BILL_*) or a receipt against one (another voucher, the bill's key). */
async function billRow(r: BillRow) {
  await exec(
    `INSERT INTO "BILL_OS_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","VCH_TYPE",
        "INOUT_TYPE","ENTRY_TYPE","BOOK_NAME","AC_CODE","BILL_AMT","REC_AMT","KASAR_AMT","BILL_LC","BILL_YRCD","BILL_DBCD",
        "BILL_NO","BILL_HD_VCH_NO","DATA_TRFR","DATA_TYPE")
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8::date,'SL','O','O','SALES',$9,$10,$11,$12,$3,$13,$14,$15,$15,'N','A')`,
    TENANT,
    CO,
    r.lc ?? LC,
    r.year,
    r.book,
    r.no,
    r.sr ?? 1,
    r.date ?? `${r.year.slice(0, 4)}-10-01`,
    r.ac ?? 'P1',
    r.billAmt,
    r.rec,
    r.kasar === undefined ? 0 : r.kasar,
    r.billYear ?? r.year,
    r.billBook ?? r.book,
    r.billNo ?? r.no,
  );
}

afterAll(async () => {
  if (!RUN) return;
  await wipe();
  await owner.$disconnect();
  await runtime.$disconnect();
});

databaseDescribe('Balance TrFr: Bill Os Trfr (G207)', () => {
  beforeEach(async () => {
    await wipe();
    for (const [year, op, cl] of [
      [EARLIER, '2024-04-01', '2025-03-31'],
      [FROM, '2025-04-01', '2026-03-31'],
      [TO, '2026-04-01', '2027-03-31'],
    ] as const)
      await exec(
        `INSERT INTO "YEAR_MAST"(tenant_id,"CO_CODE","CO_YEAR","OP_DATE","CL_DATE") VALUES ($1,$2,$3,$4,$5::timestamp)`,
        TENANT,
        CO,
        year,
        op,
        cl,
      );
    for (const [book, name] of [
      ['SL', 'Sales'],
      ['BRC', 'Bill Rec'],
    ] as const)
      await exec(
        `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","MAIN_BOOK") VALUES ($1,$2,$3,$4,$5,'SALES')`,
        TENANT,
        CO,
        LC,
        book,
        name,
      );
  });

  async function seedBills() {
    // B1: 10,000.00 billed, 4,000.00 paid at the sale; a bill receipt of 2,500.00 and kasar 500.00: 3,000.00 owed.
    await billRow({ year: FROM, book: 'SL', no: '00001', billAmt: 10000, rec: 4000 });
    await billRow({
      year: FROM,
      book: 'BRC',
      no: '00001',
      billYear: FROM,
      billBook: 'SL',
      billNo: '00001',
      billAmt: 10000,
      rec: 2500,
      kasar: 500,
    });
    // B2: paid in full at the sale.
    await billRow({ year: FROM, book: 'SL', no: '00002', billAmt: 5000, rec: 5000 });
    // B3: 1,000.00 owed at the close; the 1,000.00 received in the next year is not in the closing year's database.
    await billRow({ year: FROM, book: 'SL', no: '00003', billAmt: 2000, rec: 1000 });
    await billRow({
      year: TO,
      book: 'BRC',
      no: '00001',
      billYear: FROM,
      billBook: 'SL',
      billNo: '00003',
      billAmt: 2000,
      rec: 1000,
    });
    // B4: a bill of the next year itself.
    await billRow({ year: TO, book: 'SL', no: '00001', billAmt: 700, rec: 0 });
    // B5: another location.
    await billRow({ year: FROM, book: 'SL', no: '00009', lc: '02', billAmt: 900, rec: 0 });
    // B6: two years old and still owed: the desktop's closing year holds it, carried by last year's press.
    await billRow({ year: EARLIER, book: 'SL', no: '00005', billAmt: 1200, rec: 200 });
    // B7: settled by kasar alone.
    await billRow({ year: FROM, book: 'SL', no: '00007', billAmt: 300, rec: 100, kasar: 200 });
    // B8: no kasar written (NULL): SUM(KASAR_AMT) is NULL, so the desktop's HAVING is not true and the bill is not read.
    await billRow({ year: FROM, book: 'SL', no: '00008', billAmt: 400, rec: 0, kasar: null });
  }

  it('balance-transfer.bill-os.rule.open-selection: bills still owed in the closing year, receipts and kasar netted, ordered by bill', async () => {
    await seedBills();
    const before = await snapshotTenant(owner, TENANT);
    expect(await openBills(runtime, scope)).toEqual([
      {
        billLc: LC,
        billYrcd: EARLIER,
        billDbcd: 'SL',
        billNo: '00005',
        billHdVchNo: '00005',
        bookName: 'Sales',
        billAmt: 1200,
        received: 200,
        kasar: 0,
        balance: 1000,
      },
      {
        billLc: LC,
        billYrcd: FROM,
        billDbcd: 'SL',
        billNo: '00001',
        billHdVchNo: '00001',
        bookName: 'Sales',
        billAmt: 10000,
        received: 6500,
        kasar: 500,
        balance: 3000,
      },
      {
        billLc: LC,
        billYrcd: FROM,
        billDbcd: 'SL',
        billNo: '00003',
        billHdVchNo: '00003',
        bookName: 'Sales',
        billAmt: 2000,
        received: 1000,
        kasar: 0,
        balance: 1000,
      },
    ]);
    expect(diffTenant(before, await snapshotTenant(owner, TENANT))).toEqual({
      added: {},
      removed: {},
    });
  });

  it('balance-transfer.bill-os.implicit: the button counts the three open bills, writes nothing, and a second press answers the same', async () => {
    await seedBills();
    const result = await pressTwice('bill-os');
    expect(result).toMatchObject({ open: 3, message: 'Process Are Complete....' });
  });

  it('balance-transfer.bill-os.readers-span-years: in the next year the bill-to-bill list shows last year’s open bill; the session-year outstanding shows it only in its own year, as RP_OS does', async () => {
    await billRow({ year: FROM, book: 'SL', no: '00011', ac: 'P2', billAmt: 1500, rec: 0 });
    // TR_BILL_TO.Bill_OS reads every row of its database (no CO_YEAR filter); listOpenBills reads every year.
    expect(await listOpenBills(runtime, { tenantId: TENANT, coCode: CO }, 'P2')).toEqual([
      { coBook: 'SL', vchNo: '00011', billAmt: 1500, recAmt: 0, kasarAmt: 0, openBal: 1500 },
    ]);
    // RP_OS bill-wise: CO_YEAR = the session year (RP_OS.cs:5484); a carried row keeps its own year on the desktop.
    const party = async (coYear: string) =>
      (await billOutstanding(runtime, { tenantId: TENANT, coCode: CO, coYear })).rows
        .filter((r) => r.acCode === 'P2')
        .map((r) => r.balance);
    expect(await party(FROM)).toEqual([1500]);
    expect(await party(TO)).toEqual([]);
    // Pressing the button changes neither reader.
    await pressTwice('bill-os');
    expect(await listOpenBills(runtime, { tenantId: TENANT, coCode: CO }, 'P2')).toHaveLength(1);
    expect(await party(TO)).toEqual([]);
  });

  it('balance-transfer.bill-os.invalid.no-transfer-year: without a later year the desktop text refuses and nothing is read or written', async () => {
    await exec(`DELETE FROM "YEAR_MAST" WHERE tenant_id=$1 AND "CO_YEAR"=$2`, TENANT, TO);
    await expect(
      confirmImplicitCarry(runtime, scope, 'bill-os', { toYear: TO, mainUser: 'TESTER' }),
    ).rejects.toThrow('There Are Not Found New Year Please Creat New Year And Try....');
  });
});

interface SaleBill {
  year: string;
  no: string;
  ornaIsu: string | null;
  lc?: string;
  lines?: number;
}
/** One SL_DATA bill with its SL_DETL lines. */
async function saleBill(b: SaleBill) {
  await exec(
    `INSERT INTO "SL_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","AC_CODE","ORNA_ISU","TOT_AMT")
     VALUES ($1,$2,$3,$4,'SL',$5,$6::date,'P1',$7,1000)`,
    TENANT,
    CO,
    b.lc ?? LC,
    b.year,
    b.no,
    `${b.year.slice(0, 4)}-11-01`,
    b.ornaIsu,
  );
  for (let sr = 1; sr <= (b.lines ?? 1); sr += 1)
    await exec(
      `INSERT INTO "SL_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","IT_CODE","BOOK_NAME","VCH_DATE")
       VALUES ($1,$2,$3,$4,'SL',$5,$6,'I1','SALES',$7::date)`,
      TENANT,
      CO,
      b.lc ?? LC,
      b.year,
      b.no,
      sr,
      `${b.year.slice(0, 4)}-11-01`,
    );
}

databaseDescribe('Balance TrFr: Bill Orna Isu (G208)', () => {
  beforeEach(async () => {
    await wipe();
    for (const [year, op, cl] of [
      [EARLIER, '2024-04-01', '2025-03-31'],
      [FROM, '2025-04-01', '2026-03-31'],
      [TO, '2026-04-01', '2027-03-31'],
    ] as const)
      await exec(
        `INSERT INTO "YEAR_MAST"(tenant_id,"CO_CODE","CO_YEAR","OP_DATE","CL_DATE") VALUES ($1,$2,$3,$4,$5::timestamp)`,
        TENANT,
        CO,
        year,
        op,
        cl,
      );
    // N: ornament not issued (OS_BILL_ORNA_ISU = 'N' and the box unticked, TR_SALE.cs:15316-15324); Y: issued; W: the
    // company does not track it (:15329); NULL: written by another form.
    await saleBill({ year: FROM, no: '00001', ornaIsu: 'N', lines: 2 });
    await saleBill({ year: FROM, no: '00002', ornaIsu: 'Y' });
    await saleBill({ year: FROM, no: '00003', ornaIsu: 'W' });
    await saleBill({ year: FROM, no: '00004', ornaIsu: null });
    await saleBill({ year: EARLIER, no: '00009', ornaIsu: 'N' });
    await saleBill({ year: TO, no: '00001', ornaIsu: 'N' });
    await saleBill({ year: FROM, no: '00005', ornaIsu: 'N', lc: '02' });
  });

  it("balance-transfer.bill-orna-isu.rule.pending-selection: the closing year's bills with ORNA_ISU 'N', with their lines", async () => {
    const before = await snapshotTenant(owner, TENANT);
    expect(await pendingOrnamentBills(runtime, scope)).toEqual([
      { coYear: EARLIER, coBook: 'SL', vchNo: '00009', acCode: 'P1', lines: 1 },
      { coYear: FROM, coBook: 'SL', vchNo: '00001', acCode: 'P1', lines: 2 },
    ]);
    expect(diffTenant(before, await snapshotTenant(owner, TENANT))).toEqual({
      added: {},
      removed: {},
    });
  });

  it('balance-transfer.bill-orna-isu.implicit: counts the two pending bills, writes nothing, shows only the caption', async () => {
    const result = await pressTwice('bill-orna-isu');
    // No message box on the desktop: the only text the run shows is the caption lblBook (BtmSchm.cs:4995).
    expect(result).toMatchObject({ open: 2, message: 'Orna Isu Panding' });
  });

  it('balance-transfer.bill-orna-isu.whatever-the-setting: the button counts for a company with OS_BILL_ORNA_ISU blank, Y or N', async () => {
    for (const setting of [null, 'Y', 'N']) {
      await exec(`DELETE FROM "CO_SET_NEW" WHERE tenant_id=$1`, TENANT);
      await exec(
        `INSERT INTO "CO_SET_NEW"(tenant_id,"CO_CODE","OS_BILL_ORNA_ISU") VALUES ($1,$2,$3)`,
        TENANT,
        CO,
        setting,
      );
      expect(
        (await confirmImplicitCarry(runtime, scope, 'bill-orna-isu', { toYear: TO, mainUser: 'T' }))
          .open,
      ).toBe(2);
    }
  });
});

interface LotRow {
  year: string;
  book: string;
  no: string;
  lot: string;
  sign: '+' | '-';
  pcs: number;
  gwt: number;
  nwt: number;
  date: string;
  it?: string;
  lc?: string;
  dataType?: string;
}
/** One LOT_DETL row: '+' a purchase or opening of the lot, '-' tags made from it (Ac_Stock PrKr_Lot / StkAdj_Lot). */
async function lotRow(r: LotRow) {
  await exec(
    `INSERT INTO "LOT_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","VCH_TYPE",
        "INOUT_TYPE","ENTRY_TYPE","BOOK_NAME","LOT_NO","IT_CODE","IT_TYPE","IT_PCS","IT_GWT","IT_NWT","IT_SIGN","DATA_TYPE")
     VALUES ($1,$2,$3,$4,$5,$6,1,$7::date,'PUR','I','L','PURCHASE',$8,$9,'G',$10,$11,$12,$13,$14)`,
    TENANT,
    CO,
    r.lc ?? LC,
    r.year,
    r.book,
    r.no,
    r.date,
    r.lot,
    r.it ?? 'I1',
    r.pcs,
    r.gwt,
    r.nwt,
    r.sign,
    r.dataType ?? 'A',
  );
}

databaseDescribe('Balance TrFr: Item Lot Trfr (G209)', () => {
  beforeEach(async () => {
    await wipe();
    for (const [year, op, cl] of [
      [EARLIER, '2024-04-01', '2025-03-31'],
      [FROM, '2025-04-01', '2026-03-31'],
      [TO, '2026-04-01', '2027-03-31'],
    ] as const)
      await exec(
        `INSERT INTO "YEAR_MAST"(tenant_id,"CO_CODE","CO_YEAR","OP_DATE","CL_DATE") VALUES ($1,$2,$3,$4,$5::timestamp)`,
        TENANT,
        CO,
        year,
        op,
        cl,
      );
    await exec(
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE") VALUES ($1,$2,'I1','RING','G')`,
      TENANT,
      CO,
    );
    // L1: 10 pcs in, 4 made into tags: 6 pcs, 30.000 / 28.800 open.
    await lotRow({
      year: FROM,
      book: 'PUR',
      no: '00001',
      lot: 'L1',
      sign: '+',
      pcs: 10,
      gwt: 50,
      nwt: 48,
      date: '2025-06-01',
    });
    await lotRow({
      year: FROM,
      book: 'TGO',
      no: '00001',
      lot: 'L1',
      sign: '-',
      pcs: 4,
      gwt: 20,
      nwt: 19.2,
      date: '2025-09-01',
    });
    // L2: all made into tags.
    await lotRow({
      year: FROM,
      book: 'PUR',
      no: '00002',
      lot: 'L2',
      sign: '+',
      pcs: 5,
      gwt: 25,
      nwt: 24,
      date: '2025-06-02',
    });
    await lotRow({
      year: FROM,
      book: 'TGO',
      no: '00002',
      lot: 'L2',
      sign: '-',
      pcs: 5,
      gwt: 25,
      nwt: 24,
      date: '2025-09-02',
    });
    // L3: a lot of the next year; L4: a row after the closing date; L5: another location.
    await lotRow({
      year: TO,
      book: 'PUR',
      no: '00001',
      lot: 'L3',
      sign: '+',
      pcs: 2,
      gwt: 8,
      nwt: 7.5,
      date: '2026-05-01',
    });
    // L9: a next-year row dated before the close (an imported or misdated voucher): not in the closing year's database.
    await lotRow({
      year: TO,
      book: 'PUR',
      no: '00009',
      lot: 'L9',
      sign: '+',
      pcs: 1,
      gwt: 3,
      nwt: 3,
      date: '2026-03-15',
    });
    await lotRow({
      year: FROM,
      book: 'PUR',
      no: '00004',
      lot: 'L4',
      sign: '+',
      pcs: 3,
      gwt: 9,
      nwt: 9,
      date: '2026-04-02',
    });
    await lotRow({
      year: FROM,
      book: 'PUR',
      no: '00005',
      lot: 'L5',
      sign: '+',
      pcs: 1,
      gwt: 4,
      nwt: 4,
      date: '2025-06-05',
      lc: '02',
    });
    // L6: opened two years back, 2 pcs made into tags in the closing year: 5 pcs open.
    await lotRow({
      year: EARLIER,
      book: 'PUR',
      no: '00006',
      lot: 'L6',
      sign: '+',
      pcs: 7,
      gwt: 14,
      nwt: 14,
      date: '2024-07-01',
    });
    await lotRow({
      year: FROM,
      book: 'TGO',
      no: '00006',
      lot: 'L6',
      sign: '-',
      pcs: 2,
      gwt: 4,
      nwt: 4,
      date: '2025-07-01',
    });
    // L7: a B-type lot. L8: no piece left but 4.000 g of weight: not carried (the HAVING is on pieces).
    await lotRow({
      year: FROM,
      book: 'PUR',
      no: '00007',
      lot: 'L7',
      sign: '+',
      pcs: 4,
      gwt: 12,
      nwt: 12,
      date: '2025-08-01',
      dataType: 'B',
    });
    await lotRow({
      year: FROM,
      book: 'PUR',
      no: '00008',
      lot: 'L8',
      sign: '+',
      pcs: 2,
      gwt: 10,
      nwt: 10,
      date: '2025-08-02',
    });
    await lotRow({
      year: FROM,
      book: 'TGO',
      no: '00008',
      lot: 'L8',
      sign: '-',
      pcs: 2,
      gwt: 6,
      nwt: 6,
      date: '2025-09-08',
    });
  });

  const L1 = { lotNo: 'L1', itCode: 'I1', itType: 'G', pcs: 6, grossWt: 30, netWt: 28.8 };
  const L6 = { lotNo: 'L6', itCode: 'I1', itType: 'G', pcs: 5, grossWt: 10, netWt: 10 };
  const L7 = { lotNo: 'L7', itCode: 'I1', itType: 'G', pcs: 4, grossWt: 12, netWt: 12 };

  it('balance-transfer.item-lot.rule.open-selection: lots with pieces left at the closing date, of the session data type', async () => {
    const before = await snapshotTenant(owner, TENANT);
    // Data type C (all) or none: every type.
    expect(await openLots(runtime, scope)).toEqual([L1, L6, L7]);
    expect(await openLots(runtime, { ...scope, dataType: 'C' })).toEqual([L1, L6, L7]);
    // An A session leaves the B lot out (:5419 `AND A.DATA_TYPE = MsDataType`).
    expect(await openLots(runtime, { ...scope, dataType: 'A' })).toEqual([L1, L6]);
    expect(diffTenant(before, await snapshotTenant(owner, TENANT))).toEqual({
      added: {},
      removed: {},
    });
  });

  it('balance-transfer.item-lot.implicit: counts the open lots, writes nothing, a second press answers the same', async () => {
    const result = await pressTwice('item-lot');
    expect(result).toMatchObject({ open: 3, message: 'Process Are Complete....' });
  });

  it("balance-transfer.item-lot.reader-spans-years: in the next year Stock Adjust's lot help lists last year's open lot once", async () => {
    const help = await stockAdjustLots(
      runtime,
      { tenantId: TENANT, coCode: CO, lcCode: LC },
      'tag',
      'L1',
    );
    expect(help).toEqual([
      { code: 'L1', name: 'RING', itCode: 'I1', pcs: 6, grossWt: 30, netWt: 28.8 },
    ]);
    await pressTwice('item-lot');
    expect(
      await stockAdjustLots(runtime, { tenantId: TENANT, coCode: CO, lcCode: LC }, 'tag', 'L1'),
    ).toEqual(help);
  });
});
