'use client';

import { round } from '@datacare/core';
import { useRef, type Ref } from 'react';
import {
  orderBillPreview,
  orderTaxChoices,
  orderTaxKey,
  shownOrderTax,
  type OrderTax,
  type OrderTaxes,
} from '../lib/salesOrderEntry';

const money = (value: number) =>
  value.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** The Save button of the order form (the shared `data-save-mnemonic`). */
export function focusSave(from: HTMLElement) {
  from.closest('form')?.querySelector<HTMLButtonElement>('[data-save-mnemonic]')?.focus();
}

/**
 * The Sales Order totals grid (TR_SALE_ORD MSG2_TOTAL): Net Amt, the Tax row, Total Amt, the advance, Tot Adv Amt and
 * Panding Amt. Esc from the item grid comes here, first stop the Tax row, then the advance (C1-08, U222).
 *
 * B210: the Tax row is a list of the company's tax heads (the cell's F1 help, TR_SALE_ORD.cs:11013); picking one sets
 * its rate and code (:11023-11026), the rate stays editable and keeps the code. A new order opens with the tax the
 * book gives (salesOrderDefaults.ts), TAX FREE on a book that is not a tax invoice.
 */
export function SalesOrderTotals({
  taxes,
  taxCode,
  taxPct,
  lineNet,
  advance,
  otherAdvance,
  ready,
  taxRef,
  onTax,
  onTaxPct,
  onAdvance,
  advanceRef,
  hasItems,
  rateCut,
  onRateCut,
  opening,
}: {
  taxes: OrderTaxes | null;
  taxCode: string;
  taxPct: string;
  lineNet: number;
  advance: string;
  /** Cheque, card, UPI, old metal and scheme amounts of the order details (Tot Adv Amt, :11368). */
  otherAdvance: number;
  ready: boolean;
  taxRef?: Ref<HTMLSelectElement>;
  onTax: (tax: OrderTax) => void;
  onTaxPct: (pct: string) => void;
  onAdvance: (amount: string) => void;
  advanceRef?: Ref<HTMLInputElement>;
  /** The order's lines came to an amount (row 0 of the grid); Panding stays blank without it (:11334-11336). */
  hasItems: boolean;
  /** Row 9: the advance turned into fine gold at a rate, RCUT_RATE and RCUT_FINE (:10911-10927). */
  rateCut: { rate: string; fine: string };
  onRateCut: (rate: string, fine: string) => void;
  /** The party's balance without this order's own advance, credit positive; null while no party is picked. */
  opening: number | null;
}) {
  const rateLeft = useRef<string | null>(null);
  const rows = orderTaxChoices(taxes);
  const shown = shownOrderTax(taxes, taxCode, taxPct);
  const value = shown ? orderTaxKey(shown) : taxCode ? `${taxCode}|?` : '';
  const bill = orderBillPreview(lineNet, taxPct);
  const totalAdvance = (Number(advance) || 0) + otherAdvance;
  // LClAmt (:11338-11362): the opening balance and the advance.
  const closing = opening == null ? null : opening + totalAdvance;
  /** Leaving the rate: fine = advance / rate to 3 decimals, blank when either is 0. */
  const leaveRate = (typed: string) => {
    const rate = Number(typed) || 0;
    // Only a changed rate: the fine beside it can be typed, and a later advance leaves it (:10911-10927).
    if (rateLeft.current === typed) return;
    onRateCut(
      rate ? rate.toFixed(2) : '',
      rate && totalAdvance ? round(totalAdvance / rate, 3).toFixed(3) : '',
    );
  };
  const next = (event: React.KeyboardEvent<HTMLElement>, id: string) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    const target = document.getElementById(id);
    if (target) {
      target.focus();
      if (target instanceof HTMLInputElement) target.select();
    } else focusSave(event.currentTarget);
  };
  return (
    <div className="panel" data-testid="sales-order-totals">
      <div className="row">
        <div className="field">
          <label>Net Amt</label>
          <output aria-label="Net Amt">{ready ? money(bill.net) : '—'}</output>
        </div>
        <div className="field">
          <label htmlFor="sales-order-tax-code">Tax</label>
          <select
            id="sales-order-tax-code"
            ref={taxRef}
            value={value}
            onChange={(event) => {
              const picked = rows.find((row) => orderTaxKey(row) === event.target.value);
              if (picked) onTax(picked);
            }}
            onKeyDown={(event) => next(event, 'sales-order-tax')}
          >
            {!taxCode && <option value="" />}
            {taxCode && !shown && <option value={value}>{taxCode}</option>}
            {rows.map((row) => (
              <option key={orderTaxKey(row)} value={orderTaxKey(row)}>
                {row.name || row.code}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="sales-order-tax">Tax %</label>
          <input
            id="sales-order-tax"
            value={taxPct}
            style={{ width: 60, textAlign: 'right' }}
            onChange={(event) => onTaxPct(event.target.value)}
            onKeyDown={(event) => next(event, 'sales-order-advance')}
          />
        </div>
        <div className="field">
          <label>Tax Amt</label>
          <output aria-label="Tax Amt">{ready ? money(bill.tax) : '—'}</output>
        </div>
        <div className="field">
          <label>Total Amt</label>
          <output aria-label="Total Amt">{ready ? money(bill.total) : '—'}</output>
        </div>
        <div className="field">
          <label htmlFor="sales-order-advance">Upi / Cash Amt</label>
          <input
            id="sales-order-advance"
            ref={advanceRef}
            value={advance}
            style={{ width: 90, textAlign: 'right' }}
            onChange={(event) => onAdvance(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return;
              event.preventDefault();
              focusSave(event.currentTarget);
            }}
          />
        </div>
        <div className="field">
          <label htmlFor="sales-order-ratecut-rate">Tot Adv Rate</label>
          <input
            id="sales-order-ratecut-rate"
            inputMode="decimal"
            value={rateCut.rate}
            style={{ width: 80, textAlign: 'right' }}
            onFocus={(event) => {
              rateLeft.current = event.target.value;
            }}
            onChange={(event) => onRateCut(event.target.value, rateCut.fine)}
            onBlur={(event) => leaveRate(event.target.value)}
            onKeyDown={(event) => next(event, 'sales-order-ratecut-fine')}
          />
        </div>
        <div className="field">
          <label htmlFor="sales-order-ratecut-fine">Fine</label>
          <input
            id="sales-order-ratecut-fine"
            inputMode="decimal"
            value={rateCut.fine}
            style={{ width: 80, textAlign: 'right' }}
            onChange={(event) => onRateCut(rateCut.rate, event.target.value)}
            onKeyDown={(event) => next(event, 'sales-order-save-focus')}
          />
        </div>
        <div className="field">
          <label>Tot Adv Amt</label>
          <output aria-label="Tot Adv Amt">{money(totalAdvance)}</output>
        </div>
        <div className="field">
          <label>Panding Amt</label>
          <output aria-label="Panding Amt">
            {ready ? (hasItems ? money(bill.total - totalAdvance) : '') : '—'}
          </output>
        </div>
        {closing != null && (
          <div className="field">
            <label>Closing balance</label>
            <output aria-label="Closing balance">
              {closing ? `${money(Math.abs(closing))} : ${closing > 0 ? 'Cr' : 'Dr'} Amt` : ': Amt'}
            </output>
          </div>
        )}
      </div>
    </div>
  );
}
