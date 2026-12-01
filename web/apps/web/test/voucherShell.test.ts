import { describe, expect, it } from 'vitest';
import { findMnemonicButton, voucherMnemonicOf } from '../lib/voucherMnemonics';
import { focusIsFree, pickInitialFocus } from '../lib/initialFocus';
import {
  isEntryField,
  nextHeaderStep,
  screenTargets,
  type HeaderBox,
} from '../lib/voucherHeaderFlow';
import {
  isSaveAction,
  messageSnapshot,
  newRefusal,
  REFUSAL_SELECTOR,
  SAVE_ACTION_SELECTOR,
  stillRefusal,
} from '../lib/shellMessage';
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
 * B121. Enter in the shared header follows the desktop forms. Date → Ref No → the screen: `SendKeys "{TAB}"` from
 * mVchDate and tBillNo (TR_SALE.cs:17136-17160, :19450-19457; TR_PURC.cs:14441-14473, :15664-15671;
 * TR_REP_REC.cs:5242-5266, :6165-6172), with Ref No TabIndex 2 and the party 3 (TR_SALE.cs:5262, :5113;
 * TR_REP_REC.cs:2512, :2380). Physical Stock has no Ref No and goes from the date to its grid (TR_PHYSTK.cs:4379-4390).
 * Employe, Bank and Vch Desc come after the party and the grid on every form that has them (TR_REP_REC TabIndex 11,
 * 12, 13; TR_PHYSTK 3, 4): Employe and Bank move on with {tab} (TR_REP_REC.cs:5496-5530) and Vch Desc focuses Save
 * (TR_REP_REC.cs:5533-5543, TR_PHYSTK.cs:4784-4792).
 */
describe('voucher header Enter flow (B121)', () => {
  const editable = (...boxes: HeaderBox[]) => new Set<HeaderBox>(boxes);

  it('goes from the date to Ref No and from Ref No into the screen', () => {
    const sales = editable('date', 'refNo');
    expect(nextHeaderStep('date', sales)).toBe('refNo');
    expect(nextHeaderStep('refNo', sales)).toBe('screen');
  });

  it("goes from the shell's read-only Vch No to the date (tVchNo Enter → DISPLAY_DATA → mVchDate)", () => {
    expect(nextHeaderStep('vchNo', editable('date', 'refNo'))).toBe('date');
    // A screen whose date is read-only: on to what the date would reach.
    expect(nextHeaderStep('vchNo', editable('refNo'))).toBe('refNo');
  });

  it('skips the later header boxes: a repair form goes Date → Ref No → the party, not to Employe', () => {
    const repair = editable('date', 'refNo', 'employee', 'bank', 'vchDesc');
    expect(nextHeaderStep('date', repair)).toBe('refNo');
    expect(nextHeaderStep('refNo', repair)).toBe('screen');
  });

  it('goes from the date straight into the screen when Ref No is read-only (Physical Stock)', () => {
    expect(nextHeaderStep('date', editable('date', 'employee', 'vchDesc'))).toBe('screen');
  });

  it('moves Employe → Bank → Vch Desc → Save, skipping boxes the screen does not show', () => {
    const repair = editable('date', 'refNo', 'employee', 'bank', 'vchDesc');
    expect(nextHeaderStep('employee', repair)).toBe('bank');
    expect(nextHeaderStep('bank', repair)).toBe('vchDesc');
    expect(nextHeaderStep('vchDesc', repair)).toBe('save');
    const physical = editable('date', 'employee', 'vchDesc');
    expect(nextHeaderStep('employee', physical)).toBe('vchDesc');
    expect(nextHeaderStep('employee', editable('employee'))).toBe('save');
    expect(nextHeaderStep('bank', editable('bank'))).toBe('save');
  });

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
  // The Sales screen after the shell: its Voucher No box, Load, Book, Year, Location, then the party.
  const salesBody = [
    box('Voucher No', { voucherNo: true }),
    box('Load', { tagName: 'BUTTON', type: 'button' }),
    box('Book', { tagName: 'SELECT' }),
    box('Year', { readOnly: true }),
    box('Location', { readOnly: true }),
    box('Party (AC_CODE)'),
    box('Customer Name'),
  ];

  it('enters the screen at its first text box after the Voucher No box when the screen names none', () => {
    expect(names(screenTargets(salesBody, []))).toEqual(['Party (AC_CODE)', 'Customer Name']);
  });

  it('takes the box the screen names (data-header-next) over the first one', () => {
    // A repair form: its Load Vch No box comes first, the party is the desktop's next stop (TabIndex 3).
    const load = box('Load Vch No');
    const party = box('Customer');
    expect(names(screenTargets([load, party], [party]))).toEqual(['Customer']);
    // A named target that holds no usable box falls back to the screen order.
    expect(names(screenTargets([load, party], [box('Off', { disabled: true })]))).toEqual([
      'Load Vch No',
      'Customer',
    ]);
  });

  it('counts only editable, rendered text boxes as entry fields', () => {
    expect(isEntryField(box('Party'))).toBe(true);
    expect(isEntryField(box('Number', { type: 'number' }))).toBe(true);
    expect(isEntryField(box('Memo', { tagName: 'TEXTAREA', type: 'textarea' }))).toBe(true);
    expect(isEntryField(box('Submit', { type: 'submit' }))).toBe(false);
    expect(isEntryField(box('Tick', { type: 'checkbox' }))).toBe(false);
    expect(isEntryField(box('Select', { tagName: 'SELECT' }))).toBe(false);
    expect(isEntryField(box('Read', { readOnly: true }))).toBe(false);
    expect(isEntryField(box('Off', { disabled: true }))).toBe(false);
    expect(isEntryField(box('Gone', { hidden: true }))).toBe(false);
  });
});

/**
 * U100: the shell message area. The desktop shows a save refusal as a MsgBox in front of the form
 * (TR_SALE.cs:15076-15094); the web shows the screen's own refusal box at the top of the work area, after a save only.
 */
describe('shell message area (U100)', () => {
  const message = (text: string, inDialog = false) => ({
    textContent: text,
    closest: (selector: string) => (inDialog && selector.includes('dialog') ? {} : null),
  });

  it('takes only a refusal that appeared or changed after the save', () => {
    const standing = message('Settings could not be read');
    const changed = message('Please Insert Party and try');
    const before = messageSnapshot([standing, changed]);
    changed.textContent = 'Please Insert Item Value Nat Amount  = 0 and try';
    expect(newRefusal([standing, changed], before)).toBe(changed);
    const fresh = message('Please Insert Party Entry And Try.....');
    expect(newRefusal([standing, fresh], messageSnapshot([standing]))).toBe(fresh);
    expect(newRefusal([standing], messageSnapshot([standing]))).toBeNull();
  });

  it('ignores an empty box and a message a dialog already shows', () => {
    expect(newRefusal([message('   '), message('Date Not Valid...', true)], new Map())).toBeNull();
  });

  const target = (saveButton: boolean) => ({
    closest: (selector: string) => (saveButton && selector === SAVE_ACTION_SELECTOR ? {} : null),
  });
  it('arms on a save only: a form submit or a press of a Save button, not any button', () => {
    expect(isSaveAction('submit', target(false))).toBe(true);
    expect(isSaveAction('click', target(true))).toBe(true);
    expect(isSaveAction('click', target(false))).toBe(false);
    expect(SAVE_ACTION_SELECTOR).toContain('data-save-mnemonic');
    expect(SAVE_ACTION_SELECTOR).toContain('data-mnemonic="save"');
  });

  const pinnedBox = (over: {
    connected?: boolean;
    refusal?: boolean;
    text?: string;
    hidden?: boolean;
  }) => ({
    isConnected: over.connected ?? true,
    textContent: over.text ?? 'Please Insert Party and try',
    matches: (selector: string) => selector === REFUSAL_SELECTOR && (over.refusal ?? true),
    closest: (selector: string) => (selector === '[hidden]' && over.hidden ? {} : null),
  });
  it('keeps a pinned refusal only while it is still a refusal on the screen', () => {
    expect(stillRefusal(pinnedBox({}))).toBe(true);
    // The screen removed it, cleared its text, hid it, or turned the same box into a success message.
    expect(stillRefusal(pinnedBox({ connected: false }))).toBe(false);
    expect(stillRefusal(pinnedBox({ text: '  ' }))).toBe(false);
    expect(stillRefusal(pinnedBox({ hidden: true }))).toBe(false);
    expect(stillRefusal(pinnedBox({ refusal: false, text: 'Loaded voucher 00001' }))).toBe(false);
  });
});

/** U101: every accelerator the desktop binds (MDI_FORM.cs:12458-12530) stays reachable without clipping the one-row strip. */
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
