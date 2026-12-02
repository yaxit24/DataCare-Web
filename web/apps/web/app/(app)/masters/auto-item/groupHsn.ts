/**
 * What the Hsn Code box takes when a group is chosen in AutoItem (MS_AUTO_ITEM.cs tGrCode_KeyDown, the Lite branch
 * :3434-3492).
 *
 * - A code the box does not hold in full opens the group help; the row chosen there fills the name, type, trade type and
 *   the HSN code (`tHsnCode.Text = ColValue[4]`, :3452-3458).
 * - A code that is a group's, typed in full and followed by Enter, fills the name, type and trade type only
 *   (:3476-3478): the HSN box is never assigned, so it keeps what it held, which is blank after Clear, and Save copies the
 *   box into every item it makes (:2901). The group's own HSN reaches the items only through the help (B139).
 *
 * The web's lookup reports one `onPick` for both, so the page tells them apart by the text the box held when the group
 * was chosen, as Party Opening does for its party box.
 */
export function hsnAfterGroupPick(
  typed: string,
  pickedCode: string,
  pickedHsn: string,
  held: string,
): string {
  const text = typed.trim().toUpperCase();
  const exact = text !== '' && text === pickedCode.trim().toUpperCase();
  return exact ? held : pickedHsn;
}
