/**
 * What the browser itself does with a key that no handler of the page took (U498). Keys that lib/keyQueue.ts held back come
 * again as events of a script, and the browser does nothing for those: each box needs its key played. Chrome on Windows is
 * the measure. False is a key that cannot be played here; the queue says so and never drops it in silence.
 */
const FOCUSABLE =
  'input:not([type="hidden"]):not([disabled]),select:not([disabled]),textarea:not([disabled]),button:not([disabled]),[tabindex]:not([tabindex="-1"])';

/** The box a click lands in. */
export const focusableAt = (at: Element): HTMLElement | null => at.closest<HTMLElement>(FOCUSABLE);

const TICKED = new Set(['checkbox', 'radio']);
const isText = (at: Element | null): at is HTMLInputElement | HTMLTextAreaElement =>
  at instanceof HTMLTextAreaElement || (at instanceof HTMLInputElement && !TICKED.has(at.type));

/** The letters typed on a list within a moment: "1", "12". */
let prefix = { list: null as HTMLSelectElement | null, text: '', at: 0 };

/** The place of the option a key moves a closed list to; null when the key is none of the list's. */
export function optionForKey(
  options: readonly { text: string; disabled: boolean }[],
  now: number,
  key: string,
  /** The letters typed just before this one. */
  before = '',
): number | null {
  const open = options.map((_, i) => i).filter((i) => !options[i]!.disabled);
  if (!open.length) return null;
  if (key === 'ArrowDown' || key === 'ArrowRight') return open.find((i) => i > now) ?? now;
  if (key === 'ArrowUp' || key === 'ArrowLeft') return open.findLast((i) => i < now) ?? now;
  if (key === 'Home') return open[0]!;
  if (key === 'End') return open.at(-1)!;
  if (key.length !== 1) return null;
  const typed = (before + key).toLowerCase();
  // The same letter again goes on to the next option that begins with it; other letters make the word longer.
  const same = [...typed].every((letter) => letter === typed[0]);
  const word = same ? typed[0]! : typed;
  const begins = (i: number) => options[i]!.text.trim().toLowerCase().startsWith(word);
  const from = same ? now + 1 : now;
  return open.find((i) => i >= from && begins(i)) ?? open.find(begins) ?? null;
}

function playOnList(at: HTMLSelectElement, key: string): boolean {
  if (at.multiple) return false;
  const now = Date.now();
  const before = prefix.list === at && now - prefix.at < 1000 ? prefix.text : '';
  const options = [...at.options].map((o) => ({ text: o.label || o.text, disabled: o.disabled }));
  const to = optionForKey(options, at.selectedIndex, key, before);
  if (to === null) return false;
  if (key.length === 1) prefix = { list: at, text: before + key, at: now };
  if (to === at.selectedIndex) return true;
  at.selectedIndex = to;
  at.dispatchEvent(new Event('input', { bubbles: true }));
  at.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
}

/** Arrows, Home and End in a text box; Shift selects. */
function moveCaret(
  at: HTMLInputElement | HTMLTextAreaElement,
  key: string,
  shift: boolean,
): boolean {
  const [start, end] = [at.selectionStart, at.selectionEnd];
  // A number box tells no place, and a box of several lines needs its lines.
  if (start === null || end === null) return false;
  const lines = at instanceof HTMLTextAreaElement && at.value.includes('\n');
  if (lines && key !== 'ArrowLeft' && key !== 'ArrowRight') return false;
  const backward = at.selectionDirection === 'backward';
  const [anchor, caret] = backward ? [end, start] : [start, end];
  const last = at.value.length;
  let to: number;
  if (key === 'Home' || key === 'ArrowUp') to = 0;
  else if (key === 'End' || key === 'ArrowDown') to = last;
  else if (!shift && start !== end) to = key === 'ArrowLeft' ? start : end;
  else to = Math.min(last, Math.max(0, caret + (key === 'ArrowLeft' ? -1 : 1)));
  if (!shift) at.setSelectionRange(to, to);
  else
    at.setSelectionRange(
      Math.min(anchor, to),
      Math.max(anchor, to),
      to < anchor ? 'backward' : 'forward',
    );
  return true;
}

export function playKey(at: HTMLElement, init: KeyboardEventInit): boolean {
  const key = init.key ?? '';
  if (init.altKey) return false;
  if (key === 'Tab') {
    const all = [...document.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
      (each) => each.tabIndex >= 0 && each.getClientRects().length > 0,
    );
    const next = all[all.indexOf(at) + (init.shiftKey ? -1 : 1)];
    next?.focus();
    return !!next;
  }
  if (at instanceof HTMLSelectElement) return !at.disabled && playOnList(at, key);
  if (at instanceof HTMLButtonElement) {
    if (key !== 'Enter' && key !== ' ') return false;
    at.click();
    return true;
  }
  if (at instanceof HTMLInputElement && TICKED.has(at.type) && key === ' ') {
    at.click();
    return true;
  }
  if (key === 'Enter') {
    if (at instanceof HTMLTextAreaElement) return document.execCommand('insertLineBreak');
    if (!(at instanceof HTMLInputElement)) return false;
    at.form?.requestSubmit();
    return true;
  }
  if (!isText(at) || at.disabled) return false;
  if (/^(Arrow|Home$|End$)/.test(key)) return moveCaret(at, key, !!init.shiftKey);
  if (at.readOnly) return false;
  // An edit by the browser itself: it replaces the selection, keeps to the MaxLength, tells React and can be undone.
  if (key === 'Backspace') document.execCommand('delete');
  else if (key === 'Delete') document.execCommand('forwardDelete');
  else if (key.length === 1) document.execCommand('insertText', false, key);
  else return false;
  return true;
}

/** Puts pasted text in, as the paste itself would have; a handler of the page is asked first. */
export function playPaste(at: HTMLElement, text: string): boolean {
  const clipboardData = new DataTransfer();
  clipboardData.setData('text/plain', text);
  const event = new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true });
  if (!at.dispatchEvent(event)) return true;
  if (!isText(at) || at.readOnly || at.disabled) return false;
  const one = at instanceof HTMLTextAreaElement ? text : text.replace(/[\r\n]+/g, '');
  document.execCommand('insertText', false, one);
  return true;
}
