/**
 * WinForms button mnemonics for the RP_ALL report panels (U127).
 *
 * A caption's access key is the character after `&` (`"&Order Report"` → O, `"E&xit"` → X; RP_ALL.cs:5360). A WinForms
 * button shows that letter underlined and Alt+letter clicks it. With several buttons on one letter (every PanelOrder
 * button starts with `&O`), ContainerControl.ProcessMnemonic searches the controls in tab order starting AFTER the
 * active control and clicks the first match, wrapping round; Button.ProcessMnemonic calls PerformClick and does not
 * move the focus. A mnemonic that is a space (`"& Making Summ"`) has no letter to press.
 */
export interface Mnemonic {
  /** The caption without the `&`. */
  text: string;
  /** Upper-case access letter, or null when the caption has none (or its mnemonic is not a letter or digit). */
  key: string | null;
  /** Index of the access letter in `text`, -1 when none. */
  index: number;
}

export function parseMnemonic(caption: string): Mnemonic {
  const at = caption.indexOf('&');
  if (at < 0 || at === caption.length - 1) return { text: caption, key: null, index: -1 };
  const text = caption.slice(0, at) + caption.slice(at + 1);
  const ch = caption[at + 1]!;
  return /[A-Za-z0-9]/.test(ch)
    ? { text, key: ch.toUpperCase(), index: at }
    : { text, key: null, index: -1 };
}

/** The attribute a report button carries its access letter in. */
export const REPORT_KEY_ATTRIBUTE = 'data-report-key';

export interface KeyLike {
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey?: boolean;
  code?: string;
  key?: string;
}

/** The letter of an Alt+letter press (by the physical key: Option+O types another character on a Mac), else null. */
export function mnemonicLetter(event: KeyLike): string | null {
  if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return null;
  const code = event.code ?? '';
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit[0-9]$/.test(code)) return code.slice(5);
  const key = (event.key ?? '').toUpperCase();
  return /^[A-Z0-9]$/.test(key) ? key : null;
}

interface ButtonLike {
  disabled: boolean;
  getAttribute(name: string): string | null;
  getClientRects(): { length: number };
}

/**
 * The button Alt+letter presses: the first enabled, rendered button with that letter after `active` in document (tab)
 * order, wrapping to the start. `buttons` are in document order.
 */
export function mnemonicTarget<T extends ButtonLike>(
  buttons: readonly T[],
  letter: string,
  active: unknown,
): T | null {
  const hits = buttons.filter(
    (b) =>
      b.getAttribute(REPORT_KEY_ATTRIBUTE) === letter && !b.disabled && b.getClientRects().length,
  );
  if (!hits.length) return null;
  const at = buttons.indexOf(active as T);
  if (at < 0) return hits[0]!;
  return hits.find((b) => buttons.indexOf(b) > at) ?? hits[0]!;
}
