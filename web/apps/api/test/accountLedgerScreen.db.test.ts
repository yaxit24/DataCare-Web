import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { strFromU8, unzipSync } from 'fflate';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import {
  accountLedgerDefaults,
  accountLedgerReport,
  parseAccountLedgerQuery,
} from '../src/modules/reports/accountLedgerReport.js';
import { reportPdfHtml } from '../src/modules/reports/reportPdf.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * The Ledger Report screen's data (desktop RP_LEDR), WP-R1, over HTTP on the isolated database with forced RLS:
 * the Op Balance row (B111), the voucher's first remark (U115), the form defaults (U07), the account selectors and
 * the summary's date window (G50), and the voucher zoom (G51). Expected figures are written by hand from the rows
 * seeded below and the desktop arithmetic (RP_LEDR.cs), never from the web output.
 *
 * The clock is pinned (testing.md section 8.5): the fiscal year is the literal 2026-2027, seeded with the day pinned
 * to 1 December 2026, and every date the report derives from "today" is read with the clock frozen at a literal
 * instant, so no assertion moves with the day the suite runs.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'ac-ledger-screen-db';
const PASSWORD = 'Account-Ledger-Screen!2026';
const SECRET = 'account-ledger-screen-test-signing-secret-over-32-chars';
const LOGIN = 'ledger-scr-rdr';
const YEAR = '2026-2027';
const PRIOR_YEAR = '2025-2026';
/** 10:30 on 1 December 2026 in India: the business day is 2026-12-01. */
const TODAY = new Date('2026-12-01T05:00:00.000Z');
/** 00:53 on 1 December 2026 in India, still 30 November in UTC: the business day is already 2026-12-01 (B37). */
const JUST_AFTER_MIDNIGHT = new Date('2026-11-30T19:23:45.000Z');
const SCOPE = { tenantId, coCode: '01', lcCode: '01', coYear: YEAR };

/** Run `fn` with only the Date clock frozen at `instant` (database and driver timers keep running). */
async function at<T>(instant: Date, fn: () => Promise<T>): Promise<T> {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(instant);
  try {
    return await fn();
  } finally {
    vi.useRealTimers();
  }
}

/** Today in the shop for a real moment, by an independent route (Intl in the business zone, B37). */
const shopDay = (instant = new Date()): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(instant);

(enabled ? describe : describe.skip)('RP_LEDR ledger screen data (WP-R1)', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  let app: FastifyInstance;
  let cookie = '';
  const exec = (sql: string, ...params: unknown[]) => owner.$executeRawUnsafe(sql, ...params);
  const get = (url: string) => app.inject({ method: 'GET', url, headers: { cookie } });
  const wipeTenant = async (tid: string) => {
    const rows: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
      `SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    for (const row of rows)
      await owner.$executeRawUnsafe(`DELETE FROM "${row.table_name}" WHERE tenant_id=$1`, tid);
  };

  // AC_MAST header rows, parties by default. The default master differs from THETA (A700) in every filterable column.
  const seedAccount = (acCode: string, name: string, extra: Record<string, string> = {}) =>
    exec(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR","AC_CITY","AC_MOBILE","AC_REF_NAME","AC_AREA","AC_STATE","AC_KHATA_NO","AC_TYPE","AC_REF_CODE","AC_MAIN_GR")
       VALUES($1,'01','01',$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
      tenantId,
      acCode,
      name,
      extra.gr ?? 'DEBTOR',
      extra.city ?? 'RAJKOT',
      extra.mobile ?? '9000000001',
      extra.refName ?? null,
      extra.area ?? 'WARD1',
      extra.state ?? 'GJ',
      extra.khata ?? '10',
      extra.type ?? 'C',
      extra.refCode ?? null,
      // A party (main group below '3', BtmSchm.cs:2768-2786) keeps its history across years; an income or expense
      // account counts the session year only (B126, acDataScope).
      extra.mainGr ?? '1',
    );

  let ledrSeq = 0;
  // One AC_DATA leg. LEDR_KEY is unique per tenant (schema), so every row carries its own key.
  const seedLeg = (
    acCode: string,
    opts: {
      year?: string;
      book?: string;
      bookName?: string;
      vchNo: string;
      date: string;
      entry?: string;
      cr?: number;
      dr?: number;
      itType?: 'G' | 'S';
      sign?: '+' | '-';
      fine?: number;
      ldCode?: string;
    },
  ) => {
    ledrSeq += 1;
    return exec(
      `INSERT INTO "AC_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_TYPE",
         "VCH_DATE","LEDR_KEY","BOOK_NAME","AC_CODE","LD_CODE","CR_AMT","DR_AMT","IT_TYPE","SIGN","FINE_WT","ENTRY_TIME","DATA_TYPE")
       VALUES($1,'01','01',$2,$3,$4,'SAL',$5::date,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::timestamp,'A')`,
      tenantId,
      opts.year ?? YEAR,
      opts.book ?? 'SL',
      opts.vchNo,
      opts.date,
      `${tenantId}-K${ledrSeq}`,
      opts.bookName ?? 'SALES',
      acCode,
      opts.ldCode ?? null,
      opts.cr ?? 0,
      opts.dr ?? 0,
      opts.itType ?? null,
      opts.sign ?? null,
      opts.fine ?? null,
      opts.entry ?? `${opts.date} 09:00:00`,
    );
  };
  const seedRemark = (year: string, vchNo: string, srNo: number, text: string) =>
    exec(
      `INSERT INTO "REMARK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_REMARK")
       VALUES($1,'01','01',$2,'SL',$3,$4,$5)`,
      tenantId,
      year,
      vchNo,
      srNo,
      text,
    );

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    // The literal days below are the shop's in India, whatever zone the machine configures (B37).
    vi.stubEnv('BUSINESS_TIME_ZONE', 'Asia/Kolkata');
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipeTenant(tenantId);
    // seedCompany opens the fiscal year around today: with the day pinned that year is the literal 2026-2027.
    await at(TODAY, () => seedCompany(runtime, tenantId, '01'));

    // ALPHA: before 2024-04-03 Cr 100 - Dr 140 = Dr 40; three fine legs inside the period.
    await seedAccount('A100', 'ALPHA', { refName: 'REF ONE', khata: '11' });
    await seedLeg('A100', { vchNo: '00001', date: '2024-04-01', cr: 100 });
    await seedLeg('A100', { vchNo: '00002', date: '2024-04-02', dr: 140 });
    await seedLeg('A100', {
      vchNo: '00003',
      date: '2024-04-03',
      itType: 'G',
      sign: '+',
      fine: 2.5,
    });
    await seedLeg('A100', {
      vchNo: '00004',
      date: '2024-04-04',
      itType: 'G',
      sign: '-',
      fine: 0.75,
    });
    await seedLeg('A100', {
      vchNo: '00005',
      date: '2024-04-05',
      itType: 'S',
      sign: '-',
      fine: 6.25,
    });

    // DELTA: voucher SL/00020 has two legs (Dr 50, Cr 10). Its remarks come in SR_NO order and the desktop shows the
    // first one (RP_LEDR.cs:6894, :7178-7181); a remark of the same book and number in ANOTHER year sorts first by
    // SR_NO and must not be picked.
    await seedAccount('A400', 'DELTA');
    await seedLeg('A400', {
      vchNo: '00020',
      date: '2024-04-10',
      dr: 50,
      itType: 'G',
      sign: '-',
      fine: 0.5,
      ldCode: 'A100',
    });
    await seedLeg('A400', {
      vchNo: '00020',
      date: '2024-04-10',
      cr: 10,
      itType: 'G',
      sign: '+',
      fine: 0.1,
      ldCode: 'A100',
    });
    await seedRemark(YEAR, '00020', 1, 'first note');
    await seedRemark(YEAR, '00020', 2, 'second note');
    await seedRemark('1999-2000', '00020', 0, 'other year note');

    // ZETA (B111): a Cr 1,234.00 / gold Cr 8.370 balance from before the period and one in-period Cr 1,965.50 leg.
    await seedAccount('A600', 'ZETA');
    await seedLeg('A600', { vchNo: '00040', date: '2024-03-20', cr: 1234 });
    await seedLeg('A600', {
      vchNo: '00041',
      date: '2024-03-21',
      itType: 'G',
      sign: '+',
      fine: 8.37,
    });
    await seedLeg('A600', { vchNo: '00042', date: '2024-04-15', cr: 1965.5 });

    // THETA (G50): differs from the default master in every filterable column.
    await seedAccount('A700', 'THETA', {
      gr: 'CREDITOR',
      city: 'SURAT',
      area: 'WARD2',
      state: 'MH',
      khata: '20',
      type: 'B',
      refCode: 'A100',
      refName: 'REF TWO',
    });
    await seedLeg('A700', { vchNo: '00050', date: '2024-04-20', dr: 10 });

    // KAPPA (G50): one leg before the year opening 2026-04-01, one between it and the pinned today 2026-12-01 and one
    // after today. The desktop summary reads up to today, and "Opning Balance" reads what precedes the year opening.
    await seedAccount('A900', 'KAPPA');
    await seedLeg('A900', { vchNo: '00060', date: '2026-03-31', dr: 11 });
    await seedLeg('A900', { vchNo: '00061', date: '2026-11-30', dr: 13 });
    await seedLeg('A900', { vchNo: '00062', date: '2026-12-15', dr: 17 });

    // LAMBDA (U115): voucher SL/00099 exists in two years with different first remarks; MU: one voucher number with
    // two entry times in one year (the desktop's voucher summary separates them by ENTRY_TIME, RP_LEDR.cs:7716).
    await seedAccount('A950', 'LAMBDA');
    await seedLeg('A950', { year: PRIOR_YEAR, vchNo: '00099', date: '2025-10-01', dr: 10 });
    await seedLeg('A950', { vchNo: '00099', date: '2026-10-01', dr: 20 });
    await seedRemark(PRIOR_YEAR, '00099', 1, 'note of 2025');
    await seedRemark(YEAR, '00099', 1, 'note of 2026');
    await seedAccount('A960', 'MU');
    await seedLeg('A960', {
      vchNo: '00098',
      date: '2026-10-02',
      entry: '2026-10-02 09:00:00',
      dr: 5,
    });
    await seedLeg('A960', {
      vchNo: '00098',
      date: '2026-10-02',
      entry: '2026-10-02 11:30:00',
      dr: 6,
    });

    // City, Area and State lists of the form (RP_LEDR.cs:4476-4543) come from the masters above.
    await exec(
      `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
       VALUES($1,'01',$2,$3,'USER','N','N','Y','N')`,
      tenantId,
      LOGIN,
      await hashPassword(PASSWORD),
    );
    await exec(
      `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
       VALUES($1,'01','01',$2,'Report','Ledger Report','Y','N','N','Y')`,
      tenantId,
      LOGIN,
    );

    app = await buildApp({ prisma: runtime, secret: SECRET, secureCookies: false });
    const response = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: { 'x-tenant-id': tenantId },
      payload: { coCode: '01', lcCode: '01', coYear: YEAR, loginName: LOGIN, password: PASSWORD },
    });
    expect(response.statusCode, response.body).toBe(200);
    const value = response.headers['set-cookie'];
    cookie = (Array.isArray(value) ? value : [value ?? ''])
      .map((part) => part.split(';', 1)[0])
      .join('; ');
  }, 120_000);

  afterAll(async () => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    if (app) await app.close();
    if (owner) await wipeTenant(tenantId);
    if (runtime) await runtime.$disconnect();
    if (owner) await owner.$disconnect();
  });

  it('detail opens with an Op Balance row and the footer counts the opening (B111, RP_LEDR.cs:7023-7083, :7197-7231)', async () => {
    // ALPHA before 2024-04-03: Cr 100 - Dr 140 = Dr 40; gold and silver 0. The period holds three fine legs.
    const res = await get(
      `/reports/account-ledger?view=detail&acCode=A100&fromDate=2024-04-03&toDate=2024-04-30&coYear=${YEAR}`,
    );
    expect(res.statusCode, res.body).toBe(200);
    const body = res.json();
    expect(body.rows).toHaveLength(4);
    // Row 1 is the Op Balance row: Sr 1, Book "Op Balance", Dr 40, Bal -40 Dr; no voucher, date or party.
    expect(body.rows[0]).toMatchObject({
      srNo: 1,
      bookName: 'Op Balance',
      isOpening: true,
      vchNo: null,
      date: null,
      party: null,
      drAmt: 40,
      crAmt: 0,
      balAmt: -40,
      amtSide: 'Dr',
      balGold: 0,
      goldSide: '',
    });
    // The first voucher is Sr 2 and carries the opening in its running balance (money stays Dr 40).
    expect(body.rows[1]).toMatchObject({
      srNo: 2,
      vchNo: '00003',
      crGold: 2.5,
      balAmt: -40,
      balGold: 2.5,
      goldSide: 'Cr',
    });
    expect(body.rows[2]).toMatchObject({ srNo: 3, drGold: 0.75, balGold: 1.75, goldSide: 'Cr' });
    expect(body.rows[3]).toMatchObject({ srNo: 4, drSilver: 6.25, balSilver: -6.25 });
    expect(body.rows[3].silverSide).toBe('Dr');
    // Footer: Dr/Cr totals include the opening row (Dr 40), the balance is the closing.
    expect(body.totals).toMatchObject({
      drAmt: 40,
      crAmt: 0,
      balAmt: 40,
      amtSide: 'Dr',
      drGold: 0.75,
      crGold: 2.5,
      balGold: 1.75,
      goldSide: 'Cr',
      drSilver: 6.25,
      crSilver: 0,
      balSilver: 6.25,
      silverSide: 'Dr',
    });
    expect(body.opening.amount).toBe(-40);
    expect(body.closing).toEqual({ amount: -40, goldFine: 1.75, silverFine: -6.25 });
  });

  it('the Mac QA footer case: an opening Cr 1,234.00 / gold 8.370 is in the totals (B111)', async () => {
    // Period Cr 1,965.50 only. Before the fix the footer read Cr 1,965.50 and gold 0.
    const detail = await get(
      `/reports/account-ledger?view=detail&acCode=A600&fromDate=2024-04-01&toDate=2024-04-30&coYear=${YEAR}`,
    );
    expect(detail.statusCode, detail.body).toBe(200);
    const d = detail.json();
    expect(d.rows).toHaveLength(2);
    expect(d.rows[0]).toMatchObject({
      bookName: 'Op Balance',
      crAmt: 1234,
      drAmt: 0,
      crGold: 8.37,
      balAmt: 1234,
      amtSide: 'Cr',
    });
    expect(d.rows[1]).toMatchObject({ srNo: 2, vchNo: '00042', crAmt: 1965.5, balAmt: 3199.5 });
    expect(d.totals).toMatchObject({
      crAmt: 3199.5,
      drAmt: 0,
      balAmt: 3199.5,
      amtSide: 'Cr',
      crGold: 8.37,
      balGold: 8.37,
      goldSide: 'Cr',
    });
    // The Voucher Summary view does the same (RP_LEDR.cs:7841-7900, :7994-8040).
    const vs = await get(
      `/reports/account-ledger?view=voucher-summary&acCode=A600&fromDate=2024-04-01&toDate=2024-04-30&coYear=${YEAR}`,
    );
    expect(vs.statusCode, vs.body).toBe(200);
    const v = vs.json();
    expect(v.rows[0]).toMatchObject({ bookName: 'Op Balance', isOpening: true, crAmt: 1234 });
    expect(v.rows[1]).toMatchObject({ srNo: 2, vchNo: '00042', balAmt: 3199.5 });
    expect(v.totals).toMatchObject({ crAmt: 3199.5, balAmt: 3199.5, crGold: 8.37 });
  });

  it('Voucher Summary has no Party Name in its rows, CSV, Excel or PDF; Ledger Detail keeps it (U234, RP_LEDR.cs:7759-7760, :6932)', async () => {
    // DGV_VCH_FILL adds "Party Name" and sets Columns[5].Visible = false (:7759-7760): the summary groups one voucher
    // per row on the account itself, so the column never shows. DGV_DETL_FILL keeps it visible, width 200 (:6932-6933),
    // as the counter account of each line. DELTA's voucher SL/00020 posts against ALPHA, so the Detail names it.
    const query = (view: string, account: string) =>
      `view=${view}&acCode=${account}&fromDate=2024-04-01&toDate=2024-04-30&coYear=${YEAR}`;
    const detail = (await get(`/reports/account-ledger?${query('detail', 'A400')}`)).json();
    expect(detail.rows.length).toBeGreaterThan(0);
    for (const row of detail.rows) expect(Object.keys(row), 'detail row').toContain('party');
    expect(detail.rows.map((r: any) => r.party)).toContain('ALPHA');

    // The Op Balance row of the Voucher Summary is a row too: ZETA opens with Cr 1,234.00 before 2024-04-01.
    for (const account of ['A400', 'A600']) {
      const summary = (
        await get(`/reports/account-ledger?${query('voucher-summary', account)}`)
      ).json();
      expect(summary.rows.length, account).toBeGreaterThan(0);
      for (const row of summary.rows)
        expect(Object.keys(row), `${account} row`).not.toContain('party');
    }

    // CSV: the header row lists the columns of the view.
    const header = (csv: string) =>
      csv
        .replace(/^\uFEFF/, '')
        .split('\n')[0]!
        .split(',');
    const csvOf = async (view: string) =>
      (await get(`/reports/account-ledger/export.csv?${query(view, 'A400')}`)).body;
    expect(header(await csvOf('detail'))).toContain('party');
    expect(header(await csvOf('voucher-summary'))).not.toContain('party');
    expect(header(await csvOf('voucher-summary'))).toContain('remark');

    // Excel: the captions of the sheet are in the shared strings.
    const captions = async (view: string) => {
      const res = await app.inject({
        method: 'GET',
        url: `/reports/account-ledger/export.xlsx?${query(view, 'A400')}`,
        headers: { cookie },
      });
      expect(res.statusCode, res.body).toBe(200);
      return strFromU8(unzipSync(new Uint8Array(res.rawPayload))['xl/sharedStrings.xml']!);
    };
    expect(await captions('detail')).toContain('>Party<');
    const summaryCaptions = await captions('voucher-summary');
    expect(summaryCaptions).not.toContain('>Party<');
    expect(summaryCaptions).toContain('>Remark<');

    // PDF: the generic report page takes its columns from the keys of the rows it is given.
    const pdfColumns = (result: unknown) =>
      [
        ...reportPdfHtml({
          company: 'ACME',
          title: 'Account Ledger',
          coYear: YEAR,
          result,
          printedAt: TODAY,
        }).matchAll(/<th[^>]*>([^<]*)<\/th>/g),
      ].map((m) => m[1]);
    expect(pdfColumns(detail)).toContain('party');
    const summary = (
      await get(`/reports/account-ledger?${query('voucher-summary', 'A400')}`)
    ).json();
    expect(pdfColumns(summary)).not.toContain('party');
    expect(pdfColumns(summary)).toContain('remark');
  });

  it('no Op Balance row when nothing precedes From (RP_LEDR.cs:7023, the six magnitudes are zero)', async () => {
    const res = await get(`/reports/account-ledger?view=detail&acCode=A400&coYear=${YEAR}`);
    expect(res.statusCode, res.body).toBe(200);
    const rows = res.json().rows;
    expect(rows.some((r: any) => r.isOpening)).toBe(false);
    expect(rows[0]).toMatchObject({ srNo: 1, vchNo: '00020' });
    // The exports read the same rows, so the Op Balance row is in them too (screen and exports never disagree).
    const csv = await get(
      `/reports/account-ledger/export.csv?view=detail&acCode=A600&fromDate=2024-04-01&coYear=${YEAR}`,
    );
    expect(csv.statusCode, csv.body).toBe(200);
    expect(csv.body).toContain('Op Balance');
  });

  it('a voucher shows its first remark by SR_NO, not every remark and not another year (U115, RP_LEDR.cs:6894, :7178-7181)', async () => {
    // SL/00020 has remarks 1 'first note', 2 'second note' and a 1999-2000 remark with SR_NO 0 (sorts first).
    for (const view of ['detail', 'voucher-summary']) {
      const res = await get(`/reports/account-ledger?view=${view}&acCode=A400&coYear=${YEAR}`);
      expect(res.statusCode, res.body).toBe(200);
      const rows = res.json().rows;
      expect(rows.length, view).toBeGreaterThan(0);
      for (const row of rows) expect(row.remark, view).toBe('first note');
    }
  });

  it('Voucher Summary keeps a voucher number used in two years apart, each with its own first remark (U115)', async () => {
    // SL/00099 is Dr 10 in 2025-2026 (remark 'note of 2025') and Dr 20 in 2026-2027 ('note of 2026'). One group per
    // voucher means one row per year: the same book and number in another year is another voucher.
    const res = await get(
      `/reports/account-ledger?view=voucher-summary&acCode=A950&fromDate=2025-04-01&toDate=2026-12-01&coYear=${YEAR}`,
    );
    expect(res.statusCode, res.body).toBe(200);
    const rows = res.json().rows.filter((r: any) => !r.isOpening);
    expect(rows.map((r: any) => [r.vchNo, r.drAmt, r.remark])).toEqual([
      ['00099', 10, 'note of 2025'],
      ['00099', 20, 'note of 2026'],
    ]);
    expect(res.json().totals).toMatchObject({ drAmt: 30 });
    // The Ledger Detail does the same: one line per leg, each with the remark of its own year.
    const detail = await get(
      `/reports/account-ledger?view=detail&acCode=A950&fromDate=2025-04-01&toDate=2026-12-01&coYear=${YEAR}`,
    );
    expect(detail.json().rows.map((r: any) => [r.drAmt, r.remark])).toEqual([
      [10, 'note of 2025'],
      [20, 'note of 2026'],
    ]);
  });

  it('Voucher Summary separates one voucher number by ENTRY_TIME, as the desktop groups it (RP_LEDR.cs:7716)', async () => {
    const res = await get(
      `/reports/account-ledger?view=voucher-summary&acCode=A960&fromDate=2026-10-01&toDate=2026-10-31&coYear=${YEAR}`,
    );
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().rows.map((r: any) => [r.vchNo, r.drAmt])).toEqual([
      ['00098', 5],
      ['00098', 6],
    ]);
  });

  it('Date is the day the entry was made, not the voucher date (RP_LEDR.cs:7097, :7915, RLD-036)', async () => {
    await seedAccount('A971', 'NU');
    await seedLeg('A971', {
      date: '2026-10-05',
      entry: '2026-10-09 09:00:00',
      book: 'S1',
      vchNo: '00001',
      dr: 700,
    });
    for (const view of ['detail', 'voucher-summary']) {
      const res = await get(
        `/reports/account-ledger?view=${view}&acCode=A971&fromDate=2026-10-01&toDate=2026-10-06&coYear=${YEAR}`,
      );
      expect(res.statusCode, res.body).toBe(200);
      expect(
        res.json().rows.map((r: any) => r.date),
        view,
      ).toEqual(['2026-10-09']);
    }
  });

  it('Book shows the name of the book, not its family (B.BOOK_NAME, RP_LEDR.cs:6889, :7716)', async () => {
    // Two sales books of one shop: AC_DATA keeps the family SALES for both, BOOK_DATA the two names.
    await seedAccount('A970', 'NU');
    for (const [code, name] of [
      ['S1', 'RETAIL BILL'],
      ['S2', 'ESTIMATE BILL'],
    ])
      await exec(
        `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","MAIN_BOOK") VALUES($1,'01','01',$2,$3,'SALES')`,
        tenantId,
        code,
        name,
      );
    const at9 = { date: '2026-10-05', entry: '2026-10-05 09:00:00' };
    await seedLeg('A970', { ...at9, book: 'S1', vchNo: '00001', dr: 700 });
    await seedLeg('A970', { ...at9, book: 'S2', vchNo: '00002', cr: 200 });
    for (const view of ['detail', 'voucher-summary']) {
      const res = await get(
        `/reports/account-ledger?view=${view}&acCode=A970&fromDate=2026-10-01&toDate=2026-10-31&coYear=${YEAR}`,
      );
      expect(res.statusCode, res.body).toBe(200);
      // One entry time, so the name of the book sorts the lines (ORDER BY ENTRY_TIME, BOOK_NAME, VCH_NO).
      expect(
        res.json().rows.map((r: any) => [r.bookName, r.balAmt, r.amtSide]),
        view,
      ).toEqual([
        ['ESTIMATE BILL', 200, 'Cr'],
        // 200 - 700 = 500 Dr. Ledger Detail keeps the sign (:7122), Voucher Summary writes Math.Abs (:7926).
        ['RETAIL BILL', view === 'detail' ? -500 : 500, 'Dr'],
      ]);
      // From after To: the opening line only, no refusal (:6887-6889).
      const back = await get(
        `/reports/account-ledger?view=${view}&acCode=A970&fromDate=2026-10-31&toDate=2026-10-01&coYear=${YEAR}`,
      );
      expect(back.statusCode, back.body).toBe(200);
      expect(back.json().rows).toHaveLength(1);
      expect(back.json().rows[0]).toMatchObject({ isOpening: true, drAmt: 500, amtSide: 'Dr' });
    }
  });

  it('the Khata and Ref by helps list what the boxes filter by, every row (RP_LEDR.cs:9277-9317, :9509-9550)', async () => {
    const help = async (entity: string) => (await get(`/lookup/${entity}?q=&help=Y`)).json();
    const khata = await help('ledger-khata');
    // Every account with a Khata number, by the number: 10 (the default master) before 11 and 20.
    expect(khata.map((r: any) => r.code)).toEqual([...khata.map((r: any) => r.code)].sort());
    expect(khata.at(-1)).toMatchObject({ code: '20', name: 'THETA', AC_CITY: 'SURAT' });
    // Only THETA has a reference, ALPHA: the help lists ALPHA alone, not every account.
    expect(await help('ledger-refs')).toEqual([
      { code: 'A100', name: 'ALPHA', address: '', AC_CITY: 'RAJKOT', AC_MOBILE: '9000000001' },
    ]);
  });

  it('the files hold the columns of the grids, hidden ones included (RP_LEDR.cs:3568-3960; RLD-071)', async () => {
    // The captions of the sheet: its first row's cells, read from the shared strings.
    const heads = async (q: string) => {
      const res = await get(`/reports/account-ledger/export.xlsx?${q}`);
      expect(res.statusCode, res.body).toBe(200);
      const files = unzipSync(new Uint8Array(res.rawPayload));
      const strings = [
        ...strFromU8(files['xl/sharedStrings.xml']!).matchAll(/<si>.*?<t[^>]*>([^<]*)<\/t>/gs),
      ].map((m) => m[1]!);
      const first = /<row [^>]*>(.*?)<\/row>/s.exec(strFromU8(files['xl/worksheets/sheet1.xml']!))!;
      return [...first[1]!.matchAll(/<v>(\d+)<\/v>/g)].map((m) => strings[Number(m[1])]);
    };
    expect(await heads('view=summary')).toEqual(
      expect.arrayContaining(['Address', 'City', 'Khata No', 'Ref By']),
    );
    const detail = await heads('view=detail&acCode=A100&fromDate=2024-04-01&toDate=2024-04-30');
    expect(detail).toContain('Bill');
    // Money, gold and silver each have their Cr/Dr side.
    expect(detail.filter((h) => h === 'Cr/Dr')).toHaveLength(3);
  });

  it('defaults: From is the session year opening, To is today in the shop (RP_LEDR.cs:4595-4596, U07)', async () => {
    // Read with the clock frozen: 10:30 on 1 December 2026 in India.
    const d = await at(TODAY, () => accountLedgerDefaults(runtime, SCOPE));
    expect(d).toMatchObject({
      fromDate: '2026-04-01',
      toDate: '2026-12-01',
      metalType: 'G',
      voucherSummary: false,
      // The City / Area / State drop-downs list the distinct non-blank values of the company's accounts
      // (RP_LEDR.cs:4476-4543), here the masters seeded above, sorted.
      cities: ['RAJKOT', 'SURAT'],
      areas: ['WARD1', 'WARD2'],
      states: ['GJ', 'MH'],
    });
    // Report Total Show (CO_SET_NEW.RPT_TOT_SHOW): Y stands the list on its last line (RP_LEDR.cs:5039; RLD-051).
    expect(d.lastLine).toBe(false);
    const show = (value: string | null) =>
      owner.$executeRawUnsafe(
        `INSERT INTO "CO_SET_NEW"(tenant_id,"CO_CODE","RPT_TOT_SHOW") VALUES($1,$2,$3)
         ON CONFLICT (tenant_id,"CO_CODE") DO UPDATE SET "RPT_TOT_SHOW"=EXCLUDED."RPT_TOT_SHOW"`,
        SCOPE.tenantId,
        SCOPE.coCode,
        value,
      );
    await show('Y');
    expect((await accountLedgerDefaults(runtime, SCOPE)).lastLine).toBe(true);
    await show(null);
    // 00:53 in India is still the previous day in UTC: the shop's day is already 1 December (B37).
    const late = await at(JUST_AFTER_MIDNIGHT, () => accountLedgerDefaults(runtime, SCOPE));
    expect(late.toDate).toBe('2026-12-01');
  });

  it('the defaults route answers the same From and the shop day (the day is read around the call, so a midnight cannot flip it)', async () => {
    const before = shopDay();
    const res = await get('/reports/account-ledger/defaults');
    const after = shopDay();
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json().fromDate).toBe('2026-04-01');
    expect([before, after]).toContain(res.json().toDate);
    expect(res.json().cities).toEqual(['RAJKOT', 'SURAT']);
  });

  it('the defaults route has an empty query schema: a stray field never reaches the handler', async () => {
    const plain = await get('/reports/account-ledger/defaults');
    expect(plain.statusCode).toBe(200);
    // The schema compiler removes what the schema does not name, so scope fields in the query change nothing: the
    // session decides the company, location and year.
    for (const stray of ['x=1', 'coYear=2020-2021', 'lcCode=02', 'coCode=02']) {
      const res = await get(`/reports/account-ledger/defaults?${stray}`);
      expect(res.statusCode, stray).toBe(200);
      expect(res.json().fromDate, stray).toBe(plain.json().fromDate);
      expect(res.json().cities, stray).toEqual(plain.json().cities);
    }
  });

  it('defaults follow the company: metal type S (RP_LEDR.cs:4557) and LDR_SUMM = Y (:4546)', async () => {
    await exec(
      `UPDATE "CO_MAST" SET "METAL_TYPE"='S' WHERE tenant_id=$1 AND "CO_CODE"='01'`,
      tenantId,
    );
    await exec(
      `UPDATE "CO_SET" SET "LDR_SUMM"='Y' WHERE tenant_id=$1 AND "CO_CODE"='01'`,
      tenantId,
    );
    try {
      const d = (await get('/reports/account-ledger/defaults')).json();
      expect(d.metalType).toBe('S');
      expect(d.voucherSummary).toBe(true);
    } finally {
      await exec(
        `UPDATE "CO_MAST" SET "METAL_TYPE"=NULL WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        tenantId,
      );
      await exec(
        `UPDATE "CO_SET" SET "LDR_SUMM"='N' WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        tenantId,
      );
    }
  });

  it('summary selectors: Type, Ac Group, Khata, Ref by, City, Area and State narrow the accounts (RP_LEDR.cs:6408-6426, G50)', async () => {
    const codes = async (query: string): Promise<string[]> => {
      const res = await get(`/reports/account-ledger?view=summary${query}&coYear=${YEAR}`);
      expect(res.statusCode, res.body).toBe(200);
      return res
        .json()
        .rows.map((r: any) => r.acCode)
        .sort();
    };
    // THETA (A700) is the only account that differs from the default master in each column.
    expect(await codes('&accountType=B')).toEqual(['A700']);
    expect(await codes('&accountGroup=CREDITOR')).toEqual(['A700']);
    expect(await codes('&khataNo=20')).toEqual(['A700']);
    expect(await codes('&refAccount=A100')).toEqual(['A700']);
    expect(await codes('&city=SURAT')).toEqual(['A700']);
    expect(await codes('&area=WARD2')).toEqual(['A700']);
    expect(await codes('&state=MH')).toEqual(['A700']);
    // The selectors combine with AND, and one that matches nothing leaves an empty grid.
    expect(await codes('&accountType=B&city=SURAT&state=MH')).toEqual(['A700']);
    expect(await codes('&accountType=B&city=RAJKOT')).toEqual([]);
    // Without a selector the other accounts are there.
    expect((await codes('')).length).toBeGreaterThan(3);
  });

  it('the summary reads every leg up to TODAY and ignores the From and To boxes (RP_LEDR.cs:6417, :6426 A.VCH_DATE <= MsSysDate)', async () => {
    // KAPPA (A900): Dr 11 on 2026-03-31, Dr 13 on 2026-11-30, Dr 17 on 2026-12-15. Today is 2026-12-01.
    const kappa = async (query: string) =>
      at(TODAY, async () => {
        const result = await accountLedgerReport(
          runtime,
          SCOPE,
          parseAccountLedgerQuery({ view: 'summary', ...parseQuery(query) }),
        );
        return result.rows.find((r: any) => r.acCode === 'A900') as any;
      });
    expect((await kappa(''))?.drAmt).toBe(24);
    // The operator's dates do not move the summary: neither a To before the legs nor a From after them.
    expect((await kappa('toDate=2026-06-30'))?.drAmt).toBe(24);
    expect((await kappa('fromDate=2026-12-01&toDate=2026-12-31'))?.drAmt).toBe(24);
    // The day moves it: a day later the 2026-12-15 leg is still in the future, on 16 December it is in.
    const later = await at(new Date('2026-12-16T05:00:00.000Z'), async () => {
      const result = await accountLedgerReport(
        runtime,
        SCOPE,
        parseAccountLedgerQuery({ view: 'summary' }),
      );
      return result.rows.find((r: any) => r.acCode === 'A900') as any;
    });
    expect(later.drAmt).toBe(41);
  });

  it('Opning Balance lists what precedes the year opening 2026-04-01 and ignores a typed From (RP_LEDR.cs:6408 A.VCH_DATE < MOp_dt)', async () => {
    const kappa = async (query: string) =>
      at(TODAY, async () => {
        const result = await accountLedgerReport(
          runtime,
          SCOPE,
          parseAccountLedgerQuery({ view: 'summary', openingOnly: 'true', ...parseQuery(query) }),
        );
        return result.rows.find((r: any) => r.acCode === 'A900') as any;
      });
    expect((await kappa(''))?.drAmt).toBe(11);
    // The desktop has no From for this box: its bound is the year opening whatever the From box says.
    expect((await kappa('fromDate=2026-12-01'))?.drAmt).toBe(11);
    expect((await kappa('fromDate=2024-01-01&toDate=2026-12-31'))?.drAmt).toBe(11);
  });

  it('zoom opens the screen of the row book and needs the target View right (RP_LEDR.cs:10636-10651, G51)', async () => {
    const zoom = (book: string, vch: string) =>
      get(`/reports/account-ledger/zoom?bookCode=${book}&vchNo=${vch}`);
    const grant = (main: string, sub: string, view: 'Y' | 'N') =>
      exec(
        `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
         VALUES($1,'01','01',$2,$3,$4,$5,'N','N','N')`,
        tenantId,
        LOGIN,
        main,
        sub,
        view,
      );
    const bookOf = async (mainBook: string): Promise<string> => {
      const rows: Array<{ b: string }> = await owner.$queryRawUnsafe(
        `SELECT "CO_BOOK" AS b FROM "BOOK_DATA" WHERE tenant_id=$1 AND "MAIN_BOOK"=$2 ORDER BY "CO_BOOK" LIMIT 1`,
        tenantId,
        mainBook,
      );
      return rows[0]?.b ?? '';
    };
    try {
      // No rights row for Sales Invoice: the hosted service is fail-closed and answers the desktop text.
      const none = await zoom('SL', '00020');
      expect(none.statusCode).toBe(403);
      expect(none.json().message).toBe('You Have No Rights...');
      // FRM_VIEW = 'N' is the desktop's refusal itself (RP_LEDR.cs:10647-10651).
      await grant('Sales', 'Sales Invoice', 'N');
      expect((await zoom('SL', '00020')).statusCode).toBe(403);
      await exec(
        `UPDATE "USER_SET" SET "FRM_VIEW"='Y' WHERE tenant_id=$1 AND "USER_NAME"=$2 AND "SUB_MENU"='Sales Invoice'`,
        tenantId,
        LOGIN,
      );
      const ok = await zoom('SL', '00020');
      expect(ok.statusCode, ok.body).toBe(200);
      expect(ok.json()).toMatchObject({
        path: '/txn/sales',
        coBook: 'SL',
        vchNo: '00020',
        mainBook: 'SALES',
      });
      // Other families whose web screen opens a voucher by number (SALES RETURNE, PURC RETURN, FINE JV ...).
      const fine = await bookOf('FINE JV');
      expect(fine).not.toBe('');
      await grant('ExtraTran', 'Fine Jv Entry', 'Y');
      const fj = await zoom(fine, '00001');
      expect(fj.statusCode, fj.body).toBe(200);
      expect(fj.json()).toMatchObject({ path: '/txn/fine-jv', mainBook: 'FINE JV' });
      // A Bank Rec row opens Bank Received: the receipt screen in bank mode (RP_LEDR.cs:10760 BANK REC -> TR_CASH, G110),
      // after the Bank Received right (BOOK_DATA.MENU_NAME, :10636-10651).
      const bank = await bookOf('BANK REC');
      expect(bank).not.toBe('');
      expect((await zoom(bank, '00001')).statusCode).toBe(403);
      await grant('Transaction', 'Bank Received', 'Y');
      const br = await zoom(bank, '00001');
      expect(br.statusCode, br.body).toBe(200);
      expect(br.json()).toMatchObject({
        path: '/txn/receipt',
        query: { mode: 'BANK' },
        coBook: bank,
        vchNo: '00001',
        mainBook: 'BANK REC',
      });
      // Sales Order opens TR_SALE_ORD (RP_LEDR.cs:10667, G51), after the Sales Order right.
      const order = await bookOf('SALES ORDER');
      expect(order).not.toBe('');
      expect((await zoom(order, '00001')).statusCode).toBe(403);
      await grant('Sales', 'Sales Order', 'Y');
      const so = await zoom(order, '00001');
      expect(so.statusCode, so.body).toBe(200);
      expect(so.json()).toMatchObject({ path: '/txn/sales-order', coBook: order });
      // The Cash Bank report's double click (RP_CASH_BANK.cs:3697-4132) answers from the same table on its own route (G113).
      expect((await get(`/reports/cash-book/zoom?bookCode=${bank}&vchNo=00001`)).statusCode).toBe(
        403,
      );
      await grant('Reports', 'Cash / Bank Book', 'Y');
      const cb = await get(`/reports/cash-book/zoom?bookCode=${bank}&vchNo=00001`);
      expect(cb.statusCode, cb.body).toBe(200);
      expect(cb.json()).toMatchObject({ path: '/txn/receipt', query: { mode: 'BANK' } });
      // A SALES row opens the Hallmark Sale form when MsSalesWithHmTax = 'Y' (RP_LEDR.cs:10674-10682).
      await grant('Sales', 'Hallmark Sale', 'Y');
      await exec(
        `UPDATE "CO_SET_NEW" SET "SALES_WITH_HMTAX"='Y' WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        tenantId,
      );
      const hm = await zoom('SL', '00020');
      expect(hm.statusCode, hm.body).toBe(200);
      expect(hm.json()).toMatchObject({ path: '/txn/hallmark-sale', mainBook: 'SALES' });
      await exec(
        `UPDATE "CO_SET_NEW" SET "SALES_WITH_HMTAX"='N' WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        tenantId,
      );
      expect((await zoom('SL', '00020')).json()).toMatchObject({ path: '/txn/sales' });
      // A PURCHASE row opens Hallmark Purchase when MsPurcWithHmTax = 'Y' (RP_LEDR.cs:10691-10707, RP_CASH_BANK.cs:3757-3773).
      const purchase = await bookOf('PURCHASE');
      expect(purchase).not.toBe('');
      await grant('Purchase', 'Purchase Invoice', 'Y');
      await grant('Purchase', 'Hallmark Purchase', 'Y');
      expect((await zoom(purchase, '00001')).json()).toMatchObject({ path: '/txn/purchase' });
      await exec(
        `UPDATE "CO_SET_NEW" SET "PURC_WITH_HMTAX"='Y' WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        tenantId,
      );
      expect((await zoom(purchase, '00001')).json()).toMatchObject({
        path: '/txn/purchase-hm',
        mainBook: 'PURCHASE',
      });
      await exec(
        `UPDATE "CO_SET_NEW" SET "PURC_WITH_HMTAX"='N' WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        tenantId,
      );
      expect((await zoom('ZZZ', '00001')).statusCode).toBe(404);
      // The route validates its query.
      expect((await get('/reports/account-ledger/zoom?bookCode=SL')).statusCode).toBe(400);
    } finally {
      await exec(
        `DELETE FROM "USER_SET" WHERE tenant_id=$1 AND "USER_NAME"=$2 AND "SUB_MENU" IN ('Sales Invoice','Fine Jv Entry','Bank Received','Sales Order','Hallmark Sale','Cash / Bank Book','Purchase Invoice','Hallmark Purchase')`,
        tenantId,
        LOGIN,
      );
    }
  });
});

/** `a=1&b=2` as the object a request's query parses to. */
function parseQuery(text: string): Record<string, string> {
  return Object.fromEntries(new URLSearchParams(text));
}
