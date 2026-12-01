/**
 * Where a party chosen in Party Code came from (TR_AC_OPBL.cs tAcCode_KeyDown, :2959-3030), which decides where the cursor
 * goes once its opening has loaded.
 *
 * - `typed`: the box already held the whole code, so this is Enter on an account that exists: DISPLAY_DATA, `SendKeys {tab}`,
 *   then the bill grid's first cell (:3016-3030).
 * - `help`: a part of a code, or nothing, so the party came from the list the desktop opens for a code it does not find
 *   (MS_HELP): DISPLAY_DATA, then `tAcCode.Focus(); return;`, the cursor stays in Party Code (:3007-3014). A second Enter, on
 *   a code that exists now, enters the grid.
 *
 * The web's lookup reports one `onPick` for both, so the page tells them apart by the text the box held when the party was
 * chosen.
 */
export type PickSource = 'typed' | 'help';

export function pickSource(typed: string, code: string): PickSource {
  const text = typed.trim().toUpperCase();
  return text !== '' && text === code.trim().toUpperCase() ? 'typed' : 'help';
}
