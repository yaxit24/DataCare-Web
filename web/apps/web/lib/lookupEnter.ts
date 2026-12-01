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
  /** The open list belongs to the typed text: pick the highlighted row (arrow keys move it). */
  | 'pick-highlighted'
  /** The list is for older text, or not there yet: look the typed code up exactly before picking anything. */
  | 'resolve-typed'
  /** Nothing typed and no list: let Enter do what it does in the form. */
  | 'none';

export function lookupEnterAction(state: {
  open: boolean;
  rowCount: number;
  /** The text the shown rows were fetched for; null before any list arrived. */
  rowsFor: string | null;
  value: string;
}): LookupEnterAction {
  const typed = state.value.trim();
  if (
    state.open &&
    state.rowCount > 0 &&
    state.rowsFor !== null &&
    sameText(state.rowsFor, state.value)
  )
    return 'pick-highlighted';
  return typed ? 'resolve-typed' : 'none';
}

/** What Enter on a blank code does: open the help (a mandatory code) or leave Enter to the form (an optional cell). */
export type BlankEnter = 'help' | 'next';

/**
 * Enter in a LookupPicker box (B32). The type-ahead list a blank box opens on focus is a preview the operator did not
 * ask for: in the 1 December business test Enter on a blank Item Pr Code took DM DIAMOND and on a blank Purchase tag
 * cell a tag already sold. The desktop never fills a blank code from a list: Enter looks the code up, finds nothing and
 * opens the MS_HELP dialog, which fills only on a pick (MS_ITEM.cs:3081-3110, TR_PURC.cs:14619-14628). So a blank Enter
 * is 'blank' (the calling form decides: help or move on, `BlankEnter`) unless the operator moved the highlight with the
 * arrow keys (`chosen`), which is a choice they saw. Typed text keeps lookupEnterAction's rules.
 */
export function pickerEnterAction(state: {
  open: boolean;
  rowCount: number;
  rowsFor: string | null;
  value: string;
  chosen: boolean;
}): LookupEnterAction | 'blank' {
  const action = lookupEnterAction(state);
  if (state.value.trim()) return action;
  return action === 'pick-highlighted' && state.chosen ? action : 'blank';
}

/**
 * The row Enter picks from a list that belongs to the typed text: the row the operator moved to, otherwise the row
 * whose code is exactly the typed text (the desktop's `AC_CODE = <typed>` lookup), otherwise the first row.
 */
export function enterPickRow<T extends { code: unknown }>(
  rows: readonly T[],
  highlighted: number,
  typed: string,
  chosen: boolean,
): T | undefined {
  if (chosen) return rows[highlighted];
  return exactCodeRow(rows, typed) ?? rows[highlighted];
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
