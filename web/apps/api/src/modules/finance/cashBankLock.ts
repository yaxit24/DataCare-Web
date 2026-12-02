import { toIsoDate } from '@datacare/core';
import type { Tx } from '@datacare/db';

/**
 * The company Lock Date (CO_SET.LOCK_DATE) of a Cash/Bank voucher's company as an ISO day, or '' when none is set, it is
 * configured twice, or the text is not a date.
 *
 * The voucher read carries it so the screen can run the desktop's first check of a delete before it asks to confirm:
 * the lock date, then the rights, then "Are You Sure To Delete This Voucher now?" (TR_CASH.cs:3207-3215). Every writer
 * still enforces the lock (posting.assertPeriodOpen) whatever the screen knows, so a blank answer only means the screen
 * has nothing to check. Stored as ISO text, or as month/day/year text as `assertPeriodOpen` also reads it.
 */
export async function lockDateIsoTx(tx: Tx, tenantId: string, coCode: string): Promise<string> {
  const rows = await tx.$queryRaw<Array<{ d: unknown }>>`
    SELECT btrim(coalesce("LOCK_DATE"::text,'')) AS d FROM "CO_SET"
     WHERE tenant_id=${tenantId} AND "CO_CODE"::text=${coCode}::text ORDER BY row_id LIMIT 2`;
  if (rows.length !== 1) return '';
  const stored = String(rows[0]!.d ?? '').trim();
  const monthDayYear = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(stored);
  try {
    return toIsoDate(
      monthDayYear
        ? `${monthDayYear[3]}-${monthDayYear[1]!.padStart(2, '0')}-${monthDayYear[2]!.padStart(2, '0')}`
        : stored,
    );
  } catch {
    return '';
  }
}

/**
 * What a Delete needs to know before it asks, as the desktop's DISPLAY_DATA and form load have it (TR_CASH.cs:2765-2766
 * `UsDelete`, :3207 `MsLockDt`): the company Lock Date, and whether the voucher's own USER_DELETE is 'Y' on every header row
 * of it, the override the delete route honours for a user without the form's delete right (saveGuards.voucherRightFlagTx).
 * The screen checks both in the desktop's order and shows the desktop's refusal; the route still decides on the request.
 * A payment saved in the legacy PAY_DATA passes no rows: the route reads the override from CASH_DATA, where it is not.
 */
export async function deleteFactsTx(
  tx: Tx,
  scope: { tenantId: string; coCode: string },
  headerRows: ReadonlyArray<{ USER_DELETE?: unknown }>,
): Promise<{ lockDate: string; userDelete: boolean }> {
  return {
    lockDate: await lockDateIsoTx(tx, scope.tenantId, scope.coCode),
    userDelete:
      headerRows.length > 0 &&
      headerRows.every((row) => String(row.USER_DELETE ?? '').trim() === 'Y'),
  };
}
