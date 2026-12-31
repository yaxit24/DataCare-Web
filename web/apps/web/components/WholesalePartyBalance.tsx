'use client';
import { useEffect, useState } from 'react';
import { get } from '../lib/api';
import { balanceAsOf } from '../lib/acBalance';
import { closingBalance, partyBalanceLabel, type PartyBalance } from '../lib/partyBalanceLabels';
import type { VoucherPreview } from '../lib/wholesaleVoucher';

const TONE = { cr: '#1d4ed8', dr: '#b91c1c', nil: 'inherit' } as const;
const UNITS = ['amount', 'gold', 'silver'] as const;

/**
 * The party's money, gold and silver over the grid, before this voucher and with it (TR_WH_SALE.cs:12316-12356,
 * :15621-15716).
 */
export function WholesalePartyBalance({
  acCode,
  date,
  time,
  itemType,
  band,
  id,
}: {
  acCode: string;
  date: string;
  time: string;
  itemType: string;
  band: VoucherPreview['band'];
  id: (name: string) => string;
}) {
  const [opening, setOpening] = useState<PartyBalance | null>(null);
  const code = acCode.trim();
  const asOf = balanceAsOf(date, time);
  useEffect(() => {
    setOpening(null);
    if (!code || !asOf) return;
    let live = true;
    get<PartyBalance>(`/party/${encodeURIComponent(code)}/balance?asOf=${encodeURIComponent(asOf)}`)
      .then(
        (answer) =>
          live &&
          setOpening({
            amount: Number(answer.amount) || 0,
            gold: Number(answer.gold) || 0,
            silver: Number(answer.silver) || 0,
          }),
      )
      .catch(() => live && setOpening(null));
    return () => {
      live = false;
    };
  }, [code, asOf]);
  if (!opening) return null;
  const figures = (when: 'opening' | 'closing', balance: PartyBalance) =>
    UNITS.map((unit) => {
      const label = partyBalanceLabel(balance[unit], unit);
      // The desktop leaves the figure out when it is nil; the web writes the 0 (owner decision, 31 Dec).
      const nil = label.tone === 'nil' ? (unit === 'amount' ? '0.00 ' : '0.000 ') : '';
      return (
        <b
          key={unit}
          data-testid={id(`${when}-${unit}`)}
          style={{ color: TONE[label.tone], marginLeft: 8 }}
        >
          {nil}
          {label.text}
        </b>
      );
    });
  return (
    <span style={{ fontSize: 13, whiteSpace: 'nowrap' }}>
      Opening{figures('opening', opening)}
      <span style={{ marginLeft: 18 }}>Closing</span>
      {figures('closing', closingBalance(opening, band, itemType))}
    </span>
  );
}
