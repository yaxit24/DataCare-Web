import { describe, expect, it } from 'vitest';
import {
  DELETE_QUESTION,
  DELETE_RIGHTS_MESSAGE,
  amountCell,
  buildSingleBody,
  deleteRefusal,
  gridLinesBody,
  hasBankCells,
  hasChequeCells,
  linesFromVoucher,
  lockedMessage,
  numberAfterSave,
  payeeAfterPick,
  type SingleEntry,
} from '../lib/cashBankEntry';

/**
 * The Cash/Bank screen's rules (WP-V1F), each read off the desktop TR_CASH source:
 *
 *   B118  picking the account of the last row of a BANK PAY voucher always sets the Chq Ac Name box (TR_CASH.cs:2297-2300),
 *         a voucher that was read back included (DISPLAY_DATA leaves its rows as the grid's rows, :2782-2826)
 *   U117  the bank layout always has Chq No, Clearing Dt and Charges (TR_CASH.cs:1754-1772)
 *   U116  after every save the next number goes into Voucher No (TR_CASH.cs:2674-2683)
 *   U122  Delete checks the Lock Date, then the delete right, then asks (TR_CASH.cs:3207-3215), in the desktop's words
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

describe('the layouts of one party (U117)', () => {
  const modes = ['bank', 'cheque', 'cash', 'card', 'upi'];

  it('lays out the whole bank grid in BANK mode only; cash, card and UPI have their own boxes', () => {
    expect(modes.map(hasBankCells)).toEqual([true, false, false, false, false]);
  });

  it('keeps the three boxes the web has always shown in CHEQUE mode: cheque no, payee and bank', () => {
    expect(modes.map(hasChequeCells)).toEqual([false, true, false, false, false]);
  });
});

describe('payeeAfterPick (B118, TR_CASH.cs:2297-2300)', () => {
  const at = (over: Partial<Parameters<typeof payeeAfterPick>[0]> = {}) => ({
    kind: 'payment' as const,
    mainBook: 'BANK PAY',
    mode: 'bank',
    ...over,
  });

  it('sets the Chq Ac Name box to the account name on every pick in a BANK PAY book, filled or not', () => {
    expect(payeeAfterPick(at(), 'SECOND PARTY', '')).toBe('SECOND PARTY');
    // The old rule filled the box only when it was empty: the next cheque kept the old payee.
    expect(payeeAfterPick(at(), 'SECOND PARTY', 'FIRST PARTY')).toBe('SECOND PARTY');
  });

  it("follows the pick on a voucher that was read back too: its row is the grid's last row (DISPLAY_DATA, :2782-2826)", () => {
    // TR_CASH.cs:2297 tests `mSG.Row == mSG.Rows - 1`; DISPLAY_DATA ends with `Rows -= 1`, so the one row of a one-line
    // voucher is that row, and a change of party on it names a new payee. `saved` was a proxy that kept the old one.
    expect(payeeAfterPick({ ...at(), saved: true } as never, 'NEW PARTY', 'OLD PARTY')).toBe(
      'NEW PARTY',
    );
  });

  it('leaves the box alone for BANK REC and the cash books', () => {
    expect(payeeAfterPick(at({ kind: 'receipt', mainBook: 'BANK REC' }), 'B', 'A')).toBe('A');
    expect(payeeAfterPick(at({ kind: 'receipt', mainBook: 'BANK REC' }), 'B', '')).toBe('');
    expect(payeeAfterPick(at({ mainBook: 'CASH PAY', mode: 'cash' }), 'B', 'A')).toBe('A');
  });

  it("treats the web's generic PAYMENT book as BANK PAY in the bank and cheque modes only", () => {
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

describe('deleteRefusal (U122, TR_CASH.cs:3207-3213)', () => {
  const locked = 'You Cant Save and Delete This Voucher Becouse Lock Date is = 15/06/2026 ....';
  const open = { lockDate: '', vchDate: '2026-06-15', canDelete: true, userDelete: false };

  it('says the desktop texts, and the question is the desktop question (:3215)', () => {
    expect(DELETE_RIGHTS_MESSAGE).toBe('You Have No Rights.....');
    expect(DELETE_QUESTION).toBe('Are You Sure To Delete This Voucher now?');
  });

  it('checks the Lock Date first, so a locked voucher says so whatever the right is', () => {
    expect(deleteRefusal({ ...open, lockDate: '2026-06-15' })).toBe(locked);
    expect(deleteRefusal({ ...open, lockDate: '2026-06-15', canDelete: false })).toBe(locked);
  });

  it("then checks the delete right, which the voucher's own USER_DELETE flag can stand in for (UsDelete or UserDelete)", () => {
    expect(deleteRefusal({ ...open, canDelete: false })).toBe('You Have No Rights.....');
    expect(deleteRefusal({ ...open, canDelete: false, userDelete: true })).toBeNull();
    expect(deleteRefusal({ ...open, userDelete: true })).toBeNull();
  });

  it('lets a delete go on to the question when neither check refuses', () => {
    expect(deleteRefusal(open)).toBeNull();
    expect(deleteRefusal({ ...open, lockDate: '2026-06-14' })).toBeNull();
  });
});

describe('numberAfterSave (U116, TR_CASH.cs:2674-2683)', () => {
  it('is one more than the voucher a new save took', () => {
    expect(numberAfterSave({ vchNo: 7, edited: false }, '00007')).toBe('00008');
    expect(numberAfterSave({ vchNo: 99999, edited: false }, '99999')).toBe('100000');
  });

  it('is the number the box already showed after an edit, which takes none', () => {
    expect(numberAfterSave({ vchNo: 3, edited: true }, '00009')).toBe('00009');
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

  it('sends the whole bank layout in BANK mode: cheque, clearing date, charges, payee, bank', () => {
    expect(buildSingleBody(head('payment', 'bank'), stale)).toEqual({
      coBook: 'BKP',
      vchDate: '2026-06-15',
      partyAc: 'P1',
      partyName: 'FIRST PARTY',
      amount: 1000,
      mode: 'bank',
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
  });

  it('sends only the three boxes of CHEQUE mode, with no clearing date or charges', () => {
    const body = buildSingleBody(head('payment', 'cheque'), stale);
    expect(body).toMatchObject({
      mode: 'cheque',
      chqNo: '123456',
      chqPrintName: 'FIRST PARTY LTD',
      bankName: 'HDFC',
    });
    for (const cell of ['clrDate', 'bankCharges']) expect(body).not.toHaveProperty(cell);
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

describe('amountCell (TR_CASH.cs:1979-1983)', () => {
  it.each([
    ['1500', '1500.00'],
    ['15x', '15.00'],
    ['', '0.00'],
    ['abc', '0.00'],
    ['12.345', '12.35'],
  ])('redraws %s as %s', (typed, drawn) => expect(amountCell(typed)).toBe(drawn));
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

  it('sends each row with its number in the grid, which a blanked row above does not change (TR_CASH.cs:3034)', () => {
    const blank = { ...row, partyAc: '', amount: '', itDesc: '' };
    expect(gridLinesBody([row, blank, { ...row, partyAc: 'C3' }], false)).toMatchObject([
      { srNo: 1, partyAc: 'C1' },
      { srNo: 3, partyAc: 'C3' },
    ]);
  });

  it('reads an amount as Val does: the leading number, 2 decimals (TR_CASH.cs:3041-3043)', () => {
    expect(gridLinesBody([{ ...row, amount: '15x', kasar: 'abc' }], false)).toMatchObject([
      { amount: 15, kasar: undefined },
    ]);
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
  // V16-05: the reader leaves the ordinary date out of the line, and the cell came back blank.
  it('shows the saved Clearing Dt of a bank voucher, the voucher date when no other was typed (TR_CASH.cs:2821)', () => {
    const rows = [
      { partyAc: 'C1', amount: 10 },
      { partyAc: 'C2', amount: 5, clrDate: '2026-06-20' },
    ];
    expect(linesFromVoucher(rows, '2026-06-15').map((l) => l.clrDate)).toEqual([
      '2026-06-15',
      '2026-06-20',
    ]);
  });
  // Format(Val(...), "0.00") for all three amounts (TR_CASH.cs:2812-2814); this test pinned bare numbers before.
  it('turns every saved row into grid cells, the amounts as "0.00"', () => {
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
        amount: '1000.00',
        kasar: '0.00',
        itDesc: 'a',
        chqNo: '123456',
        clrDate: '2026-06-20',
        charges: '18.00',
        chqPrintName: 'PAYEE',
        bankName: 'HDFC',
      },
      {
        partyAc: 'C2',
        partyName: 'TWO',
        amount: '5.00',
        kasar: '2.00',
        itDesc: '',
        chqNo: '',
        clrDate: '',
        charges: '0.00',
        chqPrintName: '',
        bankName: '',
      },
    ]);
  });
});
