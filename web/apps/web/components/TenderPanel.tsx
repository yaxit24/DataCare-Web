'use client';
import { vbVal } from '@datacare/core';
import { type KeyboardEvent, type ReactNode, useRef } from 'react';
import { LookupPicker } from './LookupPicker';

/** Shared settlement/tender panel (F2). Cash/Cheque/Card/UPI/Kasar + Bank/Cash a/c pickers + live
 *  Total/Paid/Outstanding. Used by Purchase, Other-Expenses, Purchase-Return (and any voucher that
 *  settles a party balance). `total` is the voucher grand total; the panel computes Outstanding. */
export interface Tender {
  cashAmt?: number | string;
  chequeAmt?: number | string;
  cardAmt?: number | string;
  upiAmt?: number | string;
  /** The opened voucher carries a UPI amount: only then is there a UPI box, as the desktop forms have none. */
  hasUpi?: boolean;
  kasar?: number | string;
  cashAc?: string;
  bankAc?: string;
  kasarAc?: string;
}

const n = (v: unknown) => vbVal(v); // Val(cell.Text), B338
const money = (x: number) =>
  x.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function tenderPaid(t: Tender): number {
  return Math.round((n(t.cashAmt) + n(t.chequeAmt) + n(t.cardAmt) + n(t.upiAmt)) * 100) / 100;
}
export function tenderOutstanding(total: number, t: Tender): number {
  return Math.round((total - tenderPaid(t) - n(t.kasar)) * 100) / 100;
}

export function TenderPanel({
  total,
  value,
  onChange,
  title,
  bankPath,
  card,
  cashRow,
  bankLocked = false,
}: {
  total: number;
  value: Tender;
  onChange: (t: Tender) => void;
  title?: string;
  /** The bank box's lookup when the screen's help lists some account groups only (TR_PURC.cs:14748-14784). */
  bankPath?: string;
  /** A card account of its own beside the cheque's bank (TR_PURC's Card row). */
  card?: { value: string; onChange: (code: string) => void; path: string };
  /** The cash the screen works out itself (a cash party's bill, TR_PURC.cs:15087-15090): shown, not typed. */
  cashRow?: string;
  /** Cheque and Card take nothing (ESTMATE_BANK_LOCK, TR_PURC.cs:14639-14645). */
  bankLocked?: boolean;
}) {
  const set = (k: keyof Tender, v: string) => onChange({ ...value, [k]: v });
  const settled = cashRow == null ? value : { ...value, cashAmt: cashRow };
  const paid = tenderPaid(settled);
  const os = tenderOutstanding(total, settled);
  const row = useRef<HTMLDivElement>(null);
  /**
   * Purchase only (`card`): Enter on a cheque or card amount goes to its account, and an empty amount goes on to the next
   * amount (TR_PURC.cs, TEXT_ENTRY_2_KeyDown rows 6 and 7).
   */
  const pastAccount = (event: KeyboardEvent, amount: unknown, next: string) => {
    if (!card || event.key !== 'Enter' || n(amount) !== 0) return;
    const box = row.current?.querySelector<HTMLInputElement>(`input[data-amount="${next}"]`);
    if (!box || box.readOnly) return;
    event.preventDefault();
    event.stopPropagation();
    box.focus();
    box.select();
  };
  const num = (k: keyof Tender, fixed?: string, locked = false) => (
    <input
      data-amount={k}
      onKeyDown={
        k === 'chequeAmt'
          ? (event) => pastAccount(event, value.chequeAmt, 'cardAmt')
          : k === 'cardAmt'
            ? (event) => pastAccount(event, value.cardAmt, 'cashAmt')
            : undefined
      }
      value={fixed ?? (value[k] as string) ?? ''}
      readOnly={fixed != null || locked}
      onChange={(e) => set(k, e.target.value)}
      style={{ width: 100, textAlign: 'right' }}
      inputMode="decimal"
    />
  );
  const amount = (label: string, box: ReactNode) => (
    <div className="field">
      <label>{label}</label>
      {box}
    </div>
  );
  const cash = amount('Cash Amt', num('cashAmt', cashRow));
  const cheque = amount('Cheque Amt', num('chequeAmt', undefined, bankLocked));
  const cardAmount = amount('Card Amt', num('cardAmt', undefined, bankLocked));
  const last = (
    <>
      {value.hasUpi && amount('UPI Amt', num('upiAmt'))}
      {amount(card ? 'Kasar Amt' : 'Kasar (round-off)', num('kasar'))}
    </>
  );
  const bank = (
    <div className="field" style={{ minWidth: card ? 130 : 180 }}>
      <label>{`Bank A/c (cheque${card ? '' : '/card'}${value.hasUpi ? '/upi' : ''})`}</label>
      <LookupPicker
        entity="accounts"
        searchPath={bankPath}
        value={value.bankAc ?? ''}
        onChange={(v) => set('bankAc', v)}
        placeholder="default BANK"
      />
    </div>
  );
  return (
    <div className={`panel desk-flow${card ? ' tender-list' : ''}`} data-testid="tender-panel">
      <h2>
        Settlement <span className="muted">— {title ?? 'pay now (blank = full outstanding)'}</span>
      </h2>
      <div className="row" style={{ flexWrap: 'wrap', gap: 12 }} ref={row}>
        {card ? (
          <>
            {/* MSG2_TOTAL's rows in their order: Cheque and Card each with its account, then Cash and Kasar. */}
            {cheque}
            {bank}
            {cardAmount}
            <div className="field" style={{ minWidth: 130 }}>
              <label>Card A/c</label>
              <LookupPicker
                entity="accounts"
                ariaLabel="Card A/c"
                searchPath={card.path}
                value={card.value}
                onChange={card.onChange}
              />
            </div>
            {cash}
          </>
        ) : (
          <>
            {cash}
            {cheque}
            {cardAmount}
          </>
        )}
        {last}
      </div>
      <div className="row" style={{ flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
        {!card && bank}
        <div className="field" style={{ minWidth: 150 }}>
          <label>Cash A/c</label>
          <LookupPicker
            entity="accounts"
            value={value.cashAc ?? ''}
            onChange={(v) => set('cashAc', v)}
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
            <div className="big kpi">{money(paid + n(value.kasar))}</div>
          </div>
          <div className="tile">
            <div className="muted">{card ? 'Os Amt' : 'Outstanding'}</div>
            <div
              className="big kpi"
              style={{ color: Math.abs(os) < 0.005 ? 'var(--ok)' : undefined }}
            >
              {money(os)}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
