import { INITIAL_FOCUS_SELECTORS } from './initialFocus';

/**
 * Enter in the shared voucher header (VoucherChrome, B121).
 *
 * The desktop header boxes come first in the tab order and Enter moves on with `SendKeys.Send("{TAB}")`: Vch No
 * (TabIndex 0) → Date (1) → Ref No (2) → the party (3), and the Print/Save/Cancel/Delete/Exit panel comes last
 * (`PnlBotam`, TabIndex 15). Sources: `mVchDate_KeyDown` TR_SALE.cs:17136-17160 and TR_PURC.cs:14441-14473,
 * `tBillNo_KeyDown` TR_SALE.cs:19450-19457 and TR_PURC.cs:15664-15671, tab order TR_SALE.cs:4826, :4853, :5113, :5262,
 * :4954 and TR_PURC.cs:4222, :4249, :4506, :4638.
 *
 * On the web the action bar is drawn right after the header, so a plain "next control" would land on the bar's Save
 * and submit the voucher. Enter therefore moves to the next editable header box and, from the last one, into the
 * screen: the first editable text box after the shell. The screen's own voucher number box is skipped, because Enter
 * there sends the cursor back to the date (VoucherNumberKeys, as DISPLAY_DATA does, TR_SALE.cs:14846, :14850).
 */
export interface EntryCandidate {
  tagName: string;
  type?: string;
  readOnly?: boolean;
  getClientRects(): { length: number };
  matches(selector: string): boolean;
}

/** Input types that hold no typed entry (a {TAB} on the desktop never stops on them as text boxes). */
const NOT_ENTRY = new Set([
  'hidden',
  'checkbox',
  'radio',
  'button',
  'submit',
  'reset',
  'file',
  'image',
  'range',
  'color',
]);

/** The voucher number boxes the initial focus also uses (lib/initialFocus.ts), without the data-initial-focus hook. */
export const VOUCHER_NUMBER_SELECTOR = INITIAL_FOCUS_SELECTORS.filter(
  (selector) => selector !== '[data-initial-focus]',
).join(',');

/** An editable, rendered text box. */
export function isEntryField(element: EntryCandidate): boolean {
  const tag = element.tagName.toUpperCase();
  if (tag !== 'INPUT' && tag !== 'TEXTAREA') return false;
  if (tag === 'INPUT' && NOT_ENTRY.has((element.type ?? 'text').toLowerCase())) return false;
  if (element.readOnly || element.matches(':disabled')) return false;
  return element.getClientRects().length > 0;
}

/**
 * Where Enter goes from `from`, in order of preference: the editable header boxes after it, then the editable text
 * boxes after the shell (`after`, in document order) that are not a voucher number box. The caller focuses the first
 * one that takes the focus.
 */
export function headerEnterTargets<T extends EntryCandidate>(
  header: readonly T[],
  after: readonly T[],
  from: T,
): T[] {
  const index = header.indexOf(from);
  const rest = index >= 0 ? header.slice(index + 1) : [];
  return [
    ...rest.filter(isEntryField),
    ...after.filter(
      (element) => isEntryField(element) && !element.matches(VOUCHER_NUMBER_SELECTOR),
    ),
  ];
}
