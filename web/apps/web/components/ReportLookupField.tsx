'use client';
import { useEffect, useRef, useState } from 'react';
import { isCurrentAnswer, lookupEnterAction } from '../lib/lookupEnter';
import type { LookupHelp } from '../lib/lookupHelp';
import { CodeHelp, type CodeHelpRow } from './CodeHelp';

export type HelpRow = CodeHelpRow;

/** Uppercase and drop the apostrophe exactly as the desktop's form-wide KeyPress (RP_ALL.cs:7251). */
export const desktopText = (value: string): string => value.replaceAll("'", '').toUpperCase();

/** Focus a named control by its accessible label; disabled controls are skipped by the browser. */
export function focusControl(label: string): void {
  const control = document.querySelector<HTMLElement>(`[aria-label="${label}"]`);
  control?.focus();
}

/**
 * The code boxes of the RP_ALL form (Sales, Order and Approval Report): Enter resolves an exact typed code/name from the
 * same source the desktop reads, and only opens the help (MS_HELP: every row, its columns, a search box; RP_ALL.cs:7236-7241,
 * :7316-7340, :7411-7419, :9197-9209) when nothing matches. An answer for older text is never applied (lib/lookupEnter.ts).
 */
export function LookupField({
  label,
  value,
  onChange,
  load,
  help,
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
  /** The box's help (codeHelp of the source). */
  help: () => Promise<LookupHelp<HelpRow>>;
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
  const [shown, setShown] = useState<LookupHelp<HelpRow> | null>(null);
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
    setShown(null);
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
    const same = (text: unknown) =>
      String(text ?? '')
        .trim()
        .toUpperCase() === requested.toUpperCase();
    const exact = requested
      ? (found.find((row) => same(row.code)) ?? found.find((row) => same(row.name)))
      : undefined;
    if (exact) {
      lookup.current.pending = false;
      accept(exact, true);
      return;
    }
    try {
      const choices = await help();
      if (cancelled() || !isCurrentAnswer(requested, latest.current)) return;
      setShown(choices);
    } catch {
      if (cancelled()) return;
      lookup.current.pending = false;
      setError('Unable to open help.');
      return;
    }
    lookup.current.pending = false;
  };

  return (
    <div className="field" style={{ minWidth: 140, position: 'relative' }}>
      <label htmlFor={`rp-${label.replaceAll(' ', '-')}`}>{label}</label>
      <input
        ref={input}
        id={`rp-${label.replaceAll(' ', '-')}`}
        aria-label={label}
        value={value}
        maxLength={maxLength}
        disabled={disabled}
        onChange={(event) => {
          lookup.current.ticket += 1;
          lookup.current.pending = false;
          setName('');
          setError('');
          setShown(null);
          onChange(desktopText(event.target.value));
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && lookup.current.pending) {
            event.preventDefault();
            event.stopPropagation();
            lookup.current.ticket += 1;
            lookup.current.pending = false;
            setShown(null);
            return;
          }
          if (event.key !== 'Enter') return;
          const action = lookupEnterAction({
            open: false,
            rowCount: 0,
            rowsFor: null,
            value,
            required: helpOnBlank,
          });
          event.preventDefault();
          if (action === 'none') {
            const target = focusEmpty ?? focusAfter;
            if (target) focusControl(target);
            return;
          }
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
          value={shown ? '' : name}
          readOnly
          tabIndex={-1}
          style={{ fontSize: 11 }}
        />
      )}
      {shown && (
        <CodeHelp
          label={label}
          help={shown}
          onPick={(row) => accept(row, false)}
          onClose={() => {
            setShown(null);
            focusControl(label);
          }}
        />
      )}
    </div>
  );
}
