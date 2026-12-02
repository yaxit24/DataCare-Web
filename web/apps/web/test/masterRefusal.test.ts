import { describe, expect, it } from 'vitest';
import { isTextEntry, refusalKeyEffect } from '../app/(app)/masters/refusal';

/**
 * U132: the desktop's master validations are modal MsgBox calls (MS_GROUP.cs:2094-2103, MS_ADD_MAST.cs:3867-3886,
 * MS_ITEM.cs:3603-3611, MS_EMP.cs:1372-1388, MS_TAX.cs:1745-1754, MS_PRODUCT.cs:2588-2603, MS_AUTO_ITEM.cs:3179-3183). A
 * modal box takes the operator's key: it closes on OK and the form behind it never sees that key, so the Esc that answers
 * the Item name box does not also close the form (MS_ITEM.cs:3603-3611 against :3141-3150). A web banner has no OK to
 * press, so the first key after a refusal is the OK: it clears the banner and does nothing else, except a key that types
 * the correction into a text box, which goes on into the box so no digit of a corrected mobile or code is lost.
 */
const refusal = { kind: 'err', text: 'Please Insert Group Name ...' } as const;
const result = { kind: 'ok', text: 'Data Are Saved.' } as const;
const textBox = { tagName: 'INPUT', type: 'text' };

describe('the first key after a refusal is the operator answering it', () => {
  it('Enter, Tab, Escape, the arrows and F-keys are consumed: they clear the banner and do nothing else', () => {
    for (const key of [
      'Enter',
      'Tab',
      'Escape',
      'ArrowDown',
      'ArrowLeft',
      'F1',
      'F7',
      'Home',
      'PageDown',
    ])
      expect(refusalKeyEffect(refusal, { key }, textBox), key).toBe('consume');
  });

  it('an Alt, Ctrl or Meta chord is consumed, so Alt+S does not save and Alt+X does not leave', () => {
    for (const chord of [
      { key: 's', altKey: true },
      { key: 'S', altKey: true },
      { key: 'x', altKey: true },
      { key: 'c', ctrlKey: true },
      { key: 'e', ctrlKey: true },
      { key: 'v', metaKey: true },
    ])
      expect(refusalKeyEffect(refusal, chord, textBox), JSON.stringify(chord)).toBe('consume');
  });

  it('a key that types into a text box dismisses the banner and goes on into the box', () => {
    for (const key of ['a', 'G', '5', '.', ' ', 'Backspace', 'Delete'])
      expect(refusalKeyEffect(refusal, { key }, textBox), key).toBe('dismiss');
    for (const type of ['search', 'tel', 'number', 'date', 'email'])
      expect(refusalKeyEffect(refusal, { key: '7' }, { tagName: 'INPUT', type }), type).toBe(
        'dismiss',
      );
    expect(refusalKeyEffect(refusal, { key: 'x' }, { tagName: 'TEXTAREA' })).toBe('dismiss');
  });

  it('a printable key that would act where it lands is consumed: Space on a button, a letter on a list or a combo', () => {
    expect(refusalKeyEffect(refusal, { key: ' ' }, { tagName: 'BUTTON' })).toBe('consume');
    expect(refusalKeyEffect(refusal, { key: ' ' }, { tagName: 'INPUT', type: 'checkbox' })).toBe(
      'consume',
    );
    expect(refusalKeyEffect(refusal, { key: 'p' }, { tagName: 'SELECT' })).toBe('consume');
    expect(refusalKeyEffect(refusal, { key: 'a' }, { tagName: 'TR' })).toBe('consume');
    expect(refusalKeyEffect(refusal, { key: 'a' }, { tagName: 'BODY' })).toBe('consume');
    expect(refusalKeyEffect(refusal, { key: 'a' }, null)).toBe('consume');
  });

  it('a read-only or disabled box takes no typing, so the key is consumed', () => {
    expect(refusalKeyEffect(refusal, { key: 'a' }, { ...textBox, readOnly: true })).toBe('consume');
    expect(refusalKeyEffect(refusal, { key: 'a' }, { ...textBox, disabled: true })).toBe('consume');
  });

  it('a modifier held down alone is not the operator going on (Alt+S is Alt, then S)', () => {
    for (const key of ['Shift', 'Control', 'Alt', 'AltGraph', 'Meta', 'CapsLock', 'NumLock'])
      expect(refusalKeyEffect(refusal, { key, altKey: key === 'Alt' }, textBox), key).toBe(
        'ignore',
      );
  });

  it('a result stays, and with no message there is nothing to answer', () => {
    expect(refusalKeyEffect(result, { key: 'Enter' }, textBox)).toBe('ignore');
    expect(refusalKeyEffect(result, { key: 'a' }, textBox)).toBe('ignore');
    expect(refusalKeyEffect(null, { key: 'Escape' }, textBox)).toBe('ignore');
  });
});

describe('which targets take typing', () => {
  it('text-like inputs and text areas do; buttons, check boxes, selects and rows do not', () => {
    expect(isTextEntry({ tagName: 'INPUT', type: 'text' })).toBe(true);
    expect(isTextEntry({ tagName: 'INPUT' })).toBe(true);
    expect(isTextEntry({ tagName: 'INPUT', type: 'date' })).toBe(true);
    expect(isTextEntry({ tagName: 'TEXTAREA' })).toBe(true);
    expect(isTextEntry({ tagName: 'DIV', isContentEditable: true })).toBe(true);
    expect(isTextEntry({ tagName: 'INPUT', type: 'checkbox' })).toBe(false);
    expect(isTextEntry({ tagName: 'INPUT', type: 'radio' })).toBe(false);
    expect(isTextEntry({ tagName: 'INPUT', type: 'button' })).toBe(false);
    expect(isTextEntry({ tagName: 'BUTTON' })).toBe(false);
    expect(isTextEntry({ tagName: 'SELECT' })).toBe(false);
    expect(isTextEntry({ tagName: 'TR' })).toBe(false);
    expect(isTextEntry(null)).toBe(false);
  });
});
