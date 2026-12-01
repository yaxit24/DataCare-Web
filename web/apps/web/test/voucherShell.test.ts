import { describe, expect, it } from 'vitest';
import { findMnemonicButton, voucherMnemonicOf } from '../lib/voucherMnemonics';
import { focusIsFree, pickInitialFocus } from '../lib/initialFocus';
import { headerEnterTargets, isEntryField } from '../lib/voucherHeaderFlow';
import { fullyInView, messageSnapshot, newRefusal } from '../lib/shellMessage';
import { fittingShortcuts } from '../lib/formKeyStrip';

/** TR_SALE.cs:4877-4936: &Print &Save &Cancel &Delete E&xit. */
describe('voucher action mnemonics (U04)', () => {
  it.each([
    ['KeyP', 'print'],
    ['KeyS', 'save'],
    ['KeyC', 'cancel'],
    ['KeyD', 'delete'],
    ['KeyX', 'exit'],
  ])('Alt+%s presses %s', (code, action) => {
    expect(voucherMnemonicOf({ altKey: true, code })).toBe(action);
  });
  it('falls back to the character when there is no physical code', () => {
    expect(voucherMnemonicOf({ altKey: true, key: 'X' })).toBe('exit');
  });
  it('ignores other letters, extra modifiers, a bare key and auto-repeat', () => {
    expect(voucherMnemonicOf({ altKey: true, code: 'KeyQ' })).toBeNull();
    expect(voucherMnemonicOf({ code: 'KeyS' })).toBeNull();
    expect(voucherMnemonicOf({ altKey: true, ctrlKey: true, code: 'KeyS' })).toBeNull();
    expect(voucherMnemonicOf({ altKey: true, shiftKey: true, code: 'KeyP' })).toBeNull();
    expect(voucherMnemonicOf({ altKey: true, repeat: true, code: 'KeyS' })).toBeNull();
  });

  const button = (disabled: boolean, rects: number) => ({
    disabled,
    getClientRects: () => ({ length: rects }),
    click: () => undefined,
  });
  it('finds the first enabled, rendered button of the action', () => {
    const hidden = button(false, 0);
    const off = button(true, 1);
    const ok = button(false, 1);
    const root = {
      querySelectorAll: (selector: string) =>
        selector.includes('"delete"') ? [hidden, off, ok] : [],
    };
    expect(findMnemonicButton(root, 'delete')).toBe(ok);
    expect(findMnemonicButton(root, 'exit')).toBeNull();
  });
  it('save also answers to the older data-save-mnemonic marker', () => {
    const seen: string[] = [];
    findMnemonicButton({ querySelectorAll: (s) => (seen.push(s), []) }, 'save');
    expect(seen[0]).toContain('data-save-mnemonic');
  });
});

describe('initial focus (U03; TR_SALE.cs:13989, TR_PURC.cs:11891, TR_CASH.cs:2601)', () => {
  const el = (over: { readOnly?: boolean; disabled?: boolean; rects?: number }) => ({
    readOnly: over.readOnly,
    disabled: over.disabled,
    getClientRects: () => ({ length: over.rects ?? 1 }),
  });
  it('prefers a marked field, then the editable Voucher No box', () => {
    const marked = el({});
    const voucherNo = el({});
    expect(
      pickInitialFocus((s) =>
        s === '[data-initial-focus]' ? [marked] : s.includes('Voucher No') ? [voucherNo] : [],
      ),
    ).toBe(marked);
    expect(pickInitialFocus((s) => (s.includes('Voucher No') ? [voucherNo] : []))).toBe(voucherNo);
  });
  it('skips read-only, disabled and hidden boxes', () => {
    const usable = el({});
    expect(
      pickInitialFocus((s) =>
        s.includes('Voucher No')
          ? [el({ readOnly: true }), el({ disabled: true }), el({ rects: 0 })]
          : s.includes('data-vch-no')
            ? [usable]
            : [],
      ),
    ).toBe(usable);
    expect(pickInitialFocus(() => [])).toBeNull();
  });
  it('only takes the focus while nothing else holds it', () => {
    expect(focusIsFree(null)).toBe(true);
    expect(focusIsFree({ tagName: 'BODY' })).toBe(true);
    expect(focusIsFree({ tagName: 'INPUT' })).toBe(false);
  });
});

/**
 * B121. The desktop header's Enter is SendKeys "{TAB}": Date (TabIndex 1) → Ref No (2) → the party (3), with the
 * button panel last (mVchDate_KeyDown TR_SALE.cs:17136-17160, tBillNo_KeyDown :19450-19457, TabIndex :4826, :5262,
 * :5113, PnlBotam :4954; the same on TR_PURC.cs:14441-14473, :15664-15671).
 */
describe('voucher header Enter flow (B121)', () => {
  type Fake = {
    name: string;
    tagName: string;
    type?: string;
    readOnly?: boolean;
    getClientRects(): { length: number };
    matches(selector: string): boolean;
  };
  const box = (
    name: string,
    over: {
      tagName?: string;
      type?: string;
      readOnly?: boolean;
      disabled?: boolean;
      hidden?: boolean;
      voucherNo?: boolean;
    } = {},
  ): Fake => ({
    name,
    tagName: over.tagName ?? 'INPUT',
    type: over.type ?? 'text',
    readOnly: over.readOnly,
    getClientRects: () => ({ length: over.hidden ? 0 : 1 }),
    matches: (selector) =>
      selector === ':disabled' ? !!over.disabled : !!over.voucherNo && /Voucher No/.test(selector),
  });
  const names = (list: Fake[]) => list.map((element) => element.name);

  // The Sales screen: the shell header, then the screen's Voucher No box, Load/New, Book, Year, Location, Party.
  const vchNo = box('Vch No', { readOnly: true });
  const date = box('Date');
  const refNo = box('Ref No');
  const salesBody = [
    box('Voucher No', { voucherNo: true }),
    box('Load', { tagName: 'BUTTON', type: 'button' }),
    box('Book', { tagName: 'SELECT' }),
    box('Year', { readOnly: true }),
    box('Location', { readOnly: true }),
    box('Party (AC_CODE)'),
    box('Customer Name'),
  ];

  it('moves from the date to Ref No, then into the screen at the party', () => {
    const header = [vchNo, date, refNo];
    expect(headerEnterTargets(header, salesBody, date)[0]?.name).toBe('Ref No');
    expect(names(headerEnterTargets(header, salesBody, refNo))).toEqual([
      'Party (AC_CODE)',
      'Customer Name',
    ]);
  });

  it('skips a read-only Ref No and the boxes a {TAB} cannot type into', () => {
    const readOnlyRef = box('Ref No', { readOnly: true });
    const body = [
      box('Hidden', { hidden: true }),
      box('Off', { disabled: true }),
      box('Tick', { type: 'checkbox' }),
      box('Memo', { tagName: 'TEXTAREA', type: 'textarea' }),
    ];
    expect(names(headerEnterTargets([vchNo, date, readOnlyRef], body, date))).toEqual(['Memo']);
  });

  it('keeps the header order when the shell has more boxes (Employe, Vch Desc)', () => {
    const employee = box('Employe');
    const desc = box('Vch Desc');
    const header = [vchNo, date, refNo, employee, desc];
    expect(names(headerEnterTargets(header, [], refNo))).toEqual(['Employe', 'Vch Desc']);
    expect(headerEnterTargets(header, [], desc)).toEqual([]);
  });

  it('counts only editable, rendered text boxes as entry fields', () => {
    expect(isEntryField(box('Party'))).toBe(true);
    expect(isEntryField(box('Number', { type: 'number' }))).toBe(true);
    expect(isEntryField(box('Submit', { type: 'submit' }))).toBe(false);
    expect(isEntryField(box('Select', { tagName: 'SELECT' }))).toBe(false);
  });
});

/** U100: the desktop shows a save refusal as a MsgBox in front of the form (TR_SALE.cs:15076-15094). */
describe('shell message area (U100)', () => {
  const message = (text: string, inDialog = false) => ({
    textContent: text,
    closest: (selector: string) => (inDialog && selector.includes('dialog') ? {} : null),
  });

  it('takes only a refusal that appeared or changed after the action', () => {
    const standing = message('Settings could not be read');
    const changed = message('Please Insert Party and try');
    const before = messageSnapshot([standing, changed]);
    changed.textContent = 'Please Insert Item Value Nat Amount  = 0 and try';
    expect(newRefusal([standing, changed], before)).toBe(changed);
    const fresh = message('at least one line item is required');
    expect(newRefusal([standing, fresh], messageSnapshot([standing]))).toBe(fresh);
    expect(newRefusal([standing], messageSnapshot([standing]))).toBeNull();
  });

  it('ignores an empty box and a message a dialog already shows', () => {
    expect(newRefusal([message('   '), message('Date Not Valid...', true)], new Map())).toBeNull();
  });

  it('is in view only when the whole box is inside the work area', () => {
    const band = { top: 44, bottom: 724 };
    expect(fullyInView({ top: 100, bottom: 134 }, band)).toBe(true);
    expect(fullyInView({ top: 700, bottom: 734 }, band)).toBe(false);
    expect(fullyInView({ top: 1900, bottom: 1934 }, band)).toBe(false);
  });
});

/** U101: every MDI shortcut (MDI_FORM.cs:5542-5627) stays reachable without clipping the one-row strip. */
describe('F-key strip fit (U101)', () => {
  it('shows every shortcut when the row holds them all', () => {
    expect(fittingShortcuts([100, 100, 100], 304, 2, 60)).toBe(3);
  });
  it('keeps room for More and moves the rest under it', () => {
    // More 40 + (2 + 100) + (2 + 100) = 244 fits 250; a third shortcut would need 346.
    expect(fittingShortcuts([100, 100, 100], 250, 2, 40)).toBe(2);
  });
  it('shows none when not even one fits beside More', () => {
    expect(fittingShortcuts([100, 100], 120, 2, 40)).toBe(0);
  });
});
