'use client';
import { useEffect, useState } from 'react';
import { get } from '../lib/api';
import { partyBalanceLabels, type PartyBalanceReply } from '../lib/partyBalance';

// Party balance bar — desktop shows the selected party's Dr/Cr amount + Gold + Silver the moment a
// party is picked. Reads GET /party/:acCode/balance. Renders nothing until an account is selected.
/** How long the party code must stay unchanged before its balance is fetched. */
export const BALANCE_DELAY_MS = 300;

const TONE_COLOUR = { cr: '#1d4ed8', dr: '#b91c1c', nil: 'inherit' } as const;

/**
 * `refreshKey`: a value the screen changes when it has written something that moves the party's balance (the saved
 * voucher). A screen that stays on its saved voucher otherwise kept the balance read before the save (U30: a party
 * left at 0.20 Cr by a rounded sale still showed the zero read before it).
 */
export function PartyBalance({ acCode, refreshKey }: { acCode: string; refreshKey?: unknown }) {
  const [b, setB] = useState<PartyBalanceReply | null>(null);
  useEffect(() => {
    const ac = (acCode ?? '').trim();
    if (!ac) {
      setB(null);
      return;
    }
    let on = true;
    // G182: the party box changes on every keystroke; ask once the operator has stopped typing.
    const timer = setTimeout(() => {
      get<PartyBalanceReply>(`/party/${encodeURIComponent(ac)}/balance`)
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
  }, [acCode, refreshKey]);
  if (!b) return null;
  const labels = partyBalanceLabels(b);
  const shown = (label: { text: string; tone: keyof typeof TONE_COLOUR }, name: string) => (
    <span aria-label={name} data-tone={label.tone} style={{ color: TONE_COLOUR[label.tone] }}>
      {label.text}
    </span>
  );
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
      {shown(labels.amount, 'Party balance amount')}
      {labels.gold && <span>Gold {shown(labels.gold, 'Party balance gold')}</span>}
      {labels.silver && <span>Silver {shown(labels.silver, 'Party balance silver')}</span>}
      {!labels.gold && !labels.silver && <span className="muted">no metal balance</span>}
    </div>
  );
}
