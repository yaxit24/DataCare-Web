'use client';
import type { RefObject } from 'react';

/**
 * The desktop's `<` and `>` buttons (BtnFirst and BtnLast: TR_CASH.cs:1488-1506, :3516-3550; TR_CONTRA.cs:1231-1254, :3283-3342), at the
 * left of the bottom bar. `<` shows the previous saved voucher and `>` the next one; `>` on the last voucher shows the new
 * number, and pressed again says "Last Record..." (BtnLast_Click, TR_CASH.cs:3545-3550).
 *
 * The voucher number box calls the very same two handlers for its Down and Up keys (tVchNo_KeyDown, TR_CASH.cs:3447-3470),
 * and both leave the cursor in the box (`tVchNo.Focus()`). So a button presses its key in that box: one walk
 * (`GET /vouchers/neighbour`), one note, and the same refusal to start a second step while one is loading
 * (`useVoucherNumberKeys`). Give it the voucher number box the screen passes that hook's `onKeyDown`.
 *
 * Shared by the screens that draw the pair; Cash/Bank (WP-V1F round 2, U214) is the first. The Contra and Fine Jv screens
 * (WP-V2G) keep their own `ContraStepButtons` with the same markup, and can take this one when both are merged.
 */
export function VoucherStepButtons({
  numberBox,
  disabled = false,
}: {
  numberBox: RefObject<HTMLInputElement | null>;
  disabled?: boolean;
}) {
  const press = (key: 'ArrowUp' | 'ArrowDown') => {
    const box = numberBox.current;
    if (!box) return;
    box.focus();
    box.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  };
  const arrow = { fontWeight: 700, minWidth: 34 };
  return (
    <>
      <button
        type="button"
        className="ghost"
        aria-label="Previous voucher"
        title="Previous voucher (Down in Vch No)"
        disabled={disabled}
        onClick={() => press('ArrowDown')}
        style={arrow}
      >
        &lt;
      </button>
      <button
        type="button"
        className="ghost"
        aria-label="Next voucher"
        title="Next voucher (Up in Vch No)"
        disabled={disabled}
        onClick={() => press('ArrowUp')}
        style={arrow}
      >
        &gt;
      </button>
    </>
  );
}
