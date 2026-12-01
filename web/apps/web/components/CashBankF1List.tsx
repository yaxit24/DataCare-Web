'use client';

/** One line of the TR_CASH F1 voucher help (BtnF1_Click, TR_CASH.cs:3406-3434). */
export type CashBankF1Row = {
  vchNo: string;
  vchDate: string;
  partyName: string;
  address: string;
  vchDesc: string;
  user: string;
  recAmt: number;
  kasarAmt: number;
};

const money = (n: number) => n.toFixed(2);

/**
 * The Cash/Bank F1 list: one line per CASH_DATA row (a grid voucher shows each of its parties) with Vch No, Vch
 * Date, Party Name, Address, Vch Desc, User, Rec Amt and Ksr Amt, as the desktop's help.
 */
export function CashBankF1List({
  rows,
  onLoad,
  onClose,
}: {
  rows: CashBankF1Row[];
  onLoad: (vchNo: string) => void;
  onClose: () => void;
}) {
  return (
    <div className="panel" data-f1-list style={{ overflow: 'auto', maxHeight: 320 }}>
      <div className="toolbar">
        <strong>Vouchers (F1)</strong>
        <span className="spacer" />
        <button type="button" className="ghost" onClick={onClose}>
          Close
        </button>
      </div>
      <table className="grid" aria-label="Cash Bank vouchers">
        <thead>
          <tr>
            <th>Vch No</th>
            <th>Vch Date</th>
            <th>Party Name</th>
            <th>Address</th>
            <th>Vch Desc</th>
            <th>User</th>
            <th className="num">Rec Amt</th>
            <th className="num">Ksr Amt</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={`${r.vchNo}-${i}`}>
              <td>{r.vchNo}</td>
              <td>{r.vchDate}</td>
              <td>{r.partyName}</td>
              <td>{r.address}</td>
              <td>{r.vchDesc}</td>
              <td>{r.user}</td>
              <td className="num">{money(r.recAmt)}</td>
              <td className="num">{money(r.kasarAmt)}</td>
              <td>
                <button type="button" onClick={() => onLoad(r.vchNo)}>
                  Open
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
