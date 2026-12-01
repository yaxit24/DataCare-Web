'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { focusIsFree } from '../../../../lib/initialFocus';

/**
 * Where the cursor is on Party Opening (TR_AC_OPBL).
 *
 * - The form opens with the cursor in Party Code (`CurActCtrl = tAcCode`, :2248; `_Activated` puts it there, :2263), and
 *   CLEAR_DATA ends the same way (:2523): `toParty()` after a save, a delete or Cancel (U104, B110).
 * - Once the code is entered and the opening shows, the cursor goes to the bill grid, row 1 VchNo (`MSG.Col = 1; MSG.Row = 1`,
 *   :3016-3030): `toGrid()`. The page loads asynchronously, so the move waits for the render that holds the new rows, and
 *   it leaves a cursor the operator has already put somewhere of their own (a click on Save, a Tab that left the code).
 * - A party chosen from the help list, or a row of the opening list, leaves the cursor in Party Code (`tAcCode.Focus()`,
 *   :3007-3014; MSG_AC_DoubleClick, :3250-3256): `toParty()`.
 *
 * The page puts `partyBox` on the element that holds the Party Code input and `billsBox` on the bill grid's section.
 */
export function useOpeningCursor() {
  const [at, setAt] = useState<{ to: 'party' | 'grid' }>({ to: 'party' });
  const partyBox = useRef<HTMLDivElement>(null);
  const billsBox = useRef<HTMLElement>(null);
  useEffect(() => {
    const party = partyBox.current?.querySelector('input') ?? null;
    if (at.to === 'party') {
      // A cleared grid starts from its first column again (a long row leaves the section scrolled to the right).
      if (billsBox.current) billsBox.current.scrollLeft = 0;
      party?.focus();
      return;
    }
    const active = document.activeElement;
    if (!focusIsFree(active) && active !== party) return;
    const first = billsBox.current?.querySelector<HTMLInputElement>(
      '[data-grid-row="0"][data-grid-column="0"] input',
    );
    first?.focus();
    first?.select();
  }, [at]);
  // A new object each time, so asking for the same place again still moves the cursor.
  const toParty = useCallback(() => setAt({ to: 'party' }), []);
  const toGrid = useCallback(() => setAt({ to: 'grid' }), []);
  return { partyBox, billsBox, toParty, toGrid };
}
