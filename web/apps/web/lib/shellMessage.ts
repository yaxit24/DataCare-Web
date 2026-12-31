/**
 * The shell message area (U100). The desktop shows a save refusal as a MsgBox in front of the form
 * (`Interaction.MsgBox(..., (MsgBoxStyle)0, ...)`, e.g. "Please Insert Party and try", TR_SALE.cs:15076-15081). The
 * web screens draw their refusal as a `.msg.err` box, often under the items grid, which at 1366x768 is below the fold.
 *
 * After a save (a form submit, or a press of a Save button: the bar's, or one marked for Alt+S) the shell takes the
 * first refusal box that appeared or changed and pins that same box to the top of the work area (no copy, so the text
 * is exactly the screen's). It stays there while it is still a refusal on the screen, and goes back to its place when
 * the screen clears, hides or changes it, on Esc, or on a click on it. This is visual only: unlike the MsgBox it does
 * not block the form or move the focus (docs/handbook/web/desktop-adaptations.md).
 *
 * B377: the action bar's Print and Delete refuse with a MsgBox too ("You Have No Print Rights.....", TR_PURC.cs:13545-13548;
 * "You Have No Rights.....", TR_SALE.cs:16124-16127), so a press of either is watched the same way: before, their
 * refusal stayed under the fixed bar (y 728) or below the window (y 770) at 1366x768 (Z1-B377).
 */
export const REFUSAL_SELECTOR = 'div.msg.err, p.msg.err';

/** The Save buttons: the shared bar's and every screen's own Alt+S button (lib/voucherMnemonics.ts, lib/saveMnemonic.ts). */
export const SAVE_ACTION_SELECTOR = 'button[data-mnemonic="save"], button[data-save-mnemonic]';

/** How long after a save its refusal may still arrive (a save answers within the API's request budget). */
export const REFUSAL_WAIT_MS = 20_000;

export interface MessageCandidate {
  textContent: string | null;
  closest(selector: string): unknown;
}

/** A dialog shows its own message in front of the form already. */
const IN_DIALOG = 'dialog, [role="dialog"], [role="alertdialog"]';

const textOf = (element: { textContent: string | null }): string =>
  (element.textContent ?? '').trim();

/** The action bar's Print and Delete (Alt+P, Alt+D press them), whose refusals are pinned as a save's are (B377). */
export const BAR_REFUSAL_ACTION_SELECTOR =
  'button[data-mnemonic="print"], button[data-mnemonic="delete"]';

/** Whether an event starts a save: a form submit, or a press of a Save button (Alt+S presses one too). */
export function isSaveAction(
  type: string,
  target: { closest(selector: string): unknown },
): boolean {
  if (type === 'submit') return true;
  return type === 'click' && Boolean(target.closest(SAVE_ACTION_SELECTOR));
}

/** Whether an event may end in a refusal the shell pins: a save, or a press of the bar's Print or Delete (B377). */
export function isRefusalAction(
  type: string,
  target: { closest(selector: string): unknown },
): boolean {
  if (isSaveAction(type, target)) return true;
  return type === 'click' && Boolean(target.closest(BAR_REFUSAL_ACTION_SELECTOR));
}

/** The refusal boxes and their text when the save started, so only a new or changed one counts. */
export function messageSnapshot<T extends MessageCandidate>(
  elements: readonly T[],
): Map<T, string> {
  return new Map(elements.map((element) => [element, textOf(element)]));
}

/** The first refusal box that is new or whose text changed since `before`, or null. */
export function newRefusal<T extends MessageCandidate>(
  elements: readonly T[],
  before: ReadonlyMap<T, string>,
): T | null {
  return (
    elements.find((element) => {
      const text = textOf(element);
      if (!text || element.closest(IN_DIALOG)) return false;
      return before.get(element) !== text;
    }) ?? null
  );
}

export interface PinnedCandidate {
  isConnected: boolean;
  textContent: string | null;
  matches(selector: string): boolean;
  closest(selector: string): unknown;
}

/**
 * Whether a pinned box is still a refusal on the screen: still in the page, still an error box (a reusable status box
 * may turn into a success message, ApprovalVoucherForm.tsx renders `msg ${kind}` on one node), still saying something,
 * and not hidden. The caller adds the computed-style check.
 */
export function stillRefusal(element: PinnedCandidate): boolean {
  return (
    element.isConnected &&
    element.matches(REFUSAL_SELECTOR) &&
    textOf(element) !== '' &&
    !element.closest('[hidden]')
  );
}
