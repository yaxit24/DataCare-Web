'use client';
import { useEffect, useState } from 'react';
import { formatDesktopDate } from '@datacare/core';
import { get } from '../lib/api';
import { balanceAsOf } from '../lib/acBalance';
import { HelpDialog } from './HelpDialog';

/** One purchase of the Purc Bill help (btnConsiNo_Click, TR_KR_ISU.cs:6772-6803). */
export interface ReturnPurchaseBill extends Record<string, unknown> {
  vchNo: string;
  vchDate: string;
  party: string;
  grossWt: number;
  otherWt: number;
  netWt: number;
  year: string;
  book: string;
}

/** The purchases of every year on the PURCHASE books, by book and number; a pick fills number, year and book. */
export function PurchaseBillHelp({
  rows,
  onPick,
  onClose,
}: {
  rows: ReturnPurchaseBill[];
  onPick: (bill: ReturnPurchaseBill) => void;
  onClose: () => void;
}) {
  return (
    <HelpDialog
      label="Purc Bill help"
      testId="purchase-bill-help"
      startAtLast
      columns={[
        { key: 'vchNo', name: 'VchNoL', width: 100 },
        { key: 'dateText', name: 'VchDateL', width: 120 },
        { key: 'party', name: 'PartyNameL', width: 250 },
        { key: 'grossText', name: 'ItGwtW', width: 100 },
        { key: 'otherText', name: 'OthWtW', width: 100 },
        { key: 'netText', name: 'ItmNwtW', width: 100 },
        { key: 'year', name: 'YearL', width: 110 },
        { key: 'book', name: 'BookL', width: 90 },
      ]}
      rows={rows.map((r) => ({
        ...r,
        dateText: formatDesktopDate(r.vchDate),
        grossText: r.grossWt.toFixed(3),
        otherText: r.otherWt.toFixed(3),
        netText: r.netWt.toFixed(3),
      }))}
      rowKey={(r) => `${r.year}|${r.book}|${r.vchNo}`}
      onPick={onPick}
      onClose={onClose}
    />
  );
}

interface Balance {
  amount: number;
  gold: number;
  silver: number;
}
const NONE: Balance = { amount: 0, gold: 0, silver: 0 };
const UNITS = [
  ['amount', 'Amt', 2],
  ['gold', 'Gold', 3],
  ['silver', 'Silvr', 3],
] as const;

/** `0.00 : Cr Amt` in blue, `: Dr Amt` in red, `: Amt` for nothing owed (:5862-5900, :6500-6556). */
export function returnBalanceText(value: number, word: string, digits: number): string {
  if (value > 0) return `${value.toFixed(digits)} : Cr ${word}`;
  if (value < 0) return `${Math.abs(value).toFixed(digits)} : Dr ${word}`;
  return `: ${word}`;
}

/**
 * The supplier's opening balance before this voucher (DC_Main.MsAcBal) and its closing balance with the bill on the
 * screen (BILL_TOTAL, :6467-6499): the outstanding amount is added, as the desktop adds it, and the fine of rows without
 * an item amount is taken off the metal balance.
 */
export function ReturnBalances({
  acCode,
  date,
  time,
  outstanding,
  gold,
  silver,
}: {
  acCode: string;
  date: string;
  time: string;
  outstanding: number;
  gold: number;
  silver: number;
}) {
  const [opening, setOpening] = useState<Balance>(NONE);
  const code = acCode.trim();
  const asOf = balanceAsOf(date, time);
  useEffect(() => {
    setOpening(NONE);
    if (!code || !asOf) return;
    let live = true;
    get<Balance>(`/party/${encodeURIComponent(code)}/balance?asOf=${encodeURIComponent(asOf)}`)
      .then((b) => live && setOpening(b))
      .catch(() => live && setOpening(NONE));
    return () => {
      live = false;
    };
  }, [code, asOf]);
  const closing: Balance = {
    amount: opening.amount + outstanding,
    gold: opening.gold - gold,
    silver: opening.silver - silver,
  };
  const line = (caption: string, balance: Balance, testId: string) => (
    <span data-testid={testId} style={{ display: 'inline-flex', gap: 10 }}>
      <span className="muted">{caption}</span>
      {UNITS.map(([key, word, digits]) => {
        const value = Number(balance[key].toFixed(digits));
        return (
          <span
            key={key}
            style={{
              fontWeight: 600,
              color: value > 0 ? '#1d4ed8' : value < 0 ? '#b91c1c' : 'inherit',
            }}
          >
            {returnBalanceText(value, word, digits)}
          </span>
        );
      })}
    </span>
  );
  return (
    <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap', fontSize: 12.5 }}>
      {line('Op Bal', opening, 'purchase-return-opening')}
      {line('Cl Bal', closing, 'purchase-return-closing')}
    </div>
  );
}

/** The "Itm Stock" label of the row the cursor is on (ItmStk, :6957-6986). */
export function ReturnItemStock({
  itCode,
  tagged,
  date,
  scope,
}: {
  itCode: string;
  tagged: boolean;
  date: string;
  scope: string;
}) {
  const [label, setLabel] = useState('Itm Stk :');
  const code = itCode.trim();
  useEffect(() => {
    setLabel('Itm Stk :');
    if (!code || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
    let live = true;
    // The code box changes with every key; ask once it rests.
    const timer = setTimeout(() => {
      get<{ stock: { pcs: number; grossWt: number; netWt: number } | null }>(
        `/purchase-returns/item-stock?${scope}&itCode=${encodeURIComponent(code)}&date=${date}&tagged=${tagged ? 'Y' : 'N'}`,
      )
        .then(({ stock }) => {
          if (live && stock)
            setLabel(
              `P= ${stock.pcs}  G= ${stock.grossWt.toFixed(2)}  N= ${stock.netWt.toFixed(2)}`,
            );
        })
        .catch(() => {});
    }, 200);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [code, tagged, date, scope]);
  return (
    <span className="muted" data-testid="purchase-return-item-stock">
      {label}
    </span>
  );
}
