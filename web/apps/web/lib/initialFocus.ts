/**
 * Initial focus of a voucher screen. Every desktop voucher form puts the cursor in Voucher No when it opens
 * (`CurActCtrl = tVchNo`: TR_SALE.cs:13989, TR_PURC.cs:11891, TR_CASH.cs:2601; `_Activated` focuses it again,
 * TR_CASH.cs:3402).
 *
 * A screen can name its first field with `data-initial-focus`; otherwise the editable Voucher No box
 * (`aria-label="Voucher No"` or `"Vch No"`, `data-vch-no`, or an id ending in `vch-no`) is used. Read-only and
 * disabled boxes are skipped.
 */
export const INITIAL_FOCUS_SELECTORS: readonly string[] = [
  '[data-initial-focus]',
  'input[aria-label="Voucher No"]',
  'input[aria-label="Vch No"]',
  'input[data-vch-no]',
  // Screens that label the box with <label htmlFor> (fine-jv-vch-no, order-cancel-vch-no, TagCancelForm vch-no).
  'input[id$="vch-no"]',
];

export interface FocusCandidate {
  disabled?: boolean;
  readOnly?: boolean;
  getClientRects(): { length: number };
}

/** The first usable candidate, trying the selectors in priority order. */
export function pickInitialFocus<T extends FocusCandidate>(
  query: (selector: string) => ArrayLike<T>,
): T | null {
  for (const selector of INITIAL_FOCUS_SELECTORS) {
    // A box a screen names itself may be read-only: the desktop still puts the cursor there (Tag Cancel Vch No is
    // read-only and F1 / Up / Down / Enter work from it, TR_TAG_CAN.cs:4649, :4676).
    const named = selector === '[data-initial-focus]';
    const hit = Array.from(query(selector)).find(
      (el) => !el.disabled && (named || !el.readOnly) && el.getClientRects().length > 0,
    );
    if (hit) return hit;
  }
  return null;
}

/**
 * True while nothing the operator chose holds the focus: the page body, nothing, or a sidebar menu link (U112). A click
 * on a menu leaves the focus on its link; the desktop MDI menu never keeps it, the opened form puts the cursor in its
 * first box (TR_SALE.cs:13989), so the link does not count as the operator's choice.
 */
export function focusIsFree(
  active: { tagName?: string; closest?: (selector: string) => unknown } | null | undefined,
): boolean {
  if (!active || active.tagName === 'BODY') return true;
  return !!active.closest?.('nav.sidebar');
}
