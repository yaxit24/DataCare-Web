import { describe, expect, it } from 'vitest';
import {
  helpCell,
  helpColumnStep,
  helpHeader,
  helpSearchMode,
  searchHelp,
  vbVal,
  type HelpColumn,
} from '../lib/msHelp';

/**
 * X06: the desktop help dialog MS_HELP. The search box filters or highlights in the CURRENT column; what it does
 * depends on the company's HELP_SERCH setting (blank = 'S', MS_OPNCOMP.cs:787-790) and the column name's last letter
 * (MS_HELP.cs:1745-2035). A search that matches nothing leaves the grid as it was (`if (dataView.Count <= 0) goto end`).
 */
const groupCols: HelpColumn[] = [
  { key: 'code', name: 'GrCode' },
  { key: 'name', name: 'AcGroupL' },
  { key: 'sub', name: 'MainGroupL' },
];
const groups = [
  { code: 'A1', name: 'CASH IN HAND', sub: 'CURRENT ASSETS' },
  { code: 'S1', name: 'SUNDRY CREDITORS', sub: 'CURRENT LIABILITIES' },
  { code: 'S2', name: 'SUNDRY DEBTORS', sub: 'CURRENT ASSETS' },
];

describe('helpSearchMode (CO_SET.HELP_SERCH, UT_SETTING.cs:4272-4275, :4989)', () => {
  it('blank is Selected Col (S)', () => {
    expect(helpSearchMode('')).toBe('S');
    expect(helpSearchMode(null)).toBe('S');
    expect(helpSearchMode(undefined)).toBe('S');
  });
  it('the first letter of the combo text is stored', () => {
    expect(helpSearchMode('M')).toBe('M');
    expect(helpSearchMode('W')).toBe('W');
    expect(helpSearchMode('A')).toBe('A');
  });
  it('any other value takes the last branch, which only moves the highlight, as W does (:2037 fallback)', () => {
    expect(helpSearchMode('X')).toBe('W');
  });
});

describe('helpHeader (MS_HELP.cs:1269-1281): the column name without its last letter', () => {
  it('drops the type letter', () => {
    expect(helpHeader('AcNameL')).toBe('AcName');
    expect(helpHeader('GrCode')).toBe('GrCod');
    expect(helpHeader('NetWtW')).toBe('NetWt');
  });
});

describe('vbVal (Conversion.Val)', () => {
  it('reads the leading number and ignores the rest', () => {
    expect(vbVal('12.5g')).toBe(12.5);
    expect(vbVal(' 7 ')).toBe(7);
    expect(vbVal('abc')).toBe(0);
    expect(vbVal('')).toBe(0);
  });
});

describe('searchHelp, mode S (Selected Col, the default)', () => {
  it('the plan case: "SUNDRY DEB" in the group-name column finds SUNDRY DEBTORS (prefix, LIKE x%)', () => {
    const r = searchHelp(groups, groupCols, 1, 'SUNDRY DEB', 'S');
    expect(r.rows).toEqual([groups[2]]);
    expect(r.current).toBe(0);
  });
  it('L and M columns match the start, case-insensitively, not the middle', () => {
    expect(searchHelp(groups, groupCols, 1, 'sundry', 'S').rows).toEqual([groups[1], groups[2]]);
    expect(searchHelp(groups, groupCols, 1, 'DEBTORS', 'S').rows).toBeNull();
  });
  it('no match leaves the grid as it was (null = keep the previous rows)', () => {
    const r = searchHelp(groups, groupCols, 1, 'ZZZ', 'S');
    expect(r.rows).toBeNull();
    expect(r.current).toBeNull();
  });
  it('an empty search shows every row with the first highlighted', () => {
    expect(searchHelp(groups, groupCols, 1, '', 'S')).toEqual({ rows: groups, current: 0 });
  });
  it('a column without L/M/D/W is a numeric >= filter on Val(text)', () => {
    const cols: HelpColumn[] = [
      { key: 'no', name: 'VchNo' },
      { key: 'party', name: 'PartyL' },
    ];
    const rows = [
      { no: '00001', party: 'A' },
      { no: '00005', party: 'B' },
      { no: '00012', party: 'C' },
    ];
    expect(searchHelp(rows, cols, 0, '5', 'S').rows).toEqual([rows[1], rows[2]]);
  });
  it('a numeric filter on a column holding text fails in the DataView and leaves the grid (verify)', () => {
    expect(searchHelp(groups, groupCols, 0, 'S2', 'S').rows).toBeNull();
  });
  it('W columns keep the weights from Val(text) to Val(text) + 0.3', () => {
    const cols: HelpColumn[] = [
      { key: 'tag', name: 'TagNoL' },
      { key: 'wt', name: 'NetWtW' },
    ];
    const rows = [
      { tag: 'T1', wt: '4.9' },
      { tag: 'T2', wt: '5.000' },
      { tag: 'T3', wt: '5.3' },
      { tag: 'T4', wt: '5.301' },
    ];
    expect(searchHelp(rows, cols, 1, '5', 'S').rows).toEqual([rows[1], rows[2]]);
  });
  it('D columns compare the whole text', () => {
    const cols: HelpColumn[] = [{ key: 'd', name: 'DateD' }];
    const rows = [{ d: '01/12/2026' }, { d: '02/12/2026' }];
    expect(searchHelp(rows, cols, 0, '02/12/2026', 'S').rows).toEqual([rows[1]]);
  });
});

describe('searchHelp, mode M (Mobile Mathod, MS_HELP.cs:1854-1948)', () => {
  it('L and M columns match anywhere in the text (LIKE %x%)', () => {
    expect(searchHelp(groups, groupCols, 1, 'DEBTORS', 'M').rows).toEqual([groups[2]]);
  });
});

describe('searchHelp, mode W (Whout Row Short, MS_HELP.cs:1950-1990)', () => {
  it('keeps every row and highlights the first whose current column starts with the text', () => {
    const r = searchHelp(groups, groupCols, 1, 'sundry', 'W');
    expect(r.rows).toEqual(groups);
    expect(r.current).toBe(1);
  });
  it('no match keeps the highlight where it was', () => {
    expect(searchHelp(groups, groupCols, 1, 'zz', 'W')).toEqual({ rows: groups, current: null });
  });
});

describe('searchHelp, mode A (All Column, MS_HELP.cs:1994-2035 with :1600-1620)', () => {
  it('needs more than two letters', () => {
    expect(searchHelp(groups, groupCols, 0, 'CU', 'A')).toEqual({ rows: groups, current: null });
  });
  it('looks in every column; the loop runs to the end, so the last matching row stays current', () => {
    expect(searchHelp(groups, groupCols, 0, 'CURRENT', 'A')).toEqual({ rows: groups, current: 2 });
  });
});

/**
 * U125: Left and Right in the help grid (MSG_KeyDown, MS_HELP.cs:2162-2180) set `tSearchText.Text = ""` before they move
 * the search column. A text that changes fires tSearchText_TextChanged (:1354), whose empty-text branch binds the grid to
 * RsDg again with the first row current (mode S :1844-1851, mode M :1940-1947). The grid used to keep the filtered rows.
 */
describe('helpColumnStep: Left and Right clear the text and show every row again', () => {
  const sundry = searchHelp(groups, groupCols, 1, 'SUNDRY', 'S').rows!;
  it('mode S: Right after a filter shows every row with the first current, in the next column', () => {
    expect(sundry).toEqual([groups[1], groups[2]]);
    expect(
      helpColumnStep(
        groups,
        groupCols,
        { rows: sundry, current: 1, col: 1, text: 'SUNDRY' },
        1,
        'S',
      ),
    ).toEqual({ rows: groups, current: 0, col: 2, text: '' });
  });
  it('mode S: Left does the same towards the previous column', () => {
    expect(
      helpColumnStep(
        groups,
        groupCols,
        { rows: sundry, current: 1, col: 1, text: 'SUNDRY' },
        -1,
        'S',
      ),
    ).toEqual({ rows: groups, current: 0, col: 0, text: '' });
  });
  it('mode M restores the rows too (:1940-1947)', () => {
    const debtors = searchHelp(groups, groupCols, 1, 'DEBTORS', 'M').rows!;
    expect(
      helpColumnStep(
        groups,
        groupCols,
        { rows: debtors, current: 0, col: 1, text: 'DEBTORS' },
        1,
        'M',
      ),
    ).toEqual({ rows: groups, current: 0, col: 2, text: '' });
  });
  it('at the first or the last column the column stays and the text is cleared all the same (:2164, :2172)', () => {
    expect(
      helpColumnStep(
        groups,
        groupCols,
        { rows: [groups[0]!], current: 0, col: 0, text: 'A' },
        -1,
        'S',
      ),
    ).toEqual({ rows: groups, current: 0, col: 0, text: '' });
    expect(
      helpColumnStep(
        groups,
        groupCols,
        { rows: [groups[1]!], current: 0, col: 2, text: 'CURRENT L' },
        1,
        'S',
      ),
    ).toEqual({ rows: groups, current: 0, col: 2, text: '' });
  });
  it('with no text nothing changes but the column: TextChanged does not fire, the current row stays', () => {
    expect(
      helpColumnStep(groups, groupCols, { rows: groups, current: 2, col: 0, text: '' }, 1, 'S'),
    ).toEqual({ rows: groups, current: 2, col: 1, text: '' });
  });
  it('modes W and A never filter; clearing their text keeps the current row (:1957-1960, :2001-2004)', () => {
    for (const mode of ['W', 'A'] as const)
      expect(
        helpColumnStep(
          groups,
          groupCols,
          { rows: groups, current: 1, col: 1, text: 'SUNDRY' },
          1,
          mode,
        ),
      ).toEqual({ rows: groups, current: 1, col: 2, text: '' });
  });
});

describe('the cells of the help grid (MS_HELP.cs:1289-1335, :727-743, :1005)', () => {
  const cell = (name: string, value: unknown) => helpCell({ x: value }, { key: 'x', name });
  it('shows weights with three decimals and amounts with two, on the right', () => {
    expect(cell('GrWtW', 10.5)).toEqual({ text: '10.500', align: 'right' });
    expect(cell('MrpR', 0)).toEqual({ text: '0.00', align: 'right' });
    expect(cell('NetWtW', '7.25')).toEqual({ text: '7.250', align: 'right' });
  });
  it('leaves texts and blanks as they are', () => {
    expect(cell('ItNameL', 'RING')).toEqual({ text: 'RING', align: 'left' });
    expect(cell('UnitM', 'G')).toEqual({ text: 'G', align: 'center' });
    expect(cell('OrdNoR', '00012')).toEqual({ text: '00012', align: 'right' });
    expect(cell('NetWtW', null)).toEqual({ text: '', align: 'right' });
  });
});
