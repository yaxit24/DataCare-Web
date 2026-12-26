/**
 * A box that takes the focus has its whole value selected (U201).
 *
 * The desktop's TextBox selects its text when the cursor comes to it by keyboard (Enter is SendKeys {tab}, Tab) or by a
 * `Focus()` call, so the next key typed replaces the value. The Product master opens a name with `tPrName.Focus()` and
 * nothing else (MS_PRODUCT.cs:2944-2948), and the operator's first key replaces the name (Win(2) lab, C5-03: desktop `X`,
 * web `C5 TESTS PRODX`); the Sales party box calls `SelectAll()` itself whenever the help or an Enter hands the cursor back
 * (TR_SALE.cs:17337, :17415, :17767-17768), so a code typed over the default party replaces it. A mouse click puts the
 * caret where the mouse is, as the desktop's TextBox does.
 *
 * The browser selects the text of a box reached by Tab, but not of one the page focuses with `focus()`, which is how the
 * web's Enter-advance, the opened record and the cleared form all move the cursor: the caret lands after the value and
 * the next key is appended to it. One listener on the document gives every screen the desktop's behaviour; a screen that
 * wants the value left alone says so with `data-keep-caret` (the help dialog's search box: a web adaptation, see
 * HelpDialog.tsx).
 *
 * A grid cell is the exception to the mouse: the first click on it opens its editor with the text selected (MSG_ClickEvent's
 * SelectAll, TR_SALE.cs:9118-9141, and the same in every desktop grid); a click inside the open cell sets the caret.
 *
 * Nothing is selected when:
 * - the box is the one the mouse was pressed on, outside a grid: the click's own caret stands;
 * - the window has just got the focus back (Alt+Tab, another tab): the operator returns to the text they were typing;
 * - the control is not a single line of text (a check box, a date, a select, a text area), or takes no typing.
 *
 * The helpers take the document, the window and the timer as parameters, defaulting to the browser's, so the tests need no
 * DOM.
 */
export const KEEP_CARET = 'data-keep-caret';

/** The kinds of input that hold a line of text or a figure. */
const TEXT_LIKE = new Set(['text', 'search', 'tel', 'url', 'email', 'password', 'number']);

export interface SelectableBox {
  tagName?: string;
  type?: string;
  readOnly?: boolean;
  disabled?: boolean;
  hasAttribute?: (name: string) => boolean;
  select?: () => void;
  closest?: (selector: string) => unknown;
  selectionStart?: number | null;
  selectionEnd?: number | null;
}

/** Whether the control takes its whole value selected when it gets the focus. */
export function selectsOnFocus(box: SelectableBox | null | undefined): boolean {
  if (!box || box.tagName !== 'INPUT') return false;
  if (!TEXT_LIKE.has((box.type || 'text').toLowerCase())) return false;
  if (box.readOnly || box.disabled) return false;
  return !box.hasAttribute?.(KEEP_CARET);
}

interface Listening {
  addEventListener(type: string, listener: (event: any) => void, capture?: boolean): void;
  removeEventListener(type: string, listener: (event: any) => void, capture?: boolean): void;
}

/** Listen for the focus on the whole page; the returned function stops listening. */
export function installSelectOnFocus(
  doc: Listening = document,
  win: Listening = window,
  later: (callback: () => void) => unknown = (callback) => setTimeout(callback, 0),
): () => void {
  /** What the mouse is pressed on, until the task that handles the press ends (the focus comes within it). */
  let pressedOn: unknown = null;
  /** The grid cell the press put the cursor in, until its click. */
  let opened: SelectableBox | null = null;
  /** The window has just got the focus back: its focused box gets a focus event of its own. */
  let returning = false;

  const onPress = (event: { target?: unknown }) => {
    opened = null;
    pressedOn = event.target ?? null;
    later(() => {
      pressedOn = null;
    });
  };
  const onWindowFocus = () => {
    returning = true;
    later(() => {
      returning = false;
    });
  };
  const onFocusIn = (event: { target?: unknown }) => {
    const box = event.target as SelectableBox | null | undefined;
    if (returning || !box || !selectsOnFocus(box)) return;
    if (box !== pressedOn) box.select?.();
    else if (box.closest?.('td')) opened = box;
  };
  const onClick = (event: { target?: unknown }) => {
    const box = opened;
    opened = null;
    // Text dragged over with the mouse stays as the operator marked it.
    if (box && box === event.target && box.selectionStart === box.selectionEnd) box.select?.();
  };

  doc.addEventListener('pointerdown', onPress, true);
  doc.addEventListener('focusin', onFocusIn);
  doc.addEventListener('click', onClick);
  win.addEventListener('focus', onWindowFocus);
  return () => {
    doc.removeEventListener('pointerdown', onPress, true);
    doc.removeEventListener('focusin', onFocusIn);
    doc.removeEventListener('click', onClick);
    win.removeEventListener('focus', onWindowFocus);
  };
}
