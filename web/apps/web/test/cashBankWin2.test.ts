import { describe, expect, it } from 'vitest';
import {
  amountEnterStays,
  bookBalanceLabel,
  buildSingleBody,
  cashBankTyped,
  escapeAction,
} from '../lib/cashBankEntry';
import { weekdayOf } from '../lib/voucherClock';

/**
 * The Cash/Bank screen's rules from the Win(2) desktop comparison (WP-V1F round 2), each read off the desktop TR_CASH
 * source:
 *
 *   U211  TR_CASH_KeyPress (TR_CASH.cs:2862-2875, KeyPreview :1719) replaces every key typed on the form with its upper-case
 *         and swallows key 39, the apostrophe
 *   U215  TEXT_ENTRY_KeyDown column 5 (TR_CASH.cs:2305-2310): Enter on an Amount of zero keeps the cursor in the cell
 *   U202  CLEAR_DATA (TR_CASH.cs:2698-2727) writes the closing balance of the book's slot 1 as "0.00 : Cr Balance" (red),
 *         "0.00 : Dr Balance" (blue) or ": Balance"
 *   U203  TR_CASH_KeyDown (TR_CASH.cs:3229-3248): Esc closes a form with nothing entered, else goes to Employee
 *   U204  mDay is `Format(date, "dddd")` (TR_CASH.cs:2625, :2762) and Save writes `VCH_TIME = mVchDate + " " + mTime` (:3048)
 *
 * Synthetic text and amounts only.
 */
describe('typed text (U211)', () => {
  it("upper-cases every key and drops the apostrophe: c3 ramesh's rct is C3 RAMESHS RCT", () => {
    expect(cashBankTyped("c3 ramesh's rct")).toBe('C3 RAMESHS RCT');
    expect(cashBankTyped("c3 ramesh's rct two a")).toBe('C3 RAMESHS RCT TWO A');
  });

  it('drops every apostrophe and keeps digits, spaces and punctuation', () => {
    expect(cashBankTyped("o'neil's a/c 12-b, no.5")).toBe('ONEILS A/C 12-B, NO.5');
    expect(cashBankTyped("'''")).toBe('');
    expect(cashBankTyped('')).toBe('');
  });

  it('leaves text the form could already hold as it is', () => {
    expect(cashBankTyped('HDFC BANK LTD')).toBe('HDFC BANK LTD');
  });
});

describe('Enter on an Amount (U215)', () => {
  it('stays in the cell for a blank, zero or non-numeric amount (VB Val is 0)', () => {
    for (const text of ['', ' ', '0', '0.00', '-0', '.0', 'abc', ' 0 ', '0 KG'])
      expect(amountEnterStays(text), JSON.stringify(text)).toBe(true);
  });

  it('goes on for any other amount, the leading number being what Val reads', () => {
    for (const text of ['1', '0.01', '1000.50', '5 KG', '1,000', '-5'])
      expect(amountEnterStays(text), JSON.stringify(text)).toBe(false);
  });
});

describe('the book balance label (U202)', () => {
  it('shows a debit balance as "<amount> : Dr Balance" in blue, written 0.00 without separators', () => {
    expect(bookBalanceLabel(-1000)).toEqual({ text: '1000.00 : Dr Balance', tone: 'dr' });
    expect(bookBalanceLabel(-88660)).toEqual({ text: '88660.00 : Dr Balance', tone: 'dr' });
    expect(bookBalanceLabel(-600.5)).toEqual({ text: '600.50 : Dr Balance', tone: 'dr' });
  });

  it('shows a credit balance as "<amount> : Cr Balance" in red', () => {
    expect(bookBalanceLabel(250)).toEqual({ text: '250.00 : Cr Balance', tone: 'cr' });
  });

  it('shows ": Balance" when the book holds nothing, also for an amount that rounds to nothing', () => {
    expect(bookBalanceLabel(0)).toEqual({ text: ': Balance', tone: 'nil' });
    expect(bookBalanceLabel(0.004)).toEqual({ text: ': Balance', tone: 'nil' });
    expect(bookBalanceLabel(-0.004)).toEqual({ text: ': Balance', tone: 'nil' });
  });

  it('keeps the label the form starts with when the book has no slot 1 account', () => {
    expect(bookBalanceLabel(null)).toEqual({ text: ': Amt', tone: 'nil' });
  });
});

describe('Esc (U203)', () => {
  it('closes a screen with nothing entered and no voucher open', () => {
    expect(escapeAction({ entered: false, loaded: false })).toBe('close');
  });

  it('goes to Employee once something is entered, or a voucher is open', () => {
    expect(escapeAction({ entered: true, loaded: false })).toBe('employee');
    expect(escapeAction({ entered: false, loaded: true })).toBe('employee');
    expect(escapeAction({ entered: true, loaded: true })).toBe('employee');
  });
});

describe('the Day box (U204)', () => {
  it('names the weekday of the voucher date in full (the Win(2) lab: 01/12/2026 read Tuesday)', () => {
    expect(weekdayOf('2026-12-01')).toBe('Tuesday');
    expect(weekdayOf('2026-12-02')).toBe('Wednesday');
    expect(weekdayOf('2026-06-14')).toBe('Sunday');
    expect(weekdayOf('2024-02-29')).toBe('Thursday');
    expect(weekdayOf('2026-04-04')).toBe('Saturday');
  });

  it('is blank while the date box holds no date, or one that is not on the calendar', () => {
    for (const text of ['', '01/12/2026', '2026-13-01', '2026-02-31', '2026-1-1', 'x'])
      expect(weekdayOf(text), text).toBe('');
  });
});

describe('the clock a create sends (U204)', () => {
  const head = {
    kind: 'receipt' as const,
    coBook: 'RCT',
    vchDate: '2026-06-15',
    mode: 'cash',
    bankAc: '',
    empCode: '',
  };
  const entry = {
    partyAc: 'P1',
    partyName: '',
    amount: '5',
    kasar: '',
    narration: '',
    pan: '',
    chqNo: '',
    clrDate: '',
    charges: '',
    chqPrintName: '',
    bankName: '',
    cardCommissionPct: '',
    upiId: '',
  };

  it('sends the clock the form shows as vchTime, and nothing when the box is blank or an edit sends none', () => {
    expect(buildSingleBody({ ...head, vchTime: '10:15:20' }, entry)).toMatchObject({
      vchTime: '10:15:20',
    });
    for (const none of [undefined, '']) {
      const body = buildSingleBody({ ...head, vchTime: none }, entry);
      expect(body.vchTime, String(none)).toBeUndefined();
    }
  });
});
