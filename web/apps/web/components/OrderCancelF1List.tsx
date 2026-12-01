'use client';
import { f2 } from './OrderCancelGridRow';

/** One line of the F1 voucher list (TR_SL_ORD_ADJ.BtnF1_Click, TR_SL_ORD_ADJ.cs:3885-3901). */
export type F1Row = {
  vchNo: string;
  vchDate: string;
  partyName: string;
  vchDesc: string;
  user: string;
  ordAmt: number;
  paidAmt: number;
};

/** The Order Cancel F1 list: Vch No, Vch Date, Party Name, Vch Desc, User, OrdAmt and PaidAmt (the desktop's help). */
export function OrderCancelF1List({
  rows,
  onLoad,
}: {
  rows: F1Row[];
  onLoad: (vchNo: string) => void;
}) {
  return (
    <div className="panel" data-f1-list style={{ overflow: 'auto' }}>
      <table className="grid" aria-label="Order Cancel vouchers">
        <thead>
          <tr>
            <th>Vch No</th>
            <th>Vch Date</th>
            <th>Party Name</th>
            <th>Vch Desc</th>
            <th>User</th>
            <th className="num">OrdAmt</th>
            <th className="num">PaidAmt</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={`${r.vchNo}-${i}`}>
              <td>{r.vchNo}</td>
              <td>{r.vchDate}</td>
              <td>{r.partyName}</td>
              <td>{r.vchDesc}</td>
              <td>{r.user}</td>
              <td className="num">{f2(r.ordAmt)}</td>
              <td className="num">{f2(r.paidAmt)}</td>
              <td>
                <button type="button" onClick={() => onLoad(r.vchNo)}>
                  Load
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
