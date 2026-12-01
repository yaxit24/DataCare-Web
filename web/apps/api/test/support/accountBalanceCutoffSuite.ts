import { PrismaClient, withTenant } from '@datacare/db';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { accountOpeningBalance } from '../../src/modules/finance/acBalance.js';
import { assertIsolatedTestDatabase } from './isolatedDatabase.js';

/**
 * B37 regression: the Contra/Fine Jv/Order Cancel balance label (DC_Main.MsAcBal, DC_Main.cs:1463; TR_CONTRA.cs:
 * 1975-2025). For a voucher not saved yet the label reads the opening "as of now" — a date-only `asOf` the server
 * completes with the business wall clock. ENTRY_TIME is stored to the millisecond (voucherTimestamp / businessNow),
 * so the cut-off must carry the same millisecond precision. Flooring it to the whole second opened a `[floor, now)`
 * window: an entry committed a few hundred ms before the read (the previous voucher) fell on the far side of the
 * floored second — excluded from one read, counted a moment later — so the label jumped by that entry's amount
 * between two reads taken ~2 s apart (the contra.balance.label-before-voucher-time browser case: before −110450.94,
 * after −112503.44, a 2052.50 jump against a 1234.50 voucher). The business clock is read through Intl in the
 * business zone, so the result is identical whatever zone the process runs in; both are asserted. Synthetic data.
 */
const CO = '01';
const LC = '01';
const YEAR = '2026-2027';
const BOOK = 'CON';
const DAY = '2026-06-15'; // mid-year, so no UTC/IST day wrap: this bug is purely sub-second
// The two reads. Their business wall clock (Asia/Kolkata, UTC+05:30) is 12:29:15.300 and 12:29:17.000.
const BEFORE_AT = new Date('2026-06-15T06:59:15.300Z');
const AFTER_AT = new Date('2026-06-15T06:59:17.000Z');

type Leg = { vch: string; key: string; dr: number; entry: string };

export function accountBalanceCutoffSuite(tenant: string, processZone: string): void {
  const run = process.env.RUN_DB_INTEGRITY_TESTS === '1';
  (run ? describe : describe.skip)(`balance-label cut-off, process ${processZone}`, () => {
    const owner = new PrismaClient({
      datasources: { db: { url: process.env.MIGRATE_DATABASE_URL ?? '' } },
    });
    const runtime = new PrismaClient();
    const scope = { tenantId: tenant, coCode: CO, lcCode: LC, coYear: YEAR };
    const exec = (sql: string, ...p: unknown[]) =>
      withTenant(owner, tenant, (tx: any) => tx.$executeRawUnsafe(sql, ...p));
    const wipe = () =>
      withTenant(owner, tenant, (tx: any) =>
        tx.$executeRawUnsafe(`DELETE FROM "AC_DATA" WHERE tenant_id=$1`, tenant),
      );
    // A BANK ledger leg (DR only, so Cr−Dr = −dr) with an explicit business-wall-clock ENTRY_TIME, the millisecond
    // value voucherTimestamp would store (the balance cut-off compares ENTRY_TIME).
    const bankDebit = (l: Leg) =>
      exec(
        `INSERT INTO "AC_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","LEDR_KEY",
           "AC_CODE","DR_AMT","CR_AMT","IT_TYPE","SIGN","FINE_WT","DATA_TYPE","VCH_DATE","ENTRY_TIME")
         VALUES ($1,$2,$3,$4,$5,$6,$7,'BANK',$8,0,'A','',0,'A',$9::date,$10::timestamp)`,
        tenant,
        CO,
        LC,
        YEAR,
        BOOK,
        l.vch,
        l.key,
        l.dr,
        DAY,
        l.entry,
      );
    const opening = (now: Date) =>
      accountOpeningBalance(runtime, scope, 'BANK', DAY, now).then((r) => r.amount);

    beforeAll(() => assertIsolatedTestDatabase());
    beforeEach(wipe);
    afterAll(async () => {
      if (run) await wipe();
      await runtime.$disconnect();
      await owner.$disconnect();
    });

    it('counts an entry committed just before the read and not one just after (sub-second, strict <)', async () => {
      // Prior balance long before the read (−1000); the previous voucher 200 ms before the read (−818, wall clock
      // 12:29:15.100); a later entry 200 ms after the read (−500, 12:29:15.500).
      await bankDebit({ vch: '00001', key: 'c1', dr: 1000, entry: `${DAY} 10:00:00.000` });
      await bankDebit({ vch: '00002', key: 'p1', dr: 818, entry: `${DAY} 12:29:15.100` });
      await bankDebit({ vch: '00003', key: 'f1', dr: 500, entry: `${DAY} 12:29:15.500` });
      // As of 12:29:15.300: −1000 and −818 count, −500 does not. A floored-second cut-off (12:29:15) wrongly
      // dropped the −818 (12:29:15.100 is not < 12:29:15.000).
      expect(await opening(BEFORE_AT)).toBe(-1818);
    });

    it('does not let the balance jump between two reads ~2 s apart (the browser regression)', async () => {
      await bankDebit({ vch: '00001', key: 'c1', dr: 1000, entry: `${DAY} 10:00:00.000` });
      // The previous voucher committed 200 ms before the first read, inside the floored second.
      await bankDebit({ vch: '00002', key: 'p1', dr: 818, entry: `${DAY} 12:29:15.100` });
      const before = await opening(BEFORE_AT);
      // The voucher the operator is typing is saved between the two reads (−1234.50, 12:29:16).
      await bankDebit({ vch: '00003', key: 'v1', dr: 1234.5, entry: `${DAY} 12:29:16.000` });
      const after = await opening(AFTER_AT);
      // The only change is the new voucher: the −818 must not appear out of nowhere.
      expect(before).toBe(-1818);
      expect(after).toBe(-3052.5);
      expect(Math.round((after - before) * 100) / 100).toBe(-1234.5);
    });
  });
}
