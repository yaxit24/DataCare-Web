'use client';
import { useState } from 'react';
import { LookupPicker } from '../../../../components/LookupPicker';
import {
  duplicateOrderMessage,
  type OrderRow,
  type SaleResidual,
  type UpiRow,
} from '../../../../lib/saleResidual';

/**
 * G16: the Hallmark Sale's UPI and order grids (TR_SALE_HM `MSG_UPI`, `MSG_ORD`). The UPI grid opens from the Cash row
 * with F2 on the desktop (PnlUpi, TR_SALE_HM.cs:13264-13273) and its total is the Cash row's UPI cell (MSG2_TOTAL[13, 1],
 * stored as SL_DATA.UPI_AMT, :11114); its rows are rewritten into UPI_DATA on save (:11544-11575). A non-zero Order Amt
 * opens the order grid (:13578-13586), whose amounts sum into the Order Amt row (ADV_AMT, :11090, :13917-13923).
 *
 * TR_SALE_HM has no credit-note grid (its save stores CRNT_ADJ_AMT = 0, :11091), so none is offered here.
 */
const ROW_DELETE = 'This Row Record will Removed permantley ?'; // TR_SALE_HM.cs:4494
const SAVE_TO_EFFECT = 'Please Save This Voucher Then Effect....'; // TR_SALE_HM.cs:4507

const blankUpi = (): UpiRow => ({ acCode: '', acName: '', type: '', upiId: '', amount: '' });
const blankOrder = (): OrderRow => ({ ordNo: '', ordBook: 'SOR', amount: '', rest: {} });

export function HallmarkTenderGrids({
  value,
  onChange,
}: {
  value: SaleResidual;
  /** An updater, so a lookup that answers after the next cell was typed cannot undo that typing. */
  onChange: (update: (current: SaleResidual) => SaleResidual) => void;
}) {
  const [message, setMessage] = useState('');
  const setUpi = (i: number, patch: Partial<UpiRow>) =>
    onChange((v) => ({
      ...v,
      upiRows: v.upiRows.map((r, j) => (j === i ? { ...r, ...patch } : r)),
    }));
  const setOrder = (i: number, patch: Partial<OrderRow>) => {
    const orders = value.orders.map((r, j) => (j === i ? { ...r, ...patch } : r));
    const duplicate = duplicateOrderMessage(orders, i);
    if (duplicate) {
      setMessage(duplicate);
      onChange((v) => ({
        ...v,
        orders: orders.map((r, j) => (j === i ? { ...r, ordNo: '' } : r)),
      }));
      return;
    }
    onChange((v) => ({ ...v, orders }));
  };
  // Ctrl+D on a UPI row: confirm, drop the row; the database changes only at Save (TR_SALE_HM.cs:4490-4507).
  const upiKey = (i: number) => (e: React.KeyboardEvent) => {
    if (!(e.ctrlKey && (e.key === 'd' || e.key === 'D'))) return;
    e.preventDefault();
    if (!window.confirm(ROW_DELETE)) return;
    onChange((v) => ({ ...v, upiRows: v.upiRows.filter((_, j) => j !== i) }));
    setMessage(SAVE_TO_EFFECT);
  };
  const input = (label: string, v: string, set: (x: string) => void, width = 110) => (
    <input aria-label={label} value={v} onChange={(e) => set(e.target.value)} style={{ width }} />
  );
  return (
    <div className="row" style={{ alignItems: 'flex-start' }} data-testid="hallmark-tender-grids">
      <fieldset>
        <legend>UPI</legend>
        {value.upiRows.length > 0 && (
          <table className="grid">
            <thead>
              <tr>
                <th>Sr.</th>
                <th>AcCode</th>
                <th>Upi Bank Name</th>
                <th>UpiType</th>
                <th>Upi Id</th>
                <th className="num">UpiAmt</th>
              </tr>
            </thead>
            <tbody>
              {value.upiRows.map((r, i) => (
                <tr key={`upi-${i}`} onKeyDown={upiKey(i)}>
                  <td>{i + 1}</td>
                  <td>
                    <LookupPicker
                      entity="accounts"
                      ariaLabel={`UPI AcCode line ${i + 1}`}
                      resolveTypedCode
                      value={r.acCode}
                      onChange={(code) => setUpi(i, { acCode: code.toUpperCase() })}
                      onPick={(row) =>
                        setUpi(i, { acCode: String(row.code), acName: String(row.name ?? '') })
                      }
                      style={{ width: 90 }}
                    />
                  </td>
                  <td>
                    {input(`UPI Name line ${i + 1}`, r.acName, (x) => setUpi(i, { acName: x }))}
                  </td>
                  <td>
                    {input(`UPI Type line ${i + 1}`, r.type, (x) => setUpi(i, { type: x }), 80)}
                  </td>
                  <td>{input(`UPI Id line ${i + 1}`, r.upiId, (x) => setUpi(i, { upiId: x }))}</td>
                  <td>
                    {input(`UPI Amt line ${i + 1}`, r.amount, (x) => setUpi(i, { amount: x }), 80)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <button
          type="button"
          className="ghost"
          onClick={() => onChange((v) => ({ ...v, upiRows: [...v.upiRows, blankUpi()] }))}
        >
          + UPI row
        </button>
      </fieldset>
      <fieldset>
        <legend>Order</legend>
        {value.orders.length > 0 && (
          <table className="grid">
            <thead>
              <tr>
                <th>Ord No</th>
                <th>Book</th>
                <th className="num">Ord Amt</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {value.orders.map((r, i) => (
                <tr key={`ord-${i}`}>
                  <td>
                    {input(`Order No line ${i + 1}`, r.ordNo, (x) => setOrder(i, { ordNo: x }), 80)}
                  </td>
                  <td>
                    {input(
                      `Order Book line ${i + 1}`,
                      r.ordBook,
                      (x) => setOrder(i, { ordBook: x.toUpperCase() }),
                      50,
                    )}
                  </td>
                  <td>
                    {input(
                      `Order Amt line ${i + 1}`,
                      r.amount,
                      (x) => setOrder(i, { amount: x }),
                      90,
                    )}
                  </td>
                  <td>
                    <button
                      type="button"
                      className="danger"
                      aria-label={`Remove order line ${i + 1}`}
                      onClick={() =>
                        onChange((v) => ({ ...v, orders: v.orders.filter((_, j) => j !== i) }))
                      }
                    >
                      ×
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <button
          type="button"
          className="ghost"
          onClick={() => onChange((v) => ({ ...v, orders: [...v.orders, blankOrder()] }))}
        >
          + Order
        </button>
      </fieldset>
      {message && (
        <p role="status" className="muted">
          {message}
        </p>
      )}
    </div>
  );
}
