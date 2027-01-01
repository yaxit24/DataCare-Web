import { APP_NAME } from '@datacare/core';
import type { PrismaClient } from '@datacare/db';
import { businessNow } from '../shared/businessClock.js';
import { withTxBudget } from '../shared/txBudget.js';

const two = (value: number): string => String(value).padStart(2, '0');

export interface BackupFilenameInput {
  fiscalYear: string;
  companyType?: string | null;
  now?: Date;
}

/**
 * Reproduce UT_BKP.cs:1216-1248, whose name starts with "Next", under the web app's own name, without accepting a browser path or other request input.
 * The day and hour are the shop's (shared/businessClock.ts), matching desktop DateAndTime.Now, whatever zone the server
 * runs in (B454); the suggestion stays stable for the whole hour. The ending says what the file is: lines of JSON, packed (B275).
 */
export function buildBackupFilename({
  fiscalYear,
  companyType,
  now = new Date(),
}: BackupFilenameInput): string {
  const year = fiscalYear.match(/\d{4}/)?.[0];
  if (!year) throw new Error('authenticated fiscal year is required for a backup filename');
  const type = (companyType ?? '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24);
  const clock = businessNow(now); // its UTC parts are the shop's clock
  const stamp = `${two(clock.getUTCDate())}${two(clock.getUTCMonth() + 1)}${two(
    clock.getUTCFullYear() % 100,
  )}_${two(clock.getUTCHours())}`;
  return `${APP_NAME}${year.slice(-2)}${type ? `_${type}` : ''}_${stamp}.json.gz`;
}

/** Read the selected company's persisted type. Ambiguous or blank values deliberately omit the segment. */
export async function loadBackupCompanyType(
  prisma: PrismaClient,
  tenantId: string,
  companyCode: string,
): Promise<string | undefined> {
  return withTxBudget(prisma, tenantId, 'read', async (tx) => {
    const rows = await tx.$queryRawUnsafe<Array<{ type: string }>>(
      `SELECT DISTINCT upper(btrim("CO_TYPE")) AS type
         FROM "CO_MAST"
        WHERE tenant_id=$1 AND "CO_CODE"::text=$2::text
          AND NULLIF(btrim("CO_TYPE"),'') IS NOT NULL`,
      tenantId,
      companyCode,
    );
    return rows.length === 1 ? rows[0]?.type : undefined;
  });
}
