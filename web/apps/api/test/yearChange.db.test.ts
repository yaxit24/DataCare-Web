/**
 * The year change, money and metal, over two carries (WP-P9).
 *
 * Desktop. A new year is a database of its own (MS_YEAR.cs:1361-1397, DeleteOldYear_Data) that Balance TrFr fills. Its Ac
 * Balence button (BtmSchm.cs:2759-2812 Rtl_AcOpbl) takes, per account and DATA_TYPE of main group below '3', money
 * Σ(CR_AMT − DR_AMT) and per metal Σ iif(SIGN = '+', FINE_WT, −FINE_WT), and the opening legs (Ac_Ledr.cs:9-28 AcOp_Ledr)
 * carry SIGN '' on a money row, '+' on a credit fine row and '-' on a debit one, dated the day before the year opens.
 * Every expected figure is added up here from the seeded legs with that rule.
 *
 * Year-End Close is not a desktop menu (no MENU_DATA row); its writer for the accounts Balance TrFr does not carry has to
 * read and write the same signs.
 */
import { PrismaClient, withTenant } from '@datacare/db';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { accountOpeningBalance } from '../src/modules/finance/acBalance.js';
import { partyBalance } from '../src/modules/finance/partyBalance.js';
import { carryForwardOpenings } from '../src/modules/masters/year.js';
import { carryAcBalance } from '../src/modules/ops/balanceTransfer.js';
import { yearEndClose, yearEndPreview } from '../src/modules/ops/yearEnd.js';
import { accountLedgerReport } from '../src/modules/reports/accountLedgerReport.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

const databaseDescribe = process.env.RUN_DB_INTEGRITY_TESTS === '1' ? describe : describe.skip;
const TENANT = 'wpp9-year-change';
const CO = '01';
const LC = '01';
const [Y1, Y2, Y3] = ['2023-2024', '2024-2025', '2025-2026'] as const;
const USER = 'TESTER';

const owner = new PrismaClient({
  datasources: { db: { url: process.env.MIGRATE_DATABASE_URL ?? process.env.DATABASE_URL ?? '' } },
});
const runtime = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL ?? '' } } });
const scopeOf = (coYear: string) => ({ tenantId: TENANT, coCode: CO, lcCode: LC, coYear });
const exec = (sql: string, ...p: unknown[]) =>
  withTenant(owner, TENANT, (tx) => tx.$executeRawUnsafe(sql, ...p));

async function wipe() {
  const rows = (await owner.$queryRawUnsafe(
    `SELECT DISTINCT table_name FROM information_schema.columns WHERE column_name='tenant_id' AND table_schema='public'`,
  )) as { table_name: string }[];
  for (const r of rows)
    await owner.$executeRawUnsafe(`DELETE FROM "${r.table_name}" WHERE tenant_id=$1`, TENANT);
}

/** Money and the two metals, Cr-positive, as the desktop reads them. */
interface Figures {
  amount: number;
  gold: number;
  silver: number;
}
let n = 0;
async function leg(
  ac: string,
  year: string,
  date: string,
  o: {
    cr?: number;
    dr?: number;
    metal?: 'G' | 'S';
    sign?: '+' | '-';
    fine?: number;
    dataType?: string;
  },
) {
  n += 1;
  await exec(
    `INSERT INTO "AC_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","ENTRY_TIME","AC_CODE",
        "CR_AMT","DR_AMT","IT_TYPE","SIGN","FINE_WT","DATA_TYPE","VCH_TYPE","LEDR_KEY")
     VALUES ($1,$2,$3,$4,'JV',$5,$6::date,$6::timestamp,$7,$8,$9,$10,$11,$12,$13,'JV',$14)`,
    TENANT,
    CO,
    LC,
    year,
    String(n).padStart(5, '0'),
    date,
    ac,
    o.cr ?? 0,
    o.dr ?? 0,
    o.metal ?? 'A',
    o.sign ?? '',
    o.fine ?? 0,
    o.dataType ?? 'A',
    `WPP9-${n}`,
  );
}

/** What a voucher of `year` shows as the account's balance (DC_Main.cs:1463-1486 MsAcBal: this year's rows only). */
const voucherBalance = async (year: string, ac: string, asOf: string): Promise<Figures> => {
  const b = await accountOpeningBalance(runtime, scopeOf(year), ac, asOf);
  return { amount: b.amount, gold: b.gold, silver: b.silver };
};
/** The Ledger Report's opening and closing for a year. */
const ledger = async (year: string, ac: string) => {
  const start = Number(year.slice(0, 4));
  const r: any = await accountLedgerReport(runtime, scopeOf(year), {
    view: 'detail',
    acCode: ac,
    fromDate: `${start}-04-01`,
    toDate: `${start + 1}-03-31`,
  });
  const pick = (f: any): Figures => ({ amount: f.amount, gold: f.goldFine, silver: f.silverFine });
  return { opening: pick(r.opening), closing: pick(r.closing) };
};
/** The opening legs of a year, as the desktop's AcOp_Ledr columns. */
const openingLegs = (year: string) =>
  withTenant(owner, TENANT, (tx) =>
    tx.$queryRawUnsafe(
      `SELECT "AC_CODE" ac,"IT_TYPE" metal,"SIGN" sign,"CR_AMT"::float8 cr,"DR_AMT"::float8 dr,"FINE_WT"::float8 fine,
              "DATA_TYPE" type,"CO_BOOK" book,"VCH_TYPE" vch,"VCH_NO" no,"VCH_DATE"::date::text date,"LC_CODE" lc
         FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_YEAR"=$2 AND "CO_BOOK"='000' ORDER BY 1,2,3,7`,
      TENANT,
      year,
    ),
  ) as Promise<Record<string, unknown>[]>;
const row = (
  ac: string,
  metal: string,
  sign: string,
  figures: { cr?: number; dr?: number; fine?: number },
  date: string,
  type = 'A',
) => ({
  ac,
  metal,
  sign,
  cr: figures.cr ?? 0,
  dr: figures.dr ?? 0,
  fine: figures.fine ?? 0,
  type,
  book: '000',
  vch: 'ACOP',
  no: '00000',
  date,
  lc: LC,
});
const balanceTrfr = (from: string, to: string) =>
  carryAcBalance(runtime, scopeOf(from), { toYear: to, mainUser: USER });
const close = (fromYear: string, toYear: string) =>
  yearEndClose(runtime, { scope: scopeOf(fromYear) as any, fromYear, toYear });

databaseDescribe('year change: money, gold and silver over two years', () => {
  beforeAll(() => assertIsolatedTestDatabase());
  afterAll(async () => {
    await wipe();
    await owner.$disconnect();
    await runtime.$disconnect();
  });
  beforeEach(async () => {
    await wipe();
    await exec(`INSERT INTO "CO_SET"(tenant_id,"CO_CODE") VALUES ($1,$2)`, TENANT, CO);
    for (const year of [Y1, Y2, Y3]) {
      const start = Number(year.slice(0, 4));
      await exec(
        `INSERT INTO "YEAR_MAST"(tenant_id,"CO_CODE","CO_YEAR","OP_DATE","CL_DATE") VALUES ($1,$2,$3,$4,$5::timestamp)`,
        TENANT,
        CO,
        year,
        `${start}-04-01`,
        `${start + 1}-03-31`,
      );
    }
    // The installer's main groups: 05 VEPARI '1', 20 SUNDRY DEBTORS and 21 CASH ON HAND '2', 25 SALES '3', 30 PURCHASE '4'.
    for (const [gr, main] of [
      ['05', '1'],
      ['20', '2'],
      ['21', '2'],
      ['25', '3'],
      ['30', '4'],
    ])
      await exec(
        `INSERT INTO "AC_GROUP"(tenant_id,"CO_CODE","AC_GR","AC_GR_NAME","AC_MAIN_GR") VALUES ($1,$2,$3,$3,$4)`,
        TENANT,
        CO,
        gr,
        main,
      );
    for (const [code, gr] of [
      ['VEP', '05'],
      ['CUST', '20'],
      ['CASH', '21'],
      ['SALES', '25'],
      ['METAL', '30'],
    ])
      await exec(
        `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR") VALUES ($1,$2,$3,$4,$4,$5)`,
        TENANT,
        CO,
        LC,
        code,
        gr,
      );
    // Year 1. VEP: money 900.50 Cr, gold 7.250 Cr, silver 60.125 Dr.
    await leg('VEP', Y1, '2023-05-10', { cr: 1000.5 });
    await leg('VEP', Y1, '2023-06-10', { dr: 100 });
    await leg('VEP', Y1, '2023-05-10', { metal: 'G', sign: '+', fine: 10 });
    await leg('VEP', Y1, '2023-07-10', { metal: 'G', sign: '-', fine: 2.75 });
    await leg('VEP', Y1, '2023-07-10', { metal: 'S', sign: '-', fine: 60.125 });
    // CUST: money 450.25 Dr, gold 3.500 Dr, silver 20.000 Cr. CASH: 450.25 Dr.
    await leg('CUST', Y1, '2023-05-11', { dr: 450.25 });
    await leg('CUST', Y1, '2023-05-11', { metal: 'G', sign: '-', fine: 3.5 });
    await leg('CUST', Y1, '2024-03-31', { metal: 'S', sign: '+', fine: 20 });
    await leg('CASH', Y1, '2023-05-11', { dr: 450.25 });
  });

  const YEAR1: Record<string, Figures> = {
    VEP: { amount: 900.5, gold: 7.25, silver: -60.125 },
    CUST: { amount: -450.25, gold: -3.5, silver: 20 },
    CASH: { amount: -450.25, gold: 0, silver: 0 },
  };
  /** The old year's closing is the new year's opening, in the Ledger Report and in the voucher screens' balance. */
  async function expectOpensAtClosing(from: string, to: string, want: Record<string, Figures>) {
    const openDay = `${to.slice(0, 4)}-04-01`;
    for (const [ac, figures] of Object.entries(want)) {
      expect((await ledger(from, ac)).closing, `${ac} closes ${from}`).toEqual(figures);
      expect((await ledger(to, ac)).opening, `${ac} opens ${to} in the ledger`).toEqual(figures);
      // The party balance reads every year: the carried rows must not count the history a second time.
      const all = await partyBalance(runtime, { tenantId: TENANT, coCode: CO }, ac);
      expect(
        {
          amount: all.sign === 'Cr' ? all.amount : -all.amount,
          gold: all.gold,
          silver: all.silver,
        },
        `${ac} party balance`,
      ).toEqual(figures);
      expect(await voucherBalance(to, ac, openDay), `${ac} opens ${to} on a voucher`).toEqual(
        figures,
      );
    }
  }

  it('Balance TrFr: party, cash, gold and silver open at their closing on both sides, again after a second run', async () => {
    await balanceTrfr(Y1, Y2);
    await expectOpensAtClosing(Y1, Y2, YEAR1);
    // Ac_Ledr.cs:9-28: SIGN '' on money, '+' on credit fine, '-' on debit fine; the day before the year opens.
    const day = '2024-03-31';
    const legs = [
      row('CASH', 'A', '', { dr: 450.25 }, day),
      row('CUST', 'A', '', { dr: 450.25 }, day),
      row('CUST', 'G', '-', { fine: 3.5 }, day),
      row('CUST', 'S', '+', { fine: 20 }, day),
      row('VEP', 'A', '', { cr: 900.5 }, day),
      row('VEP', 'G', '+', { fine: 7.25 }, day),
      row('VEP', 'S', '-', { fine: 60.125 }, day),
    ];
    expect(await openingLegs(Y2)).toEqual(legs);
    await balanceTrfr(Y1, Y2);
    expect(await openingLegs(Y2)).toEqual(legs);
    await expectOpensAtClosing(Y1, Y2, YEAR1);
  });

  it('the second change opens the third year at the second closing, opening included', async () => {
    await balanceTrfr(Y1, Y2);
    // Year 2 turns each side over: VEP money to 99.50 Dr, gold to 2.750 Dr, silver to 39.875 Cr.
    await leg('VEP', Y2, '2024-08-01', { dr: 1000 });
    await leg('VEP', Y2, '2024-08-01', { metal: 'G', sign: '-', fine: 10 });
    await leg('VEP', Y2, '2024-08-01', { metal: 'S', sign: '+', fine: 100 });
    await balanceTrfr(Y2, Y3);
    await expectOpensAtClosing(Y2, Y3, {
      ...YEAR1,
      VEP: { amount: -99.5, gold: -2.75, silver: 39.875 },
    });
  });

  it('an old-year voucher after the carry: the ledger follows it, the voucher balance does once Balance TrFr runs again', async () => {
    await balanceTrfr(Y1, Y2);
    await leg('CUST', Y1, '2023-09-09', { cr: 50 });
    const corrected = { ...YEAR1.CUST!, amount: -400.25 };
    expect((await ledger(Y2, 'CUST')).opening).toEqual(corrected);
    expect(await voucherBalance(Y2, 'CUST', '2024-04-01')).toEqual(YEAR1.CUST);
    await balanceTrfr(Y1, Y2);
    expect(await voucherBalance(Y2, 'CUST', '2024-04-01')).toEqual(corrected);
  });

  describe('Year-End Close (the accounts Balance TrFr carries, G345)', () => {
    // METAL: gold +12.000 −4.500 = 7.500 Cr, silver +5.000 −45.000 = 40.000 Dr, money 1,200.00 Dr.
    const METAL: Figures = { amount: -1200, gold: 7.5, silver: -40 };
    /** METAL's year, in its group: '30' (PURCHASE, main group '4', the beforeEach seed) or '05' (VEPARI, '1'). */
    const seedMetal = async (group: '05' | '30' = '05') => {
      await exec(
        `UPDATE "AC_MAST" SET "AC_GR"=$2 WHERE tenant_id=$1 AND "AC_CODE"='METAL'`,
        TENANT,
        group,
      );
      await leg('METAL', Y1, '2023-05-10', { dr: 1200 });
      await leg('METAL', Y1, '2023-05-10', { metal: 'G', sign: '+', fine: 12 });
      await leg('METAL', Y1, '2023-06-10', { metal: 'G', sign: '-', fine: 4.5 });
      await leg('METAL', Y1, '2023-06-10', { metal: 'S', sign: '+', fine: 5 });
      await leg('METAL', Y1, '2023-06-11', { metal: 'S', sign: '-', fine: 45 });
    };

    it('carries no trading account: its openings are exactly those of Balance TrFr', async () => {
      // SALES (group 25, main group '3') and METAL (group 30, '4') close the year with money and metal; the desktop's
      // year change (BtmSchm.cs:2695-2709, `AC_MAIN_GR < '3'`) starts them at zero in the new year.
      await seedMetal('30');
      await leg('SALES', Y1, '2023-05-12', { cr: 2500 });
      await leg('SALES', Y1, '2023-05-12', { metal: 'G', sign: '+', fine: 1.5 });
      await balanceTrfr(Y1, Y2);
      const viaBalanceTrfr = await openingLegs(Y2);
      await exec(`DELETE FROM "OP_DATA" WHERE tenant_id=$1 AND "CO_YEAR"=$2`, TENANT, Y2);
      await exec(`DELETE FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_YEAR"=$2`, TENANT, Y2);
      const result = await close(Y1, Y2);
      expect(await openingLegs(Y2)).toEqual(viaBalanceTrfr);
      expect(viaBalanceTrfr.map((r) => r.ac)).not.toContain('SALES');
      expect(viaBalanceTrfr.map((r) => r.ac)).not.toContain('METAL');
      expect(result.carried).toBe(3); // VEP, CUST, CASH
      await expectOpensAtClosing(Y1, Y2, YEAR1);
      for (const ac of ['SALES', 'METAL'])
        expect(await voucherBalance(Y2, ac, '2024-04-01'), ac).toEqual({
          amount: 0,
          gold: 0,
          silver: 0,
        });
      const preview = await yearEndPreview(runtime, { scope: scopeOf(Y1) as any, fromYear: Y1 });
      expect(preview.closings.map((c) => c.acCode)).toEqual(['CASH', 'CUST', 'VEP']);
    });

    it('reads the fine by the ledger sign and writes one row per metal with that sign', async () => {
      await seedMetal();
      await close(Y1, Y2);
      expect(await voucherBalance(Y2, 'METAL', '2024-04-01')).toEqual(METAL);
      const day = '2024-03-31';
      const want = [
        row('METAL', 'A', '', { dr: 1200 }, day),
        row('METAL', 'G', '+', { fine: 7.5 }, day),
        row('METAL', 'S', '-', { fine: 40 }, day),
      ];
      expect((await openingLegs(Y2)).filter((r) => r.ac === 'METAL')).toEqual(want);
      // A second run, and the other writers, replace and never double; the parties open as Balance TrFr opens them.
      await close(Y1, Y2);
      await carryForwardOpenings(runtime, scopeOf(Y1), Y1, Y2, USER);
      await balanceTrfr(Y1, Y2);
      expect((await openingLegs(Y2)).filter((r) => r.ac === 'METAL')).toEqual(want);
      await expectOpensAtClosing(Y1, Y2, YEAR1);
      // The next close reads the opening it wrote.
      await close(Y2, Y3);
      expect(await voucherBalance(Y3, 'METAL', '2025-04-01')).toEqual(METAL);
    });

    it('keeps the data types apart, as every reader does', async () => {
      await seedMetal();
      await leg('METAL', Y1, '2023-05-10', { metal: 'G', sign: '-', fine: 5, dataType: 'B' });
      await close(Y1, Y2);
      expect((await openingLegs(Y2)).filter((r) => r.ac === 'METAL' && r.metal === 'G')).toEqual([
        row('METAL', 'G', '+', { fine: 7.5 }, '2024-03-31'),
        row('METAL', 'G', '-', { fine: 5 }, '2024-03-31', 'B'),
      ]);
    });

    it('the preview shows the two metals with their own sides', async () => {
      await seedMetal();
      const preview = await yearEndPreview(runtime, { scope: scopeOf(Y1) as any, fromYear: Y1 });
      expect(preview.closings.filter((c) => c.acCode === 'METAL')).toMatchObject([
        { dr: 1200, cr: 0, balance: -METAL.amount, gold: METAL.gold, silver: METAL.silver },
      ]);
    });

    it('takes only the company’s own years, and only the next one', async () => {
      await seedMetal();
      for (const [from, to] of [
        ['1999-2000', Y2],
        [Y1, '2099-2100'],
        [Y2, Y1],
        [Y1, Y3],
        [Y1, Y1],
      ] as const) {
        await expect(close(from, to), `${from} to ${to}`).rejects.toMatchObject({
          name: 'YearEndValidationError',
        });
        await expect(carryForwardOpenings(runtime, scopeOf(Y1), from, to, USER)).rejects.toThrow();
      }
      await expect(
        yearEndPreview(runtime, { scope: scopeOf(Y1) as any, fromYear: '1999-2000' }),
      ).rejects.toMatchObject({ name: 'YearEndValidationError' });
      for (const year of [Y2, Y3, '2099-2100']) expect(await openingLegs(year)).toEqual([]);
    });
  });
});
