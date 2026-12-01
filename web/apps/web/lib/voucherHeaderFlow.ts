import { INITIAL_FOCUS_SELECTORS } from './initialFocus';

/**
 * Enter in the shared voucher header (VoucherChrome, B121), as the desktop forms do it.
 *
 * - The date and Ref No come first: a valid date moves on with `SendKeys.Send("{TAB}")` to Ref No (TabIndex 2) and Ref
 *   No moves on to the party (TabIndex 3): `mVchDate_KeyDown` and `tBillNo_KeyDown` in TR_SALE.cs:17136-17160,
 *   :19450-19457 (TabIndex :5262, :5113), TR_PURC.cs:14441-14473, :15664-15671 and TR_REP_REC.cs:5242-5266, :6165-6172
 *   (TabIndex :2512, :2380). Physical Stock has no Ref No: the date opens its grid (TR_PHYSTK.cs:4379-4390).
 * - Employe, Bank and Vch Desc sit later in the desktop tab order, after the party and the grid (TR_REP_REC TabIndex 11,
 *   12, 13; TR_PHYSTK 3, 4), so Ref No never goes to them. Among themselves Employe and Bank move on with {tab}
 *   (TR_REP_REC.cs:5496-5530) and Vch Desc puts the focus on Save without pressing it (TR_REP_REC.cs:5533-5543,
 *   TR_PHYSTK.cs:4784-4792).
 * - "The screen" is the box the screen names with `data-header-next` (the desktop's next stop when the web lays the
 *   screen out in another order), else the first editable text box after the shell that is not a voucher number box:
 *   the party on Sales and Purchase. The screen's own voucher number box is skipped because Enter there sends the
 *   cursor back to the date (VoucherNumberKeys, as DISPLAY_DATA does, TR_SALE.cs:14846, :14850).
 *
 * The web draws the action bar right after the header, so Enter in the header never lands on Save through the DOM
 * order; it reaches Save only from Vch Desc, focused, as on the desktop.
 */
export type HeaderBox = 'vchNo' | 'date' | 'refNo' | 'employee' | 'bank' | 'vchDesc';
export type HeaderStep = HeaderBox | 'screen' | 'save';

/** The attribute VoucherChrome puts on each header box, and the one a screen puts on its first box after the header. */
export const HEADER_BOX_ATTRIBUTE = 'data-header-box';
export const HEADER_NEXT_ATTRIBUTE = 'data-header-next';

/** The header boxes in the order VoucherChrome draws them. */
export const HEADER_BOX_ORDER: readonly HeaderBox[] = [
  'vchNo',
  'date',
  'refNo',
  'employee',
  'bank',
  'vchDesc',
];
export const isHeaderBox = (value: string | null | undefined): value is HeaderBox =>
  HEADER_BOX_ORDER.includes(value as HeaderBox);

/** Where Enter goes from `from`, given the header boxes the operator can type in. */
export function nextHeaderStep(from: HeaderBox, editable: ReadonlySet<HeaderBox>): HeaderStep {
  switch (from) {
    // The shell's Vch No only shows the number; Enter there goes on to the date, as tVchNo's Enter runs DISPLAY_DATA,
    // which focuses mVchDate (TR_SALE.cs:17093-17096, :14846, :14850).
    case 'vchNo':
      return editable.has('date') ? 'date' : nextHeaderStep('date', editable);
    case 'date':
      return editable.has('refNo') ? 'refNo' : 'screen';
    case 'refNo':
      return 'screen';
    case 'employee':
      return editable.has('bank') ? 'bank' : editable.has('vchDesc') ? 'vchDesc' : 'save';
    case 'bank':
      return editable.has('vchDesc') ? 'vchDesc' : 'save';
    case 'vchDesc':
      return 'save';
  }
}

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
 * Where "the screen" starts, in order of preference: the usable boxes inside what the screen names with
 * `data-header-next` (`declared`), else the editable text boxes after the shell (`after`, in document order) that are not a
 * voucher number box. The caller focuses the first one that takes the focus.
 */
export function screenTargets<T extends EntryCandidate>(
  after: readonly T[],
  declared: readonly T[],
): T[] {
  const named = declared.filter(isEntryField);
  if (named.length) return named;
  return after.filter(
    (element) => isEntryField(element) && !element.matches(VOUCHER_NUMBER_SELECTOR),
  );
}
