import { describe, expect, it } from 'vitest';
import { contraLines, contraPostInput, contraRows } from '../src/modules/finance/contra.js';

/**
 * WP-31 (N246 / G258): the Contra Entry grid rules, with no database.
 * Cases: contra.grid.row1-positional, contra.grid.empty-refused, contra.grid.negative-amount,
 * contra.grid.rounding, contra.grid.mixed-sides-refused (unit part), contra.create.mirror-description.
 */
const NOT_SAME = 'You Cant Save This Voucher Becouse Cr Value and Dr Value is not same....';
const input = (lines: unknown[]) => ({ scope: {} as never, lines: lines as never });

describe('contraLines (TR_CONTRA grid rules)', () => {
  it('keeps row 1 positional: a blank row 1 is not replaced by row 2 (TR_CONTRA.cs:2781)', () => {
    // Dr total 0 (row 1 blank), Cr total 100 + 0.
    expect(() =>
      contraLines(
        input([
          { crdr: 'DR', acCode: '', amount: 0 },
          { crdr: 'CR', acCode: '00001', amount: 100 },
        ]),
      ),
    ).toThrow(NOT_SAME);
  });

  it.each([
    ['no rows', []],
    ['three blank rows', [{ acCode: '', amount: 0 }, { acCode: '', amount: 0 }, { amount: 0 }]],
    ['one filled row', [{ crdr: 'DR', acCode: '00008', amount: 100 }]],
  ])('refuses %s with the desktop Cr/Dr text (TR_CONTRA.cs:2694)', (_name, lines) => {
    expect(() => contraLines(input(lines))).toThrow(NOT_SAME);
  });

  it('takes a negative amount with its sign (TR_CONTRA.cs:2765, :2787-2797; CON-055)', () => {
    const lines = contraLines(
      input([
        { crdr: 'DR', acCode: '00008', amount: -100 },
        { crdr: 'CR', acCode: '00001', amount: -100 },
      ]),
    );
    expect(contraRows(lines).map((row) => [row.AC_CODE, row.DR_AMT, row.CR_AMT])).toEqual([
      ['00001', 0, -100],
      ['00008', -100, 0],
    ]);
  });

  it('refuses an amount with no account (the desktop would drop the row and unbalance the ledger)', () => {
    expect(() =>
      contraLines(
        input([
          { crdr: 'DR', acCode: '00008', amount: 100 },
          { crdr: 'CR', acCode: '00001', amount: 60 },
          { crdr: 'CR', acCode: '', amount: 40 },
        ]),
      ),
    ).toThrow('Account code is required on row 3');
  });

  it('refuses a later row on the same side as row 1 (TR_CONTRA.cs:1538: later rows take the other side)', () => {
    expect(() =>
      contraLines(
        input([
          { crdr: 'DR', acCode: '00008', amount: 100 },
          { crdr: 'DR', acCode: '00001', amount: 50 },
          { crdr: 'CR', acCode: '00009', amount: 150 },
        ]),
      ),
    ).toThrow('A contra row after the first must take the opposite side of row 1');
  });

  it('skips a blank later row and rounds every cell to 2 decimals (TR_CONTRA.cs:1695)', () => {
    const lines = contraLines(
      input([
        { crdr: 'DR', acCode: '00008', amount: 1234.567 },
        { crdr: 'CR', acCode: '', amount: 0 },
        { crdr: 'CR', acCode: '00001', amount: 1234.567 },
      ]),
    );
    expect(lines.map((l) => [l.acCode, l.amount])).toEqual([
      ['00008', 1234.57],
      ['00001', 1234.57],
    ]);
  });

  it('accepts 0.04 + 0.06 = 0.1 although the float sum is 0.09999999999999999', () => {
    const lines = contraLines(
      input([
        { crdr: 'DR', acCode: '00008', amount: 0.1 },
        { crdr: 'CR', acCode: '00001', amount: 0.04 },
        { crdr: 'CR', acCode: '00009', amount: 0.06 },
      ]),
    );
    expect(lines).toHaveLength(3);
  });

  it('a first row on CR makes every later row DR', () => {
    const lines = contraLines(
      input([
        { crdr: 'CR', acCode: '00008', amount: 100 },
        { crdr: 'DR', acCode: '00001', amount: 60 },
        { crdr: 'DR', acCode: '00009', amount: 40 },
      ]),
    );
    expect(lines.map((l) => l.crdr)).toEqual(['CR', 'DR', 'DR']);
  });
});

describe('contraRows (CONTRA_DATA pairs, TR_CONTRA.cs:2760-2866)', () => {
  const grid = contraLines(
    input([
      { crdr: 'DR', acCode: '00008', itDesc: 'DEPOSIT', amount: 3000.5 },
      { crdr: 'CR', acCode: '00001', itDesc: 'FROM CASH', amount: 1000.25 },
      { crdr: 'CR', acCode: '00009', itDesc: 'FROM B2', amount: 2000.25 },
    ]),
  );

  it('writes counter and mirror rows with one running SR_NO', () => {
    const rows = contraRows(grid).map((r) => [
      r.SR_NO,
      r.LDR_TYPE,
      r.CRDR_TYPE,
      r.AC_CODE,
      r.DR_AMT,
      r.CR_AMT,
    ]);
    expect(rows).toEqual([
      [1, '0', 'CR', '00001', 0, 1000.25],
      [2, '1', 'DR', '00008', 1000.25, 0],
      [3, '0', 'CR', '00009', 0, 2000.25],
      [4, '1', 'DR', '00008', 2000.25, 0],
    ]);
  });

  it("gives the mirror row 1's description (TR_CONTRA.cs:2868), the counter its own", () => {
    expect(contraRows(grid).map((r) => r.IT_DESC)).toEqual([
      'FROM CASH',
      'DEPOSIT',
      'FROM B2',
      'DEPOSIT',
    ]);
  });
});

/**
 * B108: Contra_Ledr (Ac_Ledr.cs:842-845) inserts the money legs of a voucher only `WHERE B.MAIN_BOOK = 'CONTRA' AND
 * B.BOOK_INOUT = 'O'`; Contra_Rojmel (Ac_Rojmel.cs:336-340) has no BOOK_INOUT condition, and Vch_Remark
 * (TR_CONTRA.cs:2890) does not read the book at all. So a Contra book that is not outward still gets its CONTRA_DATA
 * rows, its day book and its remarks, and no AC_DATA leg.
 */
describe('contraPostInput (Contra_Ledr is gated on BOOK_INOUT, Ac_Ledr.cs:842-845)', () => {
  const grid = contraLines(
    input([
      { crdr: 'DR', acCode: '00008', itDesc: 'ROW ONE', amount: 250 },
      { crdr: 'CR', acCode: '00001', itDesc: 'ROW TWO', amount: 250 },
    ]),
  );
  const key = {
    CO_CODE: '01',
    LC_CODE: '01',
    CO_YEAR: '2026-2027',
    CO_BOOK: 'CON',
    VCH_NO: '00001',
  };
  const post = (inout: string, mainBook = 'CONTRA') =>
    contraPostInput(contraRows(grid), {
      key,
      book: { shortName: 'CON', mainBook, inout },
      vchDate: new Date('2026-06-15T00:00:00.000Z'),
      empCode: '',
      voucherTime: new Date('2026-06-15T10:20:30.000Z'),
      hiddenVoucherNo: '00001',
      mainUser: 'ADMIN',
    });
  const tables = (posting: ReturnType<typeof post>) => (posting.writes ?? []).map((w) => w.table);

  it.each(['O', 'o', ' O '])(
    'an outward book (BOOK_INOUT %j) posts one leg per CONTRA_DATA row, keyed STR(SR_NO)+01 or +02',
    (inout) => {
      const posting = post(inout);
      expect(
        posting.ledger.lines.map((l) => [
          String(l.legKeySuffix).trim(),
          l.AC_CODE,
          l.DR_AMT,
          l.CR_AMT,
        ]),
      ).toEqual([
        ['101', '00001', 0, 250],
        ['202', '00008', 250, 0],
      ]);
    },
  );

  it.each(['I', 'i', '', ' ', 'X'])(
    'a book whose BOOK_INOUT is %j posts no ledger leg but keeps CONTRA_DATA, the day book and the remarks',
    (inout) => {
      const posting = post(inout);
      expect(posting.ledger.table).toBe('AC_DATA');
      expect(posting.ledger.lines).toEqual([]);
      expect(tables(posting)).toEqual(['CONTRA_DATA', 'ROJ_MEL_DATA', 'REMARK_DATA']);
      const dayBook = posting.writes!.find((w) => w.table === 'ROJ_MEL_DATA')!.rows;
      expect(dayBook.map((r) => [r.AC_CODE, r.DR_AMT, r.CR_AMT])).toEqual([
        ['00001', 0, 250],
        ['00008', 250, 0],
      ]);
    },
  );

  it("posts money legs for the CONTRA main book only (the desktop's join is MAIN_BOOK = 'CONTRA')", () => {
    expect(post('O', 'FINE JV').ledger.lines).toEqual([]);
    expect(post('O', 'contra').ledger.lines).toHaveLength(2);
  });
});
