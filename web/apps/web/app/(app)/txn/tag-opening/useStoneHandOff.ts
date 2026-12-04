import { useRef, type KeyboardEvent } from 'react';

/**
 * Enter on a weight in GrWt hands the cursor to the stone grid of the row (TR_TAG_OPBL.cs:8909-8990). Esc there, or Enter
 * on an empty stone ItCode, gives it back to the cell after GrWt (:4331-4340, :11440-11463); a cell the company hides is
 * passed over (MSG_EnterCell, :5657-5675). The stone grid shows the tag row the cursor was last in (`imageRow`).
 */
export function useStoneHandOff(options: {
  imageRow: number;
  setImageRow: (row: number) => void;
  /** The grid cell number of GrWt (-1 when the company hides it) and the count of cells the row has. */
  grossCell: number;
  cellCount: number;
  /** Where the cursor goes when no cell follows GrWt. */
  fallback: () => void;
}) {
  const stoneRef = useRef<HTMLDivElement>(null);
  const { imageRow, setImageRow, grossCell, cellCount, fallback } = options;

  /** The stone grid takes the cursor; false when it has no cell to take it. */
  function enterStoneGrid(row: number): boolean {
    setImageRow(row);
    const first = stoneRef.current?.querySelector<HTMLInputElement>('tbody input');
    if (!first) return false;
    first.focus();
    first.select();
    return true;
  }

  /** Capture handler of the stone grid's wrapper: it takes Esc and Enter on an empty ItCode before the grid does. */
  function onStoneKeyDown(event: KeyboardEvent<HTMLElement>) {
    const target = event.target as HTMLInputElement;
    const emptyItCode =
      event.key === 'Enter' &&
      !event.shiftKey &&
      !event.ctrlKey &&
      !event.altKey &&
      /^ItCode row \d+$/.test(target.getAttribute('aria-label') ?? '') &&
      !target.value.trim();
    if (event.key !== 'Escape' && !emptyItCode) return;
    event.preventDefault();
    event.stopPropagation();
    for (let cell = grossCell + 1; grossCell >= 0 && cell < cellCount; cell++) {
      const next = document.querySelector<HTMLInputElement>(
        `[data-testid="tag-opening-grid"] [data-grid-row="${imageRow}"][data-grid-column="${cell}"] input`,
      );
      if (next) {
        next.focus();
        next.select();
        return;
      }
    }
    fallback();
  }

  return { stoneRef, enterStoneGrid, onStoneKeyDown };
}
