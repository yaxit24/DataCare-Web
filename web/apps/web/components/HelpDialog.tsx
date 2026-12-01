'use client';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  filterHelpRows,
  helpKey,
  startRow,
  typed,
  visibleColumns,
  type HelpColumn,
  type HelpRow,
  type HelpState,
} from '../lib/msHelp';

/**
 * The shared F1/Enter help (X06): the desktop's MS_HELP dialog over the screen, with the caller's columns and widths.
 * The search box keeps the cursor; it filters the current column by that column's rule, Left/Right change the
 * column and clear the text, Up/Down move the row, Enter picks, Esc closes without a pick (lib/msHelp.ts cites the
 * desktop lines). Every key is kept inside the dialog, so the screen and its grid never see a key meant for the help.
 */
export function HelpDialog<T extends HelpRow>({
  title,
  columns,
  rows,
  initialRow = 'first',
  loading = false,
  rowKey,
  testId,
  onPick,
  onClose,
  onSearch,
}: {
  title: string;
  columns: readonly HelpColumn[];
  rows: readonly T[];
  /** HelpSelect = 1 selects the first row; the desktop default selects the last (MS_HELP.cs:1243-1258). */
  initialRow?: 'first' | 'last';
  loading?: boolean;
  /** A stable key and `data-code` for a row (defaults to its `code`). */
  rowKey?: (row: T) => string;
  /** `data-testid` of the rows' tbody, for screens whose tests address the list. */
  testId?: string;
  onPick: (row: T) => void;
  onClose: () => void;
  /** Called with the search text and the current column's key, for callers that load rows from the server. */
  onSearch?: (text: string, columnKey: string) => void;
}) {
  const shown = useMemo(() => visibleColumns(columns), [columns]);
  const [state, setState] = useState<HelpState>({ column: 0, text: '', row: 0 });
  const searchRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLTableSectionElement>(null);
  const column = shown[Math.min(state.column, shown.length - 1)];
  const filtered = useMemo(
    () => (column ? filterHelpRows(rows, column, state.text) : [...rows]),
    [rows, column, state.text],
  );
  // The first answer selects the caller's starting row; a later filter restarts on the first row (typed()).
  const started = useRef(false);
  useEffect(() => {
    if (started.current || loading || !rows.length) return;
    started.current = true;
    setState((s) => ({ ...s, row: startRow(rows.length, initialRow) }));
  }, [rows.length, loading, initialRow]);
  useEffect(() => {
    searchRef.current?.focus();
  }, []);
  useEffect(() => {
    bodyRef.current
      ?.querySelector<HTMLElement>('tr[aria-selected="true"]')
      ?.scrollIntoView({ block: 'nearest' });
  }, [state.row, filtered]);
  const search = (next: HelpState) => {
    setState(next);
    if (onSearch && shown[next.column]) onSearch(next.text, shown[next.column]!.key);
  };

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    // The help is modal: no key reaches the screen, its grid or the form's Enter-advance.
    event.stopPropagation();
    if (event.key === 'Tab') {
      event.preventDefault();
      return;
    }
    const result = helpKey(state, event.key, filtered.length, shown.length);
    if (result.type === 'none') return;
    event.preventDefault();
    if (result.type === 'close') return onClose();
    if (result.type === 'pick') return onPick(filtered[result.row]!);
    if (result.state.column !== state.column || result.state.text !== state.text)
      search(result.state);
    else setState(result.state);
  }

  const width = shown.reduce((sum, c) => sum + c.width, 0) + 40;
  const dialog = (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1000,
        background: 'rgba(0,0,0,.25)',
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'center',
        paddingTop: '10vh',
      }}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="panel"
        onKeyDown={onKeyDown}
        style={{
          width: `min(${width}px, calc(100vw - 32px))`,
          maxHeight: '75vh',
          display: 'flex',
          flexDirection: 'column',
          gap: 6,
          boxShadow: '0 10px 32px rgba(0,0,0,.3)',
        }}
      >
        <div className="row" style={{ gap: 8, alignItems: 'center' }}>
          <b>{title}</b>
          <input
            ref={searchRef}
            aria-label="Help search"
            value={state.text}
            onChange={(event) => search(typed(state, event.target.value))}
            style={{ flex: 1, minWidth: 120 }}
          />
          <span className="muted" style={{ fontSize: 11 }}>
            {column ? `in ${column.name}` : ''}
          </span>
          <button type="button" className="ghost" aria-label="Close help" onClick={onClose}>
            ×
          </button>
        </div>
        <div style={{ overflow: 'auto', flex: 1 }}>
          <table className="grid" style={{ tableLayout: 'fixed', width: width - 40 }}>
            <colgroup>
              {shown.map((c) => (
                <col key={c.key} style={{ width: c.width }} />
              ))}
            </colgroup>
            <thead>
              <tr>
                {shown.map((c, i) => (
                  <th
                    key={c.key}
                    aria-current={i === state.column ? 'true' : undefined}
                    style={i === state.column ? { textDecoration: 'underline' } : undefined}
                  >
                    {c.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody ref={bodyRef} data-testid={testId}>
              {filtered.map((row, i) => {
                const key = rowKey ? rowKey(row) : String(row.code ?? i);
                return (
                  <tr
                    key={`${key}-${i}`}
                    data-code={key}
                    aria-selected={i === state.row ? 'true' : 'false'}
                    className={i === state.row ? 'selected' : undefined}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => setState((s) => ({ ...s, row: i }))}
                    onDoubleClick={() => onPick(row)}
                  >
                    {shown.map((c, ci) => (
                      <td
                        key={c.key}
                        style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                        onClick={() => {
                          if (ci !== state.column) search({ column: ci, text: '', row: i });
                        }}
                      >
                        {String(row[c.key] ?? '')}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!filtered.length && (
            <div className="muted" style={{ padding: 6 }}>
              {loading ? 'Loading…' : 'No rows.'}
            </div>
          )}
        </div>
      </div>
    </div>
  );
  return typeof document === 'undefined' ? null : createPortal(dialog, document.body);
}
