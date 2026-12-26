'use client';
import { useRef, useState, type KeyboardEvent } from 'react';
import { LookupPicker } from './LookupPicker';
import { tenderOutstanding, tenderPaid, type Tender } from './TenderPanel';
import { useMasterName } from '../lib/useMasterName';

export interface ReturnTender extends Tender {
  chequeNo?: string;
  cardAc?: string;
}

const money = (x: number) =>
  x.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * The settlement boxes of the Sales Return in the order of its totals grid (NextDm TR_SALE_RTN MSG2_TOTAL,
 * :16007-16247): Cheque with its account and number, Card with its account, Cash, Kasar. Enter on a non-zero cheque or
 * card amount goes to its account and opens the help of the row's groups (02, 22, 03, 23 and 19, 22, 23, :16011-16035);
 * a blank one goes on. Enter in Kasar goes to the employee (:16100-16110). UPI and the cash account are the web's.
 */
export function SaleReturnTenders({
  total,
  value,
  onChange,
  title,
  locked,
  taxAmount,
  onTaxAmount,
  onDone,
}: {
  total: number;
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
    if (Number(amount || 0) === 0) return toBox(event, key === 'bankAc' ? 'Card Amt' : 'Cash Amt');
    if (event.key !== 'Enter') return;
    event.preventDefault();
    event.stopPropagation();
    (key === 'bankAc' ? bank : card).current?.querySelector('input')?.focus();
    setSignal((now) => ({ ...now, [key]: now[key] + 1 }));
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
          style={{ width: 100, textAlign: 'right' }}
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
        resolveTypedCode
        openHelpSignal={signal[key]}
      />
      {names[key] ? <small data-testid={`return-${key}-name`}>{names[key]}</small> : null}
    </div>
  );
  const outstanding = tenderOutstanding(total, value);
  return (
    <div
      className="panel desk-flow"
      data-testid="sale-return-tenders"
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || event.defaultPrevented) return;
        event.preventDefault();
        event.stopPropagation();
        onDone();
      }}
    >
      <h2>
        Settlement <span className="muted">— {title}</span>
      </h2>
      <div className="row" style={{ flexWrap: 'wrap', gap: 12 }}>
        <div className="field">
          <label>Tax Amt</label>
          <input
            aria-label="Tax Amt"
            value={taxAmount}
            readOnly={!onTaxAmount}
            onChange={(event) => onTaxAmount?.(event.target.value)}
            style={{ width: 80, textAlign: 'right' }}
            inputMode="decimal"
          />
        </div>
        {amount('chequeAmt', 'Cheque Amt', (event) => toAccount(event, 'bankAc', value.chequeAmt))}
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
            style={{ width: 110 }}
          />
        </div>
        {amount('cardAmt', 'Card Amt', (event) => toAccount(event, 'cardAc', value.cardAmt))}
        {account('cardAc', 'Card A/c', 'card')}
        {amount('cashAmt', 'Cash Amt', (event) =>
          toBox(event, value.hasUpi ? 'UPI Amt' : 'Kasar (round-off)'),
        )}
        {value.hasUpi && amount('upiAmt', 'UPI Amt', (event) => toBox(event, 'Kasar (round-off)'))}
        {amount('kasar', 'Kasar (round-off)', (event) => {
          if (event.key !== 'Enter') return;
          event.preventDefault();
          event.stopPropagation();
          onDone();
        })}
        <div className="field" style={{ minWidth: 130 }}>
          <label>Cash A/c</label>
          <LookupPicker
            entity="accounts"
            ariaLabel="Cash A/c"
            value={value.cashAc ?? ''}
            onChange={(code) => set('cashAc', code)}
            placeholder="default CASH"
          />
        </div>
        <div className="tiles" style={{ marginLeft: 'auto' }}>
          <div className="tile">
            <div className="muted">Total</div>
            <div className="big kpi">{money(total)}</div>
          </div>
          <div className="tile">
            <div className="muted">Paid + Kasar</div>
            <div className="big kpi">{money(tenderPaid(value) + Number(value.kasar || 0))}</div>
          </div>
          <div className="tile">
            <div className="muted">Outstanding</div>
            <div
              className="big kpi"
              style={{ color: Math.abs(outstanding) < 0.005 ? 'var(--ok)' : undefined }}
            >
              {money(outstanding)}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
