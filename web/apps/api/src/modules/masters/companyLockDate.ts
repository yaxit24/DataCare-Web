import { toIsoDate } from '@datacare/core';
import { withTxBudget } from '../shared/txBudget.js';

/**
 * Company Lock Date (B11, G40). The desktop reveals the Lock Date box on a double-click of the form's bottom panel
 * (MS_COMPANY.cs:7266-7271); Enter in it validates the date (DC_Main.SetDate) and runs
 * `UPDATE CO_SET SET LOCK_DATE = '<date>' WHERE CO_CODE = <the open company>` and shows "Lock Date Is Set..."
 * (MS_COMPANY.cs:7253-7264). Every voucher writer then refuses dates on or before it (posting.assertPeriodOpen).
 * Like the desktop this always applies to the session's own company, whichever company the form is showing.
 */
export class CompanyLockDateError extends Error {
  constructor(
    message: string,
    public statusCode = 400,
  ) {
    super(message);
    this.name = 'CompanyLockDateError';
  }
}

export const LOCK_DATE_SET_MESSAGE = 'Lock Date Is Set...';

function validIsoDay(value: unknown): string {
  const raw = String(value ?? '').trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  // DC_Main.SetDate (DC_Main.cs:1561-1680): a month above 12 is "Month Not Valid...", any other impossible day is
  // "Date Not Valid...".
  if (match && Number(match[2]) > 12) throw new CompanyLockDateError('Month Not Valid...');
  if (match) {
    const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
    const parsed = new Date(Date.UTC(year, month - 1, day));
    if (
      parsed.getUTCFullYear() === year &&
      parsed.getUTCMonth() === month - 1 &&
      parsed.getUTCDate() === day
    )
      return raw;
  }
  throw new CompanyLockDateError('Date Not Valid...');
}

export async function getCompanyLockDate(
  prisma: any,
  tenantId: string,
  coCode: string,
): Promise<{ lockDate: string }> {
  const rows: Array<{ d: unknown }> = await withTxBudget(prisma, tenantId, 'read', (tx: any) =>
    tx.$queryRawUnsafe(
      `SELECT btrim(coalesce("LOCK_DATE"::text,'')) AS d FROM "CO_SET"
        WHERE tenant_id=$1 AND "CO_CODE"::text=$2::text ORDER BY row_id`,
      tenantId,
      coCode,
    ),
  );
  return { lockDate: rows.length === 1 ? toIsoDate(rows[0]!.d) || '' : '' };
}

export async function setCompanyLockDate(
  prisma: any,
  tenantId: string,
  coCode: string,
  lockDate: unknown,
): Promise<{ lockDate: string; message: string }> {
  const day = validIsoDay(lockDate);
  const updated = await withTxBudget(
    prisma,
    tenantId,
    'voucher',
    (tx: any) =>
      tx.$executeRawUnsafe(
        `UPDATE "CO_SET" SET "LOCK_DATE"=$3 WHERE tenant_id=$1 AND "CO_CODE"::text=$2::text`,
        tenantId,
        coCode,
        day,
      ) as Promise<number>,
  );
  if (updated !== 1) throw new CompanyLockDateError('Company settings are unavailable', 409);
  return { lockDate: day, message: LOCK_DATE_SET_MESSAGE };
}
