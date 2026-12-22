import type { VoucherScope } from '../vouchers/numbering.js';
import { SaleValidationError } from './sales.js';

/**
 * Whether a saved Tour Order's lines are already used: issued to a karigar (DESIGN_ISU), tagged (TAG_GEN), sold by tag
 * (TAG_SALE) or adjusted by a later voucher (an SL_ORD_ADJ row other than the order's own '+' advance). The Tour Order
 * edit and delete refuse all four.
 *
 * B262 / B264: a Sales Order never comes here. The desktop's BtnSave_Click (TR_SALE_ORD.cs:8925-9650, NextDm) checks
 * neither the flags nor SL_ORD_ADJ before it rewrites the order, and its delete (:9654-9746) refuses only a reserved
 * tag already in SL_DETL (salesOrderTags.ts assertOrderTagsNotSoldTx). What each leaves behind is as on the desktop:
 * - The save writes the flags back from the grid (cols 66-68, loaded at :8735-8737) and rewrites only the order's own
 *   '+' SL_ORD_ADJ row (:9475), so the sale's '-' row and the sold / tagged / issued marks stay.
 * - The delete takes the order's rows by its own key; the later voucher keeps its rows, and its own edit or delete then
 *   finds no SL_ORD_DETL row to unmark. A sale that is edited afterwards keeps its '-' row (saleResiduals.ts).
 */
export async function assertOrderUnconsumedTx(
  tx: any,
  scope: VoucherScope & { coYear: string; coBook: string },
  voucherNo: string,
): Promise<void> {
  // ORD_* identify the source order; the allocation row's own book/year/location identify
  // the later settlement voucher. A missing legacy dimension is unknown, so it can still
  // block a possible match. An explicitly different dimension must not block another order
  // merely because voucher numbers are reused across books, financial years or branches.
  // A '+' row is the order's own advance (TR_SALE_ORD.cs:9503), not a use of it: the desktop counts only '-' rows as
  // adjusted (AdjAmtR, :10092), so the '+' row alone never blocks.
  const blocked: any[] = await tx.$queryRawUnsafe(
    `SELECT 1 FROM "SL_ORD_DETL" d
      WHERE d.tenant_id=$1 AND d."CO_CODE"=$2 AND d."LC_CODE"=$3
        AND d."CO_YEAR"=$4 AND d."CO_BOOK"=$5 AND d."VCH_NO"=$6
        AND (coalesce(d."TAG_SALE",'N')='Y' OR coalesce(d."TAG_GEN",'N')='Y'
          OR coalesce(d."DESIGN_ISU",'N')='Y'
          OR EXISTS (SELECT 1 FROM "SL_ORD_ADJ" a
            WHERE a.tenant_id=d.tenant_id AND a."CO_CODE"=d."CO_CODE"
              AND a."ORD_NO"=d."VCH_NO"
              AND coalesce(a."ORD_SIGN",'')<>'+'
              AND (nullif(trim(a."ORD_LC"),'') IS NULL OR trim(a."ORD_LC")=d."LC_CODE")
              AND (nullif(trim(a."ORD_YRCD"),'') IS NULL OR trim(a."ORD_YRCD")=d."CO_YEAR")
              AND (nullif(trim(a."ORD_DBCD"),'') IS NULL OR trim(a."ORD_DBCD")=d."CO_BOOK")))
      LIMIT 1 FOR UPDATE OF d`,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
    scope.coYear,
    scope.coBook,
    voucherNo,
  );
  if (blocked.length)
    throw new SaleValidationError(
      'sales order cannot be edited — it has already been issued, tagged, delivered, or adjusted',
    );
}
