import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { snapshotTenant, diffTenant } from './support/tenantSnapshot.js';
import {
  DAY,
  YEAR,
  openCashBankFixture,
  valueDiff,
  type CashBankFixture,
} from './support/cashBankFixture.js';

/**
 * U211 and B204 (Win(2) desktop comparison, 1 Dec): a remark, a payee and a bank name are held in capitals without
 * apostrophes whoever sends them, and a Bank Received / Bank Payment keeps the Chq Ac Name and the Bank Name.
 *
 * Desktop authority: TR_CASH_KeyPress (TR_CASH.cs:2862-2875, KeyPreview :1719) replaces every key typed on the form with its
 * upper-case and swallows key 39, the apostrophe, so the form can hold no other text. Save copies the grid cells into
 * CASH_DATA (IT_DESC from cell 9, CHQ_PRINT_NAME from 11, BANK_NAME from 12: TR_CASH.cs:3040-3047), and Cash_Ledr /
 * Bank_Ledr, Cash_Rojmel / Bank_Rojmel and Vch_Remark copy the remark from CASH_DATA (Ac_Ledr.cs:565-610, Ac_Rojmel.cs:179-219,
 * Ac_Tax.cs:684-686). The screen applies the rule as the operator types; the writer applies it to what it is sent, so a
 * voucher posted by any other client holds the same text. The kasar legs (03, 04) carry no remark (Ac_Ledr.cs:571-573).
 *
 * The expected texts below are written out by hand from that rule, never produced by the code under test. The values are
 * the Win(2) lab's: desktop 001/00002 held `C3 RAMESHS RCT TWO A` and `C3 SURESH RCT TWO B` for `c3 ramesh's rct two a` and
 * `c3 suresh rct two b`; its 005/00001 held payee `C3 RAMESH` and bank `HDFC`, its 010/00001 payee `C3 SURESH`.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'cash-bank-typed-text';

(enabled ? describe : describe.skip)(
  'U211 / B204 typed text through the Cash/Bank writer over HTTP',
  () => {
    let f: CashBankFixture;
    beforeAll(async () => {
      f = await openCashBankFixture(tenantId);
    }, 180_000);
    afterAll(async () => {
      if (f) await f.close();
    });

    /** What the voucher holds as text in each table that carries it, by row, so no expectation depends on row order. */
    const texts = async (book: string, vchNo: string) => {
      const key = [tenantId, book, vchNo, YEAR];
      const rows = <T>(sql: string) => f.query<T>(sql, ...key);
      return {
        cash: await rows<Array<{ sr: number; remark: string; payee: string; bank: string }>>(
          `SELECT "SR_NO"::int sr,coalesce("IT_DESC",'') remark,coalesce("CHQ_PRINT_NAME",'') payee,coalesce("BANK_NAME",'') bank
             FROM "CASH_DATA" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='01' AND "CO_BOOK"=$2 AND "VCH_NO"=$3 AND "CO_YEAR"=$4 ORDER BY "SR_NO"`,
        ),
        // The leg is the key suffix `<SR_NO><leg>`: 101 / 102 are row 1's party and settlement legs, 103 / 104 its kasar.
        ledger: await rows<Array<{ leg: string; remark: string }>>(
          `SELECT trim(substring("LEDR_KEY" from 22)) leg,coalesce("IT_DESC",'') remark
             FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='01' AND "CO_BOOK"=$2 AND "VCH_NO"=$3 AND "CO_YEAR"=$4 ORDER BY "LEDR_KEY"`,
        ),
        dayBook: await rows<Array<{ remark: string }>>(
          `SELECT coalesce("IT_DESC",'') remark FROM "ROJ_MEL_DATA"
            WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='01' AND "CO_BOOK"=$2 AND "VCH_NO"=$3 AND "CO_YEAR"=$4 ORDER BY "LEDR_KEY"`,
        ),
        remarks: await rows<Array<{ sr: number; remark: string }>>(
          `SELECT "SR_NO"::int sr,coalesce("VCH_REMARK",'') remark FROM "REMARK_DATA"
            WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='01' AND "CO_BOOK"=$2 AND "VCH_NO"=$3 AND "CO_YEAR"=$4 ORDER BY "SR_NO"`,
        ),
      };
    };
    const legs = (held: Awaited<ReturnType<typeof texts>>) =>
      held.ledger.map((r) => [r.leg, r.remark] as const);

    it('one party in Cash Received: the remark is capitals without apostrophes in CASH_DATA, the legs, the day book and REMARK_DATA', async () => {
      const response = await f.request('POST', '/receipts', {
        coBook: 'RCT',
        vchDate: DAY,
        mode: 'cash',
        partyAc: 'CUST01',
        amount: 1000,
        kasar: 50,
        itDesc: "c3 ramesh's rct",
      });
      expect(response.statusCode, response.body).toBe(201);
      const held = await texts('RCT', '00001');
      expect(held.cash).toEqual([{ sr: 1, remark: 'C3 RAMESHS RCT', payee: '', bank: '' }]);
      // 01 party Cr and 02 cash Dr carry the remark; 03 and 04, the kasar pair, carry none.
      expect(legs(held)).toEqual([
        ['101', 'C3 RAMESHS RCT'],
        ['102', 'C3 RAMESHS RCT'],
        ['103', ''],
        ['104', ''],
      ]);
      expect(held.dayBook.length).toBeGreaterThan(0);
      for (const row of held.dayBook) expect(row.remark).toBe('C3 RAMESHS RCT');
      expect(held.remarks).toEqual([{ sr: 1, remark: 'C3 RAMESHS RCT' }]);
      // The screen reads the voucher back as it was saved.
      const read = (await f.request('GET', '/receipts/00001?coBook=RCT')).json();
      expect(read.lines[0].itDesc).toBe('C3 RAMESHS RCT');
    });

    it('a grid in Cash Received (the Win(2) scenario): each row holds its own remark in every table', async () => {
      const response = await f.request('POST', '/receipts/multi', {
        coBook: 'RCT',
        vchDate: DAY,
        mode: 'cash',
        lines: [
          { partyAc: 'CUST01', amount: 1500, kasar: 50, itDesc: "c3 ramesh's rct two a" },
          { partyAc: 'CUST02', amount: 700, itDesc: 'c3 suresh rct two b' },
        ],
      });
      expect(response.statusCode, response.body).toBe(201);
      const held = await texts('RCT', '00002');
      expect(held.cash).toEqual([
        { sr: 1, remark: 'C3 RAMESHS RCT TWO A', payee: '', bank: '' },
        { sr: 2, remark: 'C3 SURESH RCT TWO B', payee: '', bank: '' },
      ]);
      expect(legs(held)).toEqual([
        ['101', 'C3 RAMESHS RCT TWO A'],
        ['102', 'C3 RAMESHS RCT TWO A'],
        ['103', ''],
        ['104', ''],
        ['201', 'C3 SURESH RCT TWO B'],
        ['202', 'C3 SURESH RCT TWO B'],
      ]);
      expect(held.remarks).toEqual([
        { sr: 1, remark: 'C3 RAMESHS RCT TWO A' },
        { sr: 2, remark: 'C3 SURESH RCT TWO B' },
      ]);
    });

    it('B204: Bank Payment in BANK mode saves the Chq Ac Name and the Bank Name, held the same way', async () => {
      const response = await f.request('POST', '/payments', {
        coBook: 'BKP',
        vchDate: DAY,
        mode: 'bank',
        partyAc: 'CUST02',
        amount: 900,
        kasar: 20,
        itDesc: 'c3 bp one',
        chqPrintName: "c3 suresh's",
        bankName: 'hdfc bank',
      });
      expect(response.statusCode, response.body).toBe(201);
      const held = await texts('BKP', '00001');
      expect(held.cash).toEqual([
        { sr: 1, remark: 'C3 BP ONE', payee: 'C3 SURESHS', bank: 'HDFC BANK' },
      ]);
      expect(held.remarks).toEqual([{ sr: 1, remark: 'C3 BP ONE' }]);
      // 107 party Dr / 108 bank Cr carry the remark; 109 and 110, the kasar pair, none (Bank_Ledr, Ac_Ledr.cs:607-609).
      expect(legs(held)).toEqual([
        ['107', 'C3 BP ONE'],
        ['108', 'C3 BP ONE'],
        ['109', ''],
        ['110', ''],
      ]);
    });

    it('B204: Bank Received in BANK mode saves the Bank Name and the Chq Ac Name too, grid rows each with their own', async () => {
      const one = await f.request('POST', '/receipts', {
        coBook: 'BKR',
        vchDate: DAY,
        mode: 'bank',
        partyAc: 'CUST01',
        amount: 2000,
        itDesc: 'c3 br one',
        chqPrintName: 'c3 ramesh',
        bankName: 'hdfc',
      });
      expect(one.statusCode, one.body).toBe(201);
      expect((await texts('BKR', '00001')).cash).toEqual([
        { sr: 1, remark: 'C3 BR ONE', payee: 'C3 RAMESH', bank: 'HDFC' },
      ]);
      const many = await f.request('POST', '/receipts/multi', {
        coBook: 'BKR',
        vchDate: DAY,
        mode: 'bank',
        lines: [
          { partyAc: 'CUST01', amount: 10, chqPrintName: "o'neil", bankName: 'sbi' },
          { partyAc: 'CUST02', amount: 20, chqPrintName: 'second payee', bankName: "icici's" },
        ],
      });
      expect(many.statusCode, many.body).toBe(201);
      expect((await texts('BKR', '00002')).cash).toEqual([
        { sr: 1, remark: '', payee: 'ONEIL', bank: 'SBI' },
        { sr: 2, remark: '', payee: 'SECOND PAYEE', bank: 'ICICIS' },
      ]);
    });

    it('text the form could already hold stays as it is, a blank stays blank, and a name from the master keeps its case', async () => {
      const response = await f.request('POST', '/payments', {
        coBook: 'PAY',
        vchDate: DAY,
        mode: 'cash',
        partyAc: 'CUST01',
        partyName: 'Mixed Case Name',
        amount: 5,
        itDesc: 'RENT - A/C 12',
      });
      expect(response.statusCode, response.body).toBe(201);
      expect((await texts('PAY', '00001')).cash).toEqual([
        { sr: 1, remark: 'RENT - A/C 12', payee: '', bank: '' },
      ]);
      const names = await f.query<Array<{ n: string }>>(
        `SELECT coalesce("AC_NAME",'') n FROM "CASH_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='PAY' AND "VCH_NO"='00001'`,
        tenantId,
      );
      // An account name is master data: the desktop copies the cell, and the master holds it as it was keyed.
      expect(names).toEqual([{ n: 'Mixed Case Name' }]);
      const master = await f.query<Array<{ n: string }>>(
        `SELECT "AC_NAME" n FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "AC_CODE"='CUST01'`,
        tenantId,
      );
      expect(master).toEqual([{ n: 'First Customer' }]);
    });

    it('a save of what the screen read changes no value, and an edit holds the new text the same way', async () => {
      const read = (await f.request('GET', '/payments/00001?coBook=BKP')).json();
      const same = {
        coBook: 'BKP',
        vchDate: DAY,
        mode: read.mode,
        partyAc: read.partyAc,
        partyName: read.partyName,
        amount: read.amount,
        kasar: read.kasar,
        chqNo: read.chqNo,
        clrDate: read.lines[0].clrDate ?? '',
        bankCharges: read.lines[0].bankCharges ?? 0,
        chqPrintName: read.lines[0].chqPrintName,
        bankName: read.lines[0].bankName,
        itDesc: read.lines[0].itDesc,
      };
      expect(same).toMatchObject({
        mode: 'bank',
        chqPrintName: 'C3 SURESHS',
        bankName: 'HDFC BANK',
        itDesc: 'C3 BP ONE',
      });
      const before = await snapshotTenant(f.owner, tenantId);
      const unchanged = await f.request('PUT', '/payments/00001', same);
      expect(unchanged.statusCode, unchanged.body).toBe(200);
      const diff = valueDiff(diffTenant(before, await snapshotTenant(f.owner, tenantId)));
      expect(diff.removed, 'nothing the voucher held changed').toEqual({});
      expect(Object.keys(diff.added)).toEqual(['audit_log']);

      const edited = await f.request('PUT', '/payments/00001', {
        ...same,
        itDesc: "c3 bp's two",
        chqPrintName: 'c3 suresh',
        bankName: '',
      });
      expect(edited.statusCode, edited.body).toBe(200);
      const held = await texts('BKP', '00001');
      expect(held.cash).toEqual([{ sr: 1, remark: 'C3 BPS TWO', payee: 'C3 SURESH', bank: '' }]);
      expect(legs(held)).toEqual([
        ['107', 'C3 BPS TWO'],
        ['108', 'C3 BPS TWO'],
        ['109', ''],
        ['110', ''],
      ]);
      expect(held.remarks).toEqual([{ sr: 1, remark: 'C3 BPS TWO' }]);
    });
  },
);
