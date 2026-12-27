import { PrismaClient, withTenant } from '@datacare/db';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  cashBankAccounts,
  cashBankBooks,
  cashBankCompany,
  cashBankReport,
  CashBankRequestError,
  type CashBankScope,
} from '../src/modules/reports/cashBankReport.js';
import { cashBankPrintData } from '../src/modules/reports/cashBankPrintData.js';

/**
 * Report -> Cash Bank (desktop RP_CASH_BANK, "Cash Bank" menu) against the real tables, with every expected figure
 * worked out by hand from the desktop SQL (RP_CASH_BANK.cs:3154-3163):
 *
 *   opening   Σ(CR_AMT - DR_AMT) of the account before From, in the session location, for the session data type and the
 *             book filter (A blank DATA_TYPE reads as 'A'; All reads everything)
 *   rows      one per ledger key in From..To, in VCH_DATE, BOOK_NAME order; Dr when the sum is negative, else Cr
 *   names     SALES and PURCHASE books show the voucher's own party (SL_DATA / PR_DATA), MEMB ENTRY books the member
 *
 * A carried opening (book 000, BAL TRFR) is a copy of earlier years and is left out (carriedOpening.ts), except when the
 * Book asked for is 000 itself.
 */
const RUN = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const TENANT = 'cash-bank-report';
const OTHER_TENANT = 'cash-bank-report-x';
const CO = '01';
const LC = '01';
const YEAR = '2024-2025';
const FROM = '2024-04-10';
const TO = '2024-04-20';
/** 11:30 on 15 April 2024 in India: the shop's day is 2024-04-15, inside the session year (WP-X3 business clock). */
const FROZEN = new Date('2024-04-15T06:00:00.000Z');

const owner = new PrismaClient({
  datasources: { db: { url: process.env.MIGRATE_DATABASE_URL ?? process.env.DATABASE_URL ?? '' } },
});
const runtime = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL ?? '' } } });
const exec = (tenant: string, sql: string, ...p: unknown[]) =>
  withTenant(owner, tenant, (tx) => tx.$executeRawUnsafe(sql, ...p));

async function wipe() {
  const rows = (await owner.$queryRawUnsafe(
    `SELECT table_name FROM information_schema.columns WHERE column_name='tenant_id' AND table_schema='public'`,
  )) as { table_name: string }[];
  for (const tenant of [TENANT, OTHER_TENANT])
    for (const r of rows)
      await owner.$executeRawUnsafe(`DELETE FROM "${r.table_name}" WHERE tenant_id=$1`, tenant);
}

const scope = (over: Partial<CashBankScope> = {}): CashBankScope => ({
  tenantId: TENANT,
  coCode: CO,
  lcCode: LC,
  coYear: YEAR,
  dataType: 'C',
  ...over,
});

const run = (query: Record<string, string | undefined> = {}, over: Partial<CashBankScope> = {}) =>
  cashBankReport(runtime, scope(over), { fromDate: FROM, toDate: TO, ...query });

let key = 0;
interface Leg {
  tenant?: string;
  account?: string;
  counter?: string;
  book: string;
  bookName?: string;
  vch: string;
  date: string;
  cr?: number;
  dr?: number;
  desc?: string | null;
  type?: string | null;
  lc?: string;
  /** AC_DATA.CO_YEAR; the session year unless a case needs another year's row. */
  year?: string;
}
async function leg(l: Leg) {
  key += 1;
  await exec(
    l.tenant ?? TENANT,
    `INSERT INTO "AC_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_TYPE","VCH_DATE","LEDR_KEY",
       "BOOK_NAME","AC_CODE","LD_CODE","CR_AMT","DR_AMT","IT_DESC","DATA_TYPE")
     VALUES ($1,$2,$3,$4,$5,$6,'RCT',$7::date,$8,$9,$10,$11,$12,$13,$14,$15)`,
    l.tenant ?? TENANT,
    CO,
    l.lc ?? LC,
    l.year ?? YEAR,
    l.book,
    l.vch,
    l.date,
    // AC_DATA_tenant_ledr_key_key: no two rows of a tenant share a ledger key, so each leg has its own.
    `${l.tenant ?? TENANT}-${String(key).padStart(4, '0')}`,
    l.bookName ?? 'CASH',
    l.account ?? '00001',
    l.counter ?? 'A100',
    l.cr ?? 0,
    l.dr ?? 0,
    l.desc ?? null,
    l.type === undefined ? 'A' : l.type,
  );
}

async function seed() {
  for (const tenant of [TENANT, OTHER_TENANT]) {
    for (const [code, name, group, area, city] of [
      ['00001', 'CASH ON HAND', '21', null, null],
      ['00002', 'HDFC BANK', '22', null, null],
      ['00003', 'GOLD LOAN', '03', null, null],
      ['A100', 'ALPHA PARTY', '05', 'WARD1', 'RAJKOT'],
      ['B200', 'BETA SUPPLIER', '05', 'WARD2', 'SURAT'],
      ['S0001', 'SALES A/C', '07', null, null],
      ['P0001', 'PURCHASE A/C', '08', null, null],
      ['M0001', 'MEMBER A/C', '09', 'MEMBER AREA', null],
      ['00150', 'OTHER HUNDRED', '06', null, null],
      ['00050', 'LOW NUMBER', '06', null, null],
    ] as const)
      await exec(
        tenant,
        `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR","AC_AREA","AC_CITY")
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        tenant,
        CO,
        LC,
        code,
        name,
        group,
        area,
        city,
      );
    for (const [gr, name] of [
      ['21', 'CASH IN HAND'],
      ['22', 'BANK ACCOUNTS'],
      ['03', 'SECURED LOANS'],
      ['05', 'SUNDRY DEBTORS'],
    ])
      await exec(
        tenant,
        `INSERT INTO "AC_GROUP"(tenant_id,"CO_CODE","AC_GR","AC_GR_NAME") VALUES ($1,$2,$3,$4)`,
        tenant,
        CO,
        gr,
        name,
      );
    for (const [book, name, main] of [
      ['001', 'CASH RECEIVED', 'CASH REC'],
      ['002', 'CASH PAYMENT', 'CASH PAY'],
      ['003', 'SALES', 'SALES'],
      ['004', 'PURCHASE', 'PURCHASE'],
      ['005', 'MEMBER ENTRY', 'MEMB ENTRY'],
      ['000', 'BAL TRFR', 'OPSTK'],
    ])
      await exec(
        tenant,
        `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","MAIN_BOOK","DATA_TYPE")
         VALUES ($1,$2,$3,$4,$5,$6,'A')`,
        tenant,
        CO,
        LC,
        book,
        name,
        main,
      );
  }
  await exec(
    TENANT,
    `INSERT INTO "CO_MAST"(tenant_id,"CO_CODE","CO_NAME","CO_ADD1","CO_CITY") VALUES ($1,$2,'SHREE JEWELLERS','MG ROAD','RAJKOT')`,
    TENANT,
    CO,
  );

  // Before From: Cr 1000 and Dr 300 -> an opening of Cr 700. A carried opening and another location are left out.
  await leg({ book: '001', vch: '00001', date: '2024-03-31', cr: 1000 });
  await leg({ book: '002', vch: '00002', date: '2024-04-05', dr: 300 });
  await leg({ book: '000', bookName: 'BAL TRFR', vch: '00000', date: '2024-04-01', cr: 5000 });
  await leg({ book: '001', vch: '00090', date: '2024-04-05', cr: 777, lc: '02' });
  // In range.
  await leg({ book: '001', vch: '00003', date: '2024-04-12', cr: 250, desc: 'ADVANCE' });
  await leg({ book: '002', vch: '00004', date: '2024-04-12', dr: 100, counter: 'B200' });
  await leg({ book: '001', vch: '00010', date: '2024-04-13', cr: 11, type: 'B' });
  await leg({
    book: '003',
    vch: '00005',
    date: '2024-04-15',
    cr: 500,
    counter: 'S0001',
    type: null,
  });
  await leg({ book: '004', vch: '00006', date: '2024-04-16', dr: 75.5, counter: 'P0001' });
  await leg({ book: '001', vch: '00008', date: '2024-04-18', cr: 0 });
  // Left out: after To, another account, another tenant.
  await leg({ book: '001', vch: '00009', date: '2024-04-25', cr: 999 });
  await leg({ book: '001', vch: '00011', date: '2024-04-12', cr: 40, account: '00002' });
  await leg({ tenant: OTHER_TENANT, book: '001', vch: '00001', date: '2024-04-12', cr: 123456 });

  // The voucher's own party on a SALES and a PURCHASE book (SL_DATA and PR_DATA, session year and dates).
  await exec(
    TENANT,
    `INSERT INTO "SL_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","AC_NAME")
     VALUES ($1,$2,$3,$4,'003','00005','2024-04-15','WALK-IN CUSTOMER'),
            ($1,$2,$3,$4,'003','00005','2024-04-15','SECOND ROW IGNORED')`,
    TENANT,
    CO,
    LC,
    YEAR,
  );
  await exec(
    TENANT,
    `INSERT INTO "PR_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","AC_NAME")
     VALUES ($1,$2,$3,$4,'004','00006','2024-04-16','GOLD SUPPLIER')`,
    TENANT,
    CO,
    LC,
    YEAR,
  );
}

(RUN ? describe : describe.skip)('Cash Bank report on the database (RP_CASH_BANK)', () => {
  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(FROZEN);
    await wipe();
    await seed();
  });
  afterAll(async () => {
    vi.useRealTimers();
    await wipe();
    await owner.$disconnect();
    await runtime.$disconnect();
  });

  it('opens at the Op Balance of the entries before From and carries the running balance', async () => {
    const out = await run({ partyCode: '00001' });
    expect(out.account).toEqual({ acCode: '00001', acName: 'CASH ON HAND' });
    expect(out.period).toEqual({ fromDate: FROM, toDate: TO });
    // Cr 1000 - Dr 300 = Cr 700; the carried opening, the other location and the other tenant do not count.
    expect(out.opening).toEqual({ drAmt: 0, crAmt: 700, net: 700 });
    expect(
      out.rows.map((r) => [
        r.srNo,
        r.book,
        r.vchNo,
        r.date,
        r.party,
        r.drAmt,
        r.crAmt,
        r.balAmt,
        r.side,
      ]),
    ).toEqual([
      [1, 'Op Balance', '', null, '', 0, 700, 700, 'Cr'],
      // 2024-04-12, ordered by book name: CASH PAYMENT before CASH RECEIVED.
      [2, 'CASH PAYMENT', '00004', '2024-04-12', 'BETA SUPPLIER', 100, 0, 600, 'Cr'],
      [3, 'CASH RECEIVED', '00003', '2024-04-12', 'ALPHA PARTY', 0, 250, 850, 'Cr'],
      [4, 'CASH RECEIVED', '00010', '2024-04-13', 'ALPHA PARTY', 0, 11, 861, 'Cr'],
      // The SALES and PURCHASE rows show the voucher's party, not the counter account (first SL_DATA row of the voucher).
      [5, 'SALES', '00005', '2024-04-15', 'WALK-IN CUSTOMER', 0, 500, 1361, 'Cr'],
      [6, 'PURCHASE', '00006', '2024-04-16', 'GOLD SUPPLIER', 75.5, 0, 1285.5, 'Cr'],
      // A zero movement is still a row (the desktop's query has no HAVING).
      [7, 'CASH RECEIVED', '00008', '2024-04-18', 'ALPHA PARTY', 0, 0, 1285.5, 'Cr'],
    ]);
    expect(out.rows[2]).toMatchObject({
      area: 'WARD1',
      desc: 'ADVANCE',
      vchType: 'RCT',
      coBook: '001',
    });
    // Dr 75.50 + 100; Cr 700 + 250 + 11 + 500.
    expect(out.totals).toEqual({ drAmt: 175.5, crAmt: 1461, balAmt: 1285.5, side: 'Cr' });
  });

  it('reads the session Data Type only, a blank type as A, All as everything', async () => {
    const a = await run({ partyCode: '00001' }, { dataType: 'A' });
    // The type-B voucher (Cr 11) is left out: Cr 700 + 250 + 500, Dr 175.50.
    expect(a.rows.map((r) => r.vchNo)).toEqual(['', '00004', '00003', '00005', '00006', '00008']);
    expect(a.totals).toEqual({ drAmt: 175.5, crAmt: 1450, balAmt: 1274.5, side: 'Cr' });
    const b = await run({ partyCode: '00001' }, { dataType: 'B' });
    // Nothing of type B before From, so there is no Op Balance row; only the type-B voucher.
    expect(b.opening.net).toBe(0);
    expect(b.rows.map((r) => [r.vchNo, r.crAmt, r.balAmt, r.side])).toEqual([
      ['00010', 11, 11, 'Cr'],
    ]);
  });

  it('narrows to one book, opening included', async () => {
    const out = await run({ partyCode: '00001', bookCode: '001' });
    expect(out.book).toEqual({ coBook: '001', bookName: 'CASH RECEIVED' });
    // Book 001 before From: Cr 1000 only (the Dr 300 is in book 002).
    expect(out.opening.net).toBe(1000);
    expect(out.rows.map((r) => r.vchNo)).toEqual(['', '00003', '00010', '00008']);
    expect(out.totals).toEqual({ drAmt: 0, crAmt: 1261, balAmt: 1261, side: 'Cr' });
  });

  it("opens a book with that book's rows of the year; the carried balance is of book 000 (B331)", async () => {
    // Last year's receipt of 700 is in the carried 5000, not in the year's own book 001 (RP_CASH_BANK.cs:3160).
    await leg({ book: '001', vch: '00030', date: '2024-03-30', cr: 700, year: '2023-2024' });
    try {
      expect((await run({ partyCode: '00001', bookCode: '001' })).opening.net).toBe(1000);
      expect((await run({ partyCode: '00001', bookCode: '000' })).opening.net).toBe(5000);
      // Without a book the history of every year is read, so the carried copy stays out: 1000 - 300 + 700.
      expect((await run({ partyCode: '00001' })).opening.net).toBe(1400);
    } finally {
      await exec(TENANT, `DELETE FROM "AC_DATA" WHERE tenant_id=$1 AND "VCH_NO"='00030'`, TENANT);
    }
  });

  it('shows the Dr side once payments pass the receipts', async () => {
    // The bank account: Cr 40 on 04-12 (seeded), then Dr 100 on 04-14: the running balance is Dr 60.
    await leg({ account: '00002', book: '002', vch: '00020', date: '2024-04-14', dr: 100 });
    const out = await run({ partyCode: '00002' });
    expect(out.opening.net).toBe(0);
    expect(out.rows.map((r) => [r.vchNo, r.drAmt, r.crAmt, r.balAmt, r.side])).toEqual([
      ['00011', 0, 40, 40, 'Cr'],
      ['00020', 100, 0, 60, 'Dr'],
    ]);
    expect(out.totals).toEqual({ drAmt: 100, crAmt: 40, balAmt: 60, side: 'Dr' });
  });

  it('starts from the shop day and the CASH ON HAND account when the query names neither', async () => {
    const out = await cashBankReport(runtime, scope(), {});
    expect(out.account).toEqual({ acCode: '00001', acName: 'CASH ON HAND' });
    // The clock stands at 15 April 2024: the opening is what came before that day, and that day's own row is listed.
    expect(out.period).toEqual({ fromDate: '2024-04-15', toDate: '2024-04-15' });
    expect(out.opening.net).toBe(1000 - 300 + 250 - 100 + 11);
    expect(out.rows.map((r) => [r.kind, r.vchNo, r.party])).toEqual([
      ['opening', '', ''],
      ['entry', '00005', 'WALK-IN CUSTOMER'],
    ]);
  });

  it("reads the shop's day, which turns at midnight in India and not at midnight UTC", async () => {
    // 00:30 on 16 April in India is still 15 April at 19:00 UTC.
    vi.setSystemTime(new Date('2024-04-15T19:00:00.000Z'));
    try {
      const out = await cashBankReport(runtime, scope(), {});
      expect(out.period).toEqual({ fromDate: '2024-04-16', toDate: '2024-04-16' });
    } finally {
      vi.setSystemTime(FROZEN);
    }
  });

  it('keeps the start state inside the session year', async () => {
    // The clock stands at 15 April 2024. A session in the next year opens on its first day, one in the year before
    // on its last: the web holds every year, and a default outside the year would read another year's rows.
    expect((await cashBankReport(runtime, scope({ coYear: '2025-2026' }), {})).period).toEqual({
      fromDate: '2025-04-01',
      toDate: '2025-04-01',
    });
    expect((await cashBankReport(runtime, scope({ coYear: '2023-2024' }), {})).period).toEqual({
      fromDate: '2024-03-31',
      toDate: '2024-03-31',
    });
  });

  it('lists nothing for From after To or for dates of another year (RP_CASH_BANK.cs:3160-3162, RCB-004)', async () => {
    const usual = await run({ partyCode: '00001' });
    const reversed = await run({
      partyCode: '00001',
      fromDate: '2024-04-20',
      toDate: '2024-04-10',
    });
    expect(reversed.rows.filter((r) => r.vchNo)).toEqual([]);
    const before = await run({
      partyCode: '00001',
      fromDate: '2023-01-01',
      toDate: '2023-01-31',
    });
    expect(before.rows.filter((r) => r.vchNo)).toEqual([]);
    const after = await run({
      partyCode: '00001',
      fromDate: '2025-04-01',
      toDate: '2025-04-30',
    });
    expect(after.rows.filter((r) => r.vchNo)).toEqual([]);
    // A period reaching past both ends of the year lists the year's own rows, the opening being that of its first day.
    const wide = await run({ partyCode: '00001', fromDate: '2024-03-01', toDate: '2025-04-30' });
    expect(wide.rows.length).toBeGreaterThanOrEqual(usual.rows.length);
    expect(wide.opening.net).toBe(
      (await run({ partyCode: '00001', fromDate: '2024-04-01', toDate: '2025-03-31' })).opening.net,
    );
    // A session without a readable year runs nothing at all.
    await expect(run({}, { coYear: undefined })).rejects.toMatchObject({
      code: 'scope-incomplete',
    });
  });

  it("lists the session year's movements only, and reads the opening across years", async () => {
    // Two rows of the year before: one dated inside the report's dates (a stray: it must not appear), one dated
    // before From (history: it belongs to the opening, as the carried years do in every reader that spans years).
    await leg({ book: '001', vch: '00012', date: '2024-04-13', cr: 5000, year: '2023-2024' });
    await leg({ book: '001', vch: '00013', date: '2024-03-30', cr: 20, year: '2023-2024' });
    try {
      const out = await run({ partyCode: '00001' });
      expect(out.rows.map((r) => r.vchNo)).not.toContain('00012');
      expect(out.opening.net).toBe(720);
    } finally {
      await exec(
        TENANT,
        `DELETE FROM "AC_DATA" WHERE tenant_id=$1 AND "VCH_NO" IN ('00012','00013')`,
        TENANT,
      );
    }
  });

  it('refuses an unknown account or book without running the query', async () => {
    await expect(run({ partyCode: 'NOPE' })).rejects.toMatchObject({
      code: 'account-not-found',
      statusCode: 404,
    });
    await expect(run({ partyCode: '00001', bookCode: '999' })).rejects.toMatchObject({
      code: 'book-not-found',
      statusCode: 404,
    });
    await expect(run({ partyCode: 'NOPE' })).rejects.toBeInstanceOf(CashBankRequestError);
  });

  it('never reads another company, location or tenant', async () => {
    const other = await cashBankReport(runtime, scope({ tenantId: OTHER_TENANT }), {
      fromDate: FROM,
      toDate: TO,
      partyCode: '00001',
    });
    expect(other.rows.map((r) => r.vchNo)).toEqual(['00001']);
    expect(other.totals.crAmt).toBe(123456);
    const noLocation = await run({ partyCode: '00001' }, { lcCode: '02' });
    // Location 02 has only its own Cr 777 before From, and no master of its own: the code is found company-wide.
    expect(noLocation.opening.net).toBe(777);
    expect(noLocation.rows.map((r) => r.vchNo)).toEqual(['']);
  });

  it('answers the Party Code help with cash, bank and loan accounts, any exact code, and the low numbers', async () => {
    const all = await cashBankAccounts(runtime, scope(), '', 50);
    // Groups 02,03,19,21,22,23 (RP_CASH_BANK.cs:3661-3665); in a branch location also codes below 100.
    expect(all.map((r) => r.code)).toEqual(['00001', '00003', '00002', '00050']);
    expect(all[0]).toMatchObject({ name: 'CASH ON HAND', group: 'CASH IN HAND' });
    // Enter accepts any AC_MAST code, so an exact code comes back whatever its group.
    const exact = await cashBankAccounts(runtime, scope(), 'A100', 50);
    expect(exact.map((r) => r.code)).toEqual(['A100']);
    expect(exact[0]).toMatchObject({ name: 'ALPHA PARTY', area: 'WARD1', AC_CITY: 'RAJKOT' });
    const byName = await cashBankAccounts(runtime, scope(), 'bank', 50);
    expect(byName.map((r) => r.code)).toEqual(['00002']);
    expect(await cashBankAccounts(runtime, scope(), '', 2)).toHaveLength(2);
  });

  it("answers the Book help with the session location's books by name, an exact code first", async () => {
    const all = await cashBankBooks(runtime, scope(), '', 50);
    expect(all.map((r) => r.code)).toEqual(['000', '002', '001', '005', '004', '003']);
    expect(all.find((r) => r.code === '001')).toEqual({ code: '001', name: 'CASH RECEIVED' });
    expect((await cashBankBooks(runtime, scope(), 'cash', 50)).map((r) => r.code)).toEqual([
      '002',
      '001',
    ]);
    // An exact code comes first even when a name also matches.
    expect((await cashBankBooks(runtime, scope(), '003', 50))[0]).toEqual({
      code: '003',
      name: 'SALES',
    });
    // Another location sees none of them.
    expect(await cashBankBooks(runtime, scope({ lcCode: '02' }), '', 50)).toEqual([]);
  });

  it('lists the whole help query for F1, past the type-ahead cap, in the party help shape (RP_CASH_BANK.cs:3657-3667, :4693-4702)', async () => {
    const accounts = Array.from({ length: 105 }, (_, i) => `H${String(i + 1).padStart(3, '0')}`);
    const books = [
      ...Array.from({ length: 100 }, (_, i) => `H${String(i).padStart(2, '0')}`),
      'J00',
    ];
    try {
      for (const code of accounts)
        await exec(
          TENANT,
          `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR","AC_ADD1","AC_MOBILE")
           VALUES ($1,$2,$3,$4,$5,'22',$6,$7)`,
          TENANT,
          CO,
          LC,
          code,
          `HELP ACC ${code}`,
          `ADDR ${code}`,
          `9800000${code.slice(1)}`,
        );
      for (const code of books)
        await exec(
          TENANT,
          `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","MAIN_BOOK","DATA_TYPE")
           VALUES ($1,$2,$3,$4,$5,'CASH REC','A')`,
          TENANT,
          CO,
          LC,
          code,
          `HELP BOOK ${code}`,
        );
      // The type-ahead's page stops at 100 rows; the F1 help (limit null) lists every row, by name.
      const all = await cashBankAccounts(runtime, scope(), '', null);
      expect(all.map((r) => r.code)).toEqual(['00001', '00003', '00002', ...accounts, '00050']);
      expect(all.find((r) => r.code === 'H001')).toEqual({
        code: 'H001',
        name: 'HELP ACC H001',
        group: 'BANK ACCOUNTS',
        area: '',
        address: 'ADDR H001',
        AC_CITY: '',
        AC_MOBILE: '9800000001',
      });
      expect(await cashBankAccounts(runtime, scope(), '', 100)).toHaveLength(100);
      const allBooks = await cashBankBooks(runtime, scope(), '', null);
      expect(allBooks.map((r) => r.code)).toEqual([
        '000',
        '002',
        '001',
        ...books,
        '005',
        '004',
        '003',
      ]);
      expect(await cashBankBooks(runtime, scope(), '', 100)).toHaveLength(100);
    } finally {
      await exec(
        TENANT,
        `DELETE FROM "AC_MAST" WHERE tenant_id=$1 AND "AC_CODE" LIKE 'H%'`,
        TENANT,
      );
      await exec(
        TENANT,
        `DELETE FROM "BOOK_DATA" WHERE tenant_id=$1 AND ("CO_BOOK" LIKE 'H%' OR "CO_BOOK"='J00')`,
        TENANT,
      );
    }
  });

  it('reads the company block of the print', async () => {
    expect(await cashBankCompany(runtime, scope())).toEqual({
      CO_NAME: 'SHREE JEWELLERS',
      CO_ADD1: 'MG ROAD',
      CO_ADD2: null,
      CO_CITY: 'RAJKOT',
    });
  });
});

/**
 * BtnPrint_Click does not print the grid: it reads its own records for AcLedger.RPT (RP_CASH_BANK.cs:3541-3559).
 *   opening   `SUM(CR_AMT - DR_AMT)` of the account before From, with no Book box and no Data Type (:3541)
 *   records   AC_DATA rows of the session year (CO_YEAR) in From..To, then the Book box when it is filled, then
 *             DATA_TYPE only when the session type is A or B (:3547-3559); one printed line per row, no grouping
 * so a filled Book box changes the rows of the print but never its opening, and two rows of one voucher stay two lines.
 */
(RUN ? describe : describe.skip)('Cash Bank print data on the database (BtnPrint_Click)', () => {
  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(FROZEN);
    await wipe();
    await seed();
  });
  afterAll(async () => {
    vi.useRealTimers();
    await wipe();
    await owner.$disconnect();
    await runtime.$disconnect();
  });

  const print = (
    query: Record<string, string | undefined> = {},
    over: Partial<CashBankScope> = {},
  ) =>
    cashBankPrintData(runtime, scope(over), {
      partyCode: '00001',
      fromDate: FROM,
      toDate: TO,
      ...query,
    });
  const lines = (data: Awaited<ReturnType<typeof print>>) =>
    data.records.map((r) => [r.vchNo, r.date, r.counterName, r.drAmt, r.crAmt, r.desc]);

  it("lists the session year's records one by one, by date and number, with the counter account's name", async () => {
    const data = await print();
    expect(data.account).toEqual({ acCode: '00001', acName: 'CASH ON HAND' });
    expect(data.openingNet).toBe(700);
    expect(lines(data)).toEqual([
      ['00003', '2024-04-12', 'ALPHA PARTY', 0, 250, 'ADVANCE'],
      ['00004', '2024-04-12', 'BETA SUPPLIER', 100, 0, ''],
      ['00010', '2024-04-13', 'ALPHA PARTY', 0, 11, ''],
      // The print names the counter account (AC_MAST_LEDR.AC_NAME), not the voucher's party the grid shows.
      ['00005', '2024-04-15', 'SALES A/C', 0, 500, ''],
      ['00006', '2024-04-16', 'PURCHASE A/C', 75.5, 0, ''],
      ['00008', '2024-04-18', 'ALPHA PARTY', 0, 0, ''],
    ]);
    expect(data.records[0]).toMatchObject({ vchType: 'RCT' });
  });

  it('reads its opening without the Book box, which only narrows the records (:3541, :3548-3551)', async () => {
    // Book 002 holds the account's Dr 300 before From, so the grid's opening for that book is Dr 300; the print's
    // opening is the whole account, Cr 700, and its records are the book's own.
    const data = await print({ bookCode: '002' });
    expect(data.openingNet).toBe(700);
    expect(data.book).toEqual({ coBook: '002', bookName: 'CASH PAYMENT' });
    expect(lines(data)).toEqual([['00004', '2024-04-12', 'BETA SUPPLIER', 100, 0, '']]);
    expect((await run({ partyCode: '00001', bookCode: '002' })).opening.net).toBe(-300);
  });

  it('filters the records by Data Type only for A and B, and never the opening (:3552-3559)', async () => {
    const b = await print({}, { dataType: 'B' });
    expect(b.records.map((r) => r.vchNo)).toEqual(['00010']);
    expect(b.openingNet).toBe(700);
    // A blank DATA_TYPE reads as A (reportDataType.ts), so the SALES row written without one is an A row.
    const a = await print({}, { dataType: 'A' });
    expect(a.records.map((r) => r.vchNo)).toEqual(['00003', '00004', '00005', '00006', '00008']);
    expect((await print({}, { dataType: 'C' })).records).toHaveLength(6);
  });

  it("prints the session year's records only (CO_YEAR, :3547), and counts earlier years in the opening", async () => {
    await leg({ book: '001', vch: '00012', date: '2024-04-13', cr: 5000, year: '2023-2024' });
    await leg({ book: '001', vch: '00013', date: '2024-03-30', cr: 20, year: '2023-2024' });
    try {
      const data = await print();
      expect(data.records.map((r) => r.vchNo)).not.toContain('00012');
      expect(data.openingNet).toBe(720);
    } finally {
      await exec(
        TENANT,
        `DELETE FROM "AC_DATA" WHERE tenant_id=$1 AND "VCH_NO" IN ('00012','00013')`,
        TENANT,
      );
    }
  });

  it('prints each AC_DATA row of one voucher and counter account as a line of its own', async () => {
    // AC_DATA keeps one key per row (the unique (tenant_id, LEDR_KEY) index), so two legs of a voucher to one counter
    // account are two rows, and two printed lines, each with its own description and amount.
    await leg({ book: '001', vch: '00014', date: '2024-04-14', cr: 100, desc: 'FIRST' });
    await leg({ book: '001', vch: '00014', date: '2024-04-14', cr: 50, desc: 'SECOND' });
    try {
      const data = await print();
      expect(data.records.filter((r) => r.vchNo === '00014').map((r) => [r.crAmt, r.desc])).toEqual(
        [
          [100, 'FIRST'],
          [50, 'SECOND'],
        ],
      );
    } finally {
      await exec(TENANT, `DELETE FROM "AC_DATA" WHERE tenant_id=$1 AND "VCH_NO"='00014'`, TENANT);
    }
  });

  it('never reads another location or tenant, nor a carried opening', async () => {
    const data = await print();
    expect(data.records.map((r) => r.vchNo)).not.toContain('00090');
    expect(data.records.map((r) => r.vchNo)).not.toContain('00000');
    const other = await cashBankPrintData(runtime, scope({ tenantId: OTHER_TENANT }), {
      partyCode: '00001',
      fromDate: FROM,
      toDate: TO,
    });
    expect(other.records.map((r) => r.crAmt)).toEqual([123456]);
  });

  it('prints an empty list for From after To and refuses what the screen refuses', async () => {
    expect((await print({ fromDate: '2024-04-20', toDate: '2024-04-10' })).records).toEqual([]);
    await expect(print({ partyCode: 'NOPE' })).rejects.toMatchObject({
      code: 'account-not-found',
      statusCode: 404,
    });
    await expect(print({ bookCode: '999' })).rejects.toMatchObject({
      code: 'book-not-found',
      statusCode: 404,
    });
  });
});
