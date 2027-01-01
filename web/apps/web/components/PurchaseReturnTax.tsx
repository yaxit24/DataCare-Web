'use client';
import { useRef, useState } from 'react';
import { HelpDialog } from './HelpDialog';
import type { TaxCodeRow } from './PurchaseVoucherHelps';
import type { HelpColumn } from '../lib/msHelp';

/** TAX FREE (:6366-6373). */
const FREE = '00';
/** The help's columns: TaxNameL 250, TaxPrcR 100 (TR_KR_ISU.cs:6326-6332). */
const COLUMNS: HelpColumn[] = [
  { key: 'name', name: 'TaxNameL', width: 250 },
  { key: 'pct', name: 'TaxPrcR', width: 100 },
];

/**
 * The Tax cell of Purchase Return's totals grid (TR_KR_ISU.cs:6319-6376): the tax's name is typed. Enter takes a tax of that
 * name and goes to the Cheque Amt; a name TAX_MAST does not have opens the help with name and %; a blank cell is TAX FREE on
 * a book that is not a tax book, and stays blank on one.
 */
export function PurchaseReturnTax({
  rows,
  code,
  taxBook,
  onChange,
}: {
  rows: readonly TaxCodeRow[];
  code: string;
  taxBook: boolean;
  onChange: (code: string, pct: string | null) => void;
}) {
  const box = useRef<HTMLInputElement>(null);
  const [typed, setTyped] = useState<string | null>(null);
  const [help, setHelp] = useState(false);
  const row = rows.find((r) => r.code === code);
  const shown = row ? row.name || row.code : code;
  const next = () => {
    const amount = box.current
      ?.closest('[data-testid="purchase-return-totals"]')
      ?.querySelector<HTMLInputElement>('input[aria-label="Cheque Amt"]');
    amount?.focus();
    amount?.select();
  };
  const take = (picked: TaxCodeRow) => {
    setTyped(null);
    onChange(picked.code, String(picked.pct));
    setTimeout(next);
  };
  const free = () => {
    const none = rows.find((r) => r.code.trim() === FREE);
    setTyped(null);
    onChange(none?.code ?? '', '0');
  };
  const named = (text: string) =>
    rows.find((r) => (r.name || r.code).trim().toUpperCase() === text) ??
    rows.find((r) => r.code === text);
  return (
    <div className="field">
      <label>Tax</label>
      <input
        ref={box}
        aria-label="Tax"
        style={{ width: 120 }}
        value={typed ?? shown}
        onChange={(event) => setTyped(event.target.value.toUpperCase().replaceAll("'", ''))}
        onBlur={() => {
          if (typed === null || help) return;
          const text = typed.trim();
          const hit = named(text);
          if (hit) onChange(hit.code, String(hit.pct));
          else if (!text) onChange('', '0');
          setTyped(null);
        }}
        onKeyDown={(event) => {
          if (event.key !== 'Enter') return;
          event.preventDefault();
          event.stopPropagation();
          const text = (typed ?? shown).trim().toUpperCase();
          if (!text) {
            if (taxBook) onChange('', '0');
            else free();
            setTimeout(next); // after the render, or the blur would blank it again
            return;
          }
          const hit = named(text);
          if (hit) take(hit);
          else setHelp(true);
        }}
      />
      {help && (
        <HelpDialog
          label="Tax help"
          columns={COLUMNS}
          rows={rows.map((r) => ({ ...r, name: r.name || r.code, pct: r.pct.toFixed(2) }))}
          rowKey={(r) => r.code}
          onPick={(r) => {
            setHelp(false);
            take(rows.find((t) => t.code === r.code)!);
          }}
          onClose={() => {
            setHelp(false);
            setTyped(null);
            box.current?.focus();
          }}
        />
      )}
    </div>
  );
}
