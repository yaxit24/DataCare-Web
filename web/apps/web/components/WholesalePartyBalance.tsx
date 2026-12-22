'use client';
import { useEffect, useState } from 'react';
import { get } from '../lib/api';
import { balanceAsOf, balanceLabel } from '../lib/acBalance';
import type { VoucherPreview } from '../lib/wholesaleVoucher';

const TONE = { cr: '#1d4ed8', dr: '#b91c1c', nil: 'inherit' } as const;

/**
 * The party's balances over the grid (LOpAmt, LOpFine, LClAmt, LClFine): before this voucher, and with it
 * (TR_WH_SALE.cs:14640-14676, :15690-15740). A Cr figure is positive: the closing amount is the opening plus Payment Os
 * less Received Os, the closing gold the opening plus Tot Fine Cr less Tot Fine Dr.
 */
export function WholesalePartyBalance({
  acCode,
  date,
  time,
  band,
  id,
}: {
  acCode: string;
  date: string;
  time: string;
  band: VoucherPreview['band'];
  id: (name: string) => string;
}) {
  const [opening, setOpening] = useState<{ amount: number; gold: number } | null>(null);
  const code = acCode.trim();
  const asOf = balanceAsOf(date, time);
  useEffect(() => {
    setOpening(null);
    if (!code || !asOf) return;
    let live = true;
    get<{ amount: number; gold: number }>(
      `/party/${encodeURIComponent(code)}/balance?asOf=${encodeURIComponent(asOf)}`,
    )
      .then((answer) => live && setOpening(answer))
      .catch(() => live && setOpening(null));
    return () => {
      live = false;
    };
  }, [code, asOf]);
  if (!opening) return null;
  const amount = Number(opening.amount) || 0;
  const gold = Number(opening.gold) || 0;
  const figures = [
    ['opening-amount', balanceLabel(amount, 'amount')],
    ['opening-fine', balanceLabel(gold, 'gold')],
    ['closing-amount', balanceLabel(amount + band.paymentOs - band.receivedOs, 'amount')],
    ['closing-fine', balanceLabel(gold + band.totFineCr - band.totFineDr, 'gold')],
  ] as const;
  const figure = (index: number) => {
    const [name, label] = figures[index]!;
    return (
      <b data-testid={id(name)} style={{ color: TONE[label.tone] }}>
        {label.text}
      </b>
    );
  };
  return (
    <span className="muted" style={{ fontSize: 12, whiteSpace: 'nowrap' }}>
      Op {figure(0)} {figure(1)} · Cl {figure(2)} {figure(3)}
    </span>
  );
}
