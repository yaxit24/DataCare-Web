'use client';
import { useState } from 'react';
import { ApiError, get } from '../lib/api';
import { OrderCancelOrderHelp, type PendingOrder } from './OrderCancelOrderHelp';

/**
 * The Sales Invoice "Ord No (advance)" and "Order Amt" boxes (G105). TR_SALE.cs:7293-7356: a number that is not a saved
 * order, or a blank one, opens the pending-orders help (Party Name, AcCode, VchNo, Order Dt, Amount = ADV_AMT, AdjAmount
 * = what sales and cancels used, :7299); a pick fills the number, its book and the open advance (ADV_AMT less AdjAmount,
 * :7339-7349). F1 opens the help too. The list is GET /sales/pending-orders (orderCancel.ts listPendingOrders).
 */
export function SaleOrderAdvanceField({
  ordNo,
  ordAmt,
  onOrdNo,
  onOrdAmt,
  onOrdBook,
  onError,
}: {
  ordNo: string;
  ordAmt: string;
  onOrdNo: (v: string) => void;
  onOrdAmt: (v: string) => void;
  onOrdBook: (v: string) => void;
  onError: (message: string) => void;
}) {
  const [orders, setOrders] = useState<PendingOrder[] | null>(null);
  const load = async (): Promise<PendingOrder[]> => {
    try {
      return await get<PendingOrder[]>('/sales/pending-orders');
    } catch (e) {
      onError(e instanceof ApiError ? e.body?.message || e.body?.error || e.message : 'failed');
      return [];
    }
  };
  const pick = (order: PendingOrder) => {
    onOrdNo(order.ordNo);
    onOrdBook(order.ordBook);
    onOrdAmt(order.openAmt ? String(order.openAmt) : '');
    setOrders(null);
  };
  async function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key !== 'F1' && event.key !== 'Enter') return;
    event.preventDefault();
    const pending = await load();
    const typed = ordNo.trim();
    const found =
      event.key === 'Enter' && typed
        ? pending.find((o) => Number(o.ordNo) === Number(typed) || o.ordNo === typed)
        : undefined;
    if (found) pick(found);
    else setOrders(pending);
  }
  return (
    <>
      <div className="field">
        <label>Ord No (advance)</label>
        <input
          aria-label="Ord No (advance)"
          maxLength={8} // :7116
          value={ordNo}
          onChange={(e) => {
            onOrdNo(e.target.value);
            onOrdBook('');
          }}
          onKeyDown={(e) => void onKeyDown(e)}
          placeholder="sales order # (F1)"
        />
      </div>
      <div className="field">
        <label>Order Amt</label>
        <input
          aria-label="Order Amt"
          maxLength={12} // TR_SALE.cs:17952
          value={ordAmt}
          onChange={(e) => onOrdAmt(e.target.value)}
          placeholder="advance to apply"
        />
      </div>
      {orders && (
        <OrderCancelOrderHelp orders={orders} onPick={pick} onClose={() => setOrders(null)} />
      )}
    </>
  );
}
