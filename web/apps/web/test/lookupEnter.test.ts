import { describe, expect, it } from 'vitest';
import {
  enterPickRow,
  exactCodeRow,
  isCurrentAnswer,
  lookupEnterAction,
  pickerEnterAction,
} from '../lib/lookupEnter';

/** G185: Enter in a lookup never picks from a list fetched for different text (TR_PURC.cs:14619-14628). */
describe('lookupEnterAction', () => {
  it('picks the highlighted row only when the open list belongs to the typed text', () => {
    expect(lookupEnterAction({ open: true, rowCount: 3, rowsFor: 'SUPL', value: 'SUPL' })).toBe(
      'pick-highlighted',
    );
  });
  it('the 30 October case: list still shows the rows for "" (BANK first) when SUPL + Enter arrive', () => {
    expect(lookupEnterAction({ open: true, rowCount: 20, rowsFor: '', value: 'SUPL' })).toBe(
      'resolve-typed',
    );
  });
  it('a list for a shorter prefix is stale too (SUP shown, SUPL typed)', () => {
    expect(lookupEnterAction({ open: true, rowCount: 2, rowsFor: 'SUP', value: 'SUPL' })).toBe(
      'resolve-typed',
    );
  });
  it('a closed list or one that has not arrived resolves the typed code', () => {
    expect(lookupEnterAction({ open: false, rowCount: 0, rowsFor: null, value: 'CUST01' })).toBe(
      'resolve-typed',
    );
    expect(lookupEnterAction({ open: true, rowCount: 0, rowsFor: 'CUST01', value: 'CUST01' })).toBe(
      'resolve-typed',
    );
  });
  it('nothing typed and no list: Enter is left to the form', () => {
    expect(lookupEnterAction({ open: false, rowCount: 0, rowsFor: null, value: '  ' })).toBe(
      'none',
    );
  });
});

describe('exactCodeRow', () => {
  const rows = [{ code: 'SUPPLIER2' }, { code: 'SUPL' }, { code: 'BANK' }];
  it('finds the exact code, ignoring case and spaces, not a prefix match', () => {
    expect(exactCodeRow(rows, ' supl ')).toEqual({ code: 'SUPL' });
    expect(exactCodeRow(rows, 'SUP')).toBeUndefined();
    expect(exactCodeRow(rows, '')).toBeUndefined();
  });
});

describe('isCurrentAnswer', () => {
  it('drops an answer for older text', () => {
    expect(isCurrentAnswer('SUP', 'SUPL')).toBe(false);
    expect(isCurrentAnswer('SUPL', 'SUPL')).toBe(true);
  });
  it('keeps the answer for the same text in another case (the box upper-cases what was typed)', () => {
    expect(isCurrentAnswer('rin', 'RIN')).toBe(true);
    expect(isCurrentAnswer('ri', 'RIN')).toBe(false);
  });
});

describe('lookupEnterAction with an upper-casing box', () => {
  it('picks the highlighted row of a list fetched for the lower-case text', () => {
    expect(lookupEnterAction({ open: true, rowCount: 2, rowsFor: 'gm', value: 'GM' })).toBe(
      'pick-highlighted',
    );
  });
});

/** B32: Enter on a blank code never picks from the list the box opened on focus (MS_ITEM.cs:3081-3110). */
describe('pickerEnterAction', () => {
  it('the 1 December case: a blank Pr Code whose focus list shows every product is blank, not a pick', () => {
    expect(
      pickerEnterAction({ open: true, rowCount: 20, rowsFor: '', value: '', chosen: false }),
    ).toBe('blank');
  });
  it('a blank cell with no list is blank too', () => {
    expect(
      pickerEnterAction({ open: false, rowCount: 0, rowsFor: null, value: '  ', chosen: false }),
    ).toBe('blank');
  });
  it('a row the operator moved to with the arrow keys is a choice: it is picked', () => {
    expect(
      pickerEnterAction({ open: true, rowCount: 20, rowsFor: '', value: '', chosen: true }),
    ).toBe('pick-highlighted');
  });
  it('arrow keys on a list that is not for the (blank) text still pick nothing', () => {
    expect(
      pickerEnterAction({ open: true, rowCount: 3, rowsFor: 'RNG', value: '', chosen: true }),
    ).toBe('blank');
  });
  it('typed text keeps the G185 rules', () => {
    expect(
      pickerEnterAction({ open: true, rowCount: 3, rowsFor: 'SUPL', value: 'SUPL', chosen: false }),
    ).toBe('pick-highlighted');
    expect(
      pickerEnterAction({ open: true, rowCount: 20, rowsFor: '', value: 'SUPL', chosen: false }),
    ).toBe('resolve-typed');
  });
});

describe('enterPickRow', () => {
  const rows = [{ code: 'AIM' }, { code: 'IM' }, { code: 'IMX' }];
  it('without arrow keys, the exact code wins over the first row of a list that contains the text', () => {
    expect(enterPickRow(rows, 0, 'im', false)).toEqual({ code: 'IM' });
  });
  it('without an exact code, the highlighted (first) row', () => {
    expect(enterPickRow(rows, 0, 'I', false)).toEqual({ code: 'AIM' });
  });
  it('a row the operator moved to is picked as it is', () => {
    expect(enterPickRow(rows, 2, 'IM', true)).toEqual({ code: 'IMX' });
  });
});
