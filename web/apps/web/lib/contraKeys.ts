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
 * - `next-row`: DrFine of another row, so go to the first cell of the next row (:2061-2067).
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
