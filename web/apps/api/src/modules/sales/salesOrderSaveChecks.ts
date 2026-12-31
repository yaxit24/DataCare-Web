import { isOrderCounterAccount } from '../masters/walkInParty.js';
import { round } from '@datacare/core';
import type { VoucherScope } from '../vouchers/numbering.js';
import { resolveSettingsBehaviorTx } from '../shared/settingsBehavior.js';
import { partyCashReceivedTx } from '../finance/cashBank.js';
import {
  PostingAccountValidationError,
  resolveBookSlotAccountTx,
} from '../shared/postingAccounts.js';
import { codeNotInCompanyTx } from '../shared/codesInCompany.js';
import { SaleValidationError } from './sales.js';
import { assertPeriodOpen } from '../posting/posting.js';
import { assertSalesOrderDateTx, salesOrderFiscalConfigurationTx } from './orderLifecyclePolicy.js';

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
 * Answers whether the Yes waives the lock date: the desktop sets its flag on a date before the opening and then skips
 * the lock-date refusal (:9017-9028 `&& !flag`).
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
): Promise<boolean> {
  await assertOrderCashLimitTx(tx, input.scope, {
    coBook,
    acCode: String(input.acCode ?? '').trim(),
    cash,
  });
  await assertSalesOrderDateTx(tx, input.scope, date, { isNew, input }, !!input.priorYearConfirmed);
  return priorYearLockWaivedTx(tx, input.scope, date, input.priorYearConfirmed);
}

/** The desktop's flag: a Yes to the last-year question for a date before the year opening (TR_SALE_ORD.cs:9017-9024). */
async function priorYearLockWaivedTx(
  tx: any,
  scope: VoucherScope,
  date: Date,
  confirmed: boolean | undefined,
): Promise<boolean> {
  if (!confirmed) return false;
  const { fiscalOpeningDate } = await salesOrderFiscalConfigurationTx(tx, scope);
  return date.toISOString().slice(0, 10) < fiscalOpeningDate;
}

interface ItemRow {
  itCode?: string | null;
}

/**
 * B212: SL_ORD_DATA.AC_NAME is the Customer Name box (TR_SALE_ORD.cs:9118), which the desktop fills from AC_MAST whenever
 * the code changes (:10505-10509). A request that leaves the name blank gets the account's name, as the box would show.
 * B359: first, the party and the items are in the company, or were already on the order that is edited.
 */
export async function orderAcNameTx(
  tx: any,
  input: {
    scope: VoucherScope;
    acCode: string;
    acName?: string | null;
    lines?: ReadonlyArray<ItemRow & { components?: readonly ItemRow[] }>;
  },
  saved?: {
    previousHeader?: Record<string, any>;
    previousLines?: Record<string, any>[];
    previousComponents?: Record<string, any>[];
  },
): Promise<string | null> {
  const { scope, acCode } = input;
  const items = (input.lines ?? []).flatMap((line) => [line, ...(line.components ?? [])]);
  const savedItems = [...(saved?.previousLines ?? []), ...(saved?.previousComponents ?? [])];
  const refusal =
    (await codeNotInCompanyTx(tx, scope, 'Account', [acCode], [saved?.previousHeader?.AC_CODE])) ??
    (await codeNotInCompanyTx(
      ...([tx, scope, 'Item', items.map((row) => row.itCode)] as const),
      savedItems.map((row) => row.IT_CODE),
    ));
  if (refusal) throw new SaleValidationError(refusal);
  const name = String(input.acName ?? '').trim();
  if (name) return name;
  const rows = (await tx.$queryRawUnsafe(
    `SELECT "AC_NAME" AS name FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "AC_CODE"=$3 LIMIT 1`,
    scope.tenantId,
    scope.coCode,
    acCode,
  )) as Array<{ name: string | null }>;
  return rows[0]?.name ?? null;
}

/**
 * The edit's date checks (TR_SALE_ORD.cs:9011-9028): the year check with the operator's Yes, then the lock date for the
 * saved and the new date. The desktop's Yes waives the lock for the new date (`&& !flag`); the saved date stays checked,
 * as the web refuses to move a voucher out of a locked period. A Tour Order has no year question.
 */
export async function orderEditDatesTx(
  tx: any,
  input: { scope: VoucherScope; priorYearConfirmed?: boolean; orderMainBook?: string },
  scope: VoucherScope,
  savedDate: unknown,
  date: Date,
): Promise<void> {
  let waived = false;
  if (input.orderMainBook !== 'TOUR ORDER') {
    await assertSalesOrderDateTx(tx, scope, date, undefined, !!input.priorYearConfirmed);
    waived = await priorYearLockWaivedTx(tx, scope, date, input.priorYearConfirmed);
  }
  for (const day of waived ? [savedDate] : [savedDate, date])
    await assertPeriodOpen(tx, scope.tenantId, {
      ledger: { table: 'AC_DATA', lines: [{ CO_CODE: scope.coCode, VCH_DATE: day as Date }] },
    });
}
/**
 * G07, TR_SALE_ORD.cs:8967-8974: with CO_SET.CASH_LIMIT > 0, a party other than 00020 (ORDADV on a web company) may not have received more cash
 * than the limit once this order's cash (MSG2_TOTAL[3,3], zero included) is added: a party already over the limit is
 * refused even on an order without cash, as the desktop compares the sum whatever the order's cash. The prior cash is DC_Main.LedrCash
 * (DC_Main.cs:2149-2165): Σ AC_DATA.CR_AMT of the party against the cash account (here the book's BOOK_DETL slot 1,
 * which the order's cash leg 01 debits), less this voucher's own rows. An edit has already removed the voucher's
 * rows when this runs, so the sum excludes them as LedrCash does.
 */
export async function assertOrderCashLimitTx(
  tx: any,
  scope: VoucherScope,
  input: { coBook: string; acCode: string; cash: number },
): Promise<void> {
  if (isOrderCounterAccount(input.acCode)) return;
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
