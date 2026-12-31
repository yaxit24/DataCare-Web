/**
 * Balance TrFr through the web's real readers (WP-23 review findings 1-3; the opening model decided 2026-11-22 by the
 * architect, owner may override): every reader shows each money, fine and stock balance exactly once, in both years,
 * whatever order Year-End Close, Balance TrFr and Item Opening Save run in, and on every re-run.
 *
 * Seed (Cr-positive): party P1 Cr 5000.00 (2025-06-01) and Dr 1500.75 (2026-03-31), closing 3499.25 Cr; X5 (main
 * group '5', a trading account) the other side (Dr 5000.00, Cr 1500.75), closing 3499.25 Dr; in the next year P1
 * Dr 1000.00 / X5 Cr 1000.00 on 2026-05-01. X5 is not carried (Balance TrFr's main group < '3'; Year-End Close the
 * same since G345): it starts the next year at zero. Item I1 untagged: IN 10 pcs 100.500 / 98.250, OUT 4 pcs 40.200 / 39.300, closing 6 / 60.300 / 58.950.
 */
import { PrismaClient } from '@datacare/db';
import { withTenant } from '@datacare/db';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { carryAcBalance, carryItemStock } from '../src/modules/ops/balanceTransfer.js';
import { yearEndClose } from '../src/modules/ops/yearEnd.js';
import { accountLedgerReport } from '../src/modules/reports/accountLedgerReport.js';
import { stockSummary } from '../src/modules/reports/stockReport/index.js';
import { purchaseReturnItemStock } from '../src/modules/purchase/purchaseReturnHelps.js';
import { purchaseItemInfo } from '../src/modules/purchase/purchaseItemInfo.js';
import { saleItemStock } from '../src/modules/sales/saleHelps.js';
import { trialBalanceFull } from '../src/modules/reports/reports8.js';
import {
  deletePartyOpening,
  getPartyOpening,
  savePartyOpening,
} from '../src/modules/finance/partyOpening.js';
import { bankReconList } from '../src/modules/finance/bankRecon.js';
import { partyBalance } from '../src/modules/finance/partyBalance.js';
import { onHandNet } from '../src/modules/stock/stock.js';
import {
  deleteItemOpening,
  getItemOpening,
  saveItemOpening,
} from '../src/modules/stock/itemOpening.js';
import { readFileSync } from 'node:fs';
import { carryForwardOpenings } from '../src/modules/masters/year.js';
import { groupSummary } from '../src/modules/reports/reports3.js';
import { voucherRegister } from '../src/modules/reports/voucherRegister.js';
import { dataRefresh } from '../src/modules/utilities/dataRefresh.js';
import { getRepair } from '../src/modules/utilities/dataRepair.js';
import '../src/modules/utilities/dataRepairOps.js';
import { deleteParty } from '../src/modules/masters/partyMaster.js';
import { deleteAddress } from '../src/modules/masters/addressMaster.js';
import { snapshotTenant } from './support/tenantSnapshot.js';

const RUN = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const databaseDescribe = RUN ? describe : describe.skip;
const TENANT = 'wp23-balance-trfr-read';
const CO = '01';
const LC = '01';
const FROM = '2025-2026';
const TO = '2026-2027';
const USER = 'TESTER';
const owner = new PrismaClient({
  datasources: { db: { url: process.env.MIGRATE_DATABASE_URL ?? process.env.DATABASE_URL ?? '' } },
});
const runtime = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL ?? '' } } });
const scopeN = { tenantId: TENANT, coCode: CO, lcCode: LC, coYear: FROM };
const scopeN1 = { ...scopeN, coYear: TO };
const exec = (sql: string, ...p: unknown[]) =>
  withTenant(owner, TENANT, (tx) => tx.$executeRawUnsafe(sql, ...p));

async function wipe() {
  const rows = (await owner.$queryRawUnsafe(
    `SELECT table_name FROM information_schema.columns WHERE column_name='tenant_id' AND table_schema='public'`,
  )) as { table_name: string }[];
  for (const r of rows)
    await owner.$executeRawUnsafe(`DELETE FROM "${r.table_name}" WHERE tenant_id=$1`, TENANT);
}

let n = 0;
async function leg(ac: string, cr: number, dr: number, date: string, year = FROM) {
  n += 1;
  await exec(
    `INSERT INTO "AC_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","AC_CODE","CR_AMT","DR_AMT","IT_TYPE","DATA_TYPE","VCH_TYPE","LEDR_KEY")
     VALUES ($1,$2,$3,$4,'JV',$5,$6::date,$7,$8,$9,'A','A','JV',$10)`,
    TENANT,
    CO,
    LC,
    year,
    String(n).padStart(5, '0'),
    date,
    ac,
    cr,
    dr,
    `WP23R-${n}`,
  );
}
async function stock(sign: '+' | '-', pcs: number, gross: number, net: number, date: string) {
  n += 1;
  await exec(
    `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","IT_CODE","TAG_NO","ITM_SIGN","ITM_PCS","ITM_GWT","ITM_NWT")
     VALUES ($1,$2,$3,$4,'PUR',$5,$6::date,'I1','N',$7,$8,$9,$10)`,
    TENANT,
    CO,
    LC,
    FROM,
    String(n).padStart(5, '0'),
    date,
    sign,
    pcs,
    gross,
    net,
  );
}

/** The Account Ledger of P1 for a date range: opening and closing (Cr-positive), the cross-year reader. */
const ledger = async (fromDate: string, toDate: string, coYear?: string, acCode = 'P1') => {
  const r: any = await accountLedgerReport(
    runtime,
    { tenantId: TENANT, coCode: CO, lcCode: LC, ...(coYear ? { coYear } : {}) },
    { view: 'detail', acCode, fromDate, toDate },
  );
  return { opening: r.opening.amount, closing: r.closing.amount };
};
/** Trial balance (Dr − Cr per account) for one year, or across years when `year` is undefined. */
const trial = async (year?: string) => {
  const r = await trialBalanceFull(runtime, { tenantId: TENANT, coCode: CO, coYear: year } as any);
  return Object.fromEntries(r.rows.map((x: any) => [x.acCode, x.balance]));
};
/** The opening rows of the next year, for order and re-run comparisons (no row ids, users or keys). */
const openings = async () => {
  const snap = await snapshotTenant(owner, TENANT, ['OP_DATA', 'AC_DATA']);
  const keep = (table: string, cols: string[]) =>
    (snap.get(table) ?? [])
      .map((r) => JSON.parse(r) as Record<string, unknown>)
      .filter((r) => r.CO_YEAR === TO && r.CO_BOOK === '000')
      .map((r) => JSON.stringify(cols.map((c) => r[c])))
      .sort();
  return {
    op: keep('OP_DATA', ['AC_CODE', 'DATA_TYPE', 'OP_AMT', 'OP_SIGN', 'FINE_BAL', 'SL_FINE_BAL']),
    legs: keep('AC_DATA', [
      'AC_CODE',
      'CR_AMT',
      'DR_AMT',
      'IT_TYPE',
      'FINE_WT',
      'BOOK_NAME',
      'LC_CODE',
    ]),
  };
};
const THIRD = '2027-2028';
const thirdYear = () =>
  exec(
    `INSERT INTO "YEAR_MAST"(tenant_id,"CO_CODE","CO_YEAR","OP_DATE","CL_DATE") VALUES ($1,$2,$3,'2027-04-01','2028-03-31'::timestamp)`,
    TENANT,
    CO,
    THIRD,
  );
const yearEnd = () => yearEndClose(runtime, { scope: scopeN as any, fromYear: FROM, toYear: TO });
const balanceTrfr = () => carryAcBalance(runtime, scopeN, { toYear: TO, mainUser: USER });

databaseDescribe('Balance TrFr through the real readers', () => {
  afterAll(async () => {
    await wipe();
    await owner.$disconnect();
    await runtime.$disconnect();
  });
  beforeEach(async () => {
    await wipe();
    await exec(`INSERT INTO "CO_SET"(tenant_id,"CO_CODE") VALUES ($1,$2)`, TENANT, CO);
    for (const [year, op, cl] of [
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
    for (const [code, gr] of [
      ['P1', '1'],
      ['X5', '5'],
    ] as const)
      await exec(
        `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_MAIN_GR") VALUES ($1,$2,$3,$4,$5,$6)`,
        TENANT,
        CO,
        LC,
        code,
        `ACCOUNT ${code}`,
        gr,
      );
    await exec(
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE","ITEM_RATE","AVG_TOUCH")
       VALUES ($1,$2,'I1','ITEM I1','G','GR1',50,91.6)`,
      TENANT,
      CO,
    );
    await leg('P1', 5000, 0, '2025-06-01');
    await leg('X5', 0, 5000, '2025-06-01');
    await leg('P1', 0, 1500.75, '2026-03-31');
    await leg('X5', 1500.75, 0, '2026-03-31');
    await leg('P1', 0, 1000, '2026-05-01', TO);
    await leg('X5', 1000, 0, '2026-05-01', TO);
    await stock('+', 10, 100.5, 98.25, '2025-10-01');
    await stock('-', 4, 40.2, 39.3, '2026-03-31');
  });

  /** What every reader must show, carried or not, after any order of the writers. */
  async function expectEachBalanceOnce() {
    // Account Ledger (cross-year): year N closes at 3499.25 Cr, year N+1 opens at 3499.25 Cr and closes at 2499.25 Cr.
    expect(await ledger('2025-04-01', '2026-03-31')).toEqual({ opening: 0, closing: 3499.25 });
    expect(await ledger('2026-04-01', '2027-03-31')).toEqual({
      opening: 3499.25,
      closing: 2499.25,
    });
    // Trial balance, year N: the year's own vouchers only.
    expect(await trial(FROM)).toMatchObject({ P1: -3499.25, X5: 3499.25 });
    // Trial balance, year N+1 (year-scoped): the carried opening plus the year's vouchers; X5 has no opening (G345).
    expect(await trial(TO)).toMatchObject({ P1: -2499.25, X5: -1000 });
    // Trial balance across years: history only, nothing carried counted again.
    expect(await trial()).toMatchObject({ P1: -2499.25, X5: 2499.25 });
    // Party Opening of N+1, and the balance bar of each year (WP-FX15: the open year only, as MsAcBal).
    expect(await getPartyOpening(runtime, scopeN1, 'P1')).toMatchObject({
      amount: 3499.25,
      sign: 'C',
    });
    expect(await partyBalance(runtime, scopeN, 'P1')).toMatchObject({
      amount: 3499.25,
      sign: 'Cr',
    });
    expect(await partyBalance(runtime, scopeN1, 'P1')).toMatchObject({
      amount: 2499.25,
      sign: 'Cr',
    });
  }

  it('finding 1: after Balance TrFr every reader shows the party balance once, in both years', async () => {
    await balanceTrfr();
    await yearEnd(); // carries what Balance TrFr carried, and no opening for X5 (G345)
    await expectEachBalanceOnce();
  });

  it('finding 3: Year-End Close then Balance TrFr equals Balance TrFr then Year-End Close; re-runs change nothing', async () => {
    await yearEnd();
    await balanceTrfr();
    const yeFirst = await openings();
    // Start the next year again and run the two menus the other way round.
    await exec(`DELETE FROM "OP_DATA" WHERE tenant_id=$1 AND "CO_YEAR"=$2`, TENANT, TO);
    await exec(
      `DELETE FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_YEAR"=$2 AND "CO_BOOK"='000'`,
      TENANT,
      TO,
    );
    await balanceTrfr();
    await yearEnd();
    expect(await openings()).toEqual(yeFirst);
    await balanceTrfr();
    await yearEnd();
    await balanceTrfr();
    expect(await openings()).toEqual(yeFirst);
    // One party row and one party leg; none for the trading account X5 (G345).
    expect(yeFirst.op).toHaveLength(1);
    expect(yeFirst.legs).toHaveLength(1);
    await expectEachBalanceOnce();
  });

  /** Every reader of P1 when year N+1 opens at `op` (Cr positive) and the closed year stays as it was. */
  async function expectEditedOpening(op: number) {
    const side = (v: number) => ({ amount: Math.abs(v), sign: v < 0 ? 'Dr' : 'Cr' });
    // The closed year: its ledger, trial balance and balance bar are the old figures.
    expect(await ledger('2025-04-01', '2026-03-31', FROM)).toEqual({
      opening: 0,
      closing: 3499.25,
    });
    expect(await trial(FROM)).toMatchObject({ P1: -3499.25 });
    expect(await partyBalance(runtime, scopeN, 'P1')).toMatchObject(side(3499.25));
    // The new year, year-scoped and across the years: the new opening, less the year's Dr 1000.00.
    expect(await ledger('2026-04-01', '2027-03-31', TO)).toEqual({
      opening: op,
      closing: Math.round((op - 1000) * 100) / 100,
    });
    expect((await trial(TO)).P1).toBeCloseTo(1000 - op, 2);
    expect((await trial()).P1).toBeCloseTo(1000 - op, 2);
    expect(await partyBalance(runtime, scopeN1, 'P1')).toMatchObject(side(op - 1000));
    expect(await partyBalance(runtime, { tenantId: TENANT, coCode: CO }, 'P1')).toMatchObject(
      side(op - 1000),
    );
    // Bank Reco has no year: to the closed year's last day it shows that year's balance, a day later the new one.
    const book = async (to: string) =>
      (await bankReconList(runtime, { tenantId: TENANT, coCode: CO }, 'P1', { to })).book;
    expect(await book('2026-03-31')).toBeCloseTo(-3499.25, 2);
    expect(await book('2026-04-01')).toBeCloseTo(-op, 2);
  }

  it('POP-043: a carried opening is changed, changed again and deleted; every reader shows the new figure and the closed year stays (TR_AC_OPBL.cs:2625-2840)', async () => {
    await balanceTrfr();
    await yearEnd();
    const carried = await openings();
    const save = (amount: number, sign: string) =>
      savePartyOpening(runtime, { scope: scopeN1, acCode: 'P1', amount, sign, mainUser: USER });
    const p1 = async () => (await openings()).legs.filter((l) => l.startsWith('["P1"'));

    await save(3000.1, 'C');
    expect(await getPartyOpening(runtime, scopeN1, 'P1')).toMatchObject({
      exists: true,
      amount: 3000.1,
      sign: 'C',
    });
    expect(await p1()).toHaveLength(2); // the carried leg and the correction
    await expectEditedOpening(3000.1);
    // The next year's carry starts from it: 3000.10 Cr less the 1000.00 Dr of the year.
    await thirdYear();
    await carryAcBalance(runtime, scopeN1, { toYear: THIRD, mainUser: USER });
    expect(await getPartyOpening(runtime, { ...scopeN1, coYear: THIRD }, 'P1')).toMatchObject({
      amount: 2000.1,
      sign: 'C',
    });
    // The other side, and more than was carried: the correction is replaced, not added to.
    await save(250, 'D');
    expect(await p1()).toHaveLength(2);
    await expectEditedOpening(-250);
    // Back to the carried figure: no correction is left.
    await save(3499.25, 'C');
    expect(await p1()).toHaveLength(1);
    await expectEachBalanceOnce();
    // Delete: down to zero, and a new opening can be typed.
    expect(await deletePartyOpening(runtime, scopeN1, 'P1', USER)).toEqual({ deleted: true });
    expect(await getPartyOpening(runtime, scopeN1, 'P1')).toMatchObject({ exists: false });
    await expectEditedOpening(0);
    await save(12.5, 'C');
    await expectEditedOpening(12.5);
    // Balance TrFr again takes the correction away with the carried rows.
    await balanceTrfr();
    await yearEnd();
    expect(await openings()).toEqual(carried);
    await expectEachBalanceOnce();
  });

  it('POP-043: the fine of a carried opening is corrected per metal, and a hand-keyed opening of an account the carry leaves out stays (G345)', async () => {
    await balanceTrfr();
    await yearEnd();
    await savePartyOpening(runtime, {
      scope: scopeN1,
      acCode: 'P1',
      amount: 3499.25,
      sign: 'C',
      gold: 1.234,
      goldSign: 'C',
      silver: 55.5,
      silverSign: 'D',
      mainUser: USER,
    });
    expect(await partyBalance(runtime, scopeN1, 'P1')).toMatchObject({
      gold: 1.234,
      silver: -55.5,
    });
    expect(await partyBalance(runtime, scopeN, 'P1')).toMatchObject({ gold: 0, silver: 0 });
    // X5 (main group '5') has no carried opening since G345: an opening typed for it is hand-keyed, real history.
    await savePartyOpening(runtime, {
      scope: scopeN1,
      acCode: 'X5',
      amount: 3500,
      sign: 'D',
      mainUser: USER,
    });
    expect((await trial(FROM)).X5).toBeCloseTo(3499.25, 2);
    expect((await trial(TO)).X5).toBeCloseTo(2500, 2);
    expect((await trial()).X5).toBeCloseTo(5999.25, 2);
    // Year-End Close takes away only the openings an older run of it wrote for such an account; this one stays.
    await yearEnd();
    expect((await trial(TO)).X5).toBeCloseTo(2500, 2);
    expect((await trial()).X5).toBeCloseTo(5999.25, 2);
  });

  it('decision 1: Year Create Carry Forward is the same single writer, in any order with the other two menus', async () => {
    await carryForwardOpenings(runtime, scopeN, FROM, TO, USER);
    const viaYearCreate = await openings();
    await expectEachBalanceOnce();
    await balanceTrfr();
    await yearEnd();
    await carryForwardOpenings(runtime, scopeN, FROM, TO, USER);
    expect(await openings()).toEqual(viaYearCreate);
    await expectEachBalanceOnce();
  });

  it('finding 4 (decision 4): group summary, voucher register and Data Refresh totals across years ignore carried openings', async () => {
    await balanceTrfr();
    await yearEnd();
    // History: Dr 5000.00 + 1500.75 + 1000.00 = 7500.75, Cr the same.
    const groups = await groupSummary(runtime, { tenantId: TENANT, coCode: CO } as any);
    expect(Math.round(groups.rows.reduce((t: number, r: any) => t + Number(r.dr), 0) * 100)).toBe(
      750075,
    );
    const register = await voucherRegister(runtime, { tenantId: TENANT, coCode: CO } as any);
    expect(register.rows.filter((r: any) => r.book === '000')).toEqual([]);
    const refresh = await dataRefresh(runtime, { tenantId: TENANT, coCode: CO });
    expect(refresh.ledger).toMatchObject({ dr: 7500.75, cr: 7500.75, diff: 0 });
  });

  it('decision 2: the migration needs a bypass role, relabels a legacy leg with a carried OP_DATA row only', async () => {
    const sql = readFileSync(
      new URL(
        '../../../packages/db/prisma/migrations/20261122100000_legacy_year_end_openings_carried/migration.sql',
        import.meta.url,
      ),
      'utf8',
    );
    const statements: string[] = [];
    let current: string[] = [];
    let quoted = false;
    for (const line of sql.split('\n')) {
      if (/^\s*--/.test(line)) continue;
      current.push(line);
      if ((line.match(/\$preflight\$/g) ?? []).length % 2 === 1) quoted = !quoted;
      if (!quoted && /;\s*$/.test(line)) {
        statements.push(current.join('\n').trim().replace(/;\s*$/, ''));
        current = [];
      }
    }
    expect(statements[0]).toBe('BEGIN');
    expect(statements.at(-1)).toBe('COMMIT');
    expect(statements).toContain('SET LOCAL row_security=off');
    const preflight = statements.find((st) => st.startsWith('DO $preflight$'))!;
    const update = statements.find((st) => st.startsWith('UPDATE'))!;
    // Without complete tenant visibility it refuses instead of silently updating nothing.
    await expect(runtime.$executeRawUnsafe(preflight)).rejects.toThrow(
      'legacy year-end opening relabel requires a migration role with complete tenant visibility',
    );
    await expect(owner.$executeRawUnsafe(preflight)).resolves.toBeDefined();

    // P1: a legacy Year-End Close leg with its carried OP_DATA row. X5: the same leg identity with no carried
    // OP_DATA row (for example an imported Account Opening), which must stay visible.
    for (const [ac, cr, dr] of [
      ['P1', 3499.25, 0],
      ['X5', 0, 3499.25],
    ] as const)
      await exec(
        `INSERT INTO "AC_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_TYPE","BOOK_NAME","AC_CODE","CR_AMT","DR_AMT","IT_TYPE","LEDR_KEY")
         VALUES ($1,$2,$3,$4,'000','1','ACOP','OPENING',$5,$6,$7,'A',$8)`,
        TENANT,
        CO,
        LC,
        TO,
        ac,
        cr,
        dr,
        `LEGACY-${ac}`,
      );
    await exec(
      `INSERT INTO "OP_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","AC_CODE","OP_AMT","OP_SIGN","DATA_TYPE","DATA_TRFR")
       VALUES ($1,$2,$3,$4,'000','00000','P1',3499.25,'C','A','Y')`,
      TENANT,
      CO,
      LC,
      TO,
    );
    await owner.$executeRawUnsafe(update);
    await owner.$executeRawUnsafe(update); // idempotent
    const names = await withTenant(owner, TENANT, (tx) =>
      tx.$queryRawUnsafe(
        `SELECT "AC_CODE" ac, "BOOK_NAME" bn FROM "AC_DATA" WHERE tenant_id=$1 AND "VCH_NO"='1' ORDER BY 1`,
        TENANT,
      ),
    );
    expect(names).toEqual([
      { ac: 'P1', bn: 'BAL TRFR' },
      { ac: 'X5', bn: 'OPENING' },
    ]);
    // The relabelled leg is now excluded by the cross-year ledger: P1 opens once.
    expect(await ledger('2026-04-01', '2027-03-31')).toEqual({
      opening: 3499.25,
      closing: 2499.25,
    });
    await balanceTrfr();
    await yearEnd();
    await expectEachBalanceOnce();
  });

  it('review item 3: the opening-balance repair is year-scoped and leaves carried openings alone', async () => {
    await balanceTrfr();
    await yearEnd();
    await exec(
      `INSERT INTO "OP_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","AC_CODE","OP_AMT","OP_SIGN","DATA_TYPE","DATA_TRFR")
       VALUES ($1,$2,$3,$4,'000','00000','P1',111,'D','A','Y')`,
      TENANT,
      CO,
      LC,
      FROM,
    );
    // X5 (main group '5') has no carried opening (G345), so the repair, which like MS_UPDATE.cs:32669-32680 has no
    // main-group test, rebuilds an OP_DATA row for it from the history; only the carried and the other rows matter here.
    const opRows = async () =>
      (await snapshotTenant(owner, TENANT, ['OP_DATA']))
        .get('OP_DATA')!
        .filter((r) => (JSON.parse(r) as Record<string, unknown>).AC_CODE !== 'X5');
    const before = await opRows();
    await withTenant(runtime, TENANT, (tx: any) =>
      getRepair('opening-balance').apply(tx, {
        tenantId: TENANT,
        coCode: CO,
        lcCode: LC,
        coYear: TO,
      }),
    );
    expect(await opRows()).toEqual(before);
  });

  it('review item 3: a party or address with a carried opening cannot be deleted', async () => {
    await exec(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_MAIN_GR") VALUES ($1,$2,$3,'P3','ACCOUNT P3','1')`,
      TENANT,
      CO,
      LC,
    );
    // P3's only history is a hand-keyed opening of year N (voucher 00000), which the usage check does not count.
    await savePartyOpening(runtime, {
      scope: scopeN,
      acCode: 'P3',
      amount: 40,
      sign: 'C',
      mainUser: USER,
    });
    await balanceTrfr();
    const message = `This opening was carried from ${FROM}; correct the closing year and run Balance TrFr again`;
    const partyScope = { tenantId: TENANT, coCode: CO, lcCode: LC, coYear: TO };
    await expect(deleteParty(runtime, partyScope, 'P3')).rejects.toThrow(message);
    await expect(deleteAddress(runtime, partyScope, 'P3')).rejects.toThrow(message);
    expect(await getPartyOpening(runtime, scopeN1, 'P3')).toMatchObject({ amount: 40, sign: 'C' });
  });

  it('finding 2: Item Stock carry, then Item Opening Save in N+1, change no stock balance; re-runs too', async () => {
    const stockScope = { CO_CODE: CO, LC_CODE: LC };
    const before = await onHandNet(runtime, TENANT, stockScope);
    expect(before).toMatchObject({ pcs: 6, gwt: 60.3, nwt: 58.95 });
    await carryItemStock(runtime, scopeN, { toYear: TO, mainUser: USER });
    const grid = await getItemOpening(runtime, scopeN1, 'G');
    expect(grid.rows.find((r) => r.itCode === 'I1')).toMatchObject({ pcs: 6, netWt: 58.95 });
    await saveItemOpening(runtime, {
      scope: scopeN1,
      type: 'G',
      rows: grid.rows,
      expectedVersion: grid.version,
      mainUser: USER,
    });
    expect(await onHandNet(runtime, TENANT, stockScope)).toEqual(before);
    // The carried row keeps its marker through the save, so the next carry and save stay exact.
    await carryItemStock(runtime, scopeN, { toYear: TO, mainUser: USER });
    const again = await getItemOpening(runtime, scopeN1, 'G');
    await saveItemOpening(runtime, {
      scope: scopeN1,
      type: 'G',
      rows: again.rows,
      expectedVersion: again.version,
      mainUser: USER,
    });
    expect(await onHandNet(runtime, TENANT, stockScope)).toEqual(before);
  });

  it('IOP-032: a carried item opening is changed, emptied and deleted; every reader shows the new figures and the closed year stays (TR_ITM_OPBL.cs:1414-1517)', async () => {
    const report = async (coYear: string, fromDate: string, toDate: string) => {
      const closing = async (weight: string) => {
        const r = await stockSummary(
          runtime,
          { tenantId: TENANT, coCode: CO, lcCode: LC, coYear, dataType: 'C' } as any,
          { dimension: 'item', itemType: 'G', fromDate, toDate, weight },
        );
        const row = r.rows.find((x) => x.code === 'I1');
        return [row?.clPcs ?? 0, row?.clWt ?? 0];
      };
      const [pcs, gross] = await closing('gross');
      return [pcs, gross, (await closing('net'))[1]];
    };
    const corrections = () =>
      withTenant(owner, TENANT, (tx) =>
        tx.$queryRawUnsafe(
          `SELECT "ITM_SIGN" s,"ITM_PCS"::float pcs,"ITM_GWT"::float gwt,"ITM_NWT"::float nwt FROM "MAIN_STOCK"
            WHERE tenant_id=$1 AND "BOOK_NAME"='ITM CORR' ORDER BY "ITM_SIGN"`,
          TENANT,
        ),
      );
    const save = async (figures: Record<string, number>) => {
      const grid = await getItemOpening(runtime, scopeN1, 'G');
      await saveItemOpening(runtime, {
        scope: scopeN1,
        type: 'G',
        rows: grid.rows.map((r) => (r.itCode === 'I1' ? { ...r, ...figures } : r)),
        expectedVersion: grid.version,
        mainUser: USER,
      });
    };
    /** The figures of I1 in each reader once the new year opens with these. */
    const expectStock = async (pcs: number, gwt: number, nwt: number) => {
      // Across the years (every voucher's stock check): history + correction.
      expect(await onHandNet(runtime, TENANT, { CO_CODE: CO, LC_CODE: LC })).toMatchObject({
        pcs,
        gwt,
        nwt,
      });
      // The new year alone: the Stock Report, and the loose stock shown and checked on Purchase Rtn and Sales.
      expect(await report(TO, '2026-04-01', '2027-03-31')).toEqual([pcs, gwt, nwt]);
      const help = await purchaseReturnItemStock(
        runtime,
        scopeN1 as any,
        {
          itCode: 'I1',
          date: '2026-06-01',
          tagged: 'N',
        } as any,
      );
      expect(help.stock).toEqual({ pcs, grossWt: gwt, netWt: nwt });
      // B320: the item's stock on Purchase and on Sales, of the year as well (TR_SALE.cs:13043).
      const bought = await purchaseItemInfo(runtime, scopeN1 as any, {
        itCode: 'I1',
        date: '2026-06-01',
      });
      expect(bought.item).toMatchObject({ stockGrossWt: gwt, stockNetWt: nwt });
      const sold = await saleItemStock(runtime, scopeN1 as any, {
        itCode: 'I1',
        vchDate: '2026-06-01',
        tagged: false,
      });
      expect(sold.stock).toMatchObject({
        pcs,
        grossWt: gwt.toFixed(2),
        netWt: nwt.toFixed(2),
      });
      // The closed year stays: 6 / 60.300 / 58.950.
      expect(await report(FROM, '2025-04-01', '2026-03-31')).toEqual([6, 60.3, 58.95]);
      const grid = await getItemOpening(runtime, scopeN1, 'G');
      expect(grid.rows.find((r) => r.itCode === 'I1')).toMatchObject({
        saved: pcs + gwt + nwt !== 0,
        pcs,
        grossWt: gwt,
        netWt: nwt,
      });
    };
    await carryItemStock(runtime, scopeN, { toYear: TO, mainUser: USER });
    await expectStock(6, 60.3, 58.95);
    // Pieces up, weight down: one '+' and one '-' row.
    await save({ pcs: 8, grossWt: 50.3, netWt: 48.95 });
    expect(await corrections()).toEqual([
      { s: '+', pcs: 2, gwt: 0, nwt: 0 },
      { s: '-', pcs: 0, gwt: 10, nwt: 10 },
    ]);
    await expectStock(8, 50.3, 48.95);
    // An unchanged save moves nothing; a further change replaces the correction.
    await save({});
    await expectStock(8, 50.3, 48.95);
    await save({ pcs: 7, grossWt: 70, netWt: 69 });
    expect(await corrections()).toEqual([{ s: '+', pcs: 1, gwt: 9.7, nwt: 10.05 }]);
    await expectStock(7, 70, 69);
    // Back to the carried figures.
    await save({ pcs: 6, grossWt: 60.3, netWt: 58.95 });
    expect(await corrections()).toEqual([]);
    // The next year's carry takes the edited opening.
    await save({ pcs: 7, grossWt: 70, netWt: 69 });
    await thirdYear();
    await carryItemStock(runtime, scopeN1, { toYear: THIRD, mainUser: USER });
    expect(await report(THIRD, '2027-04-01', '2028-03-31')).toEqual([7, 70, 69]);
    await expectStock(7, 70, 69);
    // Emptied, typed again, and the whole type deleted.
    await save({ pcs: 0, grossWt: 0, netWt: 0 });
    await expectStock(0, 0, 0);
    await save({ pcs: 1, grossWt: 5, netWt: 4.5 });
    await expectStock(1, 5, 4.5);
    const latest = await getItemOpening(runtime, scopeN1, 'G');
    await deleteItemOpening(runtime, scopeN1, 'G', latest.version, USER);
    await expectStock(0, 0, 0);
    // Balance TrFr again takes the correction away with the carried rows.
    await carryItemStock(runtime, scopeN, { toYear: TO, mainUser: USER });
    expect(await corrections()).toEqual([]);
    await expectStock(6, 60.3, 58.95);
  });

  it('decision 5: a hand-keyed N+1 Item Opening of an item with no closing-year stock stays through the carry', async () => {
    await exec(
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE","ITEM_RATE") VALUES ($1,$2,'I9','ITEM I9','G','GR1',0)`,
      TENANT,
      CO,
    );
    const stockScope = { CO_CODE: CO, LC_CODE: LC };
    const grid = await getItemOpening(runtime, scopeN1, 'G');
    await saveItemOpening(runtime, {
      scope: scopeN1,
      type: 'G',
      rows: grid.rows.map((r) => (r.itCode === 'I9' ? { ...r, pcs: 2, grossWt: 8, netWt: 8 } : r)),
      expectedVersion: grid.version,
      mainUser: USER,
    });
    const withHandKeyed = await onHandNet(runtime, TENANT, stockScope);
    await carryItemStock(runtime, scopeN, { toYear: TO, mainUser: USER });
    await carryItemStock(runtime, scopeN, { toYear: TO, mainUser: USER });
    expect(await onHandNet(runtime, TENANT, stockScope)).toEqual(withHandKeyed);
    const after = await getItemOpening(runtime, scopeN1, 'G');
    expect(after.rows.filter((r) => r.saved).map((r) => [r.itCode, r.pcs])).toEqual([
      ['I1', 6],
      ['I9', 2],
    ]);
  });

  it('finding 2: a hand-keyed N+1 Item Opening is replaced by the carry with its stock legs (none left behind)', async () => {
    const stockScope = { CO_CODE: CO, LC_CODE: LC };
    const before = await onHandNet(runtime, TENANT, stockScope);
    const grid = await getItemOpening(runtime, scopeN1, 'G');
    await saveItemOpening(runtime, {
      scope: scopeN1,
      type: 'G',
      rows: grid.rows.map((r) =>
        r.itCode === 'I1' ? { ...r, pcs: 3, grossWt: 30, netWt: 29 } : r,
      ),
      expectedVersion: grid.version,
      mainUser: USER,
    });
    // A hand-keyed opening of a later year posts stock, as the Item Opening screen does today.
    expect((await onHandNet(runtime, TENANT, stockScope)).pcs).toBe(before.pcs + 3);
    await carryItemStock(runtime, scopeN, { toYear: TO, mainUser: USER });
    expect(await onHandNet(runtime, TENANT, stockScope)).toEqual(before);
  });
});
