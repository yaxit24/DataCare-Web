'use client';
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

const n = (v: unknown) => Number(v || 0);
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
  const num = (k: keyof Tender, fixed?: string, locked = false) => (
    <input
      value={fixed ?? (value[k] as string) ?? ''}
      readOnly={fixed != null || locked}
      onChange={(e) => set(k, e.target.value)}
      style={{ width: 100, textAlign: 'right' }}
      inputMode="decimal"
    />
  );
  return (
    <div className="panel desk-flow" data-testid="tender-panel">
      <h2>
        Settlement <span className="muted">— {title ?? 'pay now (blank = full outstanding)'}</span>
      </h2>
      <div className="row" style={{ flexWrap: 'wrap', gap: 12 }}>
        <div className="field">
          <label>Cash Amt</label>
          {num('cashAmt', cashRow)}
        </div>
        <div className="field">
          <label>Cheque Amt</label>
          {num('chequeAmt', undefined, bankLocked)}
        </div>
        <div className="field">
          <label>Card Amt</label>
          {num('cardAmt', undefined, bankLocked)}
        </div>
        {value.hasUpi && (
          <div className="field">
            <label>UPI Amt</label>
            {num('upiAmt')}
          </div>
        )}
        <div className="field">
          <label>Kasar (round-off)</label>
          {num('kasar')}
        </div>
      </div>
      <div className="row" style={{ flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
        <div className="field" style={{ minWidth: 180 }}>
          <label>{`Bank A/c (cheque${card ? '' : '/card'}${value.hasUpi ? '/upi' : ''})`}</label>
          <LookupPicker
            entity="accounts"
            searchPath={bankPath}
            value={value.bankAc ?? ''}
            onChange={(v) => set('bankAc', v)}
            placeholder="default BANK"
          />
        </div>
        {card && (
          <div className="field" style={{ minWidth: 150 }}>
            <label>Card A/c</label>
            <LookupPicker
              entity="accounts"
              ariaLabel="Card A/c"
              searchPath={card.path}
              value={card.value}
              onChange={card.onChange}
            />
          </div>
        )}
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
            <div className="muted">Outstanding</div>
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
