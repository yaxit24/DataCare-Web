'use client';
import { cashBankTyped } from '../lib/cashBankEntry';
import { DesktopDateInput } from './DesktopDateInput';
import { useBusinessScope } from './BusinessScope';

/**
 * The boxes a cheque or bank voucher of one party shows after the narration: Bank Name, Chq Ac Name and Cheque No, in the
 * order the desktop's Enter walk takes them (tbankName_KeyDown, tChqPrintName_KeyDown, TR_CASH.cs:3699-3755; U203). They are
 * the cheque's payee and the bank box (TR_CASH.cs:3041-3044; the saved voucher's cheque print reads them) and the Chq No cell.
 * The web's CHEQUE mode shows just these three. The BANK mode of a desktop bank book lays out the whole bank grid
 * (TR_CASH.cs:1754-1772): pass `bank` and the Clearing Date follows the Cheque No. The names take 50 characters (:1623), the
 * number CHQ_NO's 10. Both text
 * boxes hold capitals without apostrophes, as every key typed on the form does (TR_CASH_KeyPress, TR_CASH.cs:2862-2875; U211).
 */
export function CashBankChequeBoxes({
  chqNo,
  onChqNo,
  payee,
  onPayee,
  bankName,
  onBankName,
  bank,
}: {
  chqNo: string;
  onChqNo: (value: string) => void;
  payee: string;
  onPayee: (value: string) => void;
  bankName: string;
  onBankName: (value: string) => void;
  bank?: { clrDate: string; onClrDate: (value: string) => void };
}) {
  const { coYear } = useBusinessScope();
  return (
    <>
      <div className="field">
        <label>Bank Name</label>
        <input
          aria-label="Bank Name"
          value={bankName}
          maxLength={50}
          onChange={(e) => onBankName(cashBankTyped(e.target.value))}
        />
      </div>
      <div className="field" style={{ minWidth: 260 }}>
        <label>Chq Ac Name</label>
        <input
          aria-label="Chq Ac Name"
          value={payee}
          maxLength={50}
          onChange={(e) => onPayee(cashBankTyped(e.target.value))}
          placeholder="name to print on cheque"
        />
      </div>
      <div className="field">
        <label>Cheque No</label>
        <input
          aria-label="Cheque No"
          value={chqNo}
          maxLength={10}
          onChange={(e) => onChqNo(e.target.value)}
        />
      </div>
      {bank && (
        <div className="field">
          <label>Clearing Date</label>
          {/* U08: the typed date box with SetDate on Enter, then Amount (the next tab stop). */}
          <DesktopDateInput
            bare
            id="cash-bank-clearing-date"
            label="Clearing date"
            value={bank.clrDate}
            coYear={coYear}
            onChange={bank.onClrDate}
            onAdvance={() => {
              const amount = document.querySelector<HTMLInputElement>('[aria-label="Amount"]');
              amount?.focus();
              amount?.select();
            }}
          />
        </div>
      )}
    </>
  );
}
