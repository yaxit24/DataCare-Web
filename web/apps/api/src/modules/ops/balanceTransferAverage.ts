import { notStockCorrection } from '../shared/carriedStock.js';
import { dec, vbFormat } from './balanceTransferRules.js';

/**
 * The item average touch the Item Stock carry writes as ITM_TOUCH and multiplies into ITM_FINE (G42).
 *
 * BtnItmStk runs `DC_Main.AvgTouch(MsSysDate, MLc_code)` before it reads ITEM_MAST.AVG_TOUCH (BtmSchm.cs:2931, :2933,
 * :2950-2961). AvgTouch (DC_Main.cs:1694-2010) first zeroes the average columns of every item, group and trade type
 * (:1698-1700) and then rewrites them, so what the carry reads is the touch of the day it runs, not what was stored. No
 * web screen writes ITEM_MAST.AVG_TOUCH, so the stored column is 0 and the carry gave every item a touch and a fine of 0,
 * and the new year opened without its fine weight.
 *
 * The web does not write the closing year (balanceTransfer.ts): it computes the same touch per item here and uses it. The
 * branch is the company's: MsBalanceSheetType is CO_SET_NEW.PROFIT_RPT_TYPE and MsFineStkType is CO_SET.FINE_STK_TYPE, a
 * blank value is 'F' for both (MS_OPNCOMP.cs:1048-1050, :765-767).
 *
 * - `none`     PROFIT_RPT_TYPE 'A' (Amount Wise): AvgTouch averages the rate and returns at :1839, so no touch is set and every
 *              item carries touch 0 and fine 0.
 * - `group`    FINE_STK_TYPE 'G': GroupStockTouch (:2011-2045) sets the touch of an item with stock to its group's MELTING_PRC.
 * - `net`      FINE_STK_TYPE 'N' (:1849-1869): the closing fine x 100 / the closing net weight, 100 when either is zero.
 * - `purchase` any other value: the weighted touch of the purchases (:1871-1904), TR_TYPE 'P' and 'I' rows of a gold or silver
 *              item with KR_FINE and no MRP, KR_FINE x 100 / KR_NWT over the '+' rows, 100 when either sum is zero.
 *
 * The stock is the carry's own year and location, dated up to the day the carry runs (MsSysDate is the working date of the
 * MDI, the shop's today here). A year that itself opened with a carry holds its opening as ITOBL rows (Ac_Stock.cs:11-17:
 * TR_TYPE 'P', '+', KR_NWT = ITM_NWT, KR_FINE = ITM_FINE, no MRP) that count in the average like any purchase; the web does
 * not post them (shared/carriedStock.ts), so they are read from the year's carried ITM_OPBL rows.
 *
 * AVG_TOUCH is stored with `Strings.Format(x, "0.00")`, so the touch is rounded to two places, half away from zero.
 */
export type AverageTouchMode = 'none' | 'purchase' | 'net' | 'group';

const code = (value: unknown, blank: string): string =>
  String(value ?? '')
    .trim()
    .toUpperCase() || blank;

/** The branch of AvgTouch a company with these two settings runs. */
export function averageTouchMode(profitRptType: unknown, fineStkType: unknown): AverageTouchMode {
  if (code(profitRptType, 'F') === 'A') return 'none';
  const stock = code(fineStkType, 'F');
  if (stock === 'G') return 'group';
  if (stock === 'N') return 'net';
  return 'purchase';
}

/** fine x 100 / net weight to two places, or 100 when either is zero (:1862-1868, :1890-1900). */
function weightedTouch(net: unknown, fine: unknown): number {
  const weight = dec(net);
  const metal = dec(fine);
  if (weight.isZero() || metal.isZero()) return 100;
  return vbFormat(metal.times(100).dividedBy(weight), 2);
}

/** The purchases' touch of one item: Σ KR_FINE x 100 / Σ KR_NWT over its '+' rows (:1887-1900). */
export const purchaseTouch = weightedTouch;

/** The net-weight-wise touch of one item: closing fine x 100 / closing net weight (:1849-1869). */
export const netWiseTouch = weightedTouch;

/** GroupStockTouch's touch: the group's MELTING_PRC for an item with stock, otherwise none (:2023-2035). */
export function groupTouch(net: unknown, meltingPrc: unknown): number {
  if (dec(net).isZero() || dec(meltingPrc).isZero()) return 0;
  return vbFormat(meltingPrc, 2);
}

export interface AverageTouchScope {
  tenantId: string;
  coCode: string;
  lcCode: string;
  /** The year being closed. */
  fromYear: string;
  /** The day the carry runs (the desktop's MsSysDate), an ISO date. */
  asOf: string;
}

/** The two company settings that choose the branch, read as the desktop loads them (MS_OPNCOMP.cs:677, :958). */
async function modeTx(tx: any, coCode: string): Promise<AverageTouchMode> {
  const sheet: any[] = await tx.$queryRawUnsafe(
    `SELECT "PROFIT_RPT_TYPE" v FROM "CO_SET_NEW" WHERE "CO_CODE"=$1 LIMIT 1`,
    coCode,
  );
  const stock: any[] = await tx.$queryRawUnsafe(
    `SELECT "FINE_STK_TYPE" v FROM "CO_SET" WHERE "CO_CODE"=$1 LIMIT 1`,
    coCode,
  );
  return averageTouchMode(sheet[0]?.v, stock[0]?.v);
}

/**
 * The year's stock rows AvgTouch reads, as a table expression `( … ) a`: its own MAIN_STOCK rows and the carried item
 * openings (the ITOBL rows the web does not post). `at` names the placeholders: $1 is the tenant and $2 the company in
 * every query; the location, when the query has one, the closing year and the day come after them.
 */
function stockRowsSql(at: { location?: string; year: string }): string {
  const own = `SELECT m."IT_CODE", m."ITM_SIGN", m."ITM_NWT", m."ITM_FINE", m."KR_NWT", m."KR_FINE", m."ITM_MRP",
                      m."TR_TYPE", m."VCH_DATE"
                 FROM "MAIN_STOCK" m
                WHERE m.tenant_id=$1 AND m."CO_CODE"=$2 AND m."CO_YEAR"=${at.year} AND ${notStockCorrection('m')}${
                  at.location ? ` AND m."LC_CODE"=${at.location}` : ''
                }`;
  // Itm_Opbl_Stk (Ac_Stock.cs:11-17): a carried opening is a '+' purchase row with KR_NWT = ITM_NWT, KR_FINE = ITM_FINE and
  // no MRP, dated the day before the year opens, so it is always inside the day the carry runs.
  const carried = `SELECT o."IT_CODE", '+'::text, o."ITM_NWT", o."ITM_FINE", o."ITM_NWT", o."ITM_FINE", 0::numeric, 'P'::text,
                          NULL::date
                     FROM "ITM_OPBL" o
                    WHERE o.tenant_id=$1 AND o."CO_CODE"=$2 AND o."CO_YEAR"=${at.year}${
                      at.location ? ` AND o."LC_CODE"=${at.location}` : ''
                    } AND o."CARRIED_FROM" IS NOT NULL`;
  return `(${own} UNION ALL ${carried}) a`;
}

/**
 * The touch DC_Main.AvgTouch would leave in ITEM_MAST.AVG_TOUCH for each item of the company, by item code. An item the
 * branch sets nothing for is not in the map: its touch is 0, as AvgTouch's zeroing leaves it.
 */
export async function itemAverageTouchTx(
  tx: any,
  scope: AverageTouchScope,
): Promise<Map<string, number>> {
  const mode = await modeTx(tx, scope.coCode);
  const touches = new Map<string, number>();
  if (mode === 'none') return touches;

  if (mode === 'group') {
    // GroupStockTouch has no location: the item's net stock of the company's year, RATE_TYPE not 'P', gold or silver
    // (:2011-2045). A NULL RATE_TYPE counts as not 'P' (the desktop's column default is not NULL).
    // $1 tenant, $2 company, $3 the closing year, $4 the day the carry runs.
    const rows: any[] = await tx.$queryRawUnsafe(
      `SELECT a."IT_CODE" it, g."MELTING_PRC"::text melting,
              coalesce(sum(CASE WHEN a."ITM_SIGN"='+' THEN coalesce(a."ITM_NWT",0) ELSE -coalesce(a."ITM_NWT",0) END),0)::text net
         FROM ${stockRowsSql({ year: '$3' })}
         JOIN "ITEM_MAST" b ON b.tenant_id=$1 AND b."CO_CODE"=$2 AND b."IT_CODE"=a."IT_CODE"
         LEFT JOIN "GROUP_MAST" g ON g.tenant_id=b.tenant_id AND g."CO_CODE"=b."CO_CODE" AND g."GR_CODE"=b."GR_CODE"
        WHERE coalesce(b."RATE_TYPE",'') <> 'P' AND b."IT_TYPE" IN ('G','S')
          AND (a."VCH_DATE" IS NULL OR a."VCH_DATE" <= $4::date)
        GROUP BY a."IT_CODE", g."MELTING_PRC"`,
      scope.tenantId,
      scope.coCode,
      scope.fromYear,
      scope.asOf,
    );
    for (const row of rows) {
      const touch = groupTouch(row.net, row.melting);
      if (touch !== 0) touches.set(String(row.it), touch);
    }
    return touches;
  }

  // $1 tenant, $2 company, $3 location, $4 the closing year, $5 the day the carry runs.
  const binds = [scope.tenantId, scope.coCode, scope.lcCode, scope.fromYear, scope.asOf];
  const stockRows = stockRowsSql({ location: '$3', year: '$4' });

  if (mode === 'net') {
    // The closing net weight and fine of the item up to the day, RATE_TYPE not 'P' (:1849-1869). MsDataType is 'C' in
    // Lite, which adds no DATA_TYPE condition.
    const rows: any[] = await tx.$queryRawUnsafe(
      `SELECT a."IT_CODE" it,
              coalesce(sum(CASE WHEN a."VCH_DATE" IS NULL OR a."VCH_DATE" <= $5::date
                                THEN CASE WHEN a."ITM_SIGN"='+' THEN coalesce(a."ITM_NWT",0) ELSE -coalesce(a."ITM_NWT",0) END
                                ELSE 0 END),0)::text net,
              coalesce(sum(CASE WHEN a."VCH_DATE" IS NULL OR a."VCH_DATE" <= $5::date
                                THEN CASE WHEN a."ITM_SIGN"='+' THEN coalesce(a."ITM_FINE",0) ELSE -coalesce(a."ITM_FINE",0) END
                                ELSE 0 END),0)::text fine
         FROM ${stockRows}
         JOIN "ITEM_MAST" b ON b.tenant_id=$1 AND b."CO_CODE"=$2 AND b."IT_CODE"=a."IT_CODE"
        WHERE coalesce(b."RATE_TYPE",'') <> 'P'
        GROUP BY a."IT_CODE"`,
      ...binds,
    );
    for (const row of rows) touches.set(String(row.it), netWiseTouch(row.net, row.fine));
    return touches;
  }

  // purchase: the '+' purchase rows that carry fine and no MRP, of a gold or silver item (:1871-1904). A NULL KR_FINE is
  // not a fine; a NULL MRP is the column's default 0.
  const rows: any[] = await tx.$queryRawUnsafe(
    `SELECT a."IT_CODE" it,
            coalesce(sum(CASE WHEN a."ITM_SIGN"='+' THEN coalesce(a."KR_NWT",0) ELSE 0 END),0)::text net,
            coalesce(sum(CASE WHEN a."ITM_SIGN"='+' THEN coalesce(a."KR_FINE",0) ELSE 0 END),0)::text fine
       FROM ${stockRows}
       JOIN "ITEM_MAST" b ON b.tenant_id=$1 AND b."CO_CODE"=$2 AND b."IT_CODE"=a."IT_CODE"
      WHERE b."IT_TYPE" IN ('G','S') AND coalesce(a."KR_FINE",0) <> 0 AND coalesce(a."ITM_MRP",0) = 0
        AND (a."VCH_DATE" IS NULL OR a."VCH_DATE" <= $5::date) AND a."TR_TYPE" IN ('P','I')
      GROUP BY a."IT_CODE"`,
    ...binds,
  );
  for (const row of rows) touches.set(String(row.it), purchaseTouch(row.net, row.fine));
  return touches;
}
