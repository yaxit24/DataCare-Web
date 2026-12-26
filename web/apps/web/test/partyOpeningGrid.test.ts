import type { KeyboardEvent } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { blankBill, recalc } from '../app/(app)/txn/ac-opbl/bills';
import { resolveGridKey } from '../components/GridKeyboard';
import {
  billGridKeyDown,
  emptyCellRefusal,
  leavesGridForHeads,
  OPENING_AMOUNT_ID,
  VCH_NO_COLUMN,
} from '../app/(app)/txn/ac-opbl/billGridKeys';

/**
 * Party Opening bill grid keys (U109). The decisions below are the desktop's TEXT_ENTRY_KeyDown, TR_AC_OPBL.cs:3034-3141:
 * column 1 (VchNo) blank + Enter leaves the grid for Opening Amount (:3088-3094); column 18 (Cr/Dr) + Enter on the last
 * row adds a row and goes to its VchNo (:3116-3122), on any other row goes to the next row's VchNo (:3123-3129).
 */
describe('Party Opening bill grid: Enter on a blank VchNo (TR_AC_OPBL.cs:3088-3094)', () => {
  const enter = { key: 'Enter' };
  it('leaves the grid when the VchNo cell is empty or only spaces', () => {
    expect(leavesGridForHeads(enter, { column: VCH_NO_COLUMN, value: '' })).toBe(true);
    expect(leavesGridForHeads(enter, { column: VCH_NO_COLUMN, value: '   ' })).toBe(true);
  });
  it('stays in the grid when the VchNo has text or the cell is another column', () => {
    expect(leavesGridForHeads(enter, { column: VCH_NO_COLUMN, value: '00012' })).toBe(false);
    expect(leavesGridForHeads(enter, { column: 1, value: '' })).toBe(false);
    expect(leavesGridForHeads(enter, { column: 17, value: '' })).toBe(false);
  });
  it('ignores other keys, modifiers and an Enter somebody already handled', () => {
    const blank = { column: VCH_NO_COLUMN, value: '' };
    expect(leavesGridForHeads({ key: 'Tab' }, blank)).toBe(false);
    expect(leavesGridForHeads({ key: 'ArrowDown' }, blank)).toBe(false);
    expect(leavesGridForHeads({ key: 'Enter', shiftKey: true }, blank)).toBe(false);
    expect(leavesGridForHeads({ key: 'Enter', ctrlKey: true }, blank)).toBe(false);
    expect(leavesGridForHeads({ key: 'Enter', metaKey: true }, blank)).toBe(false);
    expect(leavesGridForHeads({ key: 'Enter', altKey: true }, blank)).toBe(false);
    expect(leavesGridForHeads({ key: 'Enter', defaultPrevented: true }, blank)).toBe(false);
  });
});

/**
 * The page tags its cells 0-17 (VchNo to Cr/Dr), so the shared grid key table sees 18 columns. Without the tags the
 * table's own cell index counts the Sr. cell too, which made Enter on Amount look like the last column (it skipped
 * Cr/Dr) and left the new row unfocused: the row's first cell is not a control.
 */
describe('Party Opening bill grid: the 18 tagged columns through the shared key table', () => {
  const grid = { rowCount: 3, columnCount: 18 };
  it('Enter on Amount (16) goes to Cr/Dr (17), it does not skip it', () => {
    expect(resolveGridKey({ ...grid, key: 'Enter', row: 0, column: 16 })).toEqual({
      type: 'move',
      row: 0,
      column: 17,
    });
  });
  it('Enter on Cr/Dr of a row that is not the last goes to the next row, first column', () => {
    expect(resolveGridKey({ ...grid, key: 'Enter', row: 0, column: 17 })).toEqual({
      type: 'move',
      row: 1,
      column: 0,
    });
  });
  it('counts the Sr. cell when the cells carry no tags: Enter on Amount then looks like the last column', () => {
    // The page used to give the key table the cell's index in its table row (Sr. = 0, VchNo = 1 ... Cr/Dr = 18) with
    // 18 columns: Amount (17) resolved as the last one, so Enter skipped Cr/Dr, and the appended row's first cell, the
    // Sr. cell, held no control to focus.
    expect(
      resolveGridKey({ rowCount: 1, columnCount: 18, row: 0, key: 'Enter', column: 17 }),
    ).toEqual({
      type: 'append',
      row: 1,
      column: 0,
    });
  });
  it('Enter on Cr/Dr of the last row appends a row and targets its first column', () => {
    expect(resolveGridKey({ ...grid, key: 'Enter', row: 2, column: 17 })).toEqual({
      type: 'append',
      row: 3,
      column: 0,
    });
  });
});

/**
 * The table's key handler. Esc belongs to the screen (TR_AC_OPBL_KeyDown, :2920-2945: close when nothing changed, else leave
 * the grid and put the cursor on Save): the shared grid keys would swallow it, and the cursor now enters the grid as soon as
 * a party is chosen (:3016-3030), so a swallowed Esc would leave the operator no way out from the keyboard.
 */
describe('Party Opening bill grid: the table key handler', () => {
  afterEach(() => vi.unstubAllGlobals());
  const press = (key: string, cell?: { column: string; value: string }) => {
    const shared = vi.fn();
    const amount = { focus: vi.fn(), select: vi.fn() };
    vi.stubGlobal('document', {
      getElementById: (id: string) => (id === OPENING_AMOUNT_ID ? amount : null),
    });
    const event = {
      key,
      preventDefault: vi.fn(),
      target: {
        value: cell?.value ?? '',
        closest: () => (cell ? { dataset: { gridColumn: cell.column } } : null),
      },
    };
    billGridKeyDown(event as unknown as KeyboardEvent<HTMLElement>, shared);
    return { shared, amount, event };
  };

  it('leaves Esc to the screen, in any column', () => {
    for (const column of ['0', '5', '17']) {
      const { shared, event } = press('Escape', { column, value: 'x' });
      expect(shared).not.toHaveBeenCalled();
      expect(event.preventDefault).not.toHaveBeenCalled();
    }
  });
  it('sends Enter on a blank VchNo to Opening Amount, not to the shared keys', () => {
    const { shared, amount, event } = press('Enter', { column: '0', value: '' });
    expect(amount.focus).toHaveBeenCalledOnce();
    expect(amount.select).toHaveBeenCalledOnce();
    expect(event.preventDefault).toHaveBeenCalledOnce();
    expect(shared).not.toHaveBeenCalled();
  });
  it('gives every other key to the shared grid keys', () => {
    for (const [key, cell] of [
      ['Enter', { column: '0', value: '00012' }],
      ['Enter', { column: '16', value: '' }],
      ['ArrowDown', { column: '0', value: '' }],
      ['d', { column: '3', value: '' }],
    ] as const) {
      const { shared, amount } = press(key, cell);
      expect(shared).toHaveBeenCalledOnce();
      expect(amount.focus).not.toHaveBeenCalled();
    }
  });
});

describe('Party Opening bill rows', () => {
  it('does not let Enter leave ItType or Cr/Dr empty (TR_AC_OPBL.cs:3061-3073)', () => {
    expect(emptyCellRefusal('itType', '')).toBe(
      'Please insert ItmType  G = Gold S = Silver Or A = Amount and try',
    );
    expect(emptyCellRefusal('sign', ' ')).toBe('Please Enter C or D and Try Again...');
    expect(emptyCellRefusal('itType', 'G')).toBeNull();
    expect(emptyCellRefusal('billNo', '')).toBeNull();
  });
  it('starts a row without ItType and Cr/Dr, and the next one with the ItType above (:1841-1851)', () => {
    expect(blankBill()).toMatchObject({ itType: '', sign: '' });
    expect(blankBill('2026-04-01', 'S')).toMatchObject({ itType: 'S', sign: '' });
  });
  it('works the fine out again when a figure is left (:1783-1880): 10.000 x (90 + 2) / 100 = 9.200', () => {
    const typed = { ...blankBill('', 'G'), netWt: '10', touch: '90', wastage: '2', goldFine: '5' };
    expect(Number(recalc(typed, 'goldFine').goldFine)).toBe(5);
    expect(Number(recalc(typed, 'goldFine', true).goldFine)).toBe(9.2);
    expect(recalc({ ...typed, itType: 'A' }, 'goldFine', true).goldFine).toBe('5');
  });
  it('fills a blank NetWt from GrWt on leaving the cell, not on the first digit (B272, :1816-1822)', () => {
    let row = { ...blankBill('', 'G'), touch: '90' };
    for (const typed of ['1', '10', '10.', '10.5'])
      row = recalc({ ...row, grossWt: typed }, 'grossWt') as typeof row;
    expect([row.grossWt, row.netWt]).toEqual(['10.5', '']);
    row = recalc(row, 'grossWt', true) as typeof row;
    expect([row.netWt, row.goldFine]).toEqual(['10.500', '9.450']);
    // A net weight that is there stays.
    const kept = { ...row, grossWt: '12', netWt: '11' };
    expect(recalc(recalc(kept, 'grossWt'), 'grossWt', true).netWt).toBe('11');
    // Leaving a blank gross weight writes no figure.
    expect(recalc(blankBill('', 'G'), 'grossWt', true).netWt).toBe('');
  });
});
