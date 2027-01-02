'use client';

/**
 * The three boxes the web's CHEQUE mode shows for one party: Cheque No, Chq Ac Name and Bank Name (the cheque's payee
 * and the bank box, TR_CASH.cs:3041-3044; the saved voucher's cheque print reads them). The BANK mode of a desktop bank
 * book has the whole bank grid instead (Cheque No and Clearing Date, Charges, and these two boxes: TR_CASH.cs:1754-1772).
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
        <label>Cheque No</label>
        <input aria-label="Cheque No" value={chqNo} onChange={(e) => onChqNo(e.target.value)} />
      </div>
      <div className="field" style={{ minWidth: 260 }}>
        <label>Chq Ac Name</label>
        <input
          aria-label="Chq Ac Name"
          value={payee}
          onChange={(e) => onPayee(e.target.value)}
          placeholder="name to print on cheque"
        />
      </div>
      <div className="field">
        <label>Bank Name</label>
        <input
          aria-label="Bank Name"
          value={bankName}
          maxLength={50}
          onChange={(e) => onBankName(e.target.value)}
        />
      </div>
    </>
  );
}
