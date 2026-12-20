'use client';

import { type Ref } from 'react';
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
function focusSave(from: HTMLElement) {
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
}) {
  const rows = orderTaxChoices(taxes);
  const shown = shownOrderTax(taxes, taxCode, taxPct);
  const value = shown ? orderTaxKey(shown) : taxCode ? `${taxCode}|?` : '';
  const bill = orderBillPreview(lineNet, taxPct);
  const totalAdvance = (Number(advance) || 0) + otherAdvance;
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
          <label>Tot Adv Amt</label>
          <output aria-label="Tot Adv Amt">{money(totalAdvance)}</output>
        </div>
        <div className="field">
          <label>Panding Amt</label>
          <output aria-label="Panding Amt">{ready ? money(bill.total - totalAdvance) : '—'}</output>
        </div>
      </div>
    </div>
  );
}
