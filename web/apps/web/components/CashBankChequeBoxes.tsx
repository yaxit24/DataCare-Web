'use client';
import { cashBankTyped } from '../lib/cashBankEntry';

/**
 * The three boxes the web's CHEQUE mode shows for one party: Bank Name, Chq Ac Name and Cheque No, in the order the desktop's
 * Enter walk takes them (tbankName_KeyDown, tChqPrintName_KeyDown, TR_CASH.cs:3699-3755; U203). They are the cheque's payee
 * and the bank box (TR_CASH.cs:3041-3044; the saved voucher's cheque print reads them) and the Chq No cell. The BANK mode of a
 * desktop bank book has the whole bank grid instead (Cheque No and Clearing Date, Charges, and these two boxes:
 * TR_CASH.cs:1754-1772). Both text boxes hold capitals without apostrophes, as every key typed on the form does
 * (TR_CASH_KeyPress, TR_CASH.cs:2862-2875; U211).
 */
export function CashBankChequeBoxes({
  chqNo,
  onChqNo,
  payee,
  onPayee,
  bankName,
  onBankName,
}: {
  chqNo: string;
  onChqNo: (value: string) => void;
  payee: string;
  onPayee: (value: string) => void;
  bankName: string;
  onBankName: (value: string) => void;
}) {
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
          onChange={(e) => onPayee(cashBankTyped(e.target.value))}
          placeholder="name to print on cheque"
        />
      </div>
      <div className="field">
        <label>Cheque No</label>
        <input aria-label="Cheque No" value={chqNo} onChange={(e) => onChqNo(e.target.value)} />
      </div>
    </>
  );
}
