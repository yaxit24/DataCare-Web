/**
 * Whether an arrow key pressed in a grid cell leaves the cell: at the edge of its text, or while the whole text is
 * selected (a cell the cursor just entered). A cell without a text box has no caret to move.
 */
const caret = (
  target: EventTarget | null,
): { start: number; end: number; length: number } | null =>
  target instanceof HTMLInputElement && target.selectionStart != null && target.selectionEnd != null
    ? { start: target.selectionStart, end: target.selectionEnd, length: target.value.length }
    : null;

export function atTextStart(target: EventTarget | null): boolean {
  const at = caret(target);
  return !at || (at.start === 0 && (at.end === 0 || at.end === at.length));
}

export function atTextEnd(target: EventTarget | null): boolean {
  const at = caret(target);
  return !at || (at.end === at.length && (at.start === at.length || at.start === 0));
}
