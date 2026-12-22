'use client';
import type { KeyboardEventHandler } from 'react';
import { amountCell } from '../lib/cashBankEntry';

/**
 * An Amount, Charges or Kasar cell of the Cash/Bank form (TR_CASH grid columns 5 to 7). It takes 10 characters
 * (TR_CASH.cs:1949-1953), is selected whole when the cursor arrives (`TEXT_ENTRY.SelectAll()`, :1958) and is redrawn as
 * `Format(Val(text), "0.00")` when it is left (MSG_LeaveCell, :1979-1983), so what is not a number shows as 0.00.
 */
export function CashAmountInput({
  label,
  value,
  onChange,
  onKeyDown,
  width,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  onKeyDown?: KeyboardEventHandler<HTMLInputElement>;
  width?: number;
}) {
  return (
    <input
      aria-label={label}
      value={value}
      maxLength={10}
      onFocus={(e) => e.target.select()}
      onChange={(e) => onChange(e.target.value)}
      onBlur={(e) => {
        const drawn = amountCell(e.target.value);
        if (drawn !== value) onChange(drawn);
      }}
      onKeyDown={onKeyDown}
      style={width ? { width, textAlign: 'right' } : undefined}
    />
  );
}
