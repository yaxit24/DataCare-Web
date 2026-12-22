'use client';
import { useRef, useState } from 'react';
import { CodeHelp } from '../../../../components/CodeHelp';
import { isCurrentAnswer, lookupEnterAction } from '../../../../lib/lookupEnter';
import type { LookupHelp } from '../../../../lib/lookupHelp';
import type { HelpRow } from './types';

/** Focus a named control by its accessible label; disabled controls are skipped by the browser. */
export function focusControl(label: string): void {
  const control = document.querySelector<HTMLElement>(`[aria-label="${label}"]`);
  control?.focus();
}

/**
 * The RP_HUID TagNo and AcCode boxes with the desktop's Enter lookup.
 *
 * Enter looks the typed code up exactly, and only a code that matches nothing opens the help list
 * (RP_HUID.cs:2229-2247 for the tag: `Select A.TAG_NO FROM BAR_DETL AS A WHERE A.CO_CODE` then the help
 * dialog; :2689-2729 for the account, with `((TextBoxBase)tAcCode).SelectAll();` on a match). The list is
 * the same /lookup/:entity source the other screens use, so the codes the report filters by are the codes
 * the help offers.
 *
 * Every typed character is upper-cased, as the desktop form does (RP_HUID.cs:1715
 * `num = (short)Strings.Asc(Strings.UCase(Strings.Chr(unchecked((int)num))));`). The desktop also drops
 * the apostrophe and NUL there (:1718) — a partial guard for its string-built SQL; the web binds
 * parameters instead, so a valid tag's characters are never dropped.
 */
export function HuidLookupField({
  label,
  value,
  onChange,
  load,
  help,
  maxLength,
  /** The desktop selects the AcCode text when the account is found (RP_HUID.cs:2729). */
  selectAllOnResolve = false,
  focusAfter,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  load: (term: string) => Promise<HelpRow[]>;
  /** The box's help: every row, its columns and a search box (RP_HUID.cs:2235-2244, :2697-2707). */
  help: () => Promise<LookupHelp<HelpRow>>;
  maxLength?: number;
  selectAllOnResolve?: boolean;
  /** Where Enter moves when the box is empty (the desktop's Tab, :2660). */
  focusAfter?: string;
}) {
  const [shown, setShown] = useState<LookupHelp<HelpRow> | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const lookup = useRef({ ticket: 0, pending: false });
  const latest = useRef(value);
  latest.current = value;

  const accept = (row: HelpRow, advance: boolean) => {
    onChange(row.code);
    setShown(null);
    // An answer that arrives after the operator moved on must not pull the focus back.
    const stillHere =
      document.activeElement === input.current || document.activeElement === document.body;
    if (advance && focusAfter && stillHere) focusControl(focusAfter);
    else focusControl(label);
    if (selectAllOnResolve) input.current?.select();
  };

  const resolveEnter = async (typed: string) => {
    const requested = typed.trim();
    const mine = ++lookup.current.ticket;
    lookup.current.pending = true;
    let found: HelpRow[];
    try {
      found = await load(requested);
    } catch {
      if (mine === lookup.current.ticket) lookup.current.pending = false;
      return;
    }
    // A late answer must never overwrite a newer selection.
    if (mine !== lookup.current.ticket || !isCurrentAnswer(requested, latest.current)) return;
    const exact =
      found.find((row) => row.code.trim().toUpperCase() === requested.toUpperCase()) ??
      found.find((row) => row.name.trim().toUpperCase() === requested.toUpperCase());
    if (exact) {
      lookup.current.pending = false;
      accept(exact, true);
      return;
    }
    try {
      const choices = await help();
      if (mine !== lookup.current.ticket || !isCurrentAnswer(requested, latest.current)) return;
      setShown(choices);
    } catch {
      if (mine === lookup.current.ticket) lookup.current.pending = false;
      return;
    }
    lookup.current.pending = false;
  };

  return (
    <div className="field" style={{ minWidth: 130, position: 'relative' }}>
      <label htmlFor={`huid-${label.replaceAll(' ', '-')}`}>{label}</label>
      <input
        ref={input}
        id={`huid-${label.replaceAll(' ', '-')}`}
        aria-label={label}
        value={value}
        maxLength={maxLength}
        autoComplete="off"
        onChange={(event) => {
          lookup.current.ticket += 1;
          lookup.current.pending = false;
          setShown(null);
          // Upper-case only (RP_HUID.cs:1715); no character is dropped.
          onChange(event.target.value.toUpperCase());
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
          event.preventDefault();
          const action = lookupEnterAction({ open: false, rowCount: 0, rowsFor: null, value });
          if (action === 'none') {
            if (focusAfter) focusControl(focusAfter);
            return;
          }
          void resolveEnter(value);
        }}
      />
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
