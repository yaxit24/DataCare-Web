/**
 * The voucher screens' account-balance label (desktop `LOpAmt`): the account's opening before this voucher's own
 * entry time, written as the desktop writes it (TR_CONTRA.cs:1975-2025, TR_SL_ORD_ADJ.cs:2674-2690).
 * Money is `0.00` with `: Cr Amt` (blue) or `: Dr Amt` (red); fine is `0.000` with `: Cr Fine` / `: Dr Fine`;
 * nothing owed shows `: Amt` or `: Fine`. The figure is Cr minus Dr, so a positive value is a credit balance.
 */
export type BalanceUnit = 'amount' | 'gold' | 'silver';

export interface BalanceLabel {
  text: string;
  tone: 'cr' | 'dr' | 'nil';
}

export function balanceLabel(value: number, unit: BalanceUnit): BalanceLabel {
  const money = unit === 'amount';
  const digits = money ? 2 : 3;
  const word = money ? 'Amt' : 'Fine';
  if (value > 0) return { text: `${value.toFixed(digits)} : Cr ${word}`, tone: 'cr' };
  if (value < 0) return { text: `${Math.abs(value).toFixed(digits)} : Dr ${word}`, tone: 'dr' };
  return { text: `: ${word}`, tone: 'nil' };
}

/**
 * The `asOf` query value. A saved voucher sends its stored date and time (`HH:mm:ss`). A voucher not saved yet sends
 * its date alone: the server stamps it with its own clock (voucherTimestamp), so the opening is read before that
 * moment whatever the browser's clock says.
 */
export function balanceAsOf(date: string, time: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  if (!time) return date;
  return /^\d{2}:\d{2}:\d{2}$/.test(time) ? `${date} ${time}` : null;
}
