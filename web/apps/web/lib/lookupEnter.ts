/**
 * What Enter does in a lookup box (G185).
 *
 * The desktop looks the typed code up exactly on Enter: `tAcCode_KeyDown` reads `AC_MAST WHERE AC_CODE = <typed>` and
 * fills the party, opening the help list only when nothing matches (`TR_PURC.cs:14619-14628`; `TR_SALE.cs` does the
 * same). The web list is fetched 180 ms after the last keystroke, so an operator (or a barcode scanner) who types a
 * code and presses Enter at once used to get the first row of the PREVIOUS list: in the 30 October browser run the
 * supplier `SUPL` became `BANK`. A list fetched for different text is never picked from.
 */
export type LookupEnterAction =
  /** The open list belongs to the typed text: pick from it (rowForEnter), the exact code or the row moved to. */
  | 'pick-highlighted'
  /** The list is for older text, or not there yet: look the typed code up exactly before picking anything. */
  | 'resolve-typed'
  /**
   * B32, B127: nothing typed and nothing to pick. Close any list left under the emptied box and let Enter move on, as the
   * desktop's SendKeys {tab} does (UT_TAG_PRINT.cs:5477-5480): the form or the screen moves the cursor, and LookupPicker
   * moves it itself when neither does. Nothing is picked from a list the operator did not ask for.
   */
  | 'none'
  /**
   * B32, B127: nothing typed in a mandatory box. A blank code is "not found", so the desktop opens its help
   * (MS_ITEM.cs:3081-3110, TR_PURC.cs:14619-14657): LookupPicker opens the help dialog (HelpDialog, MS_HELP), whose
   * Enter takes the current row (MS_HELP.cs:2196-2222).
   */
  | 'open-help';

export function lookupEnterAction(state: {
  open: boolean;
  rowCount: number;
  /** The text the shown rows were fetched for; null before any list arrived. */
  rowsFor: string | null;
  value: string;
  /**
   * B32: the operator has the list in hand: moved in it with the arrows. Only then does Enter on a blank code pick from
   * it. LookupPicker always says, since the type-ahead list can sit under a box the operator typed in and emptied (F1 and a
   * blank Enter in a mandatory box open the help dialog instead, U125); the report lookup fields open their list only on
   * F1 or an unknown code, so when they do not say, an open list counts as asked for.
   */
  explicit?: boolean;
  /** The box needs a code: a blank Enter opens the help instead of moving on. */
  required?: boolean;
  /** U113: the box takes no keys; Enter leaves it to the form. */
  readOnly?: boolean;
}): LookupEnterAction {
  if (state.readOnly) return 'none';
  const typed = state.value.trim();
  const listForText =
    state.open &&
    state.rowCount > 0 &&
    state.rowsFor !== null &&
    sameText(state.rowsFor, state.value);
  if (listForText && (typed || (state.explicit ?? true))) return 'pick-highlighted';
  if (typed) return 'resolve-typed';
  return state.required ? 'open-help' : 'none';
}

/**
 * Whether Enter on a typed code looks it up exactly (the `resolve-typed` action) instead of leaving Enter to the form.
 *
 * - The voucher party boxes (`resolveTypedCode`) always do, as `tAcCode_KeyDown` does (TR_PURC.cs:14619-14628).
 * - A box whose list is open does, when the list is not for the typed text (G185).
 * - U200: so does a box typed in whose list has not arrived. The list no longer opens when a box takes the focus, so a
 *   code typed and followed by Enter at once (a scanner, a quick typist) reaches Enter with nothing open; before, the list
 *   opened on focus was open by then. Enter must not depend on the list having arrived.
 * - T1: so does a box whose lookup, started by Enter, could not be answered: the next Enter asks again instead of leaving
 *   the box with a code nobody looked up (LookupPicker passes `awaitingList` while that lookup is failed).
 */
export function resolvesTypedCode(state: {
  open: boolean;
  resolveTypedCode: boolean;
  /** The operator typed in the box and the list for that text has not arrived. */
  awaitingList: boolean;
}): boolean {
  return state.open || state.resolveTypedCode || state.awaitingList;
}

/**
 * U113: F1 opens the help only on a box that takes typing; a read-only picker only shows its code.
 * U125: the desktop opens MS_HELP on KeyCode 112, Shift or Alt included; Ctrl+F1 is the shell's Daily Rate (FormKeys.tsx,
 * the MDI menu shortcut wins over the box) and Cmd+F1 is the Mac's, so neither opens the help.
 */
export function lookupF1Opens(state: {
  readOnly: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
}): boolean {
  return !state.readOnly && !state.ctrlKey && !state.metaKey;
}

/** The row whose code is exactly the typed text (case-insensitive, trimmed), as the desktop's `AC_CODE = ` lookup. */
export function exactCodeRow<T extends { code: unknown }>(
  rows: readonly T[],
  typed: string,
): T | undefined {
  const wanted = typed.trim().toUpperCase();
  if (!wanted) return undefined;
  return rows.find(
    (row) =>
      String(row.code ?? '')
        .trim()
        .toUpperCase() === wanted,
  );
}

/**
 * SAL-059: the rows of a typed code that stands for more than one thing, one tag number on several pieces in stock. The
 * desktop then asks which one in its help (TR_SALE.cs:12311-12342). Empty when the code is one row's, or no row's.
 */
export function severalCodeRows<T extends { code: unknown }>(
  rows: readonly T[],
  typed: string,
): T[] {
  const wanted = typed.trim().toUpperCase();
  const found = rows.filter((row) => sameText(String(row.code ?? '').trim(), wanted));
  return wanted && found.length > 1 ? found : [];
}

/**
 * B140: the row Enter takes from the list that belongs to the typed text. The desktop looks the typed code up exactly
 * (`AC_CODE = <typed>`, TR_PURC.cs:14628-14630; TR_SALE.cs:17699-17701) and falls back to a list only when nothing
 * matches, so while the operator has not moved in the list an exactly typed code wins over a row that merely contains the
 * text and sorts before it (typing RNG with items BRNG and RNG). A row the operator moved to, with the arrows
 * (`explicit`) or by pointing at it (`highlighted` past the first), is the one picked.
 *
 * P1-07: no such row and nothing chosen: nothing is picked (undefined) and the box opens its help, as the desktop does
 * for a code it does not find (MS_ITEM.cs:3407-3420). The first row that merely contains the text (GOLD ORN -> 916) was
 * taken without a word before.
 */
export function rowForEnter<T extends { code: unknown }>(state: {
  rows: readonly T[];
  highlighted: number;
  explicit: boolean;
  typed: string;
}): T | undefined {
  const { rows, highlighted, explicit, typed } = state;
  if (explicit || highlighted > 0) return rows[highlighted];
  return exactCodeRow(rows, typed);
}

/** A search answer that arrives after the operator typed more must not replace the list for the current text. */
export function isCurrentAnswer(requestedFor: string, currentValue: string): boolean {
  return sameText(requestedFor, currentValue);
}

/**
 * The lookups search case-insensitively (ILIKE), so a list fetched for 'rin' is the list for 'RIN'. The masters upper-case
 * every typed key as the desktop's KeyPress does (MS_ITEM.cs:3066-3079, MS_GROUP.cs:1975-1988): the box holds 'RIN' while
 * the search went out for the raw 'rin', and an exact comparison dropped every answer to lower-case typing (found in the
 * 2026-11-01 Item master run).
 */
function sameText(a: string, b: string): boolean {
  return a.toUpperCase() === b.toUpperCase();
}
