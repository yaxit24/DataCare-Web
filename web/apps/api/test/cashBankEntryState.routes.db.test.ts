import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { postReceipt } from '../src/modules/finance/cashBank.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { snapshotTenant, diffTenant } from './support/tenantSnapshot.js';
import {
  CASHIER,
  DAY,
  YEAR,
  openCashBankFixture,
  valueDiff,
  type CashBankFixture,
} from './support/cashBankFixture.js';

/**
 * U202 and U204 (Win(2) desktop comparison, 1 Dec): the book balance label and the Time box of the four Cash/Bank menus,
 * which CLEAR_DATA fills when the form opens and after every save (TR_CASH.cs:2605-2738), over `GET /receipts|payments/entry-state`.
 *
 * Book balance (U202): CLEAR_DATA reads the book's BOOK_DETL slot 1 account (:2693) and sums `CR_AMT - DR_AMT` of its AC_DATA
 * rows of this company, location and year whose ENTRY_TIME is before now (:2698-2708). The label then reads "<0.00> : Cr
 * Balance" for a positive sum, "<abs 0.00> : Dr Balance" for a negative one and ": Balance" for none (:2715-2727). The Win(2)
 * lab saw `: Balance` on an empty book, `1000.00 : Dr Balance` after a Cash Received of 1,000.00 and `600.00` after a Cash
 * Payment of 400.00 (cash book 001, slot 1 the cash account), so the sums expected here are -1000 and -600: Cr positive.
 *
 * Time (U204): `mTime` is `Now` as "HH:mm:ss" (:2624), Save writes `VCH_TIME = mVchDate.Text + " " + mTime.Text` (:3048) and
 * DISPLAY_DATA shows a saved voucher's `Format(VCH_TIME, "HH:mm:ss")` (:2763). What the header shows is what the voucher
 * stores: a create that carries the clock stores it with the voucher date, every ledger leg copying it as ENTRY_TIME
 * (Ac_Ledr.cs:64), and a save without one is stamped with the shop's clock as before.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'cash-bank-entry-state';
const OTHER_YEAR = '2025-2026';
const OTHER_DAY = '2025-06-15';

(enabled ? describe : describe.skip)(
  'U202 / U204 the Cash/Bank entry state (book balance, clock) over HTTP',
  () => {
    let f: CashBankFixture;
    /** The Cash Received the clock case creates, which the edit case then saves again. */
    let clocked = '';
    const state = async (route: 'receipts' | 'payments', book: string) => {
      const response = await f.request('GET', `/${route}/entry-state?coBook=${book}`);
      expect(response.statusCode, response.body).toBe(200);
      return response.json() as {
        coBook: string;
        time: string;
        bookAcCode: string;
        bookBalance: number;
      };
    };
    const balance = async (route: 'receipts' | 'payments', book: string) => {
      const { coBook, bookAcCode, bookBalance } = await state(route, book);
      return { coBook, acCode: bookAcCode, amount: bookBalance };
    };
    /** The clock a voucher was stored with, from the tables, not from the read under test. */
    const stored = async (book: string, vchNo: string) => {
      const q = <T>(table: string, column: string) =>
        f.query<T>(
          `SELECT DISTINCT to_char("${column}",'YYYY-MM-DD HH24:MI:SS') t FROM "${table}"
            WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='01' AND "CO_YEAR"=$2 AND "CO_BOOK"=$3 AND "VCH_NO"=$4`,
          tenantId,
          YEAR,
          book,
          vchNo,
        );
      return {
        cash: (await q<Array<{ t: string }>>('CASH_DATA', 'VCH_TIME')).map((r) => r.t),
        legs: (await q<Array<{ t: string }>>('AC_DATA', 'ENTRY_TIME')).map((r) => r.t),
      };
    };

    beforeAll(async () => {
      f = await openCashBankFixture(tenantId);
      // Another location of company 01, with its own books over the same cash account.
      await seedCompany(f.runtime, tenantId, '01', { lcCode: '02' });
      // A voucher of the same account in another year of the company: it is not this year's cash.
      await f.exec(
        `INSERT INTO "YEAR_MAST"(tenant_id,"CO_CODE","CO_YEAR","OP_DATE","CL_DATE")
         SELECT $1::text,'01',$2::text,'2025-04-01'::timestamp,'2026-03-31'::timestamp
          WHERE NOT EXISTS (SELECT 1 FROM "YEAR_MAST" WHERE tenant_id=$1::text AND "CO_CODE"='01' AND "CO_YEAR"=$2::text)`,
        tenantId,
        OTHER_YEAR,
      );
    }, 180_000);
    afterAll(async () => {
      if (f) await f.close();
    });

    it('an empty book reads zero on both menus, names the account of its slot 1 and carries the shop clock', async () => {
      expect(await balance('receipts', 'RCT')).toEqual({
        coBook: 'RCT',
        acCode: 'CASH',
        amount: 0,
      });
      expect(await balance('payments', 'PAY')).toEqual({
        coBook: 'PAY',
        acCode: 'CASH',
        amount: 0,
      });
      expect(await balance('receipts', 'BKR')).toEqual({
        coBook: 'BKR',
        acCode: 'BANK',
        amount: 0,
      });
      // mTime is "HH:mm:ss" (TR_CASH.cs:2624): two digits each, no milliseconds.
      expect((await state('receipts', 'RCT')).time).toMatch(/^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/);
    });

    it('Cash Received 1,000.00 leaves a debit of 1000 in the cash book, then Cash Payment 400.00 leaves 600 (the Win(2) lab)', async () => {
      const received = await f.request('POST', '/receipts', {
        coBook: 'RCT',
        vchDate: DAY,
        mode: 'cash',
        partyAc: 'CUST01',
        amount: 1000,
      });
      expect(received.statusCode, received.body).toBe(201);
      // Cr minus Dr of the cash account: the receipt debits it, so the sum is negative, the label's Dr Balance.
      expect((await balance('receipts', 'RCT')).amount).toBe(-1000);
      const paid = await f.request('POST', '/payments', {
        coBook: 'PAY',
        vchDate: DAY,
        mode: 'cash',
        partyAc: 'CUST02',
        amount: 400,
      });
      expect(paid.statusCode, paid.body).toBe(201);
      // Both books settle to the same slot 1 account, so each menu sees the other's voucher.
      expect(await balance('payments', 'PAY')).toEqual({
        coBook: 'PAY',
        acCode: 'CASH',
        amount: -600,
      });
      expect((await balance('receipts', 'RCT')).amount).toBe(-600);
    });

    it('a bank book reads the bank account of its slot 1, and a credit balance is positive', async () => {
      const received = await f.request('POST', '/receipts', {
        coBook: 'BKR',
        vchDate: DAY,
        mode: 'bank',
        partyAc: 'CUST01',
        amount: 2500,
      });
      expect(received.statusCode, received.body).toBe(201);
      expect(await balance('receipts', 'BKR')).toEqual({
        coBook: 'BKR',
        acCode: 'BANK',
        amount: -2500,
      });
      const out = await f.request('POST', '/payments', {
        coBook: 'BKP',
        vchDate: DAY,
        mode: 'bank',
        partyAc: 'CUST02',
        amount: 4000,
      });
      expect(out.statusCode, out.body).toBe(201);
      expect(await balance('payments', 'BKP')).toEqual({
        coBook: 'BKP',
        acCode: 'BANK',
        amount: 1500,
      });
    });

    it("another year's voucher of the same account is not counted, and the read writes nothing", async () => {
      await postReceipt(f.runtime, {
        scope: { tenantId, coCode: '01', lcCode: '01', coYear: OTHER_YEAR, coBook: 'RCT' },
        partyAc: 'CUST01',
        amount: 777,
        mode: 'cash',
        vchDate: OTHER_DAY,
        mainUser: 'sentinel',
      });
      const before = await snapshotTenant(f.owner, tenantId);
      expect((await balance('receipts', 'RCT')).amount).toBe(-600);
      // Only a mutation leaves a trail (audit.ts): a read changes no row of any table.
      expect(diffTenant(before, await snapshotTenant(f.owner, tenantId))).toEqual({
        added: {},
        removed: {},
      });
    });

    it("another location's cash counts only where the company shows the accounts of every branch (MsAllBranchAcShow)", async () => {
      await postReceipt(f.runtime, {
        scope: { tenantId, coCode: '01', lcCode: '02', coYear: YEAR, coBook: 'RCT' },
        partyAc: 'CUST01',
        amount: 321,
        mode: 'cash',
        vchDate: DAY,
        mainUser: 'sentinel',
      });
      const here = (await balance('receipts', 'RCT')).amount;
      // The query of CLEAR_DATA adds `LC_CODE = <this location>` unless MsAllBranchAcShow is Y (TR_CASH.cs:2694-2696).
      await f.exec(
        `UPDATE "CO_SET_NEW" SET "BRANCH_ALL_AC_SHOW"='Y' WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        tenantId,
      );
      try {
        expect((await balance('receipts', 'RCT')).amount).toBe(
          Math.round((here - 321) * 100) / 100,
        );
      } finally {
        await f.exec(
          `UPDATE "CO_SET_NEW" SET "BRANCH_ALL_AC_SHOW"=NULL WHERE tenant_id=$1 AND "CO_CODE"='01'`,
          tenantId,
        );
      }
      expect((await balance('receipts', 'RCT')).amount).toBe(here);
    });

    it('a book with no slot 1 account keeps the label CLEAR_DATA starts with: no account, nothing summed', async () => {
      const [slot] = await f.query<Array<Record<string, unknown>>>(
        `SELECT "BOOK_NAME","BOOK_SNAME","MAIN_BOOK","BOOK_INOUT","AC_CODE","AC_NAME","DATA_TYPE" FROM "BOOK_DETL"
          WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='01' AND "CO_BOOK"='BKP' AND "SR_NO"=1`,
        tenantId,
      );
      expect(slot).toMatchObject({ AC_CODE: 'BANK' });
      await f.exec(
        `DELETE FROM "BOOK_DETL" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='01' AND "CO_BOOK"='BKP' AND "SR_NO"=1`,
        tenantId,
      );
      try {
        expect(await balance('payments', 'BKP')).toEqual({ coBook: 'BKP', acCode: '', amount: 0 });
      } finally {
        await f.exec(
          `INSERT INTO "BOOK_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","SR_NO","BOOK_NAME","BOOK_SNAME","MAIN_BOOK","BOOK_INOUT","AC_CODE","AC_NAME","DATA_TYPE")
           VALUES ($1,'01','01','BKP',1,$2,$3,$4,$5,$6,$7,$8)`,
          tenantId,
          slot!.BOOK_NAME,
          slot!.BOOK_SNAME,
          slot!.MAIN_BOOK,
          slot!.BOOK_INOUT,
          slot!.AC_CODE,
          slot!.AC_NAME,
          slot!.DATA_TYPE,
        );
      }
    });

    it('carries the employee of the user when Employee as User is Y, else none (TR_CASH.cs:2669-2672)', async () => {
      const employee = async () =>
        (await f.request('GET', '/receipts/entry-state?coBook=RCT')).json().employee;
      expect(await employee()).toBe('');
      const [flag] = await f.query<Array<{ was: string | null }>>(
        `SELECT "EMP_AS_USER" was FROM "CO_SET_NEW" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        tenantId,
      );
      await f.owner.$executeRawUnsafe(
        `UPDATE "CO_SET_NEW" SET "EMP_AS_USER"='Y' WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        tenantId,
      );
      try {
        expect(await employee()).toBe('');
        await f.owner.$executeRawUnsafe(
          `INSERT INTO "EMP_MAST"(tenant_id,"CO_CODE","EMP_CODE","EMP_NAME","USER_NAME")
             VALUES ($1,'01','E17','Own employee',$2)`,
          tenantId,
          CASHIER,
        );
        expect(await employee()).toBe('E17');
      } finally {
        await f.owner.$executeRawUnsafe(
          `UPDATE "CO_SET_NEW" SET "EMP_AS_USER"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01'`,
          tenantId,
          flag!.was,
        );
      }
    });

    it('refuses a request with no book or with a book the company does not have', async () => {
      const none = await f.request('GET', '/receipts/entry-state');
      expect(none.statusCode, none.body).toBe(400);
      const unknown = await f.request('GET', '/receipts/entry-state?coBook=ZZZ');
      expect(unknown.statusCode, unknown.body).toBe(409);
      expect(unknown.json()).toMatchObject({ error: 'book-unavailable' });
    });

    it('U204: a create that carries the clock stores it with the voucher date, in CASH_DATA and on every ledger leg', async () => {
      const one = await f.request('POST', '/receipts', {
        coBook: 'RCT',
        vchDate: DAY,
        vchTime: '10:15:20',
        mode: 'cash',
        partyAc: 'CUST01',
        amount: 11,
      });
      expect(one.statusCode, one.body).toBe(201);
      clocked = String(one.json().vchNo).padStart(5, '0');
      expect(await stored('RCT', clocked)).toEqual({
        cash: [`${DAY} 10:15:20`],
        legs: [`${DAY} 10:15:20`],
      });
      // The screen reads it back, and shows it again when the voucher is opened.
      expect((await f.request('GET', `/receipts/${clocked}?coBook=RCT`)).json().vchTime).toBe(
        '10:15:20',
      );

      const grid = await f.request('POST', '/payments/multi', {
        coBook: 'PAY',
        vchDate: DAY,
        vchTime: '23:59:58',
        mode: 'cash',
        lines: [
          { partyAc: 'CUST01', amount: 5 },
          { partyAc: 'CUST02', amount: 6 },
        ],
      });
      expect(grid.statusCode, grid.body).toBe(201);
      const gridNo = String(grid.json().vchNo).padStart(5, '0');
      expect(await stored('PAY', gridNo)).toEqual({
        cash: [`${DAY} 23:59:58`],
        legs: [`${DAY} 23:59:58`],
      });
      expect((await f.request('GET', `/payments/${gridNo}?coBook=PAY`)).json().vchTime).toBe(
        '23:59:58',
      );
    });

    it('U204: an edit keeps the clock the voucher was saved with, and a save with no clock is stamped by the shop', async () => {
      expect(clocked).not.toBe('');
      const read = (await f.request('GET', `/receipts/${clocked}?coBook=RCT`)).json();
      expect(read.vchTime).toBe('10:15:20');
      // An edit that names another clock is not a way to change it (TR_CASH.cs:2763, :3048: Save writes the box's clock,
      // and a reopened voucher's box shows the saved one).
      const edit = await f.request('PUT', `/receipts/${clocked}`, {
        coBook: 'RCT',
        vchDate: DAY,
        vchTime: '01:02:03',
        mode: 'cash',
        partyAc: read.partyAc,
        amount: 12,
      });
      expect(edit.statusCode, edit.body).toBe(200);
      expect(await stored('RCT', clocked)).toEqual({
        cash: [`${DAY} 10:15:20`],
        legs: [`${DAY} 10:15:20`],
      });
      const stamped = await f.request('POST', '/receipts', {
        coBook: 'RCT',
        vchDate: DAY,
        mode: 'cash',
        partyAc: 'CUST01',
        amount: 13,
      });
      expect(stamped.statusCode, stamped.body).toBe(201);
      const no = String(stamped.json().vchNo).padStart(5, '0');
      const { cash } = await stored('RCT', no);
      expect(cash).toHaveLength(1);
      expect(cash[0]).toMatch(new RegExp(`^${DAY} \\d{2}:\\d{2}:\\d{2}$`));
      expect((await f.request('GET', `/receipts/${no}?coBook=RCT`)).json().vchTime).toBe(
        cash[0]!.slice(11),
      );
    });

    it('U204: a clock that is not HH:mm:ss is refused and nothing is written', async () => {
      for (const vchTime of ['25:00:00', '10:15', '10:15:20.123', 'noon']) {
        const before = await snapshotTenant(f.owner, tenantId);
        const refused = await f.request('POST', '/receipts', {
          coBook: 'RCT',
          vchDate: DAY,
          vchTime,
          mode: 'cash',
          partyAc: 'CUST01',
          amount: 1,
        });
        expect(refused.statusCode, `${vchTime}: ${refused.body}`).toBe(400);
        const diff = valueDiff(diffTenant(before, await snapshotTenant(f.owner, tenantId)));
        expect(diff.removed).toEqual({});
        expect(Object.keys(diff.added), vchTime).toEqual(['audit_log']);
      }
    });
  },
);
