'use client';

import { useEffect, useRef, type KeyboardEvent } from 'react';

export interface ApprovalHelpColumn<T> {
  key: string;
  label: string;
  value: (row: T) => string | number;
  numeric?: boolean;
}

/**
 * The desktop's MS_HELP list as TR_APR_ISU opens it (voucher F1 :6918, Isu No F1 :7582, the Tag No help :4777):
 * a dialog over the form, Up/Down move between the rows, Enter or a click picks one, Esc closes it.
 */
export function ApprovalHelpDialog<T>({
  title,
  columns,
  rows,
  onPick,
  onClose,
  testId,
  rowKey,
  startAtLast = false,
}: {
  title: string;
  columns: Array<ApprovalHelpColumn<T>>;
  rows: T[];
  onPick: (row: T) => void;
  onClose: () => void;
  testId: string;
  /** Identifies a row for the operator's tests and screen readers (data-row-key). */
  rowKey?: (row: T) => string;
  /** HelpSelect = 0 (MS_HELP.cs:1243-1258): the last row is current on opening (U380). */
  startAtLast?: boolean;
}) {
  const body = useRef<HTMLTableSectionElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const buttons = body.current?.querySelectorAll<HTMLButtonElement>('button[data-help-row]');
    (buttons?.[startAtLast ? buttons.length - 1 : 0] ?? closeRef.current)?.focus();
  }, [rows, startAtLast]);
  const keys = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const buttons = Array.from(
      body.current?.querySelectorAll<HTMLButtonElement>('button[data-help-row]') ?? [],
    );
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next = buttons[at + (event.key === 'ArrowDown' ? 1 : -1)];
    if (!next) return;
    event.preventDefault();
    next.focus();
  };
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      data-testid={testId}
      onKeyDown={keys}
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0,0,0,0.25)',
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'center',
        paddingTop: 80,
        zIndex: 50,
      }}
    >
      <div
        className="panel"
        style={{ maxWidth: 1100, width: '90%', maxHeight: 520, overflow: 'auto' }}
      >
        <div className="toolbar" style={{ margin: 0 }}>
          <b>{title}</b>
          <span className="spacer" />
          <button ref={closeRef} type="button" className="ghost" onClick={onClose}>
            Close
          </button>
        </div>
        <table className="grid">
          <thead>
            <tr>
              <th></th>
              {columns.map((column) => (
                <th key={column.key} className={column.numeric ? 'num' : undefined}>
                  {column.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody ref={body}>
            {rows.map((row, index) => (
              <tr key={index} data-row-key={rowKey?.(row)}>
                <td>
                  <button
                    type="button"
                    className="ghost"
                    data-help-row
                    aria-label={`Pick row ${index + 1}`}
                    onClick={() => onPick(row)}
                  >
                    ›
                  </button>
                </td>
                {columns.map((column) => (
                  <td key={column.key} className={column.numeric ? 'num' : undefined}>
                    {column.value(row)}
                  </td>
                ))}
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={columns.length + 1} className="muted">
                  No records.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
