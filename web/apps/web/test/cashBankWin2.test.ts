import { describe, expect, it } from 'vitest';
import { blankLine, mblank } from '../components/CashBankGrid';
import {
  amountEnterStays,
  bookBalanceLabel,
  buildSingleBody,
  cashBankTyped,
  entryHasText,
  escapeAction,
  followVoucherDate,
  kasarEnterTarget,
} from '../lib/cashBankEntry';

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
 *   U204  Save writes `VCH_TIME = mVchDate + " " + mTime` (TR_CASH.cs:3048), so the create sends the clock the header
 *         shows; the Day box is WP-V2G's `ContraClockBoxes`, whose weekday rule `contraKeys.test.ts` pins
 *   U241  CommPassAdd (TR_CASH.cs:1861-1868) and mVchDate_KeyDown (:3503-3509) fill the Clearing Dt cell with the voucher
 *         date, so a bank book shows the date the save stores until another is typed over it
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

  it('goes to Employee once something is entered, or a loaded voucher is changed', () => {
    expect(escapeAction({ entered: true, loaded: false })).toBe('employee');
    expect(escapeAction({ entered: true, loaded: true, edited: true })).toBe('employee');
  });

  it('closes a loaded voucher that is unchanged (TR_CASH.cs:2833-2835, 3235)', () => {
    expect(escapeAction({ entered: true, loaded: true, edited: false })).toBe('close');
    expect(escapeAction({ entered: true, loaded: true })).toBe('close');
  });
});

describe('something entered (U203)', () => {
  const line = {
    partyAc: '',
    partyName: '',
    amount: '',
    kasar: '',
    itDesc: '',
    chqNo: '',
    clrDate: '',
    charges: '',
    chqPrintName: '',
    bankName: '',
  };
  const boxes = { partyAc: '', amount: '  ', narration: '', empCode: '' };

  it('is false for blank boxes and cells, spaces included', () => {
    expect(entryHasText(boxes, [line, { ...line }])).toBe(false);
    // The 0.00 an amount cell is redrawn with when the cursor passes it (TR_CASH.cs:1979-1983) is not an entry.
    const passed = { ...line, amount: '0.00', charges: '0.00', kasar: '0.00' };
    expect(entryHasText({ ...boxes, amount: '0.00' }, [passed])).toBe(false);
    expect(entryHasText(boxes, [{ ...passed, kasar: '0.01' }])).toBe(true);
  });

  it('is true once a box of the one party holds text, a remark typed alone included', () => {
    expect(entryHasText({ ...boxes, narration: 'RENT' }, [line])).toBe(true);
    expect(entryHasText({ ...boxes, empCode: '7' }, [line])).toBe(true);
  });

  it('is true once any cell of any grid row holds text', () => {
    expect(entryHasText(boxes, [line, { ...line, itDesc: 'RENT' }])).toBe(true);
    expect(entryHasText(boxes, [{ ...line, bankName: 'HDFC' }])).toBe(true);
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

describe('Kasar Enter on one party (U203)', () => {
  it('goes to Save, as the desktop order has no PAN box', () => {
    expect(kasarEnterTarget({ mode: 'cash', amount: '5000', pan: '' })).toBe('save');
    expect(kasarEnterTarget({ mode: 'cheque', amount: '900000', pan: '' })).toBe('save');
  });

  it('stops at an empty PAN when a cash amount is over the limit', () => {
    expect(kasarEnterTarget({ mode: 'cash', amount: '200001', pan: '' })).toBe('pan');
    expect(kasarEnterTarget({ mode: 'cash', amount: '200001', pan: 'ABCDE1234F' })).toBe('save');
  });
});

/**
 * U241: the bank grid's Clearing Dt cell holds the voucher date, as CommPassAdd writes it when a row is appended
 * (TR_CASH.cs:1861-1868, run by MSG_CLEAR :1811 at open, after every save, Delete and New) and mVchDate_KeyDown writes it
 * again when the date of a new voucher is entered (:3503-3509). So the box a bank book opens with shows the date the save
 * would store, and a cell follows a change of the voucher date until the operator types another date over it.
 */
describe('the Clearing Dt default (U241)', () => {
  it('moves a cell that still holds the old voucher date to the new one', () => {
    expect(followVoucherDate('2026-12-08', '2026-12-08', '2026-12-09')).toBe('2026-12-09');
    // An empty cell is the voucher date too (the save stores it, TR_CASH.cs:3022-3029), so it follows as well.
    expect(followVoucherDate('', '', '2026-12-09')).toBe('2026-12-09');
  });

  it('keeps a date the operator typed over it', () => {
    expect(followVoucherDate('2026-12-20', '2026-12-08', '2026-12-09')).toBe('2026-12-20');
    // An emptied cell is no longer the date it replaced: it stays as the operator left it.
    expect(followVoucherDate('', '2026-12-08', '2026-12-09')).toBe('');
  });

  it('follows each step of a date that is changed more than once', () => {
    const steps = ['2026-12-08', '2026-12-10', '2026-12-12'];
    let cell = steps[0]!;
    for (let i = 1; i < steps.length; i++) cell = followVoucherDate(cell, steps[i - 1]!, steps[i]!);
    expect(cell).toBe('2026-12-12');
  });

  it('gives a blank grid row the voucher date in its Clearing Dt cell (CommPassAdd, TR_CASH.cs:1861-1868)', () => {
    const row = blankLine('2026-12-08');
    expect(row.clrDate).toBe('2026-12-08');
    // Every other cell stays what mblank makes, so the row is a row the operator fills.
    expect({ ...row, clrDate: '' }).toEqual(mblank());
  });
});
