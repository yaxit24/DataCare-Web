import { isWalkInAccount } from '../masters/walkInParty.js';
import { round } from '@datacare/core';
import { DESKTOP_MESSAGES } from '../shared/desktopMessages.js';
import { partyCashReceivedTx } from '../finance/finance.js';
import type { VoucherScope } from '../vouchers/numbering.js';
import { SaleValidationError } from './sales.js';

/**
 * The two refusals of a Sales Return on which the customer pays (the Received column of MSG2_TOTAL), which an exchange
 * can have since the items given are on the voucher (G202). In the desktop's order, after the employee and before the
 * bank checks (NextDm TR_SALE_RTN.cs:12035-12080); neither depends on the edition.
 *
 *   defaulter   AC_MAST.DEFAULTER_AC 'Y' (DC_Main.cs:2246-2256) and Os Amt [8,4] > 0
 *   cash limit  CO_SET.CASH_LIMIT > 0, party not 00045, Cash Amt [6,4] + the party's earlier cash (LedrCash,
 *               DC_Main.cs:2137-2152: its credits against the cash account less this voucher's own) above the limit. The
 *               sum is compared whatever this voucher's cash is, so a party already over the limit is refused.
 */
export async function assertSaleReturnReceivedTx(
  tx: any,
  scope: VoucherScope,
  input: {
    acCode: string;
    /** Cash and outstanding of the Received column; 0 when the shop pays. */
    cash: number;
    outstanding: number;
    cashLimit: number;
    /** The voucher's cash account (BOOK_DETL slot 2; the desktop's literal 00001). */
    cashAc: () => Promise<string | null>;
  },
): Promise<void> {
  const acCode = String(input.acCode ?? '').trim();
  if (round(input.outstanding, 2) > 0) {
    const rows: Array<{ flag: unknown }> = await tx.$queryRawUnsafe(
      `SELECT "DEFAULTER_AC" AS flag FROM "AC_MAST"
        WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "AC_CODE"::text=$4 LIMIT 1`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      acCode,
    );
    if (
      String(rows[0]?.flag ?? '')
        .trim()
        .toUpperCase() === 'Y'
    )
      throw new SaleValidationError(DESKTOP_MESSAGES.PARTY_IN_DEFAULTER_LIST);
  }
  if (!(input.cashLimit > 0) || !acCode || isWalkInAccount(acCode)) return;
  const cashAc = await input.cashAc();
  // An edit has already removed the voucher's own rows (deleteVoucherWriteSetTx), as LedrCash takes them off.
  const prior = cashAc ? await partyCashReceivedTx(tx, scope, acCode, cashAc) : 0;
  const total = round(input.cash + prior, 2);
  if (total > input.cashLimit)
    throw new SaleValidationError(
      `Cash Recieved Limit Amount = ${input.cashLimit} \r\nOld Ledr Value Is ${prior} \r\nAnd Total Cash Amount Is ${total} You Can Not Receive More Then Cash Limit ...`,
    );
}
