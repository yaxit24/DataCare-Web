import { formatDesktopDate, round } from '@datacare/core';
import { withTxBudget } from '../shared/txBudget.js';
import type { VoucherScope } from '../vouchers/numbering.js';
import { completeFinanceScope } from './lifecycle.js';
import { fineJvBookTx } from './fineJv.js';

/** One line of the Fine Jv F1 list (TR_CONTRA.BtnF1_Click in FINE JV mode, TR_CONTRA.cs:3140). */
export interface FineJvListRow {
  vchNo: string;
  /** dd/mm/yyyy (SQL style 103). */
  vchDate: string;
  partyName: string;
  vchDesc: string;
  user: string;
  crFine: number;
  drFine: number;
}

/**
 * B109: the desktop F1 list of Fine Jv Entry. Fine Jv keeps its weight in CR_FINE and DR_FINE and its money columns at 0
 * (TR_CONTRA.cs:2786-2795), so the list sums the fines, as the form's own query does:
 *
 *   SELECT A.VCH_NO, A.VCH_DATE (style 103), B.AC_NAME, A.IT_DESC, A.MAIN_USER, SUM(CR_FINE) CrFineW, SUM(A.DR_FINE) DrFineW
 *   FROM CONTRA_DATA AS A LEFT JOIN AC_MAST AS B ON A.CO_CODE = B.CO_CODE AND A.AC_CODE = B.AC_CODE
 *   WHERE the session's company, location, year and book
 *   GROUP BY A.VCH_NO, A.VCH_DATE, B.AC_NAME, A.IT_DESC, A.MAIN_USER ORDER BY A.VCH_NO   (TR_CONTRA.cs:3140)
 *
 * The help window shows the seven columns Vch No, Vch Date, Party Name, Vch Desc, User, CrFine and DrFine
 * (:3147-3154). The account name is looked up once per row (the location's own account first), so a code that exists at
 * two locations does not double its sums. Only a FINE JV book of the menu's family is listed, as MDI_FORM.cs:8360-8365
 * opens no other.
 */
export async function fineJvF1List(prisma: any, scope: VoucherScope): Promise<FineJvListRow[]> {
  const s = completeFinanceScope(scope);
  return withTxBudget(prisma, s.tenantId, 'read', async (tx: any) => {
    await fineJvBookTx(tx, s);
    const rows: Array<Record<string, any>> = await tx.$queryRawUnsafe(
      `SELECT x."VCH_NO" vch, x."VCH_DATE"::text vd, coalesce(x.party,'') party, coalesce(x."IT_DESC",'') d,
              coalesce(x."MAIN_USER",'') u,
              sum(coalesce(NULLIF(x."CR_FINE"::text,'')::numeric,0))::float8 cr,
              sum(coalesce(NULLIF(x."DR_FINE"::text,'')::numeric,0))::float8 dr
         FROM (
           SELECT a.*, (SELECT m."AC_NAME" FROM "AC_MAST" m
                         WHERE m.tenant_id=a.tenant_id AND m."CO_CODE"=a."CO_CODE" AND m."AC_CODE"=a."AC_CODE"
                         ORDER BY CASE WHEN m."LC_CODE"=a."LC_CODE" THEN 0 ELSE 1 END, m.row_id LIMIT 1) party
             FROM "CONTRA_DATA" a
            WHERE a.tenant_id=$1 AND a."CO_CODE"=$2 AND a."LC_CODE"=$3 AND a."CO_YEAR"=$4 AND a."CO_BOOK"=$5
         ) x
        GROUP BY x."VCH_NO", x."VCH_DATE", x.party, x."IT_DESC", x."MAIN_USER"
        ORDER BY x."VCH_NO", x.party, x."IT_DESC"`,
      s.tenantId,
      s.coCode,
      s.lcCode,
      s.coYear,
      s.coBook,
    );
    return rows.map((r) => ({
      vchNo: String(r.vch ?? ''),
      vchDate: formatDesktopDate(r.vd),
      partyName: String(r.party ?? ''),
      vchDesc: String(r.d ?? ''),
      user: String(r.u ?? ''),
      // FINE JV fines are 0.000 (TR_CONTRA.cs:1509-1512).
      crFine: round(Number(r.cr ?? 0), 3),
      drFine: round(Number(r.dr ?? 0), 3),
    }));
  });
}
