import type { VoucherScope } from '../vouchers/numbering.js';
import { SaleValidationError } from './sales.js';

/**
 * Whether a saved order's lines are already used: issued to a karigar (DESIGN_ISU), tagged (TAG_GEN), sold by tag
 * (TAG_SALE) or adjusted by a later voucher (an SL_ORD_ADJ row other than the order's own '+' advance). The edit and
 * the Tour Order delete refuse all four.
 *
 * B262: the Sales Order delete passes `adjustedBlocks = false`. TR_SALE_ORD.cs:9684-9690 (NextDm) refuses only a
 * reserved tag already in SL_DETL (salesOrderTags.ts assertOrderTagsNotSoldTx), then asks the Yes/No (:9696) and
 * deletes the order with its AC_DATA, ROJ_MEL_DATA and its own SL_ORD_ADJ '+' row (:9700-9745); the sale's '-' row,
 * keyed by the sale, stays. The line flags are still refused here (an open difference, plan row B262).
 */
export async function assertOrderUnconsumedTx(
  tx: any,
  scope: VoucherScope & { coYear: string; coBook: string },
  voucherNo: string,
  adjustedBlocks = true,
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
          OR ${adjustedBlocks ? '' : 'false AND '}EXISTS (SELECT 1 FROM "SL_ORD_ADJ" a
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
