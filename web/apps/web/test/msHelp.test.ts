import { describe, expect, it } from 'vitest';
import {
  filterHelpRows,
  helpFilterKind,
  helpKey,
  startRow,
  typed,
  vbVal,
  visibleColumns,
  type HelpColumn,
} from '../lib/msHelp';

/** X06: the shared help is MS_HELP (MS_HELP.cs:1672-1720, :2148-2236). */
const GROUPS = [
  { code: '01', name: 'CAPITAL ACCOUNT', sub: 'LIABILITIES' },
  { code: '12', name: 'SUNDRY CREDITORS', sub: 'LIABILITIES' },
  { code: '13', name: 'SUNDRY DEBTORS', sub: 'ASSETS' },
  { code: 'P9', name: 'E2EP DEBTORS', sub: 'ASSETS' },
];
const GR_CODE: HelpColumn = { key: 'code', name: 'GrCode', width: 100 };
const AC_GROUP: HelpColumn = { key: 'name', name: 'AcGroupL', width: 300 };

describe('helpFilterKind', () => {
  it('reads the last letter of the desktop column name', () => {
    expect(helpFilterKind('AcNameL')).toBe('like');
    expect(helpFilterKind('MobileM')).toBe('like');
    expect(helpFilterKind('NetW')).toBe('weight');
    expect(helpFilterKind('GrCode')).toBe('atLeast');
    expect(helpFilterKind('Gstt')).toBe('atLeast');
  });
});

describe('vbVal', () => {
  it('takes the leading number as VB Val does', () => {
    expect(vbVal('12.5g')).toBe(12.5);
    expect(vbVal('P9')).toBe(0);
    expect(vbVal(' 1 2')).toBe(12);
    expect(vbVal('')).toBe(0);
  });
});

describe('filterHelpRows', () => {
  it('the 1 December case: "SUNDRY DEB" in the group name column finds SUNDRY DEBTORS', () => {
    expect(filterHelpRows(GROUPS, AC_GROUP, 'sundry deb').map((r) => r.code)).toEqual(['13']);
  });
  it('an L column keeps the rows that contain the text anywhere (Like %x%)', () => {
    expect(filterHelpRows(GROUPS, AC_GROUP, 'DEBTORS').map((r) => r.code)).toEqual(['13', 'P9']);
  });
  it('a code column is searched with >= Val(text), compared as text for a text column', () => {
    expect(filterHelpRows(GROUPS, GR_CODE, '12').map((r) => r.code)).toEqual(['12', '13', 'P9']);
    // "SUNDRY DEB" is Val 0: every code is at or after "0", so the code column cannot find a name.
    expect(filterHelpRows(GROUPS, GR_CODE, 'SUNDRY DEB')).toHaveLength(4);
  });
  it('a numeric cell compares as a number', () => {
    const rows = [{ amt: 5 }, { amt: 50 }, { amt: 500 }];
    expect(filterHelpRows(rows, { key: 'amt', name: 'Amt', width: 90 }, '50')).toEqual([
      { amt: 50 },
      { amt: 500 },
    ]);
  });
  it('a W column keeps the weights from the value to value + 0.3', () => {
    const rows = [{ w: 9.9 }, { w: 10 }, { w: 10.3 }, { w: 10.31 }];
    expect(filterHelpRows(rows, { key: 'w', name: 'NetW', width: 80 }, '10')).toEqual([
      { w: 10 },
      { w: 10.3 },
    ]);
  });
  it('a blank text shows every row', () => {
    expect(filterHelpRows(GROUPS, AC_GROUP, '')).toHaveLength(4);
  });
});

describe('helpKey', () => {
  const state = { column: 0, text: 'SUN', row: 2 };
  it('Left and Right move the current column and clear the text (MS_HELP.cs:2162-2180)', () => {
    expect(helpKey(state, 'ArrowRight', 4, 3)).toEqual({
      type: 'state',
      state: { column: 1, text: '', row: 2 },
    });
    expect(helpKey({ ...state, column: 2 }, 'ArrowRight', 4, 3)).toEqual({
      type: 'state',
      state: { column: 2, text: '', row: 2 },
    });
    expect(helpKey(state, 'ArrowLeft', 4, 3)).toEqual({
      type: 'state',
      state: { column: 0, text: '', row: 2 },
    });
  });
  it('Up and Down move the row within the list', () => {
    expect(helpKey(state, 'ArrowDown', 3, 3)).toEqual({
      type: 'state',
      state: { ...state, row: 2 },
    });
    expect(helpKey(state, 'ArrowUp', 3, 3)).toEqual({
      type: 'state',
      state: { ...state, row: 1 },
    });
  });
  it('Enter picks the current row; with no rows it closes without a pick (HelpClose)', () => {
    expect(helpKey(state, 'Enter', 4, 3)).toEqual({ type: 'pick', row: 2 });
    expect(helpKey(state, 'Enter', 0, 3)).toEqual({ type: 'close' });
  });
  it('Esc closes without a pick; other keys belong to the search box', () => {
    expect(helpKey(state, 'Escape', 4, 3)).toEqual({ type: 'close' });
    expect(helpKey(state, 'a', 4, 3)).toEqual({ type: 'none' });
  });
  it('typing restarts on the first row', () => {
    expect(typed(state, 'SUNDRY')).toEqual({ column: 0, text: 'SUNDRY', row: 0 });
  });
});

describe('the dialog set-up', () => {
  it('a zero ColWidth hides the column (MS_HELP.cs:1266)', () => {
    expect(
      visibleColumns([GR_CODE, AC_GROUP, { key: 'main', name: 'GrL', width: 0 }]).map(
        (c) => c.name,
      ),
    ).toEqual(['GrCode', 'AcGroupL']);
  });
  it('HelpSelect = 1 starts on the first row, otherwise on the last (MS_HELP.cs:1243-1258)', () => {
    expect(startRow(5, 'first')).toBe(0);
    expect(startRow(5, 'last')).toBe(4);
    expect(startRow(0, 'last')).toBe(0);
  });
});
