import { describe, expect, it } from 'vitest';
import { findMnemonicButton, voucherMnemonicOf } from '../lib/voucherMnemonics';
import { focusIsFree, pickInitialFocus } from '../lib/initialFocus';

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
