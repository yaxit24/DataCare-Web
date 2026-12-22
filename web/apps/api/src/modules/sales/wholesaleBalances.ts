import { round } from '@datacare/core';
import type { VoucherScope } from '../vouchers/numbering.js';
import type { WholesaleBalances } from './wholesaleSaleBill.js';

/**
 * The balances TR_WH_SALE prints (`OpAmt` / `ClAmt`, `OpGold` / `ClGold`, `OpSilver` / `ClSilver`,
 * TR_WH_SALE.cs:13773-13778): `DC_Main.MsAcBal(party, voucher date + time)` (:12317, :13430; DC_Main.cs:1451-1475).
 *
 * Both figures read the party's AC_DATA of this company, location and year, restricted to the session's data type
 * unless it is C. Opening is every row entered before the voucher's own time, closing every row up to it, so a
 * reprint of an old bill never moves with later vouchers. The carried opening rows of the year belong to it
 * (shared/carriedOpening.ts).
 *
 * The voucher's own legs are known by their key as well as by their time: vouchers posted before AC_DATA carried the
 * voucher time hold the bare date there, which would put a voucher into its own opening.
 *
 * `amount` is debit minus credit, as the bill layouts read it (the desktop sums CR_AMT - DR_AMT and labels it the
 * other way round); the fine is signed, `+` positive.
 */
export async function wholesaleBalancesTx(
  tx: any,
  scope: VoucherScope & { dataType?: string },
  voucherNo: string,
  acCode: string,
): Promise<WholesaleBalances> {
  const type = scope.dataType === 'A' || scope.dataType === 'B' ? scope.dataType : 'C';
  const [row] = await tx.$queryRawUnsafe(
    `WITH voucher AS (
       SELECT coalesce("VCH_TIME","VCH_DATE"::timestamp) AS at FROM "RATE_CUT_DATA"
        WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4 AND "CO_BOOK"=$5 AND "VCH_NO"=$6
        ORDER BY row_id LIMIT 1
     ), legs AS (
       SELECT coalesce(a."DR_AMT",0)-coalesce(a."CR_AMT",0) AS amount,
              CASE WHEN a."SIGN"='+' THEN 1 ELSE -1 END * coalesce(a."FINE_WT",0) AS fine,
              a."IT_TYPE" AS metal,
              (a."CO_BOOK"=$5 AND a."VCH_NO"=$6) AS own,
              coalesce(a."ENTRY_TIME",a."VCH_DATE"::timestamp) AS entered, v.at
         FROM "AC_DATA" a CROSS JOIN voucher v
        WHERE a.tenant_id=$1 AND a."CO_CODE"=$2 AND a."LC_CODE"=$3 AND a."CO_YEAR"=$4 AND a."AC_CODE"=$7
          AND ($8='C' OR a."DATA_TYPE"=$8)
     )
     SELECT coalesce(sum(amount) FILTER (WHERE entered<at AND NOT own),0)::float8 AS op_amount,
            coalesce(sum(fine) FILTER (WHERE entered<at AND NOT own AND metal='G'),0)::float8 AS op_gold,
            coalesce(sum(fine) FILTER (WHERE entered<at AND NOT own AND metal='S'),0)::float8 AS op_silver,
            coalesce(sum(amount) FILTER (WHERE entered<=at OR own),0)::float8 AS cl_amount,
            coalesce(sum(fine) FILTER (WHERE (entered<=at OR own) AND metal='G'),0)::float8 AS cl_gold,
            coalesce(sum(fine) FILTER (WHERE (entered<=at OR own) AND metal='S'),0)::float8 AS cl_silver
       FROM legs`,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
    scope.coYear,
    scope.coBook,
    voucherNo,
    acCode,
    type,
  );
  // CO_SET_NEW.SILVER_THREE_DIGIT 'Y' prints silver "0.000", anything else "0.00" (:13777-13778, UT_SETTING_MAIN.cs:9381).
  const [company] = await tx.$queryRawUnsafe(
    `SELECT upper(btrim(coalesce("SILVER_THREE_DIGIT"::text,''))) AS digits FROM "CO_SET_NEW"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 LIMIT 1`,
    scope.tenantId,
    scope.coCode,
  );
  const silverDigits = company?.digits === 'Y' ? 3 : 2;
  const side = (prefix: 'op' | 'cl') => ({
    amount: round(Number(row?.[`${prefix}_amount`] ?? 0), 2),
    gold: round(Number(row?.[`${prefix}_gold`] ?? 0), 3),
    silver: round(Number(row?.[`${prefix}_silver`] ?? 0), silverDigits),
  });
  return { opening: side('op'), closing: side('cl'), silverDigits };
}
