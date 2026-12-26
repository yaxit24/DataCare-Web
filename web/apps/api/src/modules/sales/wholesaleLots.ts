import { round } from '@datacare/core';
import { withTxBudget } from '../shared/txBudget.js';
import type { VoucherScope } from '../vouchers/numbering.js';

const t = (value: unknown): string => String(value ?? '').trim();
const n = (value: unknown): number => Number(value ?? 0) || 0;

export interface WholesaleLot {
  itemLot: string;
  itCode: string;
  itemName: string;
  grossWt: number;
}

/**
 * The ItmLot cell of a Wh Sales issue row, on a company with ITM_WITH_LOT_STK = Y (TR_WH_SALE.cs:11005-11056; WHS-074).
 * A lot with loose stock left (TAG_NO 'N', the voucher's item type) answers its gross weight, which the row takes as GrWt and
 * NetWt. Any other text answers the list of lots with their stock, by lot and item name; that list has no stock condition.
 */
export function wholesaleLots(
  prisma: any,
  scope: Pick<VoucherScope, 'tenantId' | 'coCode' | 'lcCode'>,
  query: { lotOf?: string; itType?: string },
): Promise<{ grossWt: number | null; lots: WholesaleLot[] }> {
  const lot = t(query.lotOf);
  const itType = t(query.itType).toUpperCase().slice(0, 1);
  const source = `FROM "MAIN_STOCK" a
       LEFT JOIN "ITEM_MAST" b ON b.tenant_id=a.tenant_id AND b."CO_CODE"=a."CO_CODE" AND b."IT_CODE"=a."IT_CODE"
      WHERE a.tenant_id=$1 AND a."CO_CODE"=$2 AND a."LC_CODE"=$3 AND a."TAG_NO"='N' AND coalesce(a."ITM_LOT",'')<>''
        AND b."IT_TYPE"=$4`;
  const weight = `sum(CASE WHEN a."ITM_SIGN"='+' THEN coalesce(a."ITM_GWT",0) ELSE -coalesce(a."ITM_GWT",0) END)`;
  const args = [scope.tenantId, scope.coCode, scope.lcCode, itType];
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    if (lot) {
      const known: Array<{ weight: unknown }> = await tx.$queryRawUnsafe(
        `SELECT ${weight}::float8 AS weight ${source} AND a."ITM_LOT"=$5 GROUP BY a."ITM_LOT" HAVING ${weight}>0`,
        ...args,
        lot,
      );
      if (known.length) return { grossWt: round(n(known[0]!.weight), 3), lots: [] };
    }
    const rows: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
      `SELECT a."ITM_LOT" AS lot,a."IT_CODE" AS code,b."IT_NAME" AS name,${weight}::float8 AS weight
         ${source} GROUP BY a."ITM_LOT",a."IT_CODE",b."IT_NAME" ORDER BY a."ITM_LOT",b."IT_NAME"`,
      ...args,
    );
    return {
      grossWt: null,
      lots: rows.map((row) => ({
        itemLot: t(row.lot),
        itCode: t(row.code),
        itemName: t(row.name),
        grossWt: round(n(row.weight), 3),
      })),
    };
  });
}
