import { describe, expect, it } from 'vitest';
import {
  helpCell,
  helpColumnStep,
  helpHeader,
  helpRowsChange,
  helpRowText,
  helpSearchMode,
  helpStrayInput,
  helpStrayKey,
  helpTypedText,
  searchHelp,
  type HelpStrayInput,
  type HelpStrayPlace,
  vbVal,
  type HelpColumn,
  type HelpName,
} from '../lib/msHelp';

/**
 * X06: the desktop help dialog MS_HELP. The search box filters or highlights in the CURRENT column; what it does
 * depends on the company's HELP_SERCH setting (blank = 'S', MS_OPNCOMP.cs:787-790) and the column name's last letter
 * (MS_HELP.cs:1745-2035). A search that matches nothing leaves the grid as it was (`if (dataView.Count <= 0) goto end`).
 */
const groupCols: HelpColumn[] = [
  { key: 'code', name: 'GrCode' as HelpName },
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
      { key: 'no', name: 'VchNo' as HelpName },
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
  const cell = (name: HelpName, value: unknown) => helpCell({ x: value }, { key: 'x', name });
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

/**
 * B395: the voucher help of a screen whose list is read again while the help is open (Stock Adjust after a save). The
 * desktop's MS_HELP is modal over one fixed RsDg; on the web the new rows must not take what the operator typed.
 */
describe('new rows under an open help (B395)', () => {
  const cols: HelpColumn[] = [
    { key: 'vchNo', name: 'VchNoL' },
    { key: 'party', name: 'PartyNameL' },
  ];
  const v = (vchNo: string, party = 'CASH') => ({ vchNo, party });
  const before = [v('00010'), v('00011'), v('00012', 'RAM')];
  const after = [...before.map((r) => ({ ...r })), v('00013'), v('00014')];
  const keyOf = (row: { vchNo: string }) => row.vchNo;

  it('searches the new rows with the typed text and column: 00012 stays the current row, not the last one', () => {
    const typed = searchHelp(before, cols, 0, '00012', 'S');
    const next = helpRowsChange(
      after,
      cols,
      { rows: typed.rows!, current: typed.current!, col: 0, text: '00012' },
      'S',
      keyOf,
    );
    expect(next).toEqual({ rows: [after[2]], current: 0, col: 0, text: '00012' });
  });

  it('keeps a part typed in another column and mode (M matches anywhere)', () => {
    const next = helpRowsChange(
      [...after, v('00015', 'SITARAM')],
      cols,
      { rows: [before[2]], current: 0, col: 1, text: 'RAM' },
      'M',
      keyOf,
    );
    expect(next.text).toBe('RAM');
    expect(next.col).toBe(1);
    expect(next.rows.map(keyOf)).toEqual(['00012', '00015']);
    expect(next.current).toBe(0);
  });

  it('keeps the current row by its key in W mode, where the rows are not filtered', () => {
    const next = helpRowsChange(
      after,
      cols,
      { rows: before, current: 2, col: 0, text: '0001' },
      'W',
      keyOf,
    );
    expect(next.rows).toBe(after);
    expect(next.current).toBe(2);
    expect(next.text).toBe('0001');
  });

  it('with nothing typed shows every new row and keeps the current row by its key', () => {
    const next = helpRowsChange(
      after,
      cols,
      { rows: before, current: 1, col: 0, text: '' },
      'S',
      keyOf,
    );
    expect(next).toEqual({ rows: after, current: 1, col: 0, text: '' });
    const reordered = [after[4], after[3], after[2], after[1], after[0]];
    expect(
      helpRowsChange(reordered, cols, { rows: before, current: 1, col: 0, text: '' }, 'S', keyOf)
        .current,
    ).toBe(3);
  });

  it('a current row that is gone leaves the cursor at its place inside the new rows', () => {
    const fewer = [v('00010')];
    expect(
      helpRowsChange(fewer, cols, { rows: before, current: 2, col: 0, text: '' }, 'S', keyOf),
    ).toEqual({ rows: fewer, current: 0, col: 0, text: '' });
    expect(
      helpRowsChange([], cols, { rows: before, current: 2, col: 0, text: '' }, 'S', keyOf).current,
    ).toBe(0);
  });

  it('a text the new rows do not match keeps the rows that were shown (a filter that keeps nothing changes nothing)', () => {
    const next = helpRowsChange(
      [v('00012', 'RAM'), v('00013')],
      cols,
      { rows: [before[2]], current: 0, col: 0, text: '00012X' },
      'S',
      keyOf,
    );
    expect(next.rows.map(keyOf)).toEqual(['00012']);
    expect(next.text).toBe('00012X');
  });

  it('a help without rowKey keys its rows by their shown cells', () => {
    const next = helpRowsChange(
      after,
      cols,
      { rows: before, current: 1, col: 0, text: '' },
      'S',
      helpRowText(cols),
    );
    expect(next.current).toBe(1);
  });

  it('a column beyond the new columns falls back to the last one', () => {
    expect(
      helpRowsChange(
        after,
        cols.slice(0, 1),
        { rows: before, current: 0, col: 1, text: '' },
        'S',
        keyOf,
      ).col,
    ).toBe(0);
  });
});

describe("a key that reaches the page behind an open help is the help's (B395)", () => {
  it("digits and letters go on the search text; the help keys are the help's; shortcuts are not", () => {
    expect(helpStrayKey({ key: '0' })).toBe('text');
    expect(helpStrayKey({ key: 'a' })).toBe('text');
    for (const key of [
      'Enter',
      'Escape',
      'ArrowDown',
      'ArrowLeft',
      'Backspace',
      'Tab',
      'F1',
      'F10',
    ])
      expect(helpStrayKey({ key })).toBe('key');
    expect(helpStrayKey({ key: 's', altKey: true })).toBeNull();
    expect(helpStrayKey({ key: 'c', ctrlKey: true })).toBeNull();
    expect(helpStrayKey({ key: 'Shift' })).toBeNull();
    expect(helpStrayKey({ key: 'Dead' })).toBeNull();
  });
});

/**
 * B395, the Mac's five points: handing keys on to the help touches every screen, so only keys that reach the page behind
 * the newest shown help are the help's, and each is typed once, in order.
 */
describe('which keys and pastes the open help takes from the page behind it (B395)', () => {
  const behind: HelpStrayPlace = {
    shown: true,
    newest: true,
    insideHelp: false,
    inOtherWindow: false,
    otherWindowOpen: false,
  };
  const key = (k: string, extra: Partial<HelpStrayInput> = {}): HelpStrayInput =>
    ({ type: 'keydown', key: k, ...extra }) as HelpStrayInput;
  const paste = (text: string): HelpStrayInput => ({ type: 'paste', text });
  /** A run of keys as the page meets them: the help types what it takes, the search box what is pressed in it. */
  const run = (events: [HelpStrayInput, HelpStrayPlace][]) => {
    let text = '';
    const keys: string[] = [];
    for (const [input, place] of events) {
      const action = helpStrayInput(input, place);
      if (action?.kind === 'key' && action.key !== 'Backspace') keys.push(action.key);
      else if (action) text = helpTypedText(text, action);
      else if (place.insideHelp && input.type === 'keydown' && input.key.length === 1)
        text = (text + input.key).toUpperCase(); // the box's own typing
      else if (place.insideHelp && input.type === 'paste') text = (text + input.text).toUpperCase();
    }
    return { text, keys };
  };

  it("1. a key in another window over the help stays there; only keys that reach the page behind are the help's", () => {
    for (const place of [
      { ...behind, inOtherWindow: true }, // pressed in the Print Menu, a question or the sign-in window
      { ...behind, otherWindowOpen: true }, // such a window is open over the help, the cursor on the page
      { ...behind, newest: false }, // another help was opened over this one
    ]) {
      expect(helpStrayInput(key('0'), place)).toBeNull();
      expect(helpStrayInput(key('Enter'), place)).toBeNull();
      expect(helpStrayInput(paste('00012'), place)).toBeNull();
    }
    expect(helpStrayInput(key('0'), behind)).toEqual({ kind: 'text', text: '0' });
    expect(helpStrayInput(key('Enter'), behind)).toEqual({ kind: 'key', key: 'Enter' });
  });

  it('2. Ctrl/Cmd shortcuts and input-method keys are no text; a paste goes in once', () => {
    for (const extra of [
      { ctrlKey: true }, // Ctrl+C, Ctrl+V
      { metaKey: true }, // Cmd+V
      { altKey: true },
    ])
      for (const k of ['c', 'v', 'x', 'F5'])
        expect(helpStrayInput(key(k, extra), behind)).toBeNull();
    // Gujarati (and any IME) input: the input method writes the text itself.
    expect(helpStrayInput(key('ક', { isComposing: true }), behind)).toBeNull();
    expect(helpStrayInput(key('Process'), behind)).toBeNull();
    expect(helpStrayInput(key('a', { keyCode: 229 }), behind)).toBeNull();
    // A paste on the page behind goes into the search text once; a paste in the box is the box's alone.
    expect(run([[paste('00012'), behind]]).text).toBe('00012');
    expect(helpStrayInput(paste('00012'), { ...behind, insideHelp: true })).toBeNull();
    expect(run([[paste('00012'), { ...behind, insideHelp: true }]]).text).toBe('00012');
    expect(helpTypedText('', { kind: 'text', text: 'ab\r\n' })).toBe('AB ');
  });

  it('3. the first key is not typed twice when the cursor comes back to the search box in the same moment', () => {
    // The first key met the page (the help takes it and stops its default); the cursor is back for the next ones.
    const back = { ...behind, insideHelp: true };
    expect(helpStrayInput(key('0'), back)).toBeNull();
    expect(
      run([
        [key('0'), behind],
        [key('0'), back],
        [key('0'), back],
        [key('1'), back],
        [key('2'), back],
      ]).text,
    ).toBe('00012');
  });

  it('4. a help on a kept screen that is not shown takes no key', () => {
    const kept = { ...behind, shown: false };
    for (const input of [key('0'), key('Enter'), key('Escape'), paste('1')])
      expect(helpStrayInput(input, kept)).toBeNull();
  });

  it('5. fast keys keep their order: 00012 arrives as 00012, then Enter picks that row', () => {
    const typed = run(['0', '0', '0', '1', '2', 'Enter'].map((k) => [key(k), behind]));
    expect(typed).toEqual({ text: '00012', keys: ['Enter'] });
    const cols: HelpColumn[] = [{ key: 'vchNo', name: 'VchNoL' }];
    const rows = ['00010', '00011', '00012', '00120'].map((vchNo) => ({ vchNo }));
    const found = searchHelp(rows, cols, 0, typed.text, 'S');
    expect(found.rows?.[found.current ?? -1]).toEqual({ vchNo: '00012' });
    // Backspace that reaches the page takes one off, in its place in the run.
    expect(run(['0', '0', '1', 'Backspace', '2'].map((k) => [key(k), behind])).text).toBe('002');
  });
});

describe('searchHelp, mode B (the book list, MS_BOOKLIST.cs:545-660)', () => {
  const books = [
    { BOOK_NAME: 'ESTIMATE', CO_BOOK: '032' },
    { BOOK_NAME: 'SALES GOLD', CO_BOOK: '041' },
    { BOOK_NAME: 'SALES SILVER', CO_BOOK: '035' },
  ];
  const columns: HelpColumn[] = [
    { key: 'BOOK_NAME', name: 'BookNameL' },
    { key: 'CO_BOOK', name: 'BookCodeL' },
  ];
  const at = (text: string) => searchHelp(books, columns, 0, text, 'B');
  it('finds a book by its code or its name, from the first letter, and hides none', () => {
    expect(at('041')).toEqual({ rows: books, current: 1 });
    expect(at('E')).toEqual({ rows: books, current: 0 });
    expect(at('sales g')).toEqual({ rows: books, current: 1 });
  });
  it('stays on the last of several, and where it was when nothing starts with the text', () => {
    expect(at('SALES').current).toBe(2);
    expect(at('GOLD').current).toBeNull();
    expect(at('').current).toBeNull();
  });
});
