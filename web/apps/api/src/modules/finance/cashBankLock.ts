import { toIsoDate } from '@datacare/core';

/**
 * The company Lock Date (CO_SET.LOCK_DATE) of a Cash/Bank voucher's company as an ISO day, or '' when none is set, it is
 * configured twice, or the text is not a date.
 *
 * The voucher read carries it so the screen can run the desktop's first check of a delete before it asks to confirm:
 * the lock date, then the rights, then "Are You Sure To Delete This Voucher now?" (TR_CASH.cs:3207-3215). Every writer
 * still enforces the lock (posting.assertPeriodOpen) whatever the screen knows, so a blank answer only means the screen
 * has nothing to check. Stored as ISO text, or as month/day/year text as `assertPeriodOpen` also reads it.
 */
export async function lockDateIsoTx(tx: any, tenantId: string, coCode: string): Promise<string> {
  const rows: Array<{ d: unknown }> = await tx.$queryRawUnsafe(
    `SELECT btrim(coalesce("LOCK_DATE"::text,'')) AS d FROM "CO_SET"
      WHERE tenant_id=$1 AND "CO_CODE"::text=$2::text ORDER BY row_id LIMIT 2`,
    tenantId,
    coCode,
  );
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
