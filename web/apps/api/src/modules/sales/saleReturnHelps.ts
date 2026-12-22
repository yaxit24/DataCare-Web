import type { VoucherScope } from '../vouchers/numbering.js';
import { roundHalfEven } from '@datacare/core';
import { businessToday } from '../shared/businessClock.js';
import { employeeForUserTx } from '../purchase/purchaseBookRules.js';

/** What the Sales Return form reads when it opens and in its bill help (NextDm TR_SALE_RTN.cs). */

/** The two grids' COL_MAST setups: the top grid reads 'SALES' (:5930-5945), "Receive Item" 'SALES RETURNE' (:3734-3748). */
export const RETURN_GRID_BOOKS = { given: 'SALES', received: 'SALES RETURNE' } as const;

export interface GridColumnSetup {
  /** The caption the form gives the column (COL_NAME). */
  name: string;
  /** COL_NEW_NAME, the caption shown instead. */
  caption: string;
  /** YES_NO 'N': the column has no width. */
  hidden: boolean;
}

export async function gridColumnSetupTx(
  tx: any,
  scope: Pick<VoucherScope, 'tenantId' | 'coCode'>,
  book: string,
): Promise<GridColumnSetup[]> {
  const rows: Array<{ name: unknown; caption: unknown; shown: unknown }> = await tx.$queryRawUnsafe(
    `SELECT "COL_NAME" AS name,"COL_NEW_NAME" AS caption,"YES_NO" AS shown FROM "COL_MAST"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND upper(btrim("BOOK_NAME"))=$3 ORDER BY "COL_NAME"`,
    scope.tenantId,
    scope.coCode,
    book,
  );
  return rows.map((row) => ({
    name: String(row.name ?? '').trim(),
    caption: String(row.caption ?? '').trim(),
    hidden:
      String(row.shown ?? '')
        .trim()
        .toUpperCase() === 'N',
  }));
}

/** Whether the "Receive Item" grid shows its Fine column; Lite's installer setup hides it. */
export async function returnFineShownTx(
  tx: any,
  scope: Pick<VoucherScope, 'tenantId' | 'coCode'>,
): Promise<boolean> {
  const setup = await gridColumnSetupTx(tx, scope, RETURN_GRID_BOOKS.received);
  return !setup.some((column) => column.hidden && column.name.toUpperCase() === 'FINE');
}

export async function saleReturnEntryHelpsTx(
  tx: any,
  scope: VoucherScope,
  user: string,
): Promise<{
  employee: { empCode: string; empName: string } | null;
  givenColumns: GridColumnSetup[];
  receivedColumns: GridColumnSetup[];
}> {
  return {
    // EMP_AS_USER: a new voucher opens with the logged-in user's employee (:9978-9980).
    employee: await employeeForUserTx(tx, scope, user),
    givenColumns: await gridColumnSetupTx(tx, scope, RETURN_GRID_BOOKS.given),
    receivedColumns: await gridColumnSetupTx(tx, scope, RETURN_GRID_BOOKS.received),
  };
}

/**
 * BtnIsuNo_Click (:16585-16604): every sales bill of the location, of every year and book, in date order and the
 * highest number first within a day. The pick gives the number, the year and the book.
 */
export async function returnBillsTx(tx: any, scope: VoucherScope): Promise<unknown[]> {
  return tx.$queryRawUnsafe(
    `SELECT a."VCH_NO" AS "vchNo",to_char(a."VCH_DATE",'DD/MM/YYYY') AS "vchDate",
            coalesce(a."AC_NAME",'') AS "partyName",coalesce(b."BOOK_NAME",'') AS "book",
            coalesce(a."TOT_AMT",0)::float AS "billAmt",a."CO_YEAR" AS "year",a."CO_BOOK" AS "coBook"
       FROM "SL_DATA" a JOIN "BOOK_DATA" b ON b.tenant_id=a.tenant_id AND b."CO_CODE"=a."CO_CODE"
        AND b."LC_CODE"=a."LC_CODE" AND b."CO_BOOK"=a."CO_BOOK"
      WHERE a.tenant_id=$1 AND a."CO_CODE"=$2 AND a."LC_CODE"=$3 AND b."MAIN_BOOK"='SALES'
      ORDER BY a."VCH_DATE",a."VCH_NO" DESC`,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
  );
}

/**
 * The rate of a tag handed out that has neither ITM_RATE nor MRP (:8855-8943): the group's GR_RATE on the voucher date,
 * else today's, by the item's rate type. G is GR_RATE / 10 at two places, K is GR_RATE / 10 at none (the Sales form
 * multiplies there, TR_SALE.cs:12568), 1 is GR_RATE at none. `null` leaves the cell blank.
 */
export async function tagDayRateTx(
  tx: any,
  scope: VoucherScope,
  tag: { tagNo: string; vchSrno: number; vchDate: string },
): Promise<number | null> {
  const [row]: Array<{ kind: unknown; rate: unknown; day_rate: unknown; mrp: unknown }> =
    await tx.$queryRawUnsafe(
      `SELECT i."RATE_TYPE" AS kind,coalesce(a."ITM_RATE",0)::float AS rate,coalesce(a."ITM_MRP",0)::float AS mrp,
              (SELECT r."GR_RATE"::float FROM "RATE_MAST" r
                WHERE r.tenant_id=a.tenant_id AND r."CO_CODE"=a."CO_CODE" AND r."LC_CODE"=a."LC_CODE"
                  AND r."GR_CODE"=i."GR_CODE" AND r."VCH_DATE"::date IN ($6::date,$7::date)
                ORDER BY (r."VCH_DATE"::date=$6::date) DESC,r."SR_NO" LIMIT 1) AS day_rate
         FROM "BAR_DETL" a JOIN "ITEM_MAST" i ON i.tenant_id=a.tenant_id AND i."CO_CODE"=a."CO_CODE"
          AND i."IT_CODE"=a."IT_CODE"
        WHERE a.tenant_id=$1 AND a."CO_CODE"=$2 AND a."LC_CODE"=$3 AND a."TAG_NO"=$4
          AND coalesce(a."VCH_SRNO",0)=$5 LIMIT 1`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      tag.tagNo,
      tag.vchSrno,
      tag.vchDate,
      businessToday(),
    );
  const rate = Number(row?.day_rate ?? 0);
  if (!row || Number(row.rate) !== 0 || Number(row.mrp) !== 0 || !(rate > 0)) return null;
  switch (String(row.kind ?? '').trim()) {
    case 'G':
      return roundHalfEven(rate / 10, 2);
    case 'K':
      return roundHalfEven(rate / 10, 0);
    case '1':
      return roundHalfEven(rate, 0);
    default:
      return null;
  }
}
