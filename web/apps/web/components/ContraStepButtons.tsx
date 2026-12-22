'use client';
import type { RefObject } from 'react';

/**
 * The desktop's `<` and `>` buttons of the TR_CONTRA screens (BtnFirst and BtnLast, TR_CONTRA.cs:1231-1254), at the left
 * of the bottom bar of Contra Entry and Fine Jv Entry. `<` shows the previous saved voucher and `>` the next one; `>`
 * on the last voucher shows the new number, and pressed again says "Last Record..." (BtnLast_Click, :3283-3342).
 *
 * The voucher number box calls the very same two handlers for its Down and Up keys (tVchNo_KeyDown, :3227-3234), and
 * both leave the cursor in the box (`tVchNo.Focus()`). So a button presses its key in that box: one walk
 * (`GET /vouchers/neighbour`), one note, and the same refusal to start a second step while one is loading
 * (`useVoucherNumberKeys`). Give it the voucher number box the screen passes that hook's `onKeyDown`.
 *
 * Cash Payment, Cash Received and Bank Payment draw the same pair on their own desktop forms (U214); those screens
 * belong to WP-V1F and may copy or generalize this component when they take it up.
 */
export function ContraStepButtons({
  numberBox,
  disabled = false,
  list = false,
}: {
  numberBox: RefObject<HTMLInputElement | null>;
  disabled?: boolean;
  /** The forms' third button, "F1" (BtnF1, e.g. TR_PURC.cs:4421-4428): the voucher help, as F1 in the box. */
  list?: boolean;
}) {
  const press = (key: 'ArrowUp' | 'ArrowDown' | 'F1') => {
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
      {list && (
        <button
          type="button"
          className="ghost"
          title="Voucher list (F1 in Vch No)"
          tabIndex={-1}
          disabled={disabled}
          onClick={() => press('F1')}
          style={arrow}
        >
          F1
        </button>
      )}
    </>
  );
}
