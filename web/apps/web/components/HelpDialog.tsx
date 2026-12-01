'use client';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useCompanySettings, companySetting } from '../lib/companySettings';
import {
  helpColumnStep,
  helpHeader,
  helpSearchMode,
  searchHelp,
  type HelpColumn,
} from '../lib/msHelp';

/** The current row, as the desktop grid's selection shows it (no stylesheet rule marks it). */
const CURRENT_CELL = { background: 'var(--accent)', color: 'var(--accent-ink)' } as const;

/**
 * The desktop help dialog MS_HELP as one shared web dialog (X06, U27): a modal over the form, not a table below it.
 *
 * - The grid shows the help's columns with the alias minus its type letter as the header; a ColWidth of 0 hides a
 *   column, any other width is its width (MS_HELP.cs:1262-1289). The first row is current on opening (HelpSelect = 1,
 *   :1243-1258), the first column is the search column (ColNumber = 0, :1026).
 * - Typing goes to the upper-cased search box (CharacterCasing Upper, :250) and searches the current column as the
 *   company's HELP_SERCH says (lib/msHelp.ts). Left and Right move to the previous / next column and clear the text,
 *   which shows every row again (:2162-2180 with :1354, U125); Up and Down move the current row.
 * - Enter takes the current row; with no rows it closes as "no pick" (HelpClose, :2196-2222). A double click takes the
 *   row too (:2037-2101). Esc closes without a pick (:2236-2238).
 *
 * The dialog carries `data-lookup-open`, so the screens' own Enter and F-key handlers leave its keys alone.
 */
export function HelpDialog<T extends Record<string, unknown>>({
  label,
  columns,
  rows,
  onPick,
  onClose,
  rowKey,
  testId,
}: {
  /** The dialog's accessible name ("Party help"). */
  label: string;
  columns: HelpColumn[];
  rows: T[];
  onPick: (row: T) => void;
  onClose: () => void;
  /** The `data-code` of a row, for the screens and tests that address rows. */
  rowKey?: (row: T) => string;
  /** The `data-testid` of the grid body. */
  testId?: string;
}) {
  const settings = useCompanySettings();
  const mode = helpSearchMode(companySetting(settings, 'HELP_SERCH'));
  const visible = useMemo(() => columns.filter((c) => c.width !== 0), [columns]);
  const [text, setText] = useState('');
  const [col, setCol] = useState(0);
  const [shown, setShown] = useState<T[]>(rows);
  const [current, setCurrent] = useState(0);
  const searchRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLTableSectionElement>(null);

  useEffect(() => {
    setShown(rows);
    setCurrent(0);
    setText('');
  }, [rows]);
  useEffect(() => {
    searchRef.current?.focus();
  }, []);
  useEffect(() => {
    bodyRef.current?.children[current]?.scrollIntoView?.({ block: 'nearest' });
  }, [current, shown]);

  function search(next: string, column = col) {
    setText(next);
    const result = searchHelp(rows, visible, column, next, mode);
    if (result.rows) setShown(result.rows);
    if (result.current !== null) setCurrent(result.current);
  }

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    // The dialog is modal (ShowDialog): no key typed in it reaches the form behind it, such as a screen's Ctrl+E or a
    // grid's Ctrl+D and arrows.
    event.stopPropagation();
    const key = event.key;
    if (key === 'ArrowDown' || key === 'ArrowUp') {
      event.preventDefault();
      setCurrent((at) =>
        Math.max(0, Math.min(shown.length - 1, at + (key === 'ArrowDown' ? 1 : -1))),
      );
    } else if (key === 'ArrowLeft' || key === 'ArrowRight') {
      event.preventDefault();
      const next = helpColumnStep(
        rows,
        visible,
        { rows: shown, current, col, text },
        key === 'ArrowLeft' ? -1 : 1,
        mode,
      );
      setShown(next.rows);
      setCurrent(next.current);
      setCol(next.col);
      setText(next.text);
    } else if (key === 'Enter') {
      event.preventDefault();
      const row = shown[current];
      if (row) onPick(row);
      else onClose();
    } else if (key === 'Escape') {
      event.preventDefault();
      onClose();
    } else if (/^F\d+$/.test(key)) {
      // The screen's F-keys are not the help's (the desktop dialog is modal).
      event.preventDefault();
    }
  }

  return (
    <div
      role="presentation"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1000,
        background: 'rgba(0,0,0,.35)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={label}
        data-lookup-open="true"
        className="panel"
        onKeyDown={onKeyDown}
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 6,
          maxWidth: '92vw',
          maxHeight: '80vh',
          padding: 10,
        }}
      >
        <div style={{ overflow: 'auto', flex: 1, minHeight: 0 }}>
          <table className="grid" style={{ tableLayout: 'fixed', width: 'max-content' }}>
            <colgroup>
              {visible.map((c) => (
                <col key={c.key} style={c.width ? { width: c.width } : undefined} />
              ))}
            </colgroup>
            <thead>
              <tr>
                {visible.map((c, i) => (
                  <th
                    key={c.key}
                    data-search-column={i === col ? 'true' : undefined}
                    style={i === col ? { textDecoration: 'underline' } : undefined}
                  >
                    {helpHeader(c.name)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody ref={bodyRef} data-testid={testId}>
              {shown.map((row, i) => (
                <tr
                  key={`${rowKey ? rowKey(row) : ''}-${i}`}
                  data-code={rowKey ? rowKey(row) : undefined}
                  aria-selected={i === current}
                  className={i === current ? 'selected' : undefined}
                  onClick={() => {
                    setCurrent(i);
                    searchRef.current?.focus();
                  }}
                  onDoubleClick={() => onPick(row)}
                >
                  {visible.map((c) => (
                    <td
                      key={c.key}
                      style={{
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        ...(i === current ? CURRENT_CELL : null),
                      }}
                    >
                      {row[c.key] === null || row[c.key] === undefined ? '' : String(row[c.key])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <input
          ref={searchRef}
          aria-label="Help search"
          data-no-advance
          value={text}
          onChange={(e) => search(e.target.value.toUpperCase())}
          style={{ width: '100%' }}
        />
      </div>
    </div>
  );
}
