/**
 * Stock Report in a new year (B125, WP-C1F): the year opens with the stock Balance TrFr carried.
 *
 * The desktop's new year is a database of its own. Its Stock Report (RP_STOCK.cs:4284: Opening = every signed MAIN_STOCK
 * row dated before From) opens with:
 *   - the Item Stock carry, ITM_OPBL rows posted to MAIN_STOCK as 'ITOBL' rows dated the day before the year opens,
 *     TR_TYPE 'P', '+', AC_CODE '00000', counter blank (Ac_Stock.cs:11-17 Itm_Opbl_Stk); the carry itself takes the
 *     untagged closing of the closed year (BtmSchm.cs:2933);
 *   - the Tag Stock carry, every tag whose signed balance is above 0 at the closing date (BtmSchm.cs:2358-2362,
 *     Σ ±VCH_SRNO > 0), posted as 'TAGOP' rows dated the day before the year opens (Ac_Stock.cs:22-29 Tag_Opbl_Stk).
 * The web keeps every year in one database and its stock readers sum all years, so it posts no carry rows (Q9,
 * balanceTransfer.ts); the year-scoped Stock Report reads the carried ITM_OPBL rows and the tags still open at the
 * closing date as the same opening rows (stockReport/sql.ts stockRelation). Every expected figure below is added up here
 * from the seeded movements with the desktop rules, never read back from the report.
 */
import { PrismaClient, withTenant } from '@datacare/db';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { carryItemStock as carryOn } from '../src/modules/ops/balanceTransfer.js';
import { stockMovements, stockSummary } from '../src/modules/reports/stockReport/index.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';
import { diffTenant, snapshotTenant } from './support/tenantSnapshot.js';

const RUN = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const databaseDescribe = RUN ? describe : describe.skip;
const TENANT = 'wpc1f-newyear-stock';
const CO = '01';
const LC = '01';
const Y1 = '2026-2027';
const Y2 = '2027-2028';
const Y3 = '2028-2029';
const USER = 'TESTER';

const owner = new PrismaClient({
  datasources: { db: { url: process.env.MIGRATE_DATABASE_URL ?? process.env.DATABASE_URL ?? '' } },
});
const runtime = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL ?? '' } } });

const exec = (sql: string, ...p: unknown[]) =>
  withTenant(owner, TENANT, (tx) => tx.$executeRawUnsafe(sql, ...p));

async function wipe() {
  const rows = (await owner.$queryRawUnsafe(
    `SELECT table_name FROM information_schema.columns WHERE column_name='tenant_id' AND table_schema='public'`,
  )) as { table_name: string }[];
  for (const r of rows)
    await owner.$executeRawUnsafe(`DELETE FROM "${r.table_name}" WHERE tenant_id=$1`, TENANT);
}

interface Move {
  year: string;
  date: string;
  book: string;
  item: string;
  tag?: string;
  sign: '+' | '-';
  tr: 'P' | 'I' | 'O' | 'S';
  pcs: number;
  gwt: number;
  nwt: number;
  /** KR_FINE of a '+' row, ITM_FINE of a '-' row (RP_STOCK.cs:2896). */
  fine?: number;
  tbl?: string;
  co?: string;
  lc?: string;
  vchType?: string;
}
/**
 * The carry takes each item's touch from the purchases dated up to the day it runs (AvgTouch, MsSysDate: DC_Main.cs:1871-1904),
 * so it runs with the Date clock after the last voucher seeded here (a 2027 opening row); only Date is frozen, the timers
 * keep running (G42).
 */
const carryItemStock = async (...args: Parameters<typeof carryOn>) => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2029-12-28T05:00:00.000Z'));
  try {
    return await carryOn(...args);
  } finally {
    vi.useRealTimers();
  }
};
let vchNo = 0;
async function move(m: Move) {
  vchNo += 1;
  await exec(
    `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","VCH_TYPE",
        "AC_CODE","IT_CODE","TAG_NO","VCH_SRNO","TBL_CODE","TR_TYPE","ITM_SIGN","ITM_PCS","ITM_GWT","ITM_NWT",
        "ITM_FINE","KR_FINE","KR_NWT","DATA_TYPE")
     VALUES ($1,$2,$3,$4,$5,$6,1,$7::date,$8,'',$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$18,$19,'A')`,
    TENANT,
    m.co ?? CO,
    m.lc ?? LC,
    m.year,
    m.book,
    String(vchNo).padStart(5, '0'),
    m.date,
    m.vchType ?? 'X',
    m.item,
    m.tag ?? 'N',
    m.tag ? 1 : 0,
    m.tbl ?? '001',
    m.tr,
    m.sign,
    m.pcs,
    m.gwt,
    m.nwt,
    m.fine ?? 0,
    // The purchase's net weight, which AvgTouch divides the fine by (DC_Main.cs:1887-1900).
    m.sign === '+' ? m.nwt : 0,
  );
}
/** A tag's stock-in row (Tag Opening, '+', TR_TYPE 'P'). */
const tagIn = (
  year: string,
  date: string,
  item: string,
  tag: string,
  gwt: number,
  nwt: number,
  o: Partial<Move> = {},
) =>
  move({
    year,
    date,
    book: 'TOP',
    item,
    tag,
    sign: '+',
    tr: 'P',
    pcs: 1,
    gwt,
    nwt,
    fine: round3(nwt * 0.916),
    ...o,
  });
const tagSold = (year: string, date: string, item: string, tag: string, gwt: number, nwt: number) =>
  move({
    year,
    date,
    book: 'SAL',
    item,
    tag,
    sign: '-',
    tr: 'S',
    pcs: 1,
    gwt,
    nwt,
    fine: round3(nwt * 0.916),
  });
const round3 = (n: number) => Math.round(n * 1000) / 1000;

const session = (coYear: string) => ({ tenantId: TENANT, coCode: CO, lcCode: LC, coYear });
const W3 = { fromDate: '2028-04-01', toDate: '2029-03-31' };
const W2 = { fromDate: '2027-04-01', toDate: '2028-03-31' };
const W1 = { fromDate: '2026-04-01', toDate: '2027-03-31' };

const summary = (coYear: string, w: typeof W1, extra: Record<string, string> = {}) =>
  stockSummary(runtime, session(coYear), { dimension: 'item', itemType: 'G', ...w, ...extra });
const cell = async (
  coYear: string,
  w: typeof W1,
  code: string,
  extra: Record<string, string> = {},
) => {
  const out = await summary(coYear, w, extra);
  const row = out.rows.find((r) => r.code === code);
  return row
    ? {
        opPcs: row.opPcs,
        opWt: row.opWt,
        clPcs: row.clPcs,
        clWt: row.clWt,
        prPcs: row.prPcs,
        prWt: row.prWt,
        slPcs: row.slPcs,
        slWt: row.slWt,
      }
    : null;
};
const detail = (
  coYear: string,
  w: typeof W1,
  key: string,
  rowType: string,
  column: string,
  extra: Record<string, string> = {},
) =>
  stockMovements(runtime, session(coYear), {
    dimension: 'item',
    ...w,
    key,
    rowType,
    column,
    ...extra,
  });

async function seed() {
  await exec(`INSERT INTO "CO_SET"(tenant_id,"CO_CODE") VALUES ($1,$2)`, TENANT, CO);
  for (const [year, op, cl] of [
    [Y1, '2026-04-01', '2027-03-31'],
    [Y2, '2027-04-01', '2028-03-31'],
    [Y3, '2028-04-01', '2029-03-31'],
  ])
    await exec(
      `INSERT INTO "YEAR_MAST"(tenant_id,"CO_CODE","CO_YEAR","OP_DATE","CL_DATE") VALUES ($1,$2,$3,$4,$5::timestamp)`,
      TENANT,
      CO,
      year,
      op,
      cl,
    );
  for (const [code, name, type, gr, touch] of [
    ['GRNG', 'GOLD RING', 'G', 'GA', 91.6],
    ['XYZ', 'GOLD CHAIN', 'G', 'GA', 91.6],
    ['OLDG', 'OLD GOLD BANGLE', 'G', 'GA', 91.6],
    ['SBWL', 'SILVER BOWL', 'S', 'GS', 80],
  ] as const)
    await exec(
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE","ITEM_RATE","AVG_TOUCH")
       VALUES ($1,$2,$3,$4,$5,$6,0,$7)`,
      TENANT,
      CO,
      code,
      name,
      type,
      gr,
      touch,
    );

  // ---- 2026-2027: untagged GRNG 10 + 4 - 2 = 12 pcs, 126 g gross, 120 g net at the closing date
  await move({
    year: Y1,
    date: '2026-03-31',
    book: 'IOB',
    item: 'GRNG',
    sign: '+',
    tr: 'P',
    pcs: 10,
    gwt: 105,
    nwt: 100,
    fine: 91.6,
  });
  await move({
    year: Y1,
    date: '2026-05-12',
    book: 'PUR',
    item: 'GRNG',
    sign: '+',
    tr: 'P',
    pcs: 4,
    gwt: 42,
    nwt: 40,
    fine: 36.64,
  });
  await move({
    year: Y1,
    date: '2026-06-10',
    book: 'SAL',
    item: 'GRNG',
    sign: '-',
    tr: 'S',
    pcs: 2,
    gwt: 21,
    nwt: 20,
  });
  // untagged silver 10 pcs, 100 g gross, 95 g net
  await move({
    year: Y1,
    date: '2026-06-01',
    book: 'PUR',
    item: 'SBWL',
    sign: '+',
    tr: 'P',
    pcs: 10,
    gwt: 100,
    nwt: 95,
    fine: 76,
  });
  // OLDG: 3 pcs bought in 2026-2027 and never moved again, so 2027-2028 holds it only as the carried opening and
  // 2028-2029 can get it only through 2027-2028's carry of that opening.
  await move({
    year: Y1,
    date: '2026-09-09',
    book: 'PUR',
    item: 'OLDG',
    sign: '+',
    tr: 'P',
    pcs: 3,
    gwt: 31.5,
    nwt: 30,
    fine: 27.48,
  });
  // ---- 2026-2027 tags (GRNG). Σ ±VCH_SRNO above 0 at the closing date = in stock (BtmSchm.cs:2362)
  await tagIn(Y1, '2026-05-05', 'GRNG', 'T1', 12.5, 12); // in stock
  await tagIn(Y1, '2026-05-06', 'GRNG', 'T2', 6.3, 6); // sold in the year: not carried
  await tagSold(Y1, '2026-07-01', 'GRNG', 'T2', 6.3, 6);
  await tagIn(Y1, '2026-05-07', 'GRNG', 'T3', 8.4, 8, { tbl: '002' }); // sold, then returned: in stock again
  await tagSold(Y1, '2026-08-01', 'GRNG', 'T3', 8.4, 8);
  await move({
    year: Y1,
    date: '2026-08-10',
    book: 'SRT',
    item: 'GRNG',
    tag: 'T3',
    sign: '+',
    tr: 'I',
    pcs: 1,
    gwt: 8.4,
    nwt: 8,
    fine: 7.328,
    tbl: '002',
  });
  await tagIn(Y1, '2026-09-01', 'GRNG', 'T4', 3.15, 3); // sold on the closing date: not carried
  await tagSold(Y1, '2027-03-31', 'GRNG', 'T4', 3.15, 3);
  await tagIn(Y1, '2026-10-10', 'GRNG', 'T8', 7.35, 7); // in stock, and also posted as an opening row of 2027-2028
  // ---- sentinels that must never reach the figures: another company, another location
  await move({
    year: Y1,
    date: '2026-06-02',
    book: 'PUR',
    item: 'GRNG',
    sign: '+',
    tr: 'P',
    pcs: 900,
    gwt: 900,
    nwt: 900,
    co: '02',
  });
  await tagIn(Y1, '2026-06-03', 'GRNG', 'TZ1', 900, 900, { lc: '02' });
  await tagIn(Y1, '2026-06-04', 'GRNG', 'TZ2', 900, 900, { co: '02' });

  // ---- 2027-2028 (the new year): movements of its own
  await move({
    year: Y2,
    date: '2027-05-01',
    book: 'PUR',
    item: 'GRNG',
    sign: '+',
    tr: 'P',
    pcs: 3,
    gwt: 31.5,
    nwt: 30,
  });
  await tagSold(Y2, '2027-06-15', 'GRNG', 'T1', 12.5, 12); // a carried tag is sold in the new year
  await tagIn(Y2, '2027-07-01', 'GRNG', 'T7', 5.25, 5); // a tag of the new year
  // An item opening keyed by hand in the new year (not carried): its ITOBL row is real stock of that year.
  await move({
    year: Y2,
    date: '2027-03-31',
    book: 'IOB',
    item: 'XYZ',
    sign: '+',
    tr: 'P',
    pcs: 5,
    gwt: 52.5,
    nwt: 50,
    fine: 45.8,
    vchType: 'ITOBL',
  });
  await exec(
    `INSERT INTO "ITM_OPBL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","IT_CODE","VCH_NO","SR_NO","ITM_PCS","ITM_GWT","ITM_NWT",
        "ITM_FINE","DATA_TYPE")
     VALUES ($1,$2,$3,$4,'000','XYZ','G',1,5,52.5,50,45.8,'A')`,
    TENANT,
    CO,
    LC,
    Y2,
  );
  // T8 as the desktop's own new-year database holds it: a TAGOP row of the year, dated the day before it opens.
  await tagIn(Y2, '2027-03-31', 'GRNG', 'T8', 7.35, 7, { vchType: 'TAGOP' });
}

databaseDescribe('Stock Report: the new year opens with the carried stock (B125)', () => {
  beforeAll(async () => {
    assertIsolatedTestDatabase();
    await wipe();
    await seed();
    // The real writer: Balance TrFr, Item Stock (BtmSchm.cs:2921-3002), from 2026-2027 into 2027-2028 ...
    await carryItemStock(
      runtime,
      { tenantId: TENANT, coCode: CO, lcCode: LC, coYear: Y1 },
      { toYear: Y2, mainUser: USER },
    );
    // ... and a year later from 2027-2028 into 2028-2029, when 2027-2028 holds the first carry as its opening.
    await carryItemStock(
      runtime,
      { tenantId: TENANT, coCode: CO, lcCode: LC, coYear: Y2 },
      { toYear: Y3, mainUser: USER },
    );
  });
  afterAll(async () => {
    await wipe();
    await owner.$disconnect();
    await runtime.$disconnect();
  });

  it('writes the carry the desktop writes: untagged closing per item, no stock posted (Q9)', async () => {
    const rows = await withTenant(owner, TENANT, (tx) =>
      tx.$queryRawUnsafe(
        `SELECT "IT_CODE","ITM_PCS"::float p,"ITM_GWT"::float g,"ITM_NWT"::float n,"ITM_FINE"::float f,"CARRIED_FROM"
           FROM "ITM_OPBL" WHERE tenant_id=$1 AND "CO_YEAR"=$2 AND "CARRIED_FROM" IS NOT NULL ORDER BY "IT_CODE"`,
        TENANT,
        Y2,
      ),
    );
    // GRNG: 10 + 4 - 2 pcs, 105 + 42 - 21 g gross, 100 + 40 - 20 g net, fine = 120 x 91.6 / 100 (BtmSchm.cs:2960).
    // OLDG: 3 pcs / 31.5 / 30, fine 30 x 91.6 / 100.
    expect(rows).toEqual([
      { IT_CODE: 'GRNG', p: 12, g: 126, n: 120, f: 109.92, CARRIED_FROM: Y1 },
      { IT_CODE: 'OLDG', p: 3, g: 31.5, n: 30, f: 27.48, CARRIED_FROM: Y1 },
      { IT_CODE: 'SBWL', p: 10, g: 100, n: 95, f: 76, CARRIED_FROM: Y1 },
    ]);
    const posted = await withTenant(owner, TENANT, (tx) =>
      tx.$queryRawUnsafe(
        `SELECT count(*)::int n FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "CO_YEAR"=$2 AND "VCH_TYPE"='ITOBL'`,
        TENANT,
        Y2,
      ),
    );
    expect((posted as { n: number }[])[0]!.n).toBe(1); // only the hand-keyed XYZ opening
  });

  it('the first year is as before: nothing is carried into it', async () => {
    // 2026-2027 opens with its own ITOBL row only (10 pcs, 100 g net). Purchase: 4 / 40 untagged and the tags
    // T1 12, T2 6, T3 8, T4 3, T8 7 (9 pcs, 76 g); Inward: T3 returned (1 / 8); Sale: 2 / 20 untagged and the tags
    // T2 6, T3 8, T4 3 (5 pcs, 37 g). It closes with 10 + 9 + 1 - 5 = 15 pcs and 100 + 76 + 8 - 37 = 147 g net
    // (untagged 12 / 120, tags T1 12, T3 8, T8 7).
    expect(await cell(Y1, W1, 'GRNG')).toEqual({
      opPcs: 10,
      opWt: 100,
      prPcs: 9,
      prWt: 76,
      slPcs: 5,
      slWt: 37,
      clPcs: 15,
      clWt: 147,
    });
  });

  it('the new year opens with the closing of the old one: Opening = carried items + tags still open', async () => {
    const row = await cell(Y2, W2, 'GRNG');
    // Opening: carried untagged 12 pcs / 120 g + T1 1 / 12 + T3 1 / 8 + T8 1 / 7 (its own TAGOP row of the year; the
    // earlier year's copy is not added a second time) = 15 pcs / 147 g net.
    // In the year: purchase 3 / 30 and the new tag T7 1 / 5 are Purchase (TR_TYPE P); the sale of T1 is 1 / 12.
    expect(row).toEqual({
      opPcs: 15,
      opWt: 147,
      prPcs: 4,
      prWt: 35,
      slPcs: 1,
      slWt: 12,
      clPcs: 18,
      clWt: 170,
    });
    // The identity of the desktop's new year: its opening is the closing of the year before.
    const old = await cell(Y1, W1, 'GRNG');
    expect([row!.opPcs, row!.opWt]).toEqual([old!.clPcs, old!.clWt]);
  });

  it('counts a hand-keyed item opening once and carries silver as well', async () => {
    expect(await cell(Y2, W2, 'XYZ')).toMatchObject({ opPcs: 5, opWt: 50, clPcs: 5, clWt: 50 });
    const silver = await stockSummary(runtime, session(Y2), {
      dimension: 'item',
      itemType: 'S',
      ...W2,
    });
    expect(silver.rows).toHaveLength(1);
    expect(silver.rows[0]).toMatchObject({
      code: 'SBWL',
      opPcs: 10,
      opWt: 95,
      clPcs: 10,
      clWt: 95,
    });
  });

  it('follows the Stock Type, Tag No, gross weight and Data Type filters', async () => {
    expect(await cell(Y2, W2, 'GRNG', { stockType: 'item' })).toMatchObject({
      opPcs: 12,
      opWt: 120,
    });
    expect(await cell(Y2, W2, 'GRNG', { stockType: 'tag' })).toMatchObject({ opPcs: 3, opWt: 27 });
    expect(await cell(Y2, W2, 'GRNG', { tagNo: 'T1' })).toMatchObject({
      opPcs: 1,
      opWt: 12,
      clPcs: 0,
      clWt: 0,
    });
    // Gross Wise: untagged 126 + T1 12.5 + T3 8.4 + T8 7.35
    expect(await cell(Y2, W2, 'GRNG', { weight: 'gross' })).toMatchObject({
      opPcs: 15,
      opWt: 154.25,
    });
    // The carried rows are Data Type A (BtmSchm.cs:2921-3002 sums every type into 'A').
    expect((await summary(Y2, W2, { dataType: 'B' })).rows).toEqual([]);
  });

  it('drills into the Opening cell: the detail total is the cell', async () => {
    const out = await detail(Y2, W2, 'GRNG', 'G', 'opening');
    expect(out.totals).toEqual({ pcs: 15, gwt: 154.25, nwt: 147, fine: expect.any(Number) });
    expect(out.rows.map((r) => [r.tagNo, r.pcs, r.nwt, r.sign, r.vchDate]).sort()).toEqual(
      [
        ['N', 12, 120, '+', '2027-03-31'],
        ['T1', 1, 12, '+', '2027-03-31'],
        ['T3', 1, 8, '+', '2027-03-31'],
        ['T8', 1, 7, '+', '2027-03-31'],
      ].sort(),
    );
    // '+' rows show KR_FINE: the carried item row 120 x 91.6 / 100; a tag's fine is its stock-in row's.
    const item = out.rows.find((r) => r.tagNo === 'N')!;
    expect(item.fine).toBe(109.92);
    expect(out.rows.find((r) => r.tagNo === 'T1')!.fine).toBe(10.992);
    const closing = await detail(Y2, W2, 'GRNG', 'G', 'closing');
    expect(closing.totals).toMatchObject({ pcs: 18, nwt: 170 });
    expect(closing.rows.some((r) => r.tagNo === 'T1' && r.sign === '-')).toBe(true);
  });

  it('puts a carried tag on its own counter and the carried items on counter 001', async () => {
    const out = await stockSummary(runtime, session(Y2), {
      dimension: 'counter',
      itemType: 'G',
      ...W2,
    });
    const op = Object.fromEntries(out.rows.map((r) => [r.code, [r.opPcs, r.opWt]]));
    // 001: carried untagged 12 / 120 + OLDG 3 / 30 + T1 1 / 12 + T8 1 / 7 + the hand-keyed XYZ 5 / 50; 002: T3 1 / 8
    expect(op).toEqual({ '001': [22, 219], '002': [1, 8] });
  });

  it('is repeatable: carrying again replaces the carried rows with the very same rows, and writes nothing else', async () => {
    const before = await snapshotTenant(owner, TENANT);
    await carryItemStock(
      runtime,
      { tenantId: TENANT, coCode: CO, lcCode: LC, coYear: Y1 },
      { toYear: Y2, mainUser: USER },
    );
    const after = await snapshotTenant(owner, TENANT);
    // The carried rows of 2027-2028, column for column (the ids the database hands out are the only difference).
    const carried = (snapshot: Map<string, string[]>) =>
      (snapshot.get('ITM_OPBL') ?? [])
        .map((row) => JSON.parse(row) as Record<string, unknown>)
        .filter((row) => row.CO_YEAR === Y2 && row.CARRIED_FROM === Y1)
        .map(({ row_id: _id, ...rest }) => rest)
        .sort((a, b) => String(a.IT_CODE).localeCompare(String(b.IT_CODE)));
    expect(carried(before).map((row) => row.IT_CODE)).toEqual(['GRNG', 'OLDG', 'SBWL']);
    expect(carried(after)).toEqual(carried(before));
    // The whole database: those three rows deleted and written again, no row of any other table touched.
    const diff = diffTenant(before, after);
    expect(Object.keys(diff.added)).toEqual(['ITM_OPBL']);
    expect(Object.keys(diff.removed)).toEqual(['ITM_OPBL']);
    expect(diff.added.ITM_OPBL).toHaveLength(3);
    expect(diff.removed.ITM_OPBL).toHaveLength(3);
    expect(await cell(Y2, W2, 'GRNG')).toMatchObject({ opPcs: 15, opWt: 147 });
  });

  it('carries a second year on: a year that itself opened with a carry hands its opening to the next one', async () => {
    // 2027-2028 closes with GRNG untagged 12 + 3 = 15 pcs, 126 + 31.5 g gross, 120 + 30 g net: its carried opening
    // (12 / 120, which posts no MAIN_STOCK row) plus its own purchase (3 / 30). OLDG (3 / 30) and SBWL (10 / 95) did not
    // move in 2027-2028, so they reach 2028-2029 only through that carried opening. XYZ is 2027-2028's hand-keyed
    // opening, a MAIN_STOCK row of its own. Fine = net x AVG_TOUCH / 100 (BtmSchm.cs:2960).
    const rows = await withTenant(owner, TENANT, (tx) =>
      tx.$queryRawUnsafe(
        `SELECT "IT_CODE","ITM_PCS"::float p,"ITM_GWT"::float g,"ITM_NWT"::float n,"ITM_FINE"::float f,"CARRIED_FROM"
           FROM "ITM_OPBL" WHERE tenant_id=$1 AND "CO_YEAR"=$2 AND "CARRIED_FROM" IS NOT NULL ORDER BY "IT_CODE"`,
        TENANT,
        Y3,
      ),
    );
    expect(rows).toEqual([
      { IT_CODE: 'GRNG', p: 15, g: 157.5, n: 150, f: 137.4, CARRIED_FROM: Y2 },
      { IT_CODE: 'OLDG', p: 3, g: 31.5, n: 30, f: 27.48, CARRIED_FROM: Y2 },
      { IT_CODE: 'SBWL', p: 10, g: 100, n: 95, f: 76, CARRIED_FROM: Y2 },
      { IT_CODE: 'XYZ', p: 5, g: 52.5, n: 50, f: 45.8, CARRIED_FROM: Y2 },
    ]);
  });

  it('the third year opens with the closing of the second, tags included', async () => {
    // GRNG closes 2027-2028 at 18 pcs / 170 g net: untagged 15 / 150 and the tags T3 8, T8 7 and T7 5 (T1 was sold).
    expect(await cell(Y2, W2, 'GRNG')).toMatchObject({ clPcs: 18, clWt: 170 });
    expect(await cell(Y3, W3, 'GRNG')).toEqual({
      opPcs: 18,
      opWt: 170,
      prPcs: 0,
      prWt: 0,
      slPcs: 0,
      slWt: 0,
      clPcs: 18,
      clWt: 170,
    });
    expect(await cell(Y3, W3, 'GRNG', { stockType: 'tag' })).toMatchObject({ opPcs: 3, opWt: 20 });
    for (const [code, pcs, wt] of [
      ['XYZ', 5, 50],
      ['OLDG', 3, 30],
    ] as const) {
      expect(await cell(Y2, W2, code)).toMatchObject({ clPcs: pcs, clWt: wt });
      expect(await cell(Y3, W3, code)).toMatchObject({ opPcs: pcs, opWt: wt });
    }
    const silver = await stockSummary(runtime, session(Y3), {
      dimension: 'item',
      itemType: 'S',
      ...W3,
    });
    expect(silver.rows).toHaveLength(1);
    expect(silver.rows[0]).toMatchObject({ code: 'SBWL', opPcs: 10, opWt: 95 });
    // The opening cell lists the carried rows: the untagged item row and the three tags open on the day before.
    const out = await detail(Y3, W3, 'GRNG', 'G', 'opening');
    expect(out.rows.map((r) => [r.tagNo, r.pcs, r.nwt, r.vchDate]).sort()).toEqual(
      [
        ['N', 15, 150, '2028-03-31'],
        ['T3', 1, 8, '2028-03-31'],
        ['T7', 1, 5, '2028-03-31'],
        ['T8', 1, 7, '2028-03-31'],
      ].sort(),
    );
  });

  it('keeps another company, location and year out of the figures', async () => {
    // Company 02 holds 900 pcs / 900 g of 2026-2027 stock and a tag; location 02 of company 01 holds an open tag
    // (TZ1, 900 g). None of it reaches the 01 / 01 report of 2027-2028.
    expect((await cell(Y2, W2, 'GRNG'))!.opPcs).toBe(15);
    // The location of the report is the session's: location 02 opens its own year with its own open tag only.
    const other = await stockSummary(
      runtime,
      { ...session(Y2), lcCode: '02' },
      { dimension: 'item', itemType: 'G', ...W2 },
    );
    expect(other.rows).toHaveLength(1);
    expect(other.rows[0]).toMatchObject({ code: 'GRNG', opPcs: 1, opWt: 900, clPcs: 1, clWt: 900 });
  });

  it('adds every company when the companies share their stock (CO_STK_MERGE = Y), each opening by its own years', async () => {
    // Company 02 has the same two years, its own item master, a carried opening of GRNG (7 pcs / 70 g) and, from its
    // 2026-2027 sentinel rows, the open tag TZ2 (900 g). Merged, the 2027-2028 opening of company 01's session adds
    // them: 15 / 147 + 7 / 70 + 1 / 900.
    for (const [year, op, cl] of [
      [Y1, '2026-04-01', '2027-03-31'],
      [Y2, '2027-04-01', '2028-03-31'],
    ])
      await exec(
        `INSERT INTO "YEAR_MAST"(tenant_id,"CO_CODE","CO_YEAR","OP_DATE","CL_DATE") VALUES ($1,'02',$2,$3,$4::timestamp)`,
        TENANT,
        year,
        op,
        cl,
      );
    await exec(
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE","ITEM_RATE","AVG_TOUCH")
       VALUES ($1,'02','GRNG','GOLD RING','G','GA',0,91.6)`,
      TENANT,
    );
    await exec(
      `INSERT INTO "ITM_OPBL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","IT_CODE","VCH_NO","SR_NO","ITM_PCS","ITM_GWT",
          "ITM_NWT","ITM_FINE","DATA_TYPE","CARRIED_FROM")
       VALUES ($1,'02',$2,$3,'000','GRNG','G',1,7,70,70,64.12,'A',$4)`,
      TENANT,
      LC,
      Y2,
      Y1,
    );
    try {
      expect(await cell(Y2, W2, 'GRNG')).toMatchObject({ opPcs: 15, opWt: 147 });
      await exec(
        `UPDATE "CO_SET" SET "CO_STK_MERGE"='Y' WHERE tenant_id=$1 AND "CO_CODE"=$2`,
        TENANT,
        CO,
      );
      expect(await cell(Y2, W2, 'GRNG')).toMatchObject({ opPcs: 23, opWt: 1117 });
      expect(await cell(Y2, W2, 'GRNG', { stockType: 'tag' })).toMatchObject({
        opPcs: 4,
        opWt: 927,
      });
    } finally {
      await exec(
        `UPDATE "CO_SET" SET "CO_STK_MERGE"=NULL WHERE tenant_id=$1 AND "CO_CODE"=$2`,
        TENANT,
        CO,
      );
    }
  });
});
