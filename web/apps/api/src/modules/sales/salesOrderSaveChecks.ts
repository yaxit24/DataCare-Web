import { round } from '@datacare/core';
import type { VoucherScope } from '../vouchers/numbering.js';
import { resolveSettingsBehaviorTx } from '../shared/settingsBehavior.js';
import { partyCashReceivedTx } from '../finance/cashBank.js';
import {
  PostingAccountValidationError,
  resolveBookSlotAccountTx,
} from '../shared/postingAccounts.js';
import { SaleValidationError } from './sales.js';
import { assertSalesOrderDateTx } from './orderLifecyclePolicy.js';

/**
 * Sales Order save refusals the writer did not carry (WP-T3, G07). Kept out of salesOrder.ts (size budget).
 */

/** TR_SALE_ORD.cs:8972, the desktop's text (also TR_SALE.cs:14985). */
export const orderCashLimitMessage = (limit: number, prior: number, total: number): string =>
  `Cash Recieved Limit Amount = ${limit} \r\nOld Ledr Value Is ${prior} \r\nAnd Total Cash Amount Is ${total} You Can Not Receive More Then Cash Limit ...`;

/**
 * G07: the Sales Order save block's cash received limit (TR_SALE_ORD.cs:8967-8974) before the shared refusals and the
 * year check with the last-year question (:8955-9025). A Tour Order has neither. `priorYearConfirmed` is the Yes to
 * that question (Q14), which the route takes from the body (`routes/txn.ts` salesOrderInput) beside the order input.
 */
export async function assertOrderSaveTx(
  tx: any,
  input: {
    scope: VoucherScope;
    acCode?: unknown;
    empCode?: unknown;
    priorYearConfirmed?: boolean;
  },
  coBook: string,
  cash: number,
  date: Date,
  isNew: boolean,
): Promise<void> {
  await assertOrderCashLimitTx(tx, input.scope, {
    coBook,
    acCode: String(input.acCode ?? '').trim(),
    cash,
  });
  await assertSalesOrderDateTx(tx, input.scope, date, { isNew, input }, !!input.priorYearConfirmed);
}

/** The edit's date re-check, with the operator's Yes to the last-year question. */
export const orderEditDateTx = (
  tx: any,
  input: { scope: VoucherScope; priorYearConfirmed?: boolean },
  scope: VoucherScope,
  date: Date,
): Promise<void> => assertSalesOrderDateTx(tx, scope, date, undefined, !!input.priorYearConfirmed);

/**
 * G07, TR_SALE_ORD.cs:8967-8974: with CO_SET.CASH_LIMIT > 0, a party other than 00020 may not have received more cash
 * than the limit once this order's cash (MSG2_TOTAL[3,3]) is added. The prior cash is DC_Main.LedrCash
 * (DC_Main.cs:2149-2165): Σ AC_DATA.CR_AMT of the party against the cash account (here the book's BOOK_DETL slot 1,
 * which the order's cash leg 01 debits), less this voucher's own rows. An edit has already removed the voucher's
 * rows when this runs, so the sum excludes them as LedrCash does.
 */
export async function assertOrderCashLimitTx(
  tx: any,
  scope: VoucherScope,
  input: { coBook: string; acCode: string; cash: number },
): Promise<void> {
  if (!(input.cash > 0) || input.acCode === '00020') return;
  const { cashLimit } = await resolveSettingsBehaviorTx(tx, {
    tenantId: scope.tenantId,
    coCode: scope.coCode,
  });
  if (!(cashLimit > 0)) return;
  // A book without slot 1 posts no cash legs (salesOrderPostingRows.ts), so there is no ledger cash to count.
  let cashAc: string;
  try {
    cashAc = await resolveBookSlotAccountTx(
      tx,
      { ...scope, coBook: input.coBook },
      'cash-settlement',
      1,
    );
  } catch (error) {
    if (error instanceof PostingAccountValidationError) return;
    throw error;
  }
  const prior = await partyCashReceivedTx(tx, scope, input.acCode, cashAc);
  const total = round(input.cash + prior, 2);
  if (total > cashLimit)
    throw new SaleValidationError(orderCashLimitMessage(cashLimit, prior, total));
}
