'use client';
import { useEffect, useState } from 'react';
import { get } from '../lib/api';
import { balanceAsOf } from '../lib/acBalance';
import { onDataChanged } from '../lib/dataChanged';
import { partyBalanceText } from '../lib/partyBalanceText';

// Party balance bar — desktop shows the selected party's Dr/Cr amount + Gold + Silver the moment a
// party is picked. Reads GET /party/:acCode/balance. Renders nothing until an account is selected.
interface Bal {
  acCode: string;
  name?: string | null;
  /** With a side: the size of the balance. Without one (`asOf`): credit positive, as MsAcBal. */
  amount: number;
  sign?: 'Dr' | 'Cr';
  gold: number;
  silver: number;
}
/** How long the party code must stay unchanged before its balance is fetched. */
export const BALANCE_DELAY_MS = 300;

const TONE = { dr: '#f87171', cr: '#34d399', nil: undefined } as const;
const creditOf = (b: Bal) => (b.sign === 'Dr' ? -b.amount : b.amount);
const weight = (x: number) =>
  Number(x || 0).toLocaleString('en-IN', { minimumFractionDigits: 3, maximumFractionDigits: 3 });

export function PartyBalance({
  acCode,
  date,
  time = '',
  onBalance,
}: {
  acCode: string;
  /**
   * The voucher's date: the bar is then the account's balance in the session year before this voucher's date and time, as
   * LOpAmt of the voucher screens (MsAcBal, DC_Main.cs:1451-1475; TR_SALE.cs:14274, TR_SALE_ORD.cs:8629, TR_CASH.cs:2275).
   * Without a date it is the session year's balance.
   */
  date?: string;
  /** The saved voucher's clock (HH:mm:ss); blank for a new voucher. */
  time?: string;
  /** The money balance, credit positive, for a form that works on it; null without a party. Keep it stable. */
  onBalance?: (credit: number | null) => void;
}) {
  const [b, setB] = useState<Bal | null>(null);
  /** U30: bumped when the screen saves something, so the balance is read again (lib/dataChanged.ts). */
  const [changes, setChanges] = useState(0);
  useEffect(() => onDataChanged(() => setChanges((n) => n + 1)), []);
  const asOf = date === undefined ? '' : balanceAsOf(date, time);
  useEffect(() => {
    const ac = (acCode ?? '').trim();
    if (!ac || asOf === null) {
      setB(null);
      return;
    }
    let on = true;
    // G182: the party box changes on every keystroke; ask once the operator has stopped typing.
    const timer = setTimeout(() => {
      get<Bal>(
        `/party/${encodeURIComponent(ac)}/balance${asOf ? `?asOf=${encodeURIComponent(asOf)}` : ''}`,
      )
        .then((d) => {
          if (on) setB(d);
        })
        .catch(() => {
          if (on) setB(null);
        });
    }, BALANCE_DELAY_MS);
    return () => {
      on = false;
      clearTimeout(timer);
    };
  }, [acCode, asOf, changes]);
  useEffect(() => {
    onBalance?.(b ? creditOf(b) : null);
  }, [b, onBalance]);
  if (!b) return null;
  const credit = creditOf(b);
  const money = partyBalanceText(Math.abs(credit), credit > 0 ? 'Cr' : 'Dr');
  return (
    <div
      data-testid="party-balance"
      style={{
        display: 'flex',
        gap: 14,
        alignItems: 'center',
        padding: '5px 12px',
        margin: '0 0 10px',
        background: 'var(--panel,#161a22)',
        border: '1px solid var(--border,#2a2f3a)',
        borderRadius: 6,
        fontSize: 12,
      }}
    >
      {b.name && <b>{b.name}</b>}
      <span data-testid="party-balance-amount" style={{ color: TONE[money.tone] }}>
        {money.text}
      </span>
      {b.gold ? <span>Gold {weight(b.gold)} g</span> : null}
      {b.silver ? <span>Silver {weight(b.silver)} g</span> : null}
      {!b.gold && !b.silver && <span className="muted">no metal balance</span>}
    </div>
  );
}
