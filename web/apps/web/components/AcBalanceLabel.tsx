'use client';
import { useEffect, useState } from 'react';
import { get } from '../lib/api';
import { balanceAsOf, balanceLabel, type BalanceUnit } from '../lib/acBalance';

interface OpeningBalance {
  amount: number;
  gold: number;
  silver: number;
}

const TONE_COLOUR = { cr: '#1d4ed8', dr: '#b91c1c', nil: 'inherit' } as const;

/**
 * The desktop's LOpAmt label on Contra, Fine Jv and Order Cancel: the balance of the account of the active grid row
 * before this voucher's date and time (DC_Main.MsAcBal). Renders the desktop's empty label (`: Amt`) until an
 * account is on the row. Reads GET /party/:acCode/balance?asOf=.
 */
export function AcBalanceLabel({
  acCode,
  date,
  time,
  unit,
  onBalance,
}: {
  acCode: string;
  date: string;
  time: string;
  unit: BalanceUnit;
  /** The figure shown, for a screen that works out a closing balance from it. */
  onBalance?: (value: number) => void;
}) {
  const [balance, setBalance] = useState<OpeningBalance | null>(null);
  const code = acCode.trim();
  const asOf = balanceAsOf(date, time);
  useEffect(() => {
    setBalance(null);
    if (!code || !asOf) return;
    let live = true;
    get<OpeningBalance>(
      `/party/${encodeURIComponent(code)}/balance?asOf=${encodeURIComponent(asOf)}`,
    )
      .then((b) => live && setBalance(b))
      .catch(() => live && setBalance(null));
    return () => {
      live = false;
    };
  }, [code, asOf]);
  const value = balance ? (unit === 'amount' ? balance.amount : balance[unit]) : 0;
  const label = balanceLabel(value, unit);
  useEffect(() => {
    onBalance?.(value);
    // The caller's function may be new on every render; only the figure matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return (
    <span
      aria-label="Account balance"
      data-tone={label.tone}
      style={{ fontWeight: 600, color: TONE_COLOUR[label.tone] }}
    >
      {label.text}
    </span>
  );
}
