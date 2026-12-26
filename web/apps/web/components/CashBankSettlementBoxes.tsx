'use client';
import { cashBankTyped } from '../lib/cashBankEntry';

/**
 * The boxes of the web's card and UPI receipt modes, behind the plan's `cashBankCardUpi` flag (they have no TR_CASH
 * counterpart, T06): the card's commission % and acquiring bank, the UPI reference and handle. Both bank boxes are the
 * voucher's BANK_NAME and hold capitals without apostrophes like every text box of the form (U211).
 */
export function CashBankSettlementBoxes({
  kind,
  mode,
  cardCommissionPct,
  onCardCommissionPct,
  bankName,
  onBankName,
  upiId,
  onUpiId,
}: {
  kind: 'receipt' | 'payment';
  mode: string;
  cardCommissionPct: string;
  onCardCommissionPct: (value: string) => void;
  bankName: string;
  onBankName: (value: string) => void;
  upiId: string;
  onUpiId: (value: string) => void;
}) {
  if (kind === 'receipt' && mode === 'card')
    return (
      <>
        <div className="field">
          <label>Card commission %</label>
          <input
            aria-label="Card commission %"
            value={cardCommissionPct}
            onChange={(e) => onCardCommissionPct(e.target.value)}
          />
        </div>
        <div className="field">
          <label>Acquiring bank</label>
          <input
            aria-label="Acquiring bank"
            value={bankName}
            onChange={(e) => onBankName(cashBankTyped(e.target.value))}
          />
        </div>
      </>
    );
  if (kind === 'receipt' && mode === 'upi')
    return (
      <>
        <div className="field">
          <label>UPI txn / VPA</label>
          <input
            aria-label="UPI txn / VPA"
            value={upiId}
            onChange={(e) => onUpiId(e.target.value)}
          />
        </div>
        <div className="field">
          <label>UPI handle</label>
          <input
            aria-label="UPI handle"
            value={bankName}
            onChange={(e) => onBankName(cashBankTyped(e.target.value))}
          />
        </div>
      </>
    );
  return null;
}
