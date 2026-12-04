/**
 * The keyboard rules Contra Entry and Fine Jv Entry share: both are the desktop's TR_CONTRA form.
 */

/**
 * U107: TR_CONTRA_KeyPress (TR_CONTRA.cs:2621-2633) sees every key typed on the form. It replaces the key with its
 * upper-case and handles key 39 (the apostrophe) away, so narrations and names are held in capitals without apostrophes.
 * The rule lives in `@datacare/core` because the writers apply it too; the screen applies it as the operator types.
 */
export { contraTyped } from '@datacare/core';

export type FineSide = 'DR' | 'CR';
/** The two fine columns of the Fine Jv grid: CrFine (column 5) and DrFine (column 6). */
export type FineColumn = 'cr' | 'dr';
/**
 * What Enter does in a fine cell:
 * - `stay`: the cell is the row's own and holds zero, so the focus stays (TR_CONTRA.cs:2033-2037, :2040-2043);
 * - `advance`: go on to the next cell, the other fine column (:2038, :2070-2075);
 * - `append`: DrFine of the last row, so add the next account row and start at its AcCode (:2044-2060);
 * - `next-row`: DrFine of another row, so go to that row's AcCode — the cursor passes the read-only Cr/Dr cell, as
 *   the desktop's own grid does (:2061-2067; U243).
 */
export type FineEnter = 'stay' | 'advance' | 'append' | 'next-row';

/**
 * U108: Enter in a fine cell of a Fine Jv row, TR_CONTRA.TEXT_ENTRY_KeyDown (TR_CONTRA.cs:2032-2068).
 *
 * A row is on one side only: a CR row types in CrFine and a DR row in DrFine; the other cell is read-only but the cursor
 * still stops in it, so Enter walks CrFine then DrFine in every row. The zero check applies to the row's own cell
 * only: `mSG[row, 1] == "CR"` for column 5 and `== "DR"` for column 6.
 */
export function fineEnter(input: {
  side: FineSide;
  column: FineColumn;
  /** What the cell holds; anything that is not a number counts as zero, like VB's Val. */
  value: number;
  lastRow: boolean;
}): FineEnter {
  const empty = !Number.isFinite(input.value) || input.value === 0;
  if (input.column === 'cr') return input.side === 'CR' && empty ? 'stay' : 'advance';
  if (input.side === 'DR' && empty) return 'stay';
  return input.lastRow ? 'append' : 'next-row';
}

/**
 * An Enter that moves the cursor: Enter with no modifier (U212). KeyboardNav submits the form on Ctrl+Enter and
 * Cmd+Enter from any control, but only for an event nothing has handled (`defaultPrevented`). A handler that moves the
 * cursor on Enter therefore tests this first and prevents the default for the plain key only, so the shortcut still
 * saves from the date, the Cr/Dr cell and the amount cells (review of PR 391).
 */
export function plainEnter(event: {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
}): boolean {
  return (
    event.key === 'Enter' && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey
  );
}

/**
 * `mDay`, the Day box of the header: `Format(date, "dddd")`, the weekday of the voucher date in full
 * (TR_CONTRA.cs:2369, :2448). Blank while the date box holds no date.
 *
 * The desktop fills mDay when the form is cleared or a voucher is shown and does not refresh it when the date is typed
 * over; the web reads it from the date box, so it never shows the weekday of another date (desktop-adaptations.md).
 */
export function weekdayOf(iso: string): string {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(`${iso}T00:00:00`) : null;
  if (!date || Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-US', { weekday: 'long' });
}
