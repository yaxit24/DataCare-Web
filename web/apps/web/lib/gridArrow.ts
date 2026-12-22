import type { KeyboardEvent } from 'react';

/**
 * The arrow keys of a desktop grid (TEXT_ENTRY_KeyDown, TR_CONTRA.cs:1842-1916): Left and Right go to the next cell of the
 * row, Up and Down to the same cell of the next row. While text is being edited the caret moves first, as with the
 * desktop's `MsTxtDelete`: Left leaves a cell only from its start and Right only from its end, or when its whole text is
 * selected as it is on arrival. A select keeps its own Up and Down, and an open help list has already used the key.
 */
export function gridArrow(event: KeyboardEvent<HTMLElement>): void {
  if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey)
    return;
  const step = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[
    event.key
  ];
  if (!step) return;
  const at = event.target as HTMLElement;
  const td = at.closest('td');
  const tr = td?.closest('tr');
  const body = tr?.parentElement;
  if (!td || !tr || !body) return;
  const [down, right] = step as [number, number];
  if (down && at instanceof HTMLSelectElement) return;
  if (right && at instanceof HTMLInputElement) {
    const { selectionStart: from, selectionEnd: to, value } = at;
    const all = from === 0 && to === value.length;
    if (!all && (from !== to || from !== (right < 0 ? 0 : value.length))) return;
  }
  const control = 'input:not([disabled]),select:not([disabled])';
  let row = Array.prototype.indexOf.call(body.children, tr) + down;
  let cell = Array.prototype.indexOf.call(tr.children, td) + right;
  for (
    let next: Element | undefined;
    (next = body.children[row]?.children[cell]);
    cell += right, row += down
  ) {
    const target = next.querySelector<HTMLInputElement | HTMLSelectElement>(control);
    if (target) {
      event.preventDefault();
      target.focus();
      if (target instanceof HTMLInputElement) target.select();
      return;
    }
  }
}
