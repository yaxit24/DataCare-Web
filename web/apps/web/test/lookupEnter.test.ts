import { describe, expect, it } from 'vitest';
import {
  exactCodeRow,
  isCurrentAnswer,
  lookupEnterAction,
  lookupF1Opens,
  resolvesTypedCode,
  rowForEnter,
  severalCodeRows,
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

/**
 * B32: the desktop never fills a code the operator did not pick. A blank code is "not found", so tPrCode_KeyDown opens
 * MS_HELP and fills only on a pick (MS_ITEM.cs:3081-3110); MS_HELP's own Enter then takes the highlighted row
 * (MS_HELP.cs:2196-2222). The list the web opens on focus is not that dialog: Enter on it must not pick its first row.
 */
describe('lookupEnterAction on a blank code (B32)', () => {
  const blankList = { open: true, rowCount: 5, rowsFor: '', value: '' };
  it('an optional cell moves on and picks nothing from the list opened on focus', () => {
    expect(lookupEnterAction({ ...blankList, explicit: false, required: false })).toBe('none');
  });
  it('a mandatory cell opens the help instead (the desktop opens MS_HELP for a code not found)', () => {
    expect(lookupEnterAction({ ...blankList, explicit: false, required: true })).toBe('open-help');
    expect(
      lookupEnterAction({ open: false, rowCount: 0, rowsFor: null, value: '', required: true }),
    ).toBe('open-help');
  });
  it('once the operator has the help in hand (F1, the arrows, or the first Enter), Enter picks the highlighted row', () => {
    expect(lookupEnterAction({ ...blankList, explicit: true })).toBe('pick-highlighted');
    expect(lookupEnterAction({ ...blankList, explicit: true, required: true })).toBe(
      'pick-highlighted',
    );
  });
  it('an explicit help that is still empty or not yet arrived does not pick', () => {
    expect(
      lookupEnterAction({ open: true, rowCount: 0, rowsFor: '', value: '', explicit: true }),
    ).toBe('none');
    expect(
      lookupEnterAction({
        open: true,
        rowCount: 0,
        rowsFor: '',
        value: '',
        explicit: true,
        required: true,
      }),
    ).toBe('open-help');
  });
  it('a caller that does not say (the report fields, whose list opens only on F1) picks from an open list', () => {
    expect(lookupEnterAction(blankList)).toBe('pick-highlighted');
  });
  it('typed text keeps the G185 behaviour whatever the flags say', () => {
    expect(lookupEnterAction({ open: true, rowCount: 2, rowsFor: 'DM', value: 'DM' })).toBe(
      'pick-highlighted',
    );
    expect(
      lookupEnterAction({ open: true, rowCount: 2, rowsFor: '', value: 'DM', required: true }),
    ).toBe('resolve-typed');
  });
});

/** U113: a read-only picker shows its code and takes no keys: no help, no pick, no resolve (PartyCodeBox, #349). */
describe('lookupF1Opens and a read-only picker', () => {
  it('F1 opens the help on an editable box only', () => {
    expect(lookupF1Opens({ readOnly: false })).toBe(true);
    expect(lookupF1Opens({ readOnly: true })).toBe(false);
  });
  it('U125: Ctrl+F1 belongs to the shell (Daily Rate, FormKeys.tsx), Cmd+F1 to the Mac; Shift or Alt still open the help (KeyCode 112)', () => {
    expect(lookupF1Opens({ readOnly: false, ctrlKey: true })).toBe(false);
    expect(lookupF1Opens({ readOnly: false, metaKey: true })).toBe(false);
    expect(lookupF1Opens({ readOnly: false, altKey: true })).toBe(true);
    expect(lookupF1Opens({ readOnly: false, shiftKey: true })).toBe(true);
  });
  it('Enter on a read-only box picks and opens nothing, typed or blank', () => {
    const base = { open: true, rowCount: 3, rowsFor: 'X', value: 'X', readOnly: true };
    expect(lookupEnterAction(base)).toBe('none');
    expect(lookupEnterAction({ ...base, value: '', rowsFor: '', required: true })).toBe('none');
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

/**
 * B140: Enter on a list that belongs to the typed text takes the code that was typed. The desktop looks the typed code up
 * exactly first (`AC_CODE = <typed>`, TR_PURC.cs:14628-14630; TR_SALE.cs:17699-17701); the web's list matches `%text%`,
 * so a code that merely contains the text can lead it (typing RNG with items BRNG and RNG).
 */
describe('rowForEnter', () => {
  const rows = [{ code: 'ARNG' }, { code: 'BRNG' }, { code: 'RNG' }, { code: 'RNGX' }];
  it('takes the exactly typed code although a code that contains it sorts first', () => {
    expect(rowForEnter({ rows, highlighted: 0, explicit: false, typed: 'RNG' })).toEqual({
      code: 'RNG',
    });
    expect(rowForEnter({ rows, highlighted: 0, explicit: false, typed: ' rng ' })).toEqual({
      code: 'RNG',
    });
  });
  it('takes nothing when no row has the typed code and none was chosen: the box opens its help (P1-07)', () => {
    expect(rowForEnter({ rows, highlighted: 0, explicit: false, typed: 'RN' })).toBeUndefined();
  });
  it('takes the row the operator moved to: with the arrows, or with the pointer', () => {
    expect(rowForEnter({ rows, highlighted: 1, explicit: true, typed: 'RNG' })).toEqual({
      code: 'BRNG',
    });
    expect(rowForEnter({ rows, highlighted: 3, explicit: false, typed: 'RNG' })).toEqual({
      code: 'RNGX',
    });
    // Down and back up to the first row is still the operator's choice.
    expect(rowForEnter({ rows, highlighted: 0, explicit: true, typed: 'RNG' })).toEqual({
      code: 'ARNG',
    });
  });
  it('a blank code has no exact row: the highlighted row of a list the operator holds', () => {
    expect(rowForEnter({ rows, highlighted: 2, explicit: true, typed: '' })).toEqual({
      code: 'RNG',
    });
    expect(rowForEnter({ rows, highlighted: 0, explicit: true, typed: '' })).toEqual({
      code: 'ARNG',
    });
  });
  it('an empty list picks nothing', () => {
    expect(
      rowForEnter({ rows: [], highlighted: 0, explicit: false, typed: 'RNG' }),
    ).toBeUndefined();
  });
});

/** SAL-059: one tag number on two pieces in stock (TR_SALE.cs:12311-12342 lists only the pieces of the typed number). */
describe('severalCodeRows', () => {
  const rows = [
    { code: 'ORG00001', VCH_SRNO: 7 },
    { code: 'ORG00001', VCH_SRNO: 9 },
    { code: 'ORG000012', VCH_SRNO: 11 },
  ];
  it('answers the pieces of the typed number, and nothing for a number of one piece', () => {
    expect(severalCodeRows(rows, ' org00001').map((row) => row.VCH_SRNO)).toEqual([7, 9]);
    expect(severalCodeRows(rows, 'ORG000012')).toEqual([]);
    expect(severalCodeRows(rows, '')).toEqual([]);
  });
});

/**
 * U200: the list no longer opens when a box takes the focus (the desktop shows nothing until F1 or an unknown code,
 * MS_ITEM.cs:3081-3116), so a code typed and followed by Enter at once (a scanner, a quick typist) reaches Enter with no
 * list open. Before, the list opened on focus was open by then and Enter looked the typed code up exactly (G185); the
 * look-up must not depend on the list having arrived.
 */
describe('resolvesTypedCode', () => {
  const closed = { open: false, resolveTypedCode: false, awaitingList: false };
  it('a box that resolves typed codes (the voucher party boxes) always looks the typed code up', () => {
    expect(resolvesTypedCode({ ...closed, resolveTypedCode: true })).toBe(true);
  });
  it('a box with its list open looks the typed code up when the list is not for that text', () => {
    expect(resolvesTypedCode({ ...closed, open: true })).toBe(true);
  });
  it('a code typed before its list arrived is looked up too, in every box', () => {
    expect(resolvesTypedCode({ ...closed, awaitingList: true })).toBe(true);
  });
  it('a closed box that was not typed in leaves Enter to the form', () => {
    expect(resolvesTypedCode(closed)).toBe(false);
  });
});
