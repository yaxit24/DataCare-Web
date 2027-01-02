'use client';
import { focusNext } from './focus';
import { useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import type { SaleReturnSettlement } from '@datacare/core';
import { LookupPicker } from './LookupPicker';
import { tenderOutstanding, type Tender } from './TenderPanel';
import { useMasterName } from '../lib/useMasterName';
import { settlementAmountEnter } from '../lib/saleSettlementEnter';

export interface ReturnTender extends Tender {
  chequeNo?: string;
  cardAc?: string;
}

const money = (x: number) =>
  x.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * G202, U483: the Sales Return's totals grid (TR_SALE_RTN MSG2_TOTAL, :15820-15933, :16007-16247): Net Amt, Sale Tax,
 * Total Amt, Cheque, Card, Cash, Kasar and Os Amt under two columns, Payment (the shop pays: the items taken back are
 * worth more) and Received (the customer pays). BILL_TOTAL fills one column and clears the other (:16381-16429); what is
 * typed goes to that column and the save writes it to the RTN_* or the sale columns (:12623-12809). Cheque with its account and number, Card with its account, Cash, Kasar. Enter on a non-zero cheque or
 * card amount goes to its account and opens the help of the row's groups (02, 22, 03, 23 and 19, 22, 23, :16011-16035);
 * a blank one goes on. G506: an account already there is kept (the help opens only for an empty one, :16151), and after an
 * account was taken the next Enter on the amount goes on (RowChang, :16039, :16062, :16157, :16213). Enter in Kasar goes to the employee (:16100-16110). UPI is the web's;
 * cash and kasar post to the book's own accounts (BOOK_DETL slots, Ac_Ledr.cs:1369-1384), so no account is asked.
 */
export function SaleReturnTenders({
  settlement,
  taxBoxes,
  value,
  onChange,
  title,
  locked,
  taxAmount,
  onTaxAmount,
  onDone,
}: {
  settlement: SaleReturnSettlement;
  /** The tax name and rate of the Sale Tax row. */
  taxBoxes: ReactNode;
  value: ReturnTender;
  onChange: (tender: ReturnTender) => void;
  title: string;
  /** ESTMATE_BANK_LOCK on a book that is not a tax invoice: cheque and card are read-only (:15881-15904). */
  locked: boolean;
  /** The Sale Tax cell; typed only in the Payment column of a taxed return (:15888-15894). */
  taxAmount: string;
  onTaxAmount?: (text: string) => void;
  /** Enter in Kasar and Esc leave the boxes for the employee. */
  onDone: () => void;
}) {
  const set = (key: keyof ReturnTender, text: string) => onChange({ ...value, [key]: text });
  const [signal, setSignal] = useState({ bankAc: 0, cardAc: 0 });
  const bank = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  /** The desktop's RowChang per row (TR_SALE_RTN.cs:16039, :16062): an account was taken; the next Enter uses it up. */
  const taken = useRef({ bankAc: false, cardAc: false });
  const names = {
    bankAc: useMasterName('accounts', value.bankAc ?? ''),
    cardAc: useMasterName('accounts', value.cardAc ?? ''),
  };
  /** Enter goes to the box below: cheque, card, cash, kasar (:16128-16166). */
  const toBox = (event: KeyboardEvent, label: string) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    event.stopPropagation();
    const next = event.currentTarget
      .closest('[data-testid="sale-return-tenders"]')
      ?.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`);
    next?.focus();
    next?.select();
  };
  /** A cheque or card amount asks for its account first; an empty one goes on. */
  const toAccount = (event: KeyboardEvent, key: 'bankAc' | 'cardAc', amount: unknown) => {
    if (event.key !== 'Enter') return;
    const to = settlementAmountEnter({
      amount: String(amount ?? ''),
      taken: taken.current[key],
      account: value[key] ?? '',
    });
    if (to === 'next') {
      taken.current[key] = false; // :16157, :16213
      return toBox(event, key === 'bankAc' ? 'Card Amt' : 'Cash Amt');
    }
    event.preventDefault();
    event.stopPropagation();
    (key === 'bankAc' ? bank : card).current?.querySelector('input')?.focus();
    // Only an empty account opens the help (:16151 "."); one already there is found and kept (:16011-16062).
    if (to === 'help') {
      taken.current[key] = false; // a flag left by an earlier voucher is not this account's
      setSignal((now) => ({ ...now, [key]: now[key] + 1 }));
    }
  };
  const amount = (
    key: 'chequeAmt' | 'cardAmt' | 'cashAmt' | 'upiAmt' | 'kasar',
    label: string,
    onKeyDown?: (event: KeyboardEvent) => void,
  ) => {
    const readOnly = locked && (key === 'chequeAmt' || key === 'cardAmt');
    return (
      <div className="field">
        <label>{label}</label>
        <input
          aria-label={label}
          value={(value[key] as string) ?? ''}
          readOnly={readOnly}
          aria-readonly={readOnly || undefined}
          onChange={(event) => set(key, event.target.value)}
          onKeyDown={onKeyDown}
          inputMode="decimal"
        />
      </div>
    );
  };
  const account = (key: 'bankAc' | 'cardAc', label: string, kind: 'bank' | 'card') => (
    <div className="field" style={{ minWidth: 130 }} ref={key === 'bankAc' ? bank : card}>
      <label>{label}</label>
      <LookupPicker
        entity="accounts"
        searchPath={`/sales/settlement-accounts?form=hallmark&kind=${kind}`}
        ariaLabel={label}
        value={value[key] ?? ''}
        onChange={(code) => set(key, code)}
        onPick={() => {
          taken.current[key] = true;
        }}
        resolveTypedCode
        openHelpSignal={signal[key]}
      />
      {names[key] ? <small data-testid={`return-${key}-name`}>{names[key]}</small> : null}
    </div>
  );
  const { side, net, tax, total } = settlement;
  const outstanding = tenderOutstanding(total, value);
  /** One row: its caption, then its amount in the active column, a typed box or the figure, then its account boxes. */
  const line = (label: string, amountOf: number, box?: ReactNode, rest?: ReactNode) => {
    const shown = amountOf === 0 ? '' : money(amountOf);
    const cell = (column: 'payment' | 'received') => (
      <div
        className={`${column === 'payment' ? 'c4' : 'c5'} num`}
        data-testid={`${column}-${label}`}
      >
        {column === side ? (box ?? shown) : ''}
      </div>
    );
    return (
      <div className={`totals-line${box || rest ? '' : ' locked'}`}>
        <div className="muted">{label} :</div>
        {/* Enter follows the boxes as they stand here: Tax, Tax % and then its amount; Cheque Amt and then its account. */}
        {label === 'Sale Tax' && rest}
        {cell('payment')}
        {cell('received')}
        {label !== 'Sale Tax' && rest}
      </div>
    );
  };
  return (
    <div
      className="panel totals-list two-sides"
      data-testid="sale-return-tenders"
      role="group"
      aria-label="Payment and Received"
      onKeyDown={(event) => {
        if (event.defaultPrevented) return;
        // These boxes stand outside the form, so its Enter (KeyboardNav) does not reach the tax, the cheque number.
        if (event.key === 'Enter' && !event.ctrlKey && !event.metaKey && !event.altKey) {
          if (focusNext(event.target as HTMLElement, event.currentTarget)) event.preventDefault();
          return;
        }
        if (event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        onDone();
      }}
    >
      <div className="totals-line head" title={title}>
        <div className="c4" aria-current={side === 'payment' || undefined}>
          Payment
        </div>
        <div className="c5" aria-current={side === 'received' || undefined}>
          Received
        </div>
      </div>
      {line('Net Amt', net)}
      {line(
        'Sale Tax',
        tax,
        <input
          aria-label="Tax Amt"
          value={taxAmount}
          readOnly={!onTaxAmount}
          tabIndex={onTaxAmount ? undefined : -1}
          onChange={(event) => onTaxAmount?.(event.target.value)}
          inputMode="decimal"
        />,
        <div className="c2 pair">{taxBoxes}</div>,
      )}
      {line('Total Amt', total)}
      {line(
        'Cheque Amt',
        0,
        amount('chequeAmt', 'Cheque Amt', (event) => toAccount(event, 'bankAc', value.chequeAmt)),
        <div className="c2 pair">
          {account('bankAc', 'Bank A/c', 'bank')}
          <div className="field">
            <label>Cheque No</label>
            <input
              aria-label="Cheque No"
              value={value.chequeNo ?? ''}
              maxLength={10}
              onChange={(event) =>
                set('chequeNo', event.target.value.toUpperCase().replaceAll("'", ''))
              }
            />
          </div>
        </div>,
      )}
      {line(
        'Card Amt',
        0,
        amount('cardAmt', 'Card Amt', (event) => toAccount(event, 'cardAc', value.cardAmt)),
        <div className="c2 pair">{account('cardAc', 'Card A/c', 'card')}</div>,
      )}
      {line(
        'Cash Amt',
        0,
        amount('cashAmt', 'Cash Amt', (event) =>
          toBox(event, value.hasUpi ? 'UPI Amt' : 'Kasar Amt'),
        ),
      )}
      {/* UPI is the web's addition: only a return saved with it shows the row. */}
      {value.hasUpi &&
        line(
          'UPI Amt',
          0,
          amount('upiAmt', 'UPI Amt', (event) => toBox(event, 'Kasar Amt')),
        )}
      {line(
        'Kasar Amt',
        0,
        amount('kasar', 'Kasar Amt', (event) => {
          if (event.key !== 'Enter') return;
          event.preventDefault();
          event.stopPropagation();
          onDone();
        }),
      )}
      {line('Os Amt', outstanding)}
    </div>
  );
}
