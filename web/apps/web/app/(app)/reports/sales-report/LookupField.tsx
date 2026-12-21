'use client';
import { useEffect, useRef, useState } from 'react';
import { isCurrentAnswer, lookupEnterAction } from '../../../../lib/lookupEnter';

export interface HelpRow {
  code: string;
  name: string;
}

/** Uppercase and drop the apostrophe exactly as the desktop's form-wide KeyPress (RP_ALL.cs:7251). */
export const desktopText = (value: string): string => value.replaceAll("'", '').toUpperCase();

/** Focus a named control by its accessible label; disabled controls are skipped by the browser. */
export function focusControl(label: string): void {
  const control = document.querySelector<HTMLElement>(`[aria-label="${label}"]`);
  control?.focus();
}

/**
 * The RP_ALL lookups: Enter resolves an exact typed code/name from the same source the desktop reads, and only
 * opens the help dialog when nothing matches. An answer for older text is never applied (lib/lookupEnter.ts).
 */
export function LookupField({
  label,
  value,
  onChange,
  load,
  maxLength,
  disabled = false,
  focusAfter,
  focusEmpty,
  helpOnBlank = false,
  onName,
  showName = true,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  load: (term: string) => Promise<HelpRow[]>;
  maxLength?: number;
  disabled?: boolean;
  focusAfter?: string;
  /** Where Enter goes when the box is empty, when that differs (Pr Code jumps to City, RP_ALL.cs:7505). */
  focusEmpty?: string;
  /** A blank Enter opens the help (Gr Code: GR_CODE = '' is "not found", RP_ALL.cs:9188-9210; U157). */
  helpOnBlank?: boolean;
  onName?: (name: string) => void;
  /** The desktop shows a name box beside Book, Party and lc; Cust Name has none. */
  showName?: boolean;
}) {
  const [error, setError] = useState('');
  const [rows, setRows] = useState<HelpRow[]>([]);
  const [open, setOpen] = useState(false);
  const [rowsFor, setRowsFor] = useState<string | null>(null);
  const latest = useRef(value);
  const input = useRef<HTMLInputElement>(null);
  /** The lookup in flight: Esc cancels it as it closes an open help (the desktop help is modal, so Esc is its cancel). */
  const lookup = useRef({ ticket: 0, pending: false });
  const [name, setName] = useState('');
  latest.current = value;

  const nameFor = useRef('');
  useEffect(() => {
    if (!value) {
      setName('');
      nameFor.current = '';
    }
  }, [value]);

  // A code put in the box from outside (lc Code at open, RP_ALL.cs:6590-6603 tLcName = MLc_Name) shows its name too;
  // a code being typed waits for Enter, as on the desktop.
  useEffect(() => {
    const code = value.trim();
    if (!showName || !code || name || nameFor.current === code) return;
    if (
      typeof document !== 'undefined' &&
      document.activeElement?.getAttribute('aria-label') === label
    )
      return;
    nameFor.current = code;
    // Only an answer for the code still in the box is shown (the box may have changed meanwhile).
    load(code)
      .then((rows) => {
        const hit = rows.find((row) => row.code.trim().toUpperCase() === code.toUpperCase());
        if (hit && latest.current.trim() === code) setName(hit.name);
      })
      .catch(() => undefined);
  }, [value, name, showName, label, load]);

  const accept = (row: HelpRow, advance: boolean) => {
    onChange(row.code);
    setName(row.name);
    onName?.(row.name);
    setOpen(false);
    // An answer that arrives after the operator moved on must not pull the focus back (the desktop looks up synchronously).
    const stillHere =
      document.activeElement === input.current || document.activeElement === document.body;
    if (advance && focusAfter) {
      if (stillHere) focusControl(focusAfter);
    } else focusControl(label);
  };

  const resolveEnter = async (typed: string) => {
    const requested = typed.trim();
    setError('');
    const mine = ++lookup.current.ticket;
    lookup.current.pending = true;
    const cancelled = () => mine !== lookup.current.ticket;
    let found: HelpRow[];
    try {
      found = await load(requested);
    } catch (cause) {
      if (!cancelled()) lookup.current.pending = false;
      if (cancelled()) return;
      if (isCurrentAnswer(requested, latest.current))
        setError(cause instanceof Error ? cause.message : 'Unable to open help.');
      return;
    }
    // A late answer must never overwrite a newer selection.
    if (cancelled() || !isCurrentAnswer(requested, latest.current)) return;
    const exact =
      found.find((row) => row.code.trim().toUpperCase() === requested.toUpperCase()) ??
      found.find((row) => row.name.trim().toUpperCase() === requested.toUpperCase());
    if (exact) {
      lookup.current.pending = false;
      accept(exact, true);
      return;
    }
    try {
      const choices = await load('');
      if (cancelled() || !isCurrentAnswer(requested, latest.current)) return;
      setRows(choices);
    } catch {
      if (cancelled()) return;
      lookup.current.pending = false;
      setError('Unable to open help.');
      return;
    }
    lookup.current.pending = false;
    setRowsFor(typed);
    setOpen(true);
  };

  return (
    <div className="field" style={{ minWidth: 140, position: 'relative' }}>
      <label htmlFor={`sr-${label.replaceAll(' ', '-')}`}>{label}</label>
      <input
        ref={input}
        id={`sr-${label.replaceAll(' ', '-')}`}
        aria-label={label}
        value={value}
        maxLength={maxLength}
        disabled={disabled}
        onChange={(event) => {
          lookup.current.ticket += 1;
          lookup.current.pending = false;
          setName('');
          setError('');
          setOpen(false);
          onChange(desktopText(event.target.value));
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && (open || lookup.current.pending)) {
            event.preventDefault();
            event.stopPropagation();
            lookup.current.ticket += 1;
            lookup.current.pending = false;
            setOpen(false);
            return;
          }
          if (event.key !== 'Enter') return;
          const action = lookupEnterAction({
            open,
            rowCount: rows.length,
            rowsFor,
            value,
            required: helpOnBlank,
          });
          event.preventDefault();
          if (action === 'pick-highlighted' && rows[0]) {
            accept(rows[0], false);
            return;
          }
          if (action === 'none') {
            const target = focusEmpty ?? focusAfter;
            if (target) focusControl(target);
            return;
          }
          event.preventDefault();
          void resolveEnter(value);
        }}
      />
      {error && (
        <span role="alert" className="msg err">
          {error}
        </span>
      )}
      {/* The read-only name box beside every code box (tLcName, tBookName, tItName, tGrName, tAcName; RP_ALL.cs:7247-7254,
          :7346-7353, :7432, :9215-9222): Enter on a valid code fills it and moves on (U272). */}
      {showName && (
        <input
          aria-label={`${label} Name`}
          data-lookup-name={label}
          value={open ? '' : name}
          readOnly
          tabIndex={-1}
          style={{ fontSize: 11 }}
        />
      )}
      {open && (
        <div
          role="dialog"
          aria-label={`${label} help`}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault();
              event.stopPropagation();
              setOpen(false);
              focusControl(label);
            }
          }}
          style={{
            position: 'absolute',
            zIndex: 60,
            top: '100%',
            left: 0,
            minWidth: 240,
            maxHeight: 220,
            overflow: 'auto',
            background: 'var(--panel,#fff)',
            border: '1px solid var(--border,#ccc)',
            borderRadius: 6,
          }}
        >
          {rows.map((row, index) => (
            <button
              type="button"
              key={`${row.code}-${index}`}
              onClick={() => accept(row, false)}
              style={{ display: 'block', width: '100%', textAlign: 'left' }}
            >
              {row.code} · {row.name}
            </button>
          ))}
          {rows.length === 0 && <div style={{ padding: 8 }}>No matching record</div>}
        </div>
      )}
    </div>
  );
}
