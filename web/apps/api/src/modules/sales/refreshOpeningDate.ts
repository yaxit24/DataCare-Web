import { toIsoDate } from '@datacare/core';
import type { RefreshVoucherScope } from '../finance/contraRefresh.js';

/**
 * The year's opening date as AcRefresh filters on it: `MOp_dt` is YEAR_MAST.OP_DATE of the open year
 * (MS_OPNCOMP.cs), and every Order_Ledr leg (Ac_Ledr.cs:30-57) and every Order_Rojmel, Order_Adj_Rojmel,
 * Wh_Sales_Rojmel and Wh_Sales_Rtn_Rojmel insert (Ac_Rojmel.cs:9-26, :221-335, :392-400) requires
 * `A.VCH_DATE >= MOp_dt`. A voucher dated before it gets no rows from those statements. `null` when the year has no
 * single opening date: the caller reports the voucher unverified rather than guessing.
 */
export async function openingDateTx(tx: any, scope: RefreshVoucherScope): Promise<string | null> {
  const rows: Array<{ d: string | null }> = await tx.$queryRawUnsafe(
    `SELECT "OP_DATE"::date::text AS d FROM "YEAR_MAST"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "CO_YEAR"=$3`,
    scope.tenantId,
    scope.coCode,
    scope.coYear,
  );
  const dates = [...new Set(rows.map((r) => r.d).filter((d): d is string => !!d))];
  return dates.length === 1 ? dates[0]! : null;
}

/** True when the stored voucher date (VCH_DATE::text) is on or after the opening date. */
export function onOrAfterOpening(vchDate: unknown, opening: string): boolean {
  return toIsoDate(vchDate as string) >= opening;
}
