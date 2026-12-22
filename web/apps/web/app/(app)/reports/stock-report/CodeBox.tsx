'use client';
import { useRef, useState } from 'react';
import { CodeHelp, type CodeHelpRow } from '../../../../components/CodeHelp';
import { get } from '../../../../lib/api';
import type { LookupHelp } from '../../../../lib/lookupHelp';

/**
 * A code box of the Stock Report with the desktop's Enter-opens-help behaviour (RP_STOCK.cs:5721 tPrCode_KeyDown,
 * :5753 tGrCode, :6145 tItCode, :6179 tDesignNo, :6092 tAcCode).
 *
 * Enter looks the typed code up exactly. A known code stays as it is (Ac Code then runs the Item summary, :6130). An
 * unknown or blank code opens the help (MS_HELP) of the whole master, with its columns and search box; picking a row writes its code back, Esc closes the
 * list and leaves the box as it was (MS_HELP HelpClose). Only the answer of the latest Enter is shown, so a slow first
 * answer can never replace a later one.
 */
export function CodeBox({
  id,
  entity,
  help,
  value,
  maxLength,
  onChange,
  onKnown,
  onF1,
  blankIsKnown = false,
}: {
  id: string;
  entity: string;
  help: () => Promise<LookupHelp<CodeHelpRow>>;
  value: string;
  /** The desktop box's MaxLength. */
  maxLength?: number;
  onChange: (code: string) => void;
  /** Runs after Enter on a known code (and on a blank one when `blankIsKnown`). */
  onKnown?: () => void;
  /** F1 in the box, where the desktop form has one. */
  onF1?: () => void;
  /** tAcCode_KeyDown treats a blank box like a known code (it runs the Item summary). */
  blankIsKnown?: boolean;
}) {
  const [shown, setShown] = useState<LookupHelp<CodeHelpRow> | null>(null);
  const latest = useRef(0);
  const input = useRef<HTMLInputElement>(null);

  const close = () => {
    latest.current += 1;
    setShown(null);
  };
  const pick = (row: CodeHelpRow) => {
    onChange(String(row.code));
    close();
    input.current?.focus();
    input.current?.select();
  };
  const enter = async () => {
    const mine = (latest.current += 1);
    const typed = value.trim();
    if (!typed && blankIsKnown) {
      onKnown?.();
      return;
    }
    try {
      if (typed) {
        const found =
          (await get<CodeHelpRow[]>(`/lookup/${entity}?q=${encodeURIComponent(typed)}&limit=50`)) ??
          [];
        if (mine !== latest.current) return;
        if (found.some((r) => String(r.code).trim().toUpperCase() === typed.toUpperCase())) {
          onKnown?.();
          return;
        }
      }
      const rows = await help();
      if (mine === latest.current) setShown(rows);
    } catch {
      // An unreachable lookup leaves the typed code as it is.
    }
  };

  return (
    <div style={{ position: 'relative' }} data-lookup-open={shown ? 'true' : undefined}>
      <input
        ref={input}
        id={id}
        data-sr-field
        value={value}
        maxLength={maxLength}
        style={{ width: 110 }}
        onChange={(e) => {
          close();
          onChange(e.target.value.toUpperCase());
        }}
        onKeyDown={(e) => {
          if (e.key === 'F1' && onF1) {
            e.preventDefault();
            e.stopPropagation();
            onF1();
            return;
          }
          if (e.key !== 'Enter') return;
          e.preventDefault();
          void enter();
        }}
      />
      {shown && (
        <CodeHelp
          label={shown.title}
          help={shown}
          testId="stock-help"
          onPick={pick}
          onClose={() => {
            close();
            input.current?.focus();
          }}
        />
      )}
    </div>
  );
}
