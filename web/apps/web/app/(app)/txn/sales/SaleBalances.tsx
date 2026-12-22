'use client';
import { useEffect, useState } from 'react';
import { get } from '../../../../lib/api';
import { onDataChanged } from '../../../../lib/dataChanged';
import { BALANCE_DELAY_MS } from '../../../../components/PartyBalance';
import {
  saleBalanceText,
  saleClosingBalance,
  type SaleBillFigures,
} from '../../../../lib/saleBalance';

/**
 * SAL-433, SAL-434: the party's opening and closing balance (LOpAmt, LClAmt). The opening is the balance before the bill's
 * own time (GET /sales/opening-balance, TR_SALE.cs:14274-14327); the closing moves with every figure typed (:19178-19209).
 */
export function SaleBalances({
  acCode,
  vchDate,
  vchNo,
  coBook,
  bill,
}: {
  acCode: string;
  vchDate: string;
  /** The reopened bill's number; blank on a new one. */
  vchNo: string;
  coBook: string;
  bill: SaleBillFigures;
}) {
  const party = acCode.trim();
  const query =
    party && vchDate && coBook
      ? new URLSearchParams({ coBook, acCode: party, vchDate, vchNo }).toString()
      : '';
  const [opening, setOpening] = useState<{ query: string; amount: number } | null>(null);
  const [changes, setChanges] = useState(0);
  useEffect(() => onDataChanged(() => setChanges((n) => n + 1)), []);
  useEffect(() => {
    if (!query) return;
    let live = true;
    const timer = setTimeout(() => {
      get<{ amount: number }>(`/sales/opening-balance?${query}`)
        .then((r) => live && setOpening({ query, amount: Number(r.amount) }))
        .catch(() => live && setOpening(null));
    }, BALANCE_DELAY_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [query, changes]);
  // Only the balance of the party, date and bill on the screen; another one's never shows meanwhile.
  if (!opening || opening.query !== query) return null;
  const figures = [
    ['Op', 'sales-opening-balance', saleBalanceText(opening.amount)],
    [
      'Cl',
      'sales-closing-balance',
      saleBalanceText(saleClosingBalance(opening.amount, party, bill)),
    ],
  ] as const;
  return (
    <div className="panel" style={{ display: 'flex', gap: 14, fontSize: 12 }}>
      {figures.map(([label, testId, { text, color }]) => (
        <span key={testId}>
          {label}{' '}
          <b data-testid={testId} style={{ color }}>
            {text}
          </b>
        </span>
      ))}
    </div>
  );
}
