import { withTxBudget } from '../shared/txBudget.js';
import type { VoucherScope } from '../vouchers/numbering.js';

/**
 * F1 in the OrdNo cell of a tag row: the order lines given to a karigar under book 051 and not received yet, of every
 * location and year of the company, by issue number and row (TR_PURC.cs:10018). `code` is the order's number.
 */
export function openOrderIssues(
  prisma: any,
  scope: VoucherScope,
  term = '',
): Promise<Record<string, unknown>[]> {
  return withTxBudget(prisma, scope.tenantId, 'read', (tx: any) =>
    tx.$queryRawUnsafe(
      `SELECT btrim(a."ISU_NO") code, coalesce(btrim(a."ISU_AC_NAME"),'') "name", coalesce(btrim(a."DESIGN_NO"),'') design,
              coalesce((SELECT btrim(i."IT_NAME") FROM "ITEM_MAST" i WHERE i.tenant_id=a.tenant_id
                 AND i."CO_CODE"=a."CO_CODE" AND i."IT_CODE"=a."IT_CODE" LIMIT 1),'') "itemName",
              coalesce(btrim(a."ITM_REMARK"),'') remark, coalesce(btrim(a."ITM_SIZE"),'') size,
              coalesce(a."ISU_SRNO",0)::float "srNo", coalesce(btrim(a."ISU_YRCD"),'') "year",
              coalesce(btrim(a."ISU_DBCD"),'') book, coalesce(btrim(a."ISU_AC_CODE"),'') "acCode",
              coalesce(btrim(k."AC_NAME"),'') karigar, coalesce(btrim(k."AC_SHORT"),'') "krCode",
              coalesce(btrim(a."IT_CODE"),'') "itCode", coalesce(btrim(a."ISU_LC_CODE"),'') "lcCode"
         FROM "APR_DETL" a
         LEFT JOIN LATERAL (SELECT c."AC_NAME", c."AC_SHORT" FROM "AC_MAST" c WHERE c.tenant_id=a.tenant_id
              AND c."CO_CODE"=a."CO_CODE" AND c."AC_CODE"=a."AC_CODE" LIMIT 1) k ON true
        WHERE a.tenant_id=$1 AND a."CO_CODE"=$2 AND a."CO_BOOK"='051' AND a."ISU_REC"='N'
          AND coalesce(btrim(a."ISU_NO"),'')<>'' AND a."ISU_NO" ILIKE $3
        ORDER BY a."VCH_NO", a."SR_NO"`,
      scope.tenantId,
      scope.coCode,
      `%${term.trim()}%`,
    ),
  );
}

/**
 * The order behind a tag of the Purchase tag grid (BAR_DETL.ORD_*). The save of the bill marks the karigar issue of that
 * order line as received and the order line as tagged; the delete, and an edit before it writes its rows again, opens
 * both. The rows are found through the bill's own tags, so this runs while they are stored.
 */

/** TR_PURC.cs:13216-13219 with 'Y' at the save, :13467-13470 with 'N' at the delete. */
export async function markTagOrdersTx(
  tx: any,
  scope: VoucherScope,
  vchNo: string,
  flag: 'Y' | 'N',
): Promise<void> {
  const { tenantId, coCode, lcCode, coYear, coBook } = scope;
  const params = [tenantId, coCode, lcCode, coYear, coBook, vchNo];
  await tx.$executeRawUnsafe(
    `UPDATE "APR_DETL" a SET "ISU_REC"='${flag}' FROM "BAR_DETL" b
      WHERE a.tenant_id=$1 AND b.tenant_id=$1 AND b."CO_CODE"=$2 AND b."LC_CODE"=$3
        AND b."CO_YEAR"=$4 AND b."CO_BOOK"=$5 AND b."VCH_NO"=$6 AND a."CO_BOOK"='051'
        AND coalesce(b."ORD_NO",'')<>''
        AND a."CO_CODE"=b."CO_CODE" AND a."LC_CODE"=b."ORD_LC_CODE"
        AND a."ISU_YRCD"=b."ORD_YRCD" AND a."ISU_DBCD"=b."ORD_DBCD"
        AND a."ISU_NO"=b."ORD_NO" AND coalesce(a."ISU_SRNO",0)=coalesce(b."ORD_SRNO",0)`,
    ...params,
  );
  await tx.$executeRawUnsafe(
    `UPDATE "SL_ORD_DETL" o SET "TAG_GEN"='${flag}' FROM "BAR_DETL" b
      WHERE o.tenant_id=$1 AND b.tenant_id=$1 AND b."CO_CODE"=$2 AND b."LC_CODE"=$3
        AND b."CO_YEAR"=$4 AND b."CO_BOOK"=$5 AND b."VCH_NO"=$6
        AND coalesce(b."ORD_NO",'')<>''
        AND o."CO_CODE"=b."CO_CODE" AND o."LC_CODE"=b."ORD_LC_CODE"
        AND o."CO_YEAR"=b."ORD_YRCD" AND o."CO_BOOK"=b."ORD_DBCD"
        AND o."VCH_NO"=b."ORD_NO" AND coalesce(o."OLD_SRNO",0)=coalesce(b."ORD_SRNO",0)`,
    ...params,
  );
}
