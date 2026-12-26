import { describe, expect, it } from 'vitest';
import { installSelectOnFocus, KEEP_CARET, selectsOnFocus } from '../lib/selectOnFocus';

/**
 * U201: a box that takes the focus has its whole value selected, so the next key typed replaces it. The desktop's
 * TextBox does this whenever the focus comes by keyboard or by a Focus() call: the Product master's double click puts the
 * cursor in the name with `Focus()` alone (MS_PRODUCT.cs:2944-2948, no SelectAll there) and the operator's `x` replaces the
 * name; the Sales party box says `SelectAll()` itself before it takes the cursor back (TR_SALE.cs:17337, :17415). A mouse
 * click puts the caret where it landed, as the desktop's does. Nothing here needs a DOM: the helpers take the document and
 * the window as parameters, so the tests pass small fakes.
 */
type Handler = (event: Record<string, unknown>) => void;
function fakeTarget() {
  const handlers = new Map<string, Handler[]>();
  return {
    addEventListener: (type: string, handler: Handler) => {
      handlers.set(type, [...(handlers.get(type) ?? []), handler]);
    },
    removeEventListener: (type: string, handler: Handler) => {
      handlers.set(
        type,
        (handlers.get(type) ?? []).filter((h) => h !== handler),
      );
    },
    fire: (type: string, event: Record<string, unknown> = {}) => {
      for (const handler of handlers.get(type) ?? []) handler(event);
    },
    count: (type: string) => (handlers.get(type) ?? []).length,
  };
}
function box(over: Record<string, unknown> = {}) {
  const calls: string[] = [];
  return {
    tagName: 'INPUT',
    type: 'text',
    readOnly: false,
    disabled: false,
    hasAttribute: () => false,
    select: () => calls.push('select'),
    calls,
    ...over,
  };
}
function setup() {
  const doc = fakeTarget();
  const win = fakeTarget();
  const timers: Array<() => void> = [];
  const dispose = installSelectOnFocus(doc, win, (fn) => timers.push(fn));
  const flush = () => timers.splice(0).forEach((fn) => fn());
  return { doc, win, dispose, flush };
}

describe('selectsOnFocus: which controls take the whole value when they get the focus', () => {
  it('every single-line text control', () => {
    for (const type of ['text', 'search', 'tel', 'url', 'email', 'password', 'number', undefined])
      expect(selectsOnFocus(box({ type })), String(type)).toBe(true);
    expect(selectsOnFocus(box({ type: 'TEXT' }))).toBe(true);
  });
  it('not a read-only or disabled box, a check box, a button, a date, a file, a text area or a select', () => {
    expect(selectsOnFocus(box({ readOnly: true }))).toBe(false);
    expect(selectsOnFocus(box({ disabled: true }))).toBe(false);
    for (const type of ['checkbox', 'radio', 'button', 'submit', 'hidden', 'file', 'range', 'date'])
      expect(selectsOnFocus(box({ type })), type).toBe(false);
    expect(selectsOnFocus(box({ tagName: 'TEXTAREA' }))).toBe(false);
    expect(selectsOnFocus(box({ tagName: 'SELECT' }))).toBe(false);
    expect(selectsOnFocus(null)).toBe(false);
    expect(selectsOnFocus(undefined)).toBe(false);
  });
  it('not a box that keeps its own caret (the help dialog keeps the text the operator is typing)', () => {
    expect(selectsOnFocus(box({ hasAttribute: (name: string) => name === KEEP_CARET }))).toBe(
      false,
    );
  });
});

describe('installSelectOnFocus', () => {
  it('selects the value of a box the keyboard or the page moved the focus to', () => {
    const { doc } = setup();
    const input = box();
    doc.fire('focusin', { target: input });
    expect(input.calls).toEqual(['select']);
  });

  it('leaves a click where it landed: the caret goes where the mouse is (the desktop TextBox)', () => {
    const { doc, flush } = setup();
    const input = box();
    doc.fire('pointerdown', { target: input });
    doc.fire('focusin', { target: input });
    expect(input.calls).toEqual([]);
    // The press is over once the task ends: the next focus of the same box (Enter from another box) selects.
    flush();
    doc.fire('focusin', { target: input });
    expect(input.calls).toEqual(['select']);
  });

  it('selects a grid cell its first click opens, as MSG_ClickEvent does (TR_SALE.cs:9118-9141), not the next one', () => {
    const { doc, flush } = setup();
    const cell = box({ closest: () => ({}), selectionStart: 2, selectionEnd: 2 });
    doc.fire('pointerdown', { target: cell });
    doc.fire('focusin', { target: cell });
    flush();
    expect(cell.calls).toEqual([]);
    doc.fire('click', { target: cell });
    expect(cell.calls).toEqual(['select']);
    doc.fire('pointerdown', { target: cell });
    doc.fire('click', { target: cell });
    expect(cell.calls).toEqual(['select']);
    const marked = box({ closest: () => ({}), selectionStart: 1, selectionEnd: 3 });
    doc.fire('pointerdown', { target: marked });
    doc.fire('focusin', { target: marked });
    doc.fire('click', { target: marked });
    expect(marked.calls, 'text the operator marked stays').toEqual([]);
  });

  it('selects when the page moves the focus while the mouse is pressed elsewhere (a pick from a list row)', () => {
    const { doc } = setup();
    const row = box({ tagName: 'DIV' });
    const next = box();
    doc.fire('pointerdown', { target: row });
    doc.fire('focusin', { target: next });
    expect(next.calls).toEqual(['select']);
  });

  it('does not select when the window gets the focus back: the operator returns to the text they were typing', () => {
    const { doc, win, flush } = setup();
    const input = box();
    win.fire('focus');
    doc.fire('focusin', { target: input });
    expect(input.calls).toEqual([]);
    flush();
    doc.fire('focusin', { target: input });
    expect(input.calls).toEqual(['select']);
  });

  it('ignores controls that take no selection and boxes that keep their caret', () => {
    const { doc } = setup();
    const kept = box({ hasAttribute: (name: string) => name === KEEP_CARET });
    const check = box({ type: 'checkbox' });
    const area = box({ tagName: 'TEXTAREA' });
    for (const target of [kept, check, area]) doc.fire('focusin', { target });
    expect([kept.calls, check.calls, area.calls]).toEqual([[], [], []]);
  });

  it('removes its listeners', () => {
    const { doc, win, dispose } = setup();
    dispose();
    expect([doc.count('focusin'), doc.count('pointerdown'), win.count('focus')]).toEqual([0, 0, 0]);
    const input = box();
    doc.fire('focusin', { target: input });
    expect(input.calls).toEqual([]);
  });
});
