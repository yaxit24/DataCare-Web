'use client';
import type { SaleReturnSettlement } from '@datacare/core';
import type { BalanceLabel } from '../lib/acBalance';
import type { Tender } from './TenderPanel';

/**
 * G202: the Sales Return's totals grid (TR_SALE_RTN MSG2_TOTAL, :15820-15933): Net Amt, Sale Tax, Total Amt, Cheque,
 * Card, Cash, Kasar and Os Amt under two columns, Payment (the shop pays: the items taken back are worth more) and
 * Received (the customer pays), with Ac Cr Amt (the items taken back) and Ac Dr Amt (the items given) beside them.
 * BILL_TOTAL fills one column and clears the other (:16381-16429); the tenders typed below go to that column and the
 * save writes it to the RTN_* or the sale columns (:12623-12809). UPI is the web's addition (no desktop column).
 */
const n = (value: unknown) => Number(value || 0) || 0;
const money = (value: number) =>
  value.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function SaleReturnSettlementGrid({
  settlement,
  tender,
  closing,
}: {
  settlement: SaleReturnSettlement;
  tender: Tender;
  /** LClAmt, the party's balance with this voucher (TR_SALE_RTN.cs:16306-16330). */
  closing: BalanceLabel;
}) {
  const paid =
    n(tender.chequeAmt) +
    n(tender.cardAmt) +
    n(tender.cashAmt) +
    n(tender.upiAmt) +
    n(tender.kasar);
  const outstanding = Math.round((settlement.total - paid) * 100) / 100;
  const rows: Array<[string, number]> = [
    ['Net Amt', settlement.net],
    ['Sale Tax', settlement.tax],
    ['Total Amt', settlement.total],
    ['Cheque Amt', n(tender.chequeAmt)],
    ['Card Amt', n(tender.cardAmt)],
    ['Cash Amt', n(tender.cashAmt)],
    ...(n(tender.upiAmt) !== 0 ? [['UPI Amt', n(tender.upiAmt)] as [string, number]] : []),
    ['Kasar Amt', n(tender.kasar)],
    ['Os Amt', outstanding],
  ];
  const payment = settlement.side === 'payment';
  const cell = (value: number, active: boolean) => (active && value !== 0 ? money(value) : '');
  const difference = Math.abs(settlement.returnedNet - settlement.issuedNet);
  return (
    <div className="panel desk-right desk-return-totals" data-testid="sale-return-settlement">
      <div className="row" style={{ alignItems: 'flex-start', gap: 24, flexWrap: 'wrap' }}>
        <div style={{ minWidth: 200 }}>
          <div className="field">
            <label htmlFor="sale-return-ac-cr">Ac Cr Amt</label>
            <input id="sale-return-ac-cr" readOnly value={money(settlement.returnedNet)} />
          </div>
          <div className="field">
            <label htmlFor="sale-return-ac-dr">Ac Dr Amt</label>
            <input id="sale-return-ac-dr" readOnly value={money(settlement.issuedNet)} />
          </div>
          <div className="muted" data-testid="sale-return-side">
            {money(difference)} : {payment ? 'Cr Amt' : 'Dr Amt'}
          </div>
          <div aria-label="Closing balance" data-tone={closing.tone} style={{ fontWeight: 600 }}>
            {closing.text}
          </div>
        </div>
        <table className="grid" aria-label="Payment and Received" style={{ minWidth: 380 }}>
          <thead>
            <tr>
              <th></th>
              <th className="num" aria-current={payment || undefined}>
                Payment
              </th>
              <th className="num" aria-current={!payment || undefined}>
                Received
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([label, value]) => (
              <tr key={label}>
                <th scope="row" style={{ textAlign: 'right' }}>
                  {label} :
                </th>
                <td className="num" data-testid={`payment-${label}`}>
                  {cell(value, payment)}
                </td>
                <td className="num" data-testid={`received-${label}`}>
                  {cell(value, !payment)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
