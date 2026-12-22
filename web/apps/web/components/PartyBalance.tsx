'use client';
import { useEffect, useState } from 'react';
import { get } from '../lib/api';
import { onDataChanged } from '../lib/dataChanged';
import { partyBalanceText } from '../lib/partyBalanceText';

// Party balance bar — desktop shows the selected party's Dr/Cr amount + Gold + Silver the moment a
// party is picked. Reads GET /party/:acCode/balance. Renders nothing until an account is selected.
interface Bal {
  acCode: string;
  name: string | null;
  amount: number;
  sign: 'Dr' | 'Cr';
  gold: number;
  silver: number;
}
/** How long the party code must stay unchanged before its balance is fetched. */
export const BALANCE_DELAY_MS = 300;

const TONE = { dr: '#f87171', cr: '#34d399', nil: undefined } as const;
const weight = (x: number) =>
  Number(x || 0).toLocaleString('en-IN', { minimumFractionDigits: 3, maximumFractionDigits: 3 });

export function PartyBalance({
  acCode,
  onBalance,
}: {
  acCode: string;
  /** The money balance, credit positive, for a form that works on it; null without a party. Keep it stable. */
  onBalance?: (credit: number | null) => void;
}) {
  const [b, setB] = useState<Bal | null>(null);
  /** U30: bumped when the screen saves something, so the balance is read again (lib/dataChanged.ts). */
  const [changes, setChanges] = useState(0);
  useEffect(() => onDataChanged(() => setChanges((n) => n + 1)), []);
  useEffect(() => {
    const ac = (acCode ?? '').trim();
    if (!ac) {
      setB(null);
      return;
    }
    let on = true;
    // G182: the party box changes on every keystroke; ask once the operator has stopped typing.
    const timer = setTimeout(() => {
      get<Bal>(`/party/${encodeURIComponent(ac)}/balance`)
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
  }, [acCode, changes]);
  useEffect(() => {
    onBalance?.(b ? (b.sign === 'Cr' ? 1 : -1) * Math.abs(b.amount) : null);
  }, [b, onBalance]);
  if (!b) return null;
  const money = partyBalanceText(b.amount, b.sign);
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
