import { describe, expect, it } from 'vitest';
import {
  gridLinesBody,
  hasBankCells,
  linesFromVoucher,
  lockedMessage,
  payeeAfterPick,
  buildSingleBody,
  type SingleEntry,
} from '../lib/cashBankEntry';

/**
 * The Cash/Bank screen's rules (WP-V1F), each read off the desktop TR_CASH source:
 *
 *   B118  picking the account of a new row in a BANK PAY book always sets the Chq Ac Name box (TR_CASH.cs:2297-2300)
 *   U117  the bank layout always has Chq No, Clearing Dt and Charges (TR_CASH.cs:1754-1772)
 *   U122  Delete checks the Lock Date first (TR_CASH.cs:3207-3209) and says so in the desktop's words
 *
 * Synthetic names and amounts only.
 */
const blank: SingleEntry = {
  partyAc: '',
  partyName: '',
  amount: '',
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
const head = (kind: 'receipt' | 'payment', mode: string) => ({
  kind,
  coBook: 'BKP',
  vchDate: '2026-06-15',
  mode,
  bankAc: '',
  empCode: '',
});

describe('hasBankCells: the modes that lay out the bank grid for one party', () => {
  it('is the bank and cheque modes; cash, card and UPI have their own boxes', () => {
    expect(['bank', 'cheque', 'cash', 'card', 'upi'].map(hasBankCells)).toEqual([
      true,
      true,
      false,
      false,
      false,
    ]);
  });
});

describe('payeeAfterPick (B118, TR_CASH.cs:2297-2300)', () => {
  const at = (over: Partial<Parameters<typeof payeeAfterPick>[0]> = {}) => ({
    kind: 'payment' as const,
    mainBook: 'BANK PAY',
    mode: 'bank',
    saved: false,
    ...over,
  });

  it('sets the Chq Ac Name box to the account name on every pick in a BANK PAY book, filled or not', () => {
    expect(payeeAfterPick(at(), 'SECOND PARTY', '')).toBe('SECOND PARTY');
    // The old rule filled the box only when it was empty: the next cheque kept the old payee.
    expect(payeeAfterPick(at(), 'SECOND PARTY', 'FIRST PARTY')).toBe('SECOND PARTY');
  });

  it('leaves the box alone for BANK REC, the cash books and a voucher that is already saved', () => {
    expect(payeeAfterPick(at({ kind: 'receipt', mainBook: 'BANK REC' }), 'B', 'A')).toBe('A');
    expect(payeeAfterPick(at({ kind: 'receipt', mainBook: 'BANK REC' }), 'B', '')).toBe('');
    expect(payeeAfterPick(at({ mainBook: 'CASH PAY', mode: 'cash' }), 'B', 'A')).toBe('A');
    // TR_CASH.cs:2297 tests `mSG.Row == mSG.Rows - 1`: only the new, last row follows the account.
    expect(payeeAfterPick(at({ saved: true }), 'B', 'A')).toBe('A');
  });

  it("treats the web's generic PAYMENT book as BANK PAY only in the bank layout", () => {
    expect(payeeAfterPick(at({ mainBook: 'PAYMENT', mode: 'cheque' }), 'B', 'A')).toBe('B');
    expect(payeeAfterPick(at({ mainBook: 'PAYMENT', mode: 'bank' }), 'B', 'A')).toBe('B');
    expect(payeeAfterPick(at({ mainBook: 'PAYMENT', mode: 'cash' }), 'B', 'A')).toBe('A');
    expect(
      payeeAfterPick(at({ mainBook: 'RECEIPT', kind: 'receipt', mode: 'bank' }), 'B', 'A'),
    ).toBe('A');
  });
});

describe('lockedMessage (U122, TR_CASH.cs:3207-3209)', () => {
  const text = (d: string) =>
    `You Cant Save and Delete This Voucher Becouse Lock Date is = ${d} ....`;

  it('blocks a voucher dated on or before the Lock Date, with the desktop text and dd/MM/yyyy', () => {
    expect(lockedMessage('2026-06-15', '2026-06-15')).toBe(text('15/06/2026'));
    expect(lockedMessage('2026-07-01', '2026-06-15')).toBe(text('01/07/2026'));
  });

  it('lets a later voucher through, and a company with no Lock Date', () => {
    expect(lockedMessage('2026-06-14', '2026-06-15')).toBeNull();
    expect(lockedMessage('', '2026-06-15')).toBeNull();
    expect(lockedMessage('2026-06-15', '')).toBeNull();
  });
});

describe('buildSingleBody (U117, B118)', () => {
  const stale: SingleEntry = {
    ...blank,
    partyAc: 'P1',
    partyName: 'FIRST PARTY',
    amount: '1000',
    narration: 'march',
    chqNo: ' 123456 ',
    clrDate: '2026-06-20',
    charges: '18',
    chqPrintName: ' FIRST PARTY LTD ',
    bankName: ' HDFC ',
    cardCommissionPct: '2',
    upiId: 'p@upi',
    pan: 'ABCDE1234F',
    kasar: '10',
  };

  it('sends the whole bank layout in bank and cheque modes: cheque, clearing date, charges, payee, bank', () => {
    for (const mode of ['bank', 'cheque']) {
      expect(buildSingleBody(head('payment', mode), stale)).toEqual({
        coBook: 'BKP',
        vchDate: '2026-06-15',
        partyAc: 'P1',
        partyName: 'FIRST PARTY',
        amount: 1000,
        mode,
        bankAc: undefined,
        pan: 'ABCDE1234F',
        kasar: 10,
        empCode: undefined,
        itDesc: 'march',
        chqNo: '123456',
        clrDate: '2026-06-20',
        bankCharges: 18,
        chqPrintName: 'FIRST PARTY LTD',
        bankName: 'HDFC',
      });
    }
  });

  it('sends an empty bank cell as an empty cell, so an edit can clear it', () => {
    const body = buildSingleBody(head('receipt', 'bank'), { ...blank, partyAc: 'P1', amount: '5' });
    expect(body).toMatchObject({
      chqNo: undefined,
      clrDate: '',
      bankCharges: 0,
      chqPrintName: '',
      bankName: '',
      itDesc: '',
    });
  });

  it('sends no bank cell outside the bank layout, whatever stale text the boxes hold', () => {
    for (const mode of ['cash', 'card', 'upi']) {
      const body = buildSingleBody(head('receipt', mode), stale);
      for (const cell of ['chqNo', 'clrDate', 'bankCharges', 'chqPrintName'])
        expect(body, `${mode} ${cell}`).not.toHaveProperty(cell);
    }
    expect(buildSingleBody(head('receipt', 'cash'), stale)).not.toHaveProperty('bankName');
  });

  it('keeps the card and UPI boxes of a receipt (a web addition, D17)', () => {
    expect(buildSingleBody(head('receipt', 'card'), stale)).toMatchObject({
      cardCommissionPct: 2,
      bankName: ' HDFC ',
    });
    expect(buildSingleBody(head('receipt', 'upi'), stale)).toMatchObject({
      upiId: 'p@upi',
      bankName: ' HDFC ',
    });
    // A payment has neither.
    expect(buildSingleBody(head('payment', 'card'), stale)).not.toHaveProperty('cardCommissionPct');
  });
});

describe('gridLinesBody', () => {
  const row = {
    partyAc: ' C1 ',
    partyName: 'ONE',
    amount: '100',
    kasar: '',
    itDesc: 'r',
    chqNo: ' 9 ',
    clrDate: '',
    charges: '',
    chqPrintName: ' PAYEE ',
    bankName: '',
  };

  it('saves a row with an account and an Amount or Kasar (TR_CASH.cs:3014)', () => {
    const lines = gridLinesBody(
      [
        row,
        { ...row, partyAc: '' },
        { ...row, amount: '0', kasar: '' },
        { ...row, partyAc: 'C2', amount: '', kasar: '5' },
      ],
      false,
    );
    expect(lines.map((l) => [l.partyAc, l.amount, l.kasar])).toEqual([
      ['C1', 100, undefined],
      ['C2', 0, 5],
    ]);
    expect(lines[0]).not.toHaveProperty('chqNo');
  });

  it('carries the bank cells of every row in the bank layout', () => {
    expect(gridLinesBody([row], true)[0]).toMatchObject({
      chqNo: '9',
      clrDate: undefined,
      bankCharges: 0,
      chqPrintName: 'PAYEE',
      bankName: '',
    });
  });
});

describe('linesFromVoucher (TR_CASH DISPLAY_DATA, TR_CASH.cs:2742-2834)', () => {
  it('turns every saved row into grid cells; an absent charge or kasar is an empty cell', () => {
    expect(
      linesFromVoucher([
        {
          partyAc: 'C1',
          partyName: 'ONE',
          amount: 1000,
          kasar: 0,
          itDesc: 'a',
          bankCharges: 18,
          clrDate: '2026-06-20',
          chqNo: '123456',
          chqPrintName: 'PAYEE',
          bankName: 'HDFC',
        },
        { partyAc: 'C2', partyName: 'TWO', amount: 5, kasar: 2, itDesc: '' },
      ]),
    ).toEqual([
      {
        partyAc: 'C1',
        partyName: 'ONE',
        amount: '1000',
        kasar: '',
        itDesc: 'a',
        chqNo: '123456',
        clrDate: '2026-06-20',
        charges: '18',
        chqPrintName: 'PAYEE',
        bankName: 'HDFC',
      },
      {
        partyAc: 'C2',
        partyName: 'TWO',
        amount: '5',
        kasar: '2',
        itDesc: '',
        chqNo: '',
        clrDate: '',
        charges: '',
        chqPrintName: '',
        bankName: '',
      },
    ]);
  });
});
