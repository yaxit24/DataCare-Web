import type { KeyboardEvent } from 'react';

/**
 * Party Opening bill grid keys (desktop TR_AC_OPBL: the MSG grid and its TEXT_ENTRY overlay, TEXT_ENTRY_KeyDown,
 * TR_AC_OPBL.cs:3034-3141).
 *
 * The page tags every cell of the grid `data-grid-row` and `data-grid-column`, 0-based from the first editable column
 * (VchNo = 0 ... Cr/Dr = 17). The desktop counts the Sr. column as 0 and VchNo as 1 (:1562-1675). The tags matter: the shared
 * grid keys (components/GridKeyboard.tsx) fall back to the cell's index in its table row when a cell has no tags, and
 * that index counts the Sr. cell too, so Enter on Amount looked like the last column (it skipped Cr/Dr) and the row an
 * Enter added could not be focused, because its first cell holds no control.
 */
export const VCH_NO_COLUMN = 0;
/** The Opening Amount box: the grid hands the cursor to it (:3088-3094). */
export const OPENING_AMOUNT_ID = 'opening-amount';

/** What TEXT_ENTRY_KeyDown says when Enter leaves ItType (:3061-3067) or Cr/Dr (:3069-3073) empty. */
export const TYPE_REQUIRED = 'Please insert ItmType  G = Gold S = Silver Or A = Amount and try';
export const SIGN_REQUIRED = 'Please Enter C or D and Try Again...';

/** The desktop's message for the cell Enter must not leave empty; the cursor stays in it. */
export function emptyCellRefusal(field: string | undefined, value: string): string | null {
  if (value.trim()) return null;
  return field === 'itType' ? TYPE_REQUIRED : field === 'sign' ? SIGN_REQUIRED : null;
}

/** The fields of a keyboard event the decision reads. */
export interface GridKeyFacts {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  defaultPrevented?: boolean;
}

/**
 * Enter on a blank VchNo takes the cursor out of the grid to Opening Amount (TR_AC_OPBL.cs:3088-3094: column 1, empty
 * text: `TEXT_ENTRY.Visible = false; nOpAmt.Focus()`). The desktop applies it to every row, so after the bills the blank
 * row's VchNo is the way out of the grid.
 */
export function leavesGridForHeads(
  event: GridKeyFacts,
  cell: { column: number; value: string },
): boolean {
  if (event.key !== 'Enter' || event.defaultPrevented) return false;
  if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return false;
  return cell.column === VCH_NO_COLUMN && cell.value.trim() === '';
}

/**
 * The key handler of the grid's table: the blank-VchNo exit above, Esc left to the screen, and every other key as the shared
 * grid keys have it. Esc is the screen's (TR_AC_OPBL_KeyDown, :2920-2945: close when nothing changed, otherwise leave the
 * grid and put the cursor on Save); the shared keys would swallow it, and the cursor enters the grid as soon as a party is
 * chosen (:3016-3030), so a swallowed Esc would leave no way out from the keyboard.
 */
export function billGridKeyDown(
  event: KeyboardEvent<HTMLElement>,
  sharedGridKeys: (event: KeyboardEvent<HTMLElement>) => void,
  refuse: (message: string) => void = () => {},
): void {
  if (event.key === 'Escape') return;
  const box = event.target as HTMLInputElement;
  const cell = box.closest<HTMLElement>('[data-grid-column]')?.dataset;
  const column = cell?.gridColumn;
  const refusal = event.key === 'Enter' ? emptyCellRefusal(cell?.field, box.value) : null;
  if (refusal) {
    event.preventDefault();
    refuse(refusal);
    return;
  }
  if (
    column !== undefined &&
    leavesGridForHeads(event, { column: Number(column), value: box.value })
  ) {
    event.preventDefault();
    const amount = document.getElementById(OPENING_AMOUNT_ID) as HTMLInputElement | null;
    amount?.focus();
    amount?.select();
    return;
  }
  sharedGridKeys(event);
}
