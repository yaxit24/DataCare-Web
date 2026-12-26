import { round } from '@datacare/core';
import { partyCashReceivedTx } from '../finance/finance.js';
import { tenderThresholdDecision } from '../finance/tender.js';
import { isWalkInAccount } from '../masters/walkInParty.js';
import { assertPeriodOpen } from '../posting/posting.js';
import { optionalBookAccountTx, type BookPolicy } from '../shared/bookPolicy.js';
import { voucherDate } from '../shared/businessClock.js';
import { DESKTOP_MESSAGES } from '../shared/desktopMessages.js';
import { assertCompanyTypeAndYearTx } from '../shared/saveGuards.js';
import type { resolveSettingsBehaviorTx } from '../shared/settingsBehavior.js';
import type { VoucherScope } from '../vouchers/numbering.js';
import { assertSaleItemCodes } from './saleSaveChecks.js';
import { SaleValidationError, type SaleInput, type SaleLineInput } from './sales.js';

const text = (value: unknown): string => String(value ?? '').trim();
const money = (value: unknown): number => round(Number(value ?? 0) || 0, 2);

/**
 * SAL-552: what BtnSave refuses, in its order (TR_SALE.cs:14811-14927): the cash limit, an item code per row, the
 * employee, the cheque's and the card's account, a company of type B, the date in the year, the lock date, the party and
 * an empty bill. The Net Amt of 0 and the PAN (:14923-14963) need the totals and follow in the writer.
 */
export async function assertSaleSaveOrderTx(
  tx: any,
  input: SaleInput,
  lines: SaleLineInput[],
  bill: {
    isEdit: boolean;
    quotation: boolean;
    bookPolicy: BookPolicy;
    behavior: Awaited<ReturnType<typeof resolveSettingsBehaviorTx>>;
  },
): Promise<void> {
  const { bookPolicy, behavior } = bill;
  const scope = input.scope as VoucherScope & { coYear: string };
  // DC_Main.cs:2137-2152 LedrCash, on every save, with or without cash on this bill; the cash party is exempt, limit 0 is none.
  if (!bill.quotation && behavior.cashLimit > 0 && !isWalkInAccount(input.acCode)) {
    const limitAc = await optionalBookAccountTx(tx, input.scope, bookPolicy, 2);
    const priorCash = limitAc
      ? await partyCashReceivedTx(tx, input.scope, input.acCode, limitAc)
      : 0;
    const cash = money(input.cashAmt);
    if (
      tenderThresholdDecision({
        ...{ cashAmount: cash, priorCash, billValue: 0 },
        ...{ cashLimit: behavior.cashLimit, panCardVal: behavior.panCardVal },
      }).cashBlocked
    )
      throw new SaleValidationError(
        `Cash Recieved Limit Amount = ${behavior.cashLimit} \r\nOld Ledr Value Is ${priorCash} \r\nAnd Total Cash Amount Is ${money(cash + priorCash)} You Can Not Receive More Then Cash Limit ...`,
      );
  }
  assertSaleItemCodes(lines ?? []);
  if (!bill.quotation) {
    // G12: a quotation is not a bill and needs no salesperson.
    const [company]: Array<{ v: unknown }> = await tx.$queryRawUnsafe(
      `SELECT "EMP_CODE_MANDATORY" AS v FROM "CO_SET" WHERE tenant_id=$1 AND "CO_CODE"::text=$2::text`,
      scope.tenantId,
      scope.coCode,
    );
    if (text(company?.v).toUpperCase() === 'Y' && !text(input.empCode))
      throw new SaleValidationError('Please Select Employee Code and Try......');
  }
  if (money(input.chequeAmt) !== 0 && !text(input.bankAc))
    throw new SaleValidationError(DESKTOP_MESSAGES.CHEQUE_WITHOUT_BANK);
  if (money(input.cardAmt) !== 0 && !text(input.cardAc) && !behavior.cardCommissionAdjustment)
    throw new SaleValidationError(DESKTOP_MESSAGES.CARD_WITHOUT_BANK);
  if (!bill.quotation) {
    const date = voucherDate(input.vchDate);
    await assertCompanyTypeAndYearTx(tx, scope, { isNew: !bill.isEdit, date });
    await assertPeriodOpen(tx, scope.tenantId, {
      ledger: { table: 'AC_DATA', lines: [{ CO_CODE: scope.coCode, VCH_DATE: date }] },
    });
  }
  if (!input.acCode) throw new SaleValidationError('Please Insert Party and try');
  if (!lines?.length)
    throw new SaleValidationError('Please Insert Item Value Nat Amount  = 0 and try');
}
