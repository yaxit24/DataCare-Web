'use client';
import type { KeyboardEvent } from 'react';
import type { TaxCodeRow } from './PurchaseVoucherHelps';
import { PurchaseReturnTax } from './PurchaseReturnTax';
import { billOutstanding, discountOfLabour } from '../lib/purchaseReturnForm';

/** An account of the cheque's or the card's help (TR_KR_ISU.cs:6283-6289). */
export interface ReturnAccountOption {
  code: string;
  name: string;
  groupName: string;
}

/** The typed cells of the totals grid (MSG2_TOTAL, :5991-6102). */
export interface ReturnTotals {
  discountPct: string;
  discountAmount: string;
  taxCode: string;
  taxRatePct: string;
  roundOff: string;
  chequeAc: string;
  chequeNo: string;
  chequeAmt: string;
  cardAc: string;
  cardAmt: string;
  cashAmt: string;
  kasar: string;
}

export const blankReturnTotals = (): ReturnTotals => ({
  discountPct: '',
  discountAmount: '',
  taxCode: '',
  taxRatePct: '0',
  roundOff: '',
  chequeAc: '',
  chequeNo: '',
  chequeAmt: '',
  cardAc: '',
  cardAmt: '',
  cashAmt: '',
  kasar: '',
});

const n = (value: string) => Number(value) || 0;

/** Disc Amt: worked out of the total labour when a percent is typed, else as typed (:6452-6454). */
export const returnDiscount = (totals: ReturnTotals, labour: number): string =>
  n(totals.discountPct) !== 0
    ? discountOfLabour(labour, n(totals.discountPct))
    : totals.discountAmount;

/**
 * The totals as the cursor enters Disc %: the amount worked out so far is the cell's own, so it stands when the percent is
 * emptied (:6452-6455 write the amount for a percent only; B355).
 */
export const enterDiscountPct = (totals: ReturnTotals, labour: number): ReturnTotals => ({
  ...totals,
  discountAmount: returnDiscount(totals, labour),
});

export const returnOutstanding = (totals: ReturnTotals, total: number): number =>
  billOutstanding(
    total,
    n(totals.chequeAmt),
    n(totals.cardAmt),
    n(totals.cashAmt),
    n(totals.kasar),
  );

/** The totals grid of Purchase Return (BILL_TOTAL, :6440-6458) in the desktop's row order. */
export function PurchaseReturnTotals({
  value,
  onChange,
  labour,
  bill,
  taxCodes,
  taxBook,
  chequeAccounts,
  cardAccounts,
  onDone,
}: {
  value: ReturnTotals;
  onChange: (next: ReturnTotals) => void;
  /** Total L Amt, the base of the discount percent. */
  labour: number;
  bill: { net: number; tax: number; total: number };
  taxCodes: TaxCodeRow[];
  /** BOOK_TYPE T: a blank tax cell is not turned into TAX FREE. */
  taxBook: boolean;
  chequeAccounts: readonly ReturnAccountOption[];
  cardAccounts: readonly ReturnAccountOption[];
  /** Enter on Kasar Amt leaves the grid for the employee (:6413-6417). */
  onDone: () => void;
}) {
  const set = (patch: Partial<ReturnTotals>) => onChange({ ...value, ...patch });
  // All totals are blank while the net is 0 (:6460-6465).
  const show = (amount: number) => (bill.net === 0 ? '' : amount.toFixed(2));
  /** Enter goes to the named box of the panel, its text selected; '' leaves the panel. */
  const enterTo = (label: string) => (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    event.stopPropagation();
    if (!label) return onDone();
    const box = event.currentTarget
      .closest('[data-testid="purchase-return-totals"]')
      ?.querySelector<HTMLInputElement | HTMLSelectElement>(`[aria-label="${label}"]`);
    box?.focus();
    if (box instanceof HTMLInputElement) box.select();
  };
  // :6381-6418: a cheque or card amount asks for its account, an empty one goes to the next amount.
  const orAccount = (amount: string, account: string, next: string) =>
    enterTo(n(amount) !== 0 ? account : next);
  const amount = (
    key: keyof ReturnTotals,
    label: string,
    maxLength = 12,
    onKeyDown?: (event: KeyboardEvent<HTMLElement>) => void,
    onFocus?: () => void,
  ) => (
    <div className="field">
      <label>{label}</label>
      <input
        aria-label={label}
        inputMode="decimal"
        maxLength={maxLength}
        style={{ width: 96, textAlign: 'right' }}
        value={value[key]}
        onChange={(event) => set({ [key]: event.target.value })}
        onKeyDown={onKeyDown}
        onFocus={onFocus}
      />
    </div>
  );
  const account = (
    key: 'chequeAc' | 'cardAc',
    label: string,
    options: readonly ReturnAccountOption[],
    next: string,
  ) => (
    <div className="field">
      <label>{label}</label>
      <select
        aria-label={label}
        value={value[key]}
        onChange={(event) => set({ [key]: event.target.value })}
        onKeyDown={enterTo(next)}
      >
        <option value=""></option>
        {value[key] && !options.some((o) => o.code === value[key]) && (
          <option value={value[key]}>{value[key]}</option>
        )}
        {options.map((o) => (
          <option key={o.code} value={o.code}>
            {o.name} · {o.code}
            {o.groupName ? ` · ${o.groupName}` : ''}
          </option>
        ))}
      </select>
    </div>
  );
  const figure = (label: string, text: string, testId: string) => (
    <div className="field">
      <label>{label}</label>
      <output data-testid={testId} style={{ minWidth: 84, textAlign: 'right', fontWeight: 700 }}>
        {text}
      </output>
    </div>
  );
  return (
    <div className="panel totals-list" data-testid="purchase-return-totals">
      <div className="totals-line locked">
        <div className="muted">Net Amt :</div>
        <div className="c4">{figure('Net Amt', show(bill.net), 'purchase-return-net')}</div>
      </div>
      <div className="totals-line">
        <div className="muted">Disc Amt :</div>
        <div className="c3">
          {amount('discountPct', 'Disc %', 10, undefined, () => {
            if (n(value.discountPct) !== 0) onChange(enterDiscountPct(value, labour));
          })}
        </div>
        <div className="c4">
          <div className="field">
            <label>Disc Amt</label>
            <input
              aria-label="Disc Amt"
              inputMode="decimal"
              maxLength={12}
              style={{ width: 96, textAlign: 'right' }}
              value={returnDiscount(value, labour)}
              readOnly={n(value.discountPct) !== 0}
              onChange={(event) => set({ discountAmount: event.target.value })}
            />
          </div>
        </div>
      </div>
      <div className="totals-line">
        <div className="muted">Tax Amt :</div>
        <div className="c2">
          <PurchaseReturnTax
            rows={taxCodes}
            code={value.taxCode}
            taxBook={taxBook}
            onChange={(code, pct) =>
              set({ taxCode: code, taxRatePct: pct == null ? value.taxRatePct : pct })
            }
          />
        </div>
        <div className="c3">
          <div className="field">
            <label>Tax %</label>
            <input aria-label="Tax %" value={value.taxRatePct} readOnly tabIndex={-1} />
          </div>
        </div>
        <div className="c4">{figure('Tax Amt', show(bill.tax), 'purchase-return-tax')}</div>
      </div>
      <div className="totals-line">
        <div className="muted">Rof Amt :</div>
        <div className="c4">{amount('roundOff', 'Rof Amt')}</div>
      </div>
      <div className="totals-line locked">
        <div className="muted">Total Amt :</div>
        <div className="c4">{figure('Total Amt', show(bill.total), 'purchase-return-total')}</div>
      </div>
      <div className="totals-line">
        <div className="muted">Cheque Amt :</div>
        <div className="c4">
          {amount(
            'chequeAmt',
            'Cheque Amt',
            12,
            orAccount(value.chequeAmt, 'Cheque A/c', 'Card Amt'),
          )}
        </div>
        <div className="c2">{account('chequeAc', 'Cheque A/c', chequeAccounts, 'Cheque No')}</div>
        <div className="c3">{amount('chequeNo', 'Cheque No', 10, enterTo('Card Amt'))}</div>
      </div>
      <div className="totals-line">
        <div className="muted">Card Amt :</div>
        <div className="c4">
          {amount('cardAmt', 'Card Amt', 12, orAccount(value.cardAmt, 'Card A/c', 'Cash Amt'))}
        </div>
        <div className="c2">{account('cardAc', 'Card A/c', cardAccounts, 'Cash Amt')}</div>
      </div>
      <div className="totals-line">
        <div className="muted">Cash Amt :</div>
        <div className="c4">{amount('cashAmt', 'Cash Amt', 12, enterTo('Kasar Amt'))}</div>
      </div>
      <div className="totals-line">
        <div className="muted">Kasar Amt :</div>
        <div className="c4">{amount('kasar', 'Kasar Amt', 12, enterTo(''))}</div>
      </div>
      <div className="totals-line locked">
        <div className="muted">Os Amt :</div>
        <div className="c4">
          {figure(
            'Os Amt',
            show(returnOutstanding(value, bill.total)),
            'purchase-return-outstanding',
          )}
        </div>
      </div>
    </div>
  );
}
