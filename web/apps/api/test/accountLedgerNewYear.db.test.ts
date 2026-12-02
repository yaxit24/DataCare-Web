/**
 * B126 (WP-C1F): the Account Ledger of a new year. The desktop starts a new year from the party openings only:
 * Balance TrFr carries the accounts with AC_MAIN_GR < '3' (BtmSchm.cs:2768-2786, the main group read from the account's
 * AC_GROUP row when it has one, :2733) and the new year's database holds that year's AC_DATA alone (MS_YEAR.cs:1403-1406),
 * so an income or expense account (AC_MAIN_GR >= '3') starts at zero. The web ledger is a cross-year reader that
 * excludes the carried opening legs (they would repeat the history it already sums), so of an account that is not
 * carried it must count the session year only; a carried account keeps its history.
 *
 * Expected values are worked out from those rules, never from the web output:
 *   year 1: sale PARTYP Dr 1,000 / SALESA Cr 1,000; receipt PARTYP Cr 400 / CASHAC Dr 400; purchase PURCHA Dr 250 /
 *   PARTYQ Cr 250; JV GRPPAR Dr 75 / GRPEXP Cr 75 (the groups override the masters' main group).
 *   Carried (party) closing: CASHAC 400 Dr, GRPPAR 75 Dr, PARTYP 600 Dr, PARTYQ 250 Cr. Not carried: SALESA, PURCHA, GRPEXP.
 */
import { PrismaClient, withTenant } from '@datacare/db';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { carryAcBalance } from '../src/modules/ops/balanceTransfer.js';
import { isPartySql, partyAccountCodesSql } from '../src/modules/shared/partyAccounts.js';
import { accountLedgerReport } from '../src/modules/reports/accountLedgerReport.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

const RUN = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const databaseDescribe = RUN ? describe : describe.skip;
const TENANT = 'wpc1f-b126-ledger';
const CO = '01';
const OTHER_CO = '02';
const LC = '01';
const Y1 = '2026-2027';
const Y2 = '2027-2028';
const Y3 = '2028-2029';
const YEAR_DATES: Array<[string, string, string]> = [
  [Y1, '2026-04-01', '2027-03-31'],
  [Y2, '2027-04-01', '2028-03-31'],
  [Y3, '2028-04-01', '2029-03-31'],
];

const owner = new PrismaClient({
  datasources: { db: { url: process.env.MIGRATE_DATABASE_URL ?? process.env.DATABASE_URL ?? '' } },
});
const runtime = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL ?? '' } } });
const exec = (sql: string, ...p: unknown[]) =>
  withTenant(owner, TENANT, (tx) => tx.$executeRawUnsafe(sql, ...p));
const query = (sql: string, ...p: unknown[]): Promise<any[]> =>
  withTenant(owner, TENANT, (tx) => tx.$queryRawUnsafe(sql, ...p)) as Promise<any[]>;

async function wipe() {
  const t = (await owner.$queryRawUnsafe(
    `SELECT table_name FROM information_schema.columns WHERE column_name='tenant_id' AND table_schema='public'`,
  )) as { table_name: string }[];
  for (const r of t)
    await owner.$executeRawUnsafe(`DELETE FROM "${r.table_name}" WHERE tenant_id=$1`, TENANT);
}

let n = 0;
/** One AC_DATA leg (Cr-positive): `year` null or '' is a row of no year. */
function leg(ac: string, cr: number, dr: number, date: string, year: string | null = Y1, co = CO) {
  n += 1;
  return exec(
    `INSERT INTO "AC_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","AC_CODE","CR_AMT","DR_AMT","IT_TYPE","DATA_TYPE","VCH_TYPE","LEDR_KEY")
     VALUES ($1,$2,$3,$4,'JV',$5,$6::date,$7,$8,$9,'A','A','JV',$10)`,
    TENANT,
    co,
    LC,
    year,
    String(n).padStart(5, '0'),
    date,
    ac,
    cr,
    dr,
    `B126-${n}`,
  );
}
const master = (
  code: string,
  name: string,
  main: string | null,
  group: string | null = null,
  co = CO,
) =>
  exec(
    `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_MAIN_GR","AC_GR") VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    TENANT,
    co,
    LC,
    code,
    name,
    main,
    group,
  );
const group = (code: string, main: string | null) =>
  exec(
    `INSERT INTO "AC_GROUP"(tenant_id,"CO_CODE","AC_GR","AC_GR_NAME","AC_MAIN_GR") VALUES ($1,$2,$3,$3,$4)`,
    TENANT,
    CO,
    code,
    main,
  );

const scope = (coYear: string, coCode = CO) => ({ tenantId: TENANT, coCode, lcCode: LC, coYear });
/**
 * The Summary reads every leg through today and ignores the From and To boxes (RP_LEDR.cs:6417, :6426: `A.VCH_DATE <=
 * MsSysDate`), so its report runs with the clock set after the last voucher this file posts (3 May 2027). Only the Date
 * clock is frozen; the database and driver timers keep running. The figures never depend on the day the suite runs.
 */
const AFTER_THE_LAST_VOUCHER = new Date('2029-12-28T05:00:00.000Z');
async function throughToday<T>(run: () => Promise<T>): Promise<T> {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(AFTER_THE_LAST_VOUCHER);
  try {
    return await run();
  } finally {
    vi.useRealTimers();
  }
}
const carry = (from: string, to: string) =>
  carryAcBalance(runtime, scope(from), { toYear: to, mainUser: 'TESTER' });
const yearRange = (y: string) => YEAR_DATES.find((d) => d[0] === y)!;
const summary = async (coYear: string, coCode = CO) => {
  const [, from, to] = yearRange(coYear);
  const r = await throughToday(() =>
    accountLedgerReport(runtime, scope(coYear, coCode), {
      view: 'summary',
      fromDate: from,
      toDate: to,
    }),
  );
  return r.rows
    .map((x: any) => [x.acCode, x.drAmt, x.crAmt])
    .sort((a, b) => String(a[0]).localeCompare(String(b[0])));
};
const drill = (
  view: 'detail' | 'voucher-summary',
  coYear: string,
  acCode: string,
): Promise<any> => {
  const [, from, to] = yearRange(coYear);
  return accountLedgerReport(runtime, scope(coYear), { view, acCode, fromDate: from, toDate: to });
};

/** Year 1, as above, carried into year 2. */
async function seedYearOne() {
  await exec(`INSERT INTO "CO_SET"(tenant_id,"CO_CODE") VALUES ($1,$2)`, TENANT, CO);
  for (const [y, op, cl] of YEAR_DATES)
    await exec(
      `INSERT INTO "YEAR_MAST"(tenant_id,"CO_CODE","CO_YEAR","OP_DATE","CL_DATE") VALUES ($1,$2,$3,$4,$5::timestamp)`,
      TENANT,
      CO,
      y,
      op,
      cl,
    );
  await group('GRPA', '1');
  await group('GRPB', '4');
  for (const [code, name, main, grp] of [
    ['PARTYP', 'PARTY P', '1', null],
    ['PARTYQ', 'PARTY Q', '1', null],
    ['CASHAC', 'CASH', '2', null],
    ['SALESA', 'SALES A/C', '3', null],
    ['PURCHA', 'PURCHASE A/C', '4', null],
    ['GRPPAR', 'GROUP PARTY', '3', 'GRPA'],
    ['GRPEXP', 'GROUP EXPENSE', '1', 'GRPB'],
  ] as const)
    await master(code, name, main, grp);
  await leg('PARTYP', 0, 1000, '2026-06-01');
  await leg('SALESA', 1000, 0, '2026-06-01');
  await leg('PARTYP', 400, 0, '2026-07-01');
  await leg('CASHAC', 0, 400, '2026-07-01');
  await leg('PURCHA', 0, 250, '2026-08-01');
  await leg('PARTYQ', 250, 0, '2026-08-01');
  await leg('GRPPAR', 0, 75, '2026-09-01');
  await leg('GRPEXP', 75, 0, '2026-09-01');
  await carry(Y1, Y2);
}

const CARRIED_IN_YEAR_TWO = [
  ['CASHAC', 400, 0],
  ['GRPPAR', 75, 0],
  ['PARTYP', 600, 0],
  ['PARTYQ', 0, 250],
];

databaseDescribe('Account Ledger of a new year (B126)', () => {
  beforeAll(() => assertIsolatedTestDatabase());
  afterAll(async () => {
    await wipe();
    await owner.$disconnect();
    await runtime.$disconnect();
  });
  beforeEach(async () => {
    await wipe();
    await seedYearOne();
  });

  it('the closed year still lists every account', async () => {
    expect(await summary(Y1)).toEqual([
      ['CASHAC', 400, 0],
      ['GRPEXP', 0, 75],
      ['GRPPAR', 75, 0],
      ['PARTYP', 600, 0],
      ['PARTYQ', 0, 250],
      ['PURCHA', 250, 0],
      ['SALESA', 0, 1000],
    ]);
  });

  it('the new year lists the carried accounts only, at their closing balances', async () => {
    expect(await summary(Y2)).toEqual(CARRIED_IN_YEAR_TWO);
  });

  it('an income account opens the new year at zero and counts the new vouchers from zero', async () => {
    const opened = await drill('detail', Y2, 'SALESA');
    expect(opened.opening.amount).toBe(0);
    expect(opened.closing.amount).toBe(0);
    await leg('SALESA', 300, 0, '2027-05-01', Y2);
    await leg('PARTYP', 0, 300, '2027-05-01', Y2);
    const after = await drill('detail', Y2, 'SALESA');
    expect(after.opening.amount).toBe(0);
    expect(after.rows).toHaveLength(1);
    expect(after.closing.amount).toBe(300);
    // The voucher summary reads the same opening.
    const vs = await drill('voucher-summary', Y2, 'SALESA');
    expect([vs.opening.amount, vs.closing.amount]).toEqual([0, 300]);
    // A party keeps its history: 600 Dr from the closed year, 300 more.
    const party = await drill('detail', Y2, 'PARTYP');
    expect([party.opening.amount, party.closing.amount]).toEqual([-600, -900]);
    expect(await summary(Y2)).toEqual([
      ['CASHAC', 400, 0],
      ['GRPPAR', 75, 0],
      ['PARTYP', 900, 0],
      ['PARTYQ', 0, 250],
      ['SALESA', 0, 300],
    ]);
    // The closed year is unchanged by the new year's vouchers.
    expect((await summary(Y1)).find((r) => r[0] === 'SALESA')).toEqual(['SALESA', 0, 1000]);
  });

  it('three years: the second carry starts the third year at zero as well, with no leak from year one', async () => {
    await leg('SALESA', 300, 0, '2027-05-01', Y2);
    await leg('PARTYP', 0, 300, '2027-05-01', Y2);
    await carry(Y2, Y3);
    expect(await summary(Y3)).toEqual([
      ['CASHAC', 400, 0],
      ['GRPPAR', 75, 0],
      ['PARTYP', 900, 0],
      ['PARTYQ', 0, 250],
    ]);
    expect((await drill('detail', Y3, 'SALESA')).opening.amount).toBe(0);
    // Year 2 shows its own sales only, not year 1's 1,000.
    expect((await summary(Y2)).find((r) => r[0] === 'SALESA')).toEqual(['SALESA', 0, 300]);
  });

  it('a row with no year still counts (legacy rows are not dropped)', async () => {
    await leg('SALESA', 5, 0, '2027-05-02', null);
    await leg('SALESA', 7, 0, '2027-05-03', '');
    expect((await summary(Y2)).find((r) => r[0] === 'SALESA')).toEqual(['SALESA', 0, 12]);
  });

  it("another company's master with the same code does not make this company's account a party", async () => {
    await master('SALESA', 'OTHER SALES', '1', null, OTHER_CO);
    await leg('SALESA', 40, 0, '2026-06-15', Y1, OTHER_CO);
    expect(await summary(Y2)).toEqual(CARRIED_IN_YEAR_TWO);
    // The other company is a party there: it keeps its own history, and sees none of this company's rows.
    expect(await summary(Y2, OTHER_CO)).toEqual([['SALESA', 0, 40]]);
  });

  it('the set of party accounts is the one the carry writes (desktop: AC_MAIN_GR < 3, group first)', async () => {
    await master('NULLGR', 'NO MAIN GROUP', null);
    await master('GRPMISS', 'GROUP WITHOUT A ROW', '1', 'NOPE');
    await group('GRPNULL', null);
    await master('GRPNUL', 'GROUP WITH NO MAIN GROUP', '1', 'GRPNULL');
    for (const code of ['NULLGR', 'GRPMISS', 'GRPNUL', 'NOMAST'])
      await leg(code, 1, 0, '2026-10-01');
    const codes = (rows: any[]) => rows.map((r) => String(r.ac)).sort();
    const bySql = codes(
      await query(
        `SELECT DISTINCT d."AC_CODE" ac FROM "AC_DATA" d WHERE d."CO_CODE"=$1 AND ${isPartySql('d')} ORDER BY 1`,
        CO,
      ),
    );
    const bySet = codes(
      await query(
        `SELECT DISTINCT d."AC_CODE" ac FROM "AC_DATA" d WHERE d."CO_CODE"=$1
            AND d."AC_CODE" IN (${partyAccountCodesSql('$1')}) ORDER BY 1`,
        CO,
      ),
    );
    // Worked out by hand: the group's main group wins when the account has a group row; no master, no party.
    const expected = ['CASHAC', 'GRPMISS', 'GRPPAR', 'PARTYP', 'PARTYQ'];
    expect(bySql).toEqual(expected);
    expect(bySet).toEqual(expected);
  });
});
