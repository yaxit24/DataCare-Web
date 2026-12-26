'use client';
import { useEffect, useLayoutEffect, useRef, useState, type ReactElement } from 'react';
import { flushSync } from 'react-dom';
import { rowRange, WINDOW_FROM, type RowRange } from '../lib/rowWindow';

interface Props<T> {
  rows: readonly T[];
  /** One `<tr>` with its key. */
  row: (row: T, index: number) => ReactElement;
}

/** The body rows of a report grid, inside its `<tbody>`: a short list whole, a long one only around the view. */
export function WindowedRows<T>({ rows, row }: Props<T>) {
  if (rows.length < WINDOW_FROM) return <>{rows.map(row)}</>;
  return <Window rows={rows} row={row} />;
}

function Window<T>({ rows, row }: Props<T>) {
  const count = rows.length;
  const endRow = useRef<HTMLTableRowElement>(null);
  const rowHeight = useRef(0);
  const [range, setRange] = useState<RowRange>({ start: 0, end: 60 });
  const start = Math.min(range.start, count);
  const end = Math.min(range.end, count);

  useEffect(() => {
    const update = () => {
      const body = endRow.current?.parentElement;
      if (!body) return;
      const next = rowRange(
        body.getBoundingClientRect().top,
        window.innerHeight,
        rowHeight.current,
        count,
      );
      setRange((now) => (now.start === next.start && now.end === next.end ? now : next));
    };
    const all = () => flushSync(() => setRange({ start: 0, end: count }));
    update();
    // Capture: the grid scrolls in its own panel on some reports and with the page on others.
    document.addEventListener('scroll', update, { capture: true, passive: true });
    window.addEventListener('resize', update);
    // The browser's own print of the page prints every row, as before.
    window.addEventListener('beforeprint', all);
    window.addEventListener('afterprint', update);
    return () => {
      document.removeEventListener('scroll', update, { capture: true });
      window.removeEventListener('resize', update);
      window.removeEventListener('beforeprint', all);
      window.removeEventListener('afterprint', update);
    };
  }, [count]);

  // After each draw: the row height once, and every column at least as wide as it has been, so the columns do not
  // jump as other rows come into view.
  useLayoutEffect(() => {
    const body = endRow.current?.parentElement;
    if (!body) return;
    if (!rowHeight.current) {
      const drawn = [...body.children].slice(0, end - start) as HTMLElement[];
      const first = drawn[0]?.getBoundingClientRect();
      const last = drawn.at(-1)?.getBoundingClientRect();
      if (first && last) rowHeight.current = (last.bottom - first.top) / drawn.length;
    }
    for (const cell of body.parentElement?.querySelectorAll<HTMLElement>('thead th') ?? [])
      cell.style.minWidth = `${Math.ceil(cell.getBoundingClientRect().width)}px`;
  }, [start, end]);
  useEffect(() => {
    const table = endRow.current?.closest('table');
    return () => {
      for (const cell of table?.querySelectorAll<HTMLElement>('thead th') ?? [])
        cell.style.minWidth = '';
    };
  }, [count]);

  const height = rowHeight.current || 24;
  const spacer = (rowsHidden: number) => ({ height: rowsHidden * height, padding: 0, border: 0 });
  return (
    <>
      {start > 0 && (
        <tr aria-hidden data-row-spacer>
          <td style={spacer(start)} />
        </tr>
      )}
      {rows.slice(start, end).map((r, i) => row(r, start + i))}
      {end < count && (
        <tr aria-hidden data-row-spacer>
          <td style={spacer(count - end)} />
        </tr>
      )}
      <tr aria-hidden data-row-spacer ref={endRow}>
        <td style={{ height: 0, padding: 0, border: 0 }} />
      </tr>
    </>
  );
}
