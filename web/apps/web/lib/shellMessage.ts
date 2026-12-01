/**
 * The shell message area (U100). The desktop shows a save refusal as a MsgBox in front of the form
 * (`Interaction.MsgBox(..., (MsgBoxStyle)0, ...)`, e.g. "Please Insert Party and try", TR_SALE.cs:15076-15081). The
 * web screens draw their refusal as a `.msg.err` box, usually under the items grid, which at 1366x768 is below the fold.
 *
 * After an operator action (a button press or a form submit) the shell takes the first refusal box that appeared or
 * changed. When it is not on screen, the shell pins that same box to the top of the work area (no copy, so the text
 * is exactly the screen's) until the screen clears it, Esc is pressed or the box is clicked.
 */
export const REFUSAL_SELECTOR = 'div.msg.err, p.msg.err';

/** How long after an action its refusal may still arrive (a save answers within the API's request budget). */
export const REFUSAL_WAIT_MS = 20_000;

export interface MessageCandidate {
  textContent: string | null;
  closest(selector: string): unknown;
}

/** A dialog shows its own message in front of the form already. */
const IN_DIALOG = 'dialog, [role="dialog"], [role="alertdialog"]';

const textOf = (element: MessageCandidate): string => (element.textContent ?? '').trim();

/** The refusal boxes and their text when the action started, so only a new or changed one counts. */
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

export interface Box {
  top: number;
  bottom: number;
}

/** Whether the whole box is inside the visible band (the work area above the fixed action bar). */
export function fullyInView(box: Box, band: Box): boolean {
  return box.top >= band.top - 1 && box.bottom <= band.bottom + 1;
}
