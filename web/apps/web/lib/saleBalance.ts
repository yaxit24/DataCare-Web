import { isCashSaleParty } from '@datacare/core';
import { r2 } from './saleBillTotal';

/** What moves the party's balance while a bill is typed (MSG2_TOTAL rows 15 and 8). */
export interface SaleBillFigures {
  billOs: number;
  orderAdvance: number;
  creditNote: number;
}

/**
 * SAL-433, LClAmt (TR_SALE.cs:19178-19195): the balance after this bill, credit positive. The order advance and the credit
 * notes were already in the opening, so they go with the outstanding; not for the cash party (00045 or WALKIN) with a credit opening,
 * nor when the opening is nil.
 */
export function saleClosingBalance(opening: number, acCode: string, bill: SaleBillFigures): number {
  const used = bill.billOs + bill.orderAdvance + bill.creditNote;
  if (opening > 0) return r2(opening - (isCashSaleParty(acCode) ? bill.billOs : used));
  if (opening < 0) return r2(opening - used);
  return r2(-bill.billOs);
}

/** The label (:19197-19209): "0.00 : Cr Amt" in blue, ": Dr Amt" in red, ": Amt" at nil. */
export function saleBalanceText(amount: number): { text: string; color?: string } {
  if (amount > 0) return { text: `${amount.toFixed(2)} : Cr Amt`, color: 'blue' };
  if (amount < 0) return { text: `${Math.abs(amount).toFixed(2)} : Dr Amt`, color: 'red' };
  return { text: ': Amt' };
}
