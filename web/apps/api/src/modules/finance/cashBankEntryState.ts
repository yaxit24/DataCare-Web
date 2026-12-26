import { round } from '@datacare/core';
import { businessWallClock } from '../shared/businessClock.js';
import { resolveBookSlotAccountTx } from '../shared/postingAccounts.js';
import { withTxBudget } from '../shared/txBudget.js';
import type { VoucherScope } from '../vouchers/numbering.js';
import { completeFinanceScope } from './lifecycle.js';
import { employeeForUserTx } from '../purchase/purchaseBookRules.js';

/**
 * What a blank Cash/Bank form opens with (TR_CASH CLEAR_DATA, TR_CASH.cs:2605-2738), which runs when the form opens and
 * after every save, delete and New: the clock in the Time box and the book balance label.
 *
 * - `time` is `mTime`, the shop's clock now as "HH:mm:ss" (:2624). Save writes `VCH_TIME = mVchDate.Text + " " + mTime.Text`
 *   on every row (:3048), so what the header shows is what the voucher stores: a create carries the clock back as `vchTime`
 *   (`entryVoucherTime`, contraEntryClock.ts, which the Contra screens use for the same rule), and a saved voucher is shown
 *   with the clock it was saved with (:2763). The web server is the one clock (B37, B41), so the form asks it instead of
 *   reading the browser's.
 * - `bookAcCode` is the account of the book's BOOK_DETL slot 1 (:2693) and `bookBalance` the sum of `CR_AMT - DR_AMT` of its
 *   AC_DATA rows of this company and year whose ENTRY_TIME is before now, of this location unless the company shows the
 *   accounts of every branch (CO_SET_NEW.BRANCH_ALL_AC_SHOW = 'Y', the desktop's MsAllBranchAcShow), and of the session's
 *   data type (:2694-2708), rounded as the desktop writes a figure, `Format(x, "0.00")`. Cr is positive: the label says "Cr
 *   Balance" above zero and "Dr Balance" below it (:2715-2727). A book with no slot 1 account has none (the label stays
 *   ": Amt", :2666).
 */
export interface CashBankEntryState {
  coBook: string;
  time: string;
  bookAcCode: string;
  bookBalance: number;
  /** The user's own employee when CO_SET_NEW.EMP_AS_USER is Y (:2669-2672), else blank. */
  employee: string;
}

export async function cashBankEntryState(
  prisma: any,
  input: VoucherScope & { dataType?: string; user?: string },
  instant?: Date,
): Promise<CashBankEntryState> {
  const scope = completeFinanceScope(input);
  const now = businessWallClock(instant);
  const type = input.dataType === 'A' || input.dataType === 'B' ? input.dataType : 'C';
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    // A missing, blank or doubled slot 1 is a book the voucher cannot post to: the label has nothing to sum.
    const bookAcCode = await resolveBookSlotAccountTx(tx, scope, 'cash-settlement', 1).catch(
      () => '',
    );
    const employee = (await employeeForUserTx(tx, scope, input.user ?? ''))?.empCode ?? '';
    const state = { coBook: scope.coBook, time: now.seconds, bookAcCode, bookBalance: 0, employee };
    if (!bookAcCode) return state;
    const setting: Array<{ all: string | null }> = await tx.$queryRawUnsafe(
      `SELECT "BRANCH_ALL_AC_SHOW" "all" FROM "CO_SET_NEW" WHERE tenant_id=$1 AND "CO_CODE"=$2 LIMIT 1`,
      scope.tenantId,
      scope.coCode,
    );
    const allBranches = String(setting[0]?.all ?? '').trim() === 'Y';
    const sum: Array<{ amount: unknown }> = await tx.$queryRawUnsafe(
      `SELECT coalesce(sum(coalesce(NULLIF("CR_AMT"::text,'')::numeric,0) - coalesce(NULLIF("DR_AMT"::text,'')::numeric,0)),0)::float8 amount
         FROM "AC_DATA"
        WHERE tenant_id=$1 AND "CO_CODE"=$2 AND ($3::boolean OR "LC_CODE"=$4) AND "CO_YEAR"=$5 AND "AC_CODE"=$6
          AND "ENTRY_TIME" < $7::timestamp AND ($8='C' OR "DATA_TYPE"=$8)`,
      scope.tenantId,
      scope.coCode,
      allBranches,
      scope.lcCode,
      scope.coYear,
      bookAcCode,
      // The shop's clock now to the millisecond: an entry committed a moment ago is before it (acBalance.ts).
      `${now.date} ${now.time}`,
      type,
    );
    return { ...state, bookBalance: round(Number(sum[0]?.amount ?? 0), 2) };
  });
}
