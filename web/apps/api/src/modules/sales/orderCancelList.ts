import { formatDesktopDate, round } from '@datacare/core';
import { withTxBudget } from '../shared/txBudget.js';
import type { VoucherScope } from '../vouchers/numbering.js';

/** One line of the Order Cancel F1 list (TR_SL_ORD_ADJ.BtnF1_Click, TR_SL_ORD_ADJ.cs:3885-3901). */
export interface OrderCancelListRow {
  vchNo: string;
  /** dd/mm/yyyy (SQL style 103). */
  vchDate: string;
  partyName: string;
  vchDesc: string;
  user: string;
  ordAmt: number;
  paidAmt: number;
}

export class OrderCancelListScopeError extends Error {
  readonly statusCode = 400;
  constructor() {
    super('order-cancel list needs the company, location, year and book of the session');
    this.name = 'OrderCancelListScopeError';
  }
}

/**
 * The desktop F1 list: the book's SL_ORD_ADJ rows of the open year, one line per voucher, party, description and user,
 * with the sums of ORD_AMT and PAID_AMT (`GROUP BY A.VCH_NO,A.VCH_DATE,A.AC_NAME,A.IT_DESC,A.MAIN_USER`), followed in
 * voucher order by the vouchers that hold order tags (APR_DETL rows of the book, described "Order Tag", with no
 * amounts; the party name comes from AC_MAST). The desktop joins AC_MAST on company and code only, so a code that
 * exists at two locations would double the sums; the name is looked up once per row here (location first).
 */
export async function orderCancelF1List(
  prisma: any,
  scope: VoucherScope,
): Promise<OrderCancelListRow[]> {
  if (!scope.coCode || !scope.lcCode || !scope.coYear || !scope.coBook)
    throw new OrderCancelListScopeError();
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    const rows: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
      `SELECT x.vch, x.vd, x.party, x.d, x.u, x.ord, x.paid
         FROM (
           SELECT a."VCH_NO" vch, a."VCH_DATE"::text vd, coalesce(a."AC_NAME",'') party,
                  coalesce(a."IT_DESC",'') d, coalesce(a."MAIN_USER",'') u,
                  sum(coalesce(NULLIF(a."ORD_AMT"::text,'')::numeric,0))::float8 ord,
                  sum(coalesce(NULLIF(a."PAID_AMT"::text,'')::numeric,0))::float8 paid, 0 part
             FROM "SL_ORD_ADJ" a
            WHERE a.tenant_id=$1 AND a."CO_CODE"=$2 AND a."LC_CODE"=$3 AND a."CO_YEAR"=$4 AND a."CO_BOOK"=$5
            GROUP BY a."VCH_NO", a."VCH_DATE", a."AC_NAME", a."IT_DESC", a."MAIN_USER"
           UNION ALL
           SELECT t.vch, t.vd, t.party, 'Order Tag', t.u, 0::float8, 0::float8, 1
             FROM (SELECT d."VCH_NO" vch, d."VCH_DATE"::text vd, coalesce(d."MAIN_USER",'') u,
                          coalesce((SELECT m."AC_NAME" FROM "AC_MAST" m
                                     WHERE m.tenant_id=d.tenant_id AND m."CO_CODE"=d."CO_CODE" AND m."AC_CODE"=d."AC_CODE"
                                     ORDER BY CASE WHEN m."LC_CODE"=d."LC_CODE" THEN 0 ELSE 1 END, m.row_id LIMIT 1),'') party
                     FROM "APR_DETL" d
                    WHERE d.tenant_id=$1 AND d."CO_CODE"=$2 AND d."LC_CODE"=$3 AND d."CO_YEAR"=$4 AND d."CO_BOOK"=$5) t
            GROUP BY t.vch, t.vd, t.party, t.u
         ) x
        ORDER BY x.vch, x.part, x.party, x.d`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      scope.coYear,
      scope.coBook,
    );
    return rows.map((r) => ({
      vchNo: String(r.vch ?? ''),
      vchDate: formatDesktopDate(r.vd as string),
      partyName: String(r.party ?? ''),
      vchDesc: String(r.d ?? ''),
      user: String(r.u ?? ''),
      ordAmt: round(Number(r.ord ?? 0), 2),
      paidAmt: round(Number(r.paid ?? 0), 2),
    }));
  });
}
