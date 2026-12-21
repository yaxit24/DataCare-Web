import { PrismaClient } from '@datacare/db';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import {
  accountLedgerDefaults,
  accountLedgerReport,
  parseAccountLedgerQuery,
} from '../src/modules/reports/accountLedgerReport.js';
import type { DetailRow, SummaryRow } from '../src/modules/reports/accountLedgerShared.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * Ledger Report drill-down (desktop RP_LEDR, NextDm source), Mac audit rows B149, G118 and U145:
 *   - a double click on a summary row puts AC_MAST.LAST_DATE in From when it is after the year's opening, else the
 *     opening (RP_LEDR.cs:6691-6724);
 *   - the Bill / BillNo column when CO_SET.LEDR_BILL_COL = Y, from the first of PR_DATA, KR_DATA, MFG_DATA, SL_DATA,
 *     RATE_CUT_DATA with the line's book and number (:6891, :7098-7104; Voucher Summary :7718, :7915-7919);
 *   - the Opning Balance summary keeps zero accounts (no HAVING, :6408-6415), the summary's silver format follows
 *     CO_SET_NEW.SILVER_THREE_DIGIT (:5252).
 * Every expected figure is worked by hand from the rows seeded below.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'ac-ledger-drill-db';
const YEAR = '2026-2027';
/** 10:30 on 1 December 2026 in India: the business day is 2026-12-01; the year opens 2026-04-01. */
const TODAY = new Date('2026-12-01T05:00:00.000Z');
const SCOPE = { tenantId, coCode: '01', lcCode: '01', coYear: YEAR };

async function at<T>(instant: Date, fn: () => Promise<T>): Promise<T> {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(instant);
  try {
    return await fn();
  } finally {
    vi.useRealTimers();
  }
}

(enabled ? describe : describe.skip)('RP_LEDR drill-down From, Bill column, Opning Balance', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  const exec = (sql: string, ...params: unknown[]) => owner.$executeRawUnsafe(sql, ...params);
  const wipeTenant = async () => {
    const rows: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
      `SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    for (const row of rows)
      await owner.$executeRawUnsafe(`DELETE FROM "${row.table_name}" WHERE tenant_id=$1`, tenantId);
  };
  const seedAccount = (acCode: string, name: string, lastDate: string | null) =>
    exec(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR","AC_CITY","AC_MOBILE","AC_ADD1","AC_REF_NAME","AC_MAIN_GR","LAST_DATE","MAIN_AC_CODE")
       VALUES($1,'01','01',$2,$3,'DEBTOR','RAJKOT','9000000009','STATION ROAD','REF TWO','1',$4,'M01')`,
      tenantId,
      acCode,
      name,
      lastDate,
    );
  let seq = 0;
  const seedLeg = (
    acCode: string,
    o: { vchNo: string; date: string; cr?: number; dr?: number; year?: string },
  ) => {
    seq += 1;
    return exec(
      `INSERT INTO "AC_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_TYPE",
         "VCH_DATE","LEDR_KEY","BOOK_NAME","AC_CODE","CR_AMT","DR_AMT","ENTRY_TIME","DATA_TYPE")
       VALUES($1,'01','01',$2,'SL',$3,'SAL',$4::date,$5,'SALES',$6,$7,$8,$9::timestamp,'A')`,
      tenantId,
      o.year ?? YEAR,
      o.vchNo,
      o.date,
      `${tenantId}-K${seq}`,
      acCode,
      o.cr ?? 0,
      o.dr ?? 0,
      `${o.date} 09:00:00`,
    );
  };
  const seedBill = (table: string, vchNo: string, bill: string, year = YEAR) =>
    exec(
      `INSERT INTO "${table}"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","BILL_NO")
       VALUES($1,'01','01',$2,'SL',$3,$4)`,
      tenantId,
      year,
      vchNo,
      bill,
    );
  const report = (q: Record<string, unknown>) =>
    at(TODAY, () => accountLedgerReport(runtime, SCOPE, parseAccountLedgerQuery(q)));
  const drill = (acCode: string, extra: Record<string, unknown> = {}) =>
    report({
      view: 'detail',
      acCode,
      fromDate: '2026-06-01',
      toDate: '2026-12-01',
      drill: '1',
      ...extra,
    });

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    vi.stubEnv('BUSINESS_TIME_ZONE', 'Asia/Kolkata');
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipeTenant();
    await at(TODAY, () => seedCompany(runtime, tenantId, '01'));

    // BETA: Ledger Date 15/05/2026, after the opening. Dr 100 on 10/04 (before it), Cr 30 on 20/05 (SL/00051),
    // Cr 5 on 25/05 (SL/00052).
    await seedAccount('B100', 'BETA', '15/05/2026');
    await seedLeg('B100', { vchNo: '00051', date: '2026-05-20', cr: 30 });
    await seedLeg('B100', { vchNo: '00052', date: '2026-05-25', cr: 5 });
    await seedLeg('B100', { vchNo: '00050', date: '2026-04-10', dr: 100 });
    // GAMMA: Ledger Date 01/01/2026, before the opening; DELTA: none. Each Dr 20 on 05/04/2026.
    await seedAccount('B200', 'GAMMA', '01/01/2026');
    await seedLeg('B200', { vchNo: '00060', date: '2026-04-05', dr: 20 });
    await seedAccount('B300', 'DELTA', null);
    await seedLeg('B300', { vchNo: '00061', date: '2026-04-05', dr: 20 });
    // EPSILON: Cr 50 and Dr 50 before the opening, a zero balance brought forward.
    await seedAccount('B400', 'EPSILON', null);
    await seedLeg('B400', { vchNo: '00070', date: '2026-03-10', cr: 50, year: '2025-2026' });
    await seedLeg('B400', { vchNo: '00071', date: '2026-03-11', dr: 50, year: '2025-2026' });

    // Bills: SL/00051 only in SL_DATA (B-51), with a decoy of another year; SL/00052 in PR_DATA (P-52) and SL_DATA
    // (S-52): PR_DATA is first in the desktop's UNION.
    await seedBill('SL_DATA', '00051', 'B-51');
    await seedBill('SL_DATA', '00051', 'OLD-51', '2025-2026');
    await seedBill('SL_DATA', '00052', 'S-52');
    await seedBill('PR_DATA', '00052', 'P-52');
  });

  afterAll(async () => {
    await wipeTenant();
    await owner.$disconnect();
    await runtime.$disconnect();
    vi.unstubAllEnvs();
  });

  it('B149: a drill moves From to LAST_DATE after the opening, else to the opening; a Run keeps the typed From', async () => {
    const beta = await drill('B100');
    expect(beta.period.fromDate).toBe('2026-05-15');
    // Before 15/05: Dr 100 (the Op Balance row); then Cr 30 and Cr 5: closing Cr 35 - Dr 100 = Dr 65.
    expect(beta.opening.amount).toBe(-100);
    const rows = beta.rows as DetailRow[];
    expect(rows.map((r) => [r.vchNo, r.crAmt, r.drAmt, r.balAmt])).toEqual([
      [null, 0, 100, -100],
      ['00051', 30, 0, -70],
      ['00052', 5, 0, -65],
    ]);
    expect(beta.closing.amount).toBe(-65);
    // GAMMA (Ledger Date before the opening) and DELTA (none) open on 01/04/2026: Dr 20 inside the period, no opening.
    for (const ac of ['B200', 'B300']) {
      const r = await drill(ac);
      expect(r.period.fromDate).toBe('2026-04-01');
      expect(r.opening.amount).toBe(0);
      expect((r.rows as DetailRow[]).map((x) => x.drAmt)).toEqual([20]);
    }
    // A typed From after To does not refuse a drill: the From it replaces is never read.
    const late = await drill('B100', { fromDate: '2026-12-01', toDate: '2026-11-30' });
    expect(late.period).toEqual({ fromDate: '2026-05-15', toDate: '2026-11-30' });
    // The Voucher Summary drill takes the same From.
    expect((await drill('B100', { view: 'voucher-summary' })).period.fromDate).toBe('2026-05-15');
    // Without the drill flag (Run with the account typed) the From box is the operator's: 01/06/2026, so BETA's
    // three legs are all an opening of Dr 65 and no line.
    const typed = await report({
      view: 'detail',
      acCode: 'B100',
      fromDate: '2026-06-01',
      toDate: '2026-12-01',
    });
    expect(typed.period.fromDate).toBe('2026-06-01');
    expect(typed.opening.amount).toBe(-65);
  });

  it('U145: the drill header carries Ref By, the address and the mobile', async () => {
    const r = await drill('B100');
    expect(r.account).toMatchObject({
      acName: 'BETA',
      refBy: 'REF TWO',
      address: 'STATION ROAD',
      city: 'RAJKOT',
      mobile: '9000000009',
      mainAcCode: 'M01',
    });
  });

  it('G118: the Bill column shows and fills only with LEDR_BILL_COL = Y; the Voucher Summary always reads it', async () => {
    await exec(`UPDATE "CO_SET" SET "LEDR_BILL_COL"='N' WHERE tenant_id=$1`, tenantId);
    const off = await drill('B100');
    expect(off.billColumn).toBe(false);
    expect((off.rows as DetailRow[]).map((r) => r.billNo)).toEqual([null, null, null]);
    const vchOff = await drill('B100', { view: 'voucher-summary' });
    expect(vchOff.billColumn).toBe(false);
    expect((vchOff.rows as DetailRow[]).map((r) => r.billNo)).toEqual([null, 'B-51', 'P-52']);

    await exec(`UPDATE "CO_SET" SET "LEDR_BILL_COL"='Y' WHERE tenant_id=$1`, tenantId);
    const on = await drill('B100');
    expect(on.billColumn).toBe(true);
    // The Op Balance row has none; SL/00051 is this year's SL_DATA bill, not the other year's; SL/00052 is PR_DATA's.
    expect((on.rows as DetailRow[]).map((r) => r.billNo)).toEqual([null, 'B-51', 'P-52']);
    expect((await drill('B100', { view: 'voucher-summary' })).billColumn).toBe(true);
  });

  it('U145: Opning Balance lists a zero account (no HAVING); the plain summary drops it', async () => {
    const opening = await report({ view: 'summary', openingOnly: 'true' });
    const codes = (opening.rows as SummaryRow[]).map((r) => r.acCode);
    expect(codes).toContain('B400');
    const eps = (opening.rows as SummaryRow[]).find((r) => r.acCode === 'B400')!;
    expect([eps.drAmt, eps.crAmt]).toEqual([0, 0]);
    const plain = await report({ view: 'summary' });
    expect((plain.rows as SummaryRow[]).map((r) => r.acCode)).not.toContain('B400');
  });

  it('U145: the defaults carry SILVER_THREE_DIGIT', async () => {
    await exec(
      `INSERT INTO "CO_SET_NEW"(tenant_id,"CO_CODE","SILVER_THREE_DIGIT") VALUES($1,'01','N')
       ON CONFLICT (tenant_id,"CO_CODE") DO UPDATE SET "SILVER_THREE_DIGIT"=EXCLUDED."SILVER_THREE_DIGIT"`,
      tenantId,
    );
    expect((await at(TODAY, () => accountLedgerDefaults(runtime, SCOPE))).silverWt3).toBe(false);
    await exec(
      `INSERT INTO "CO_SET_NEW"(tenant_id,"CO_CODE","SILVER_THREE_DIGIT") VALUES($1,'01','Y')
       ON CONFLICT (tenant_id,"CO_CODE") DO UPDATE SET "SILVER_THREE_DIGIT"=EXCLUDED."SILVER_THREE_DIGIT"`,
      tenantId,
    );
    expect((await at(TODAY, () => accountLedgerDefaults(runtime, SCOPE))).silverWt3).toBe(true);
  });
});
