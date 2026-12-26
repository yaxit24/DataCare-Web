import { roundHalfEven, toIsoDate } from '@datacare/core';
import { assertPeriodOpen } from '../posting/posting.js';
import { assertCounterCodes, resolveCounterStockPolicyTx } from '../shared/counterStockPolicy.js';
import { DESKTOP_MESSAGES } from '../shared/desktopMessages.js';
import { assertFiscalDateTx } from '../vouchers/lifecycle.js';
import type { VoucherScope } from '../vouchers/numbering.js';
import { SaleValidationError } from './sales.js';
import { WHOLESALE_MESSAGES } from './wholesaleSaveChecks.js';

/**
 * The save refusals of the desktop Sales Return form (TR_SALE_RTN `BtnSave_Click`), in the desktop's order and with
 * its texts (WP-27, N242, G254; decisions D9-D11 and D14 in orchestration/work/WP-27/cases.md):
 *
 *   1. employee mandatory                 TR_SALE_RTN.cs:12124  (CO_SET.EMP_CODE_MANDATORY = 'Y', blank tEmpCode)
 *   2. defaulter left owing               TR_SALE_RTN.cs:12035-12050, saleReturnReceivedChecks.ts: an exchange on which
 *   3. cash limit                         TR_SALE_RTN.cs:12054-12080  the customer pays (the Received column)
 *   4. cheque amount without its account  TR_SALE_RTN.cs:12195-12202
 *   5. card amount without its account    TR_SALE_RTN.cs:12210-12217
 *   6. company type B, new voucher only   TR_SALE_RTN.cs:12225-12232
 *   7. date outside the open year         TR_SALE_RTN.cs:12255-12262
 *   8. date on or before the lock date    TR_SALE_RTN.cs:12270-12277 (PeriodLockValidationError carries the text)
 *   9. counter code on a received line    TR_SALE_RTN.cs:12321-12347 (CO_SET_NEW.COUNTER_STK = 'Y' only, B16)
 *  10. zero voucher value                 TR_SALE_RTN.cs:12398-12405, checked by the writer
 *  11. no party (a web guard, U100)       the writer, after check 10: the desktop has no such check (its party box opens
 *                                         the help on a blank code), so an empty form is told the item value first
 *
 * Licence expiry (:12113) is not a web concept.
 * Every check runs inside the writer's transaction before any row is written: a refusal rolls the voucher number back.
 */
export const SALE_RETURN_MESSAGES = {
  itemValue: 'Please Insert Item Value and try',
  /** No desktop text: TR_SALE_RTN has no party refusal. The sibling forms' own text for the same condition (U100). */
  party: 'Please Insert Party and try',
  duplicateTag: 'Duplicate Tag No',
  /** The desktop return has no bill discount (TR_SALE_RTN.cs:12627-12631 writes DISC_AMT 0); a web refusal. */
  noDiscount: 'A sales return has no bill discount: TR_SALE_RTN saves DISC_AMT 0',
  alreadyImported: (voucherNo: string) =>
    `This Sales Bill Is All ready Import...In...${voucherNo} You Cant Re Ipmport...Please Select Single Item In Receive Item...`,
} as const;

const text = (value: unknown): string => String(value ?? '').trim();
const amount = (value: unknown): number => {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
};

/** Check 1. */
export async function assertSaleReturnEmployeeTx(
  tx: any,
  scope: VoucherScope,
  empCode: unknown,
): Promise<void> {
  const settings: Array<{ EMP_CODE_MANDATORY: unknown }> = await tx.$queryRawUnsafe(
    `SELECT "EMP_CODE_MANDATORY" FROM "CO_SET" WHERE tenant_id=$1 AND "CO_CODE"::text=$2::text
      ORDER BY row_id LIMIT 1`,
    scope.tenantId,
    scope.coCode,
  );
  if (text(settings[0]?.EMP_CODE_MANDATORY).toUpperCase() === 'Y' && !text(empCode))
    throw new SaleValidationError(WHOLESALE_MESSAGES.employee);
}

/** Checks 4 to 9, once the bill total is known (2 and 3 need it). */
export async function assertSaleReturnSaveTx(
  tx: any,
  scope: VoucherScope,
  input: {
    vchDate: Date;
    chequeAmt?: unknown;
    cardAmt?: unknown;
    bankAc?: unknown;
    /** The card's own account (MSG2_TOTAL[5,5]): the cheque's account does not stand in (TR_SALE_RTN.cs:12113-12120). */
    cardAc?: unknown;
    isNew: boolean;
    /** The received (MSG_PR) lines: RecCode is the item code, Counter the line's TBL_CODE. */
    lines?: Array<{ itCode?: unknown; tblCode?: unknown }>;
  },
): Promise<void> {
  if (amount(input.chequeAmt) !== 0 && !text(input.bankAc))
    throw new SaleValidationError(DESKTOP_MESSAGES.CHEQUE_WITHOUT_BANK);
  if (amount(input.cardAmt) !== 0 && !text(input.cardAc))
    throw new SaleValidationError(DESKTOP_MESSAGES.CARD_WITHOUT_BANK);
  if (input.isNew) {
    const types: Array<{ type: string }> = await tx.$queryRawUnsafe(
      `SELECT DISTINCT upper(btrim(coalesce("CO_TYPE"::text,''))) AS "type" FROM "CO_MAST"
        WHERE tenant_id=$1 AND "CO_CODE"::text=$2::text`,
      scope.tenantId,
      scope.coCode,
    );
    if (types.some((row) => row.type === 'B'))
      throw new SaleValidationError(WHOLESALE_MESSAGES.companyTypeB);
  }
  try {
    await assertFiscalDateTx(
      tx,
      { ...scope, coYear: scope.coYear ?? '' },
      toIsoDate(input.vchDate),
    );
  } catch (error) {
    // A missing or ambiguous YEAR_MAST row keeps its own fail-closed message.
    if (error instanceof Error && /is outside fiscal year/.test(error.message))
      throw new SaleValidationError(WHOLESALE_MESSAGES.outsideYear);
    throw error;
  }
  await assertPeriodOpen(tx, scope.tenantId, {
    ledger: { table: 'AC_DATA', lines: [{ CO_CODE: scope.coCode, VCH_DATE: input.vchDate }] },
  });
  // Check 9 (B16). With counter-wise stock on (DC_Main.MsCntrStk, loaded from CO_SET_NEW.COUNTER_STK,
  // MS_OPNCOMP.cs:952), every received row that has a RecCode (MSG_PR column 1) must carry its Counter (column 4):
  // `MSG_PR[M, 4] = "" & MSG_PR[M, 1] <> ""` refuses with the Tag Entry text (TR_SALE_RTN.cs:12321-12347).
  assertCounterCodes(
    await resolveCounterStockPolicyTx(tx, scope),
    input.lines ?? [],
    DESKTOP_MESSAGES.TAG_COUNTER_MANDATORY,
  );
}

/**
 * Check 10. `nAcCrAmt + nAcDrAmt + num6 = 0` refuses (TR_SALE_RTN.cs:12398-12405): the received grid's and the items-given
 * grid's nets, each rounded to whole rupees (:16385-16386, G202); `num6` is one registration's hallmark term (0). Empty
 * grids total 0 too.
 */
export function assertSaleReturnValue(lineNetTotal: number): void {
  if (roundHalfEven(lineNetTotal, 0) === 0)
    throw new SaleValidationError(SALE_RETURN_MESSAGES.itemValue);
}
