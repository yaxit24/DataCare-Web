'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { helpCell, type HelpColumn } from '../lib/wholesaleLinks';

type Row = Record<string, unknown>;

/**
 * The desktop's MS_HELP for the Wh Sales helps (order tags, approvals, approval tags, quotations): a dialog over the
 * form with the source query's columns. Typing filters every column, Up/Down move, Enter picks, Esc closes.
 */
export function WholesaleLinkHelp({
  title,
  columns,
  rows,
  startAtLast = false,
  onPick,
  onClose,
}: {
  title: string;
  columns: HelpColumn[];
  rows: Row[];
  /** HelpSelect = 0 (MS_HELP.cs:1243-1258): the last row is current on opening (U380). */
  startAtLast?: boolean;
  onPick: (row: Row) => void;
  onClose: () => void;
}) {
  const [filter, setFilter] = useState('');
  const [hi, setHi] = useState(startAtLast ? Math.max(0, rows.length - 1) : 0);
  const input = useRef<HTMLInputElement>(null);
  const shown = useMemo(() => {
    const f = filter.trim().toUpperCase();
    return f
      ? rows.filter((row) => columns.some((c) => helpCell(row, c).toUpperCase().includes(f)))
      : rows;
  }, [rows, columns, filter]);
  useEffect(() => input.current?.focus(), []);

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHi((h) => Math.min(h + 1, shown.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHi((h) => Math.max(h - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const row = shown[hi];
      if (row) onPick(row);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose();
    }
  }

  return (
    <div
      role="dialog"
      aria-label={title}
      data-lookup-open="true"
      onKeyDown={onKeyDown}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 60,
        background: 'rgba(0,0,0,.25)',
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'center',
        paddingTop: 80,
      }}
    >
      <div className="panel" style={{ maxWidth: '90vw', maxHeight: '70vh', overflow: 'auto' }}>
        <div className="row" style={{ alignItems: 'center' }}>
          <strong>{title}</strong>
          <input
            ref={input}
            aria-label={`Search ${title}`}
            value={filter}
            onChange={(e) => {
              setFilter(e.target.value);
              setHi(0);
            }}
            style={{ marginLeft: 12, width: 240 }}
          />
          <span className="spacer" />
          <button type="button" className="ghost" onClick={onClose}>
            Close
          </button>
        </div>
        {shown.length === 0 ? (
          <p className="muted">No record found.</p>
        ) : (
          <table className="grid" style={{ marginTop: 8 }}>
            <thead>
              <tr>
                {columns.map((c) => (
                  <th key={c.key} className={c.numeric ? 'num' : undefined}>
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map((row, i) => (
                <tr
                  key={i}
                  aria-selected={i === hi}
                  style={i === hi ? { background: 'var(--sel, #dbeafe)' } : undefined}
                  onMouseEnter={() => setHi(i)}
                  onClick={() => onPick(row)}
                >
                  {columns.map((c) => (
                    <td key={c.key} className={c.numeric ? 'num' : undefined}>
                      {helpCell(row, c)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
