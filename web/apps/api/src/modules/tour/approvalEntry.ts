import { text } from '../finance/lifecycle.js';
import { employeeForUserTx } from '../purchase/purchaseBookRules.js';
import { gridColumnSetupTx, type GridColumnSetup } from '../sales/saleReturnHelps.js';
import { withTxBudget } from '../shared/txBudget.js';
import type { VoucherScope } from '../vouchers/numbering.js';
import {
  completeApprovalScope,
  type ApprovalKind,
  type ApprovalRow as Row,
} from './approvalTypes.js';
import { approvalBookTx } from './approvalVoucher.js';

/** What the Approval Isu / Approval Rtn form reads when it opens. */
export interface ApprovalEntryHelps {
  /** The user's own employee of a new voucher when CO_SET_NEW.EMP_AS_USER is Y (TR_APR_ISU.cs:5754-5758). */
  employee: { empCode: string; empName: string } | null;
  /** COL_MAST 'APR_DETL' for the item grid (:3287-3311) and 'TAG_IDTL' for the stone grid (:2505-2523). */
  columns: GridColumnSetup[];
  stoneColumns: GridColumnSetup[];
}

export async function approvalEntryHelps(
  prisma: any,
  scopeInput: VoucherScope,
  kind: ApprovalKind,
  user: string,
): Promise<ApprovalEntryHelps> {
  const scope = completeApprovalScope(scopeInput);
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    await approvalBookTx(tx, scope, kind);
    return {
      employee: await employeeForUserTx(tx, scope, user),
      columns: await gridColumnSetupTx(tx, scope, 'APR_DETL'),
      stoneColumns: await gridColumnSetupTx(tx, scope, 'TAG_IDTL'),
    };
  });
}

export interface ApprovalDesignRow {
  designNo: string;
  bookName: string;
  product: string;
  size: string;
  karigar: string;
  grossWt: number;
  touch: number;
  westPct: number;
  labourPct: number;
  labourRate: number;
  imageId: string;
}

/**
 * F1 in the Design cell (TEXT_ENTRY_KeyDown, TR_APR_ISU.cs:4403-4473): the designs of the row item's product
 * (DESIGN_DETL with ITEM_MAST on PR_CODE), by design book, number and line.
 */
export async function approvalDesignHelp(
  prisma: any,
  scopeInput: VoucherScope,
  kind: ApprovalKind,
  itCode: string,
): Promise<ApprovalDesignRow[]> {
  const scope = completeApprovalScope(scopeInput);
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    await approvalBookTx(tx, scope, kind);
    const rows: Row[] = await tx.$queryRawUnsafe(
      `SELECT a."DESIGN_NO" design,a."BOOK_NAME" book,b."PR_NAME" product,a."ITM_SIZE" size,a."KR_NAME" kr,
              coalesce(a."ITM_GWT",0)::float8 gwt,coalesce(a."ITM_TOUCH",0)::float8 touch,
              coalesce(a."ITM_WEST_PRC",0)::float8 west,coalesce(a."LBR_PRC",0)::float8 lbrprc,
              coalesce(a."LBR_RATE",0)::float8 lbrrate,a."DESIGN_IMG_ID" img
         FROM "DESIGN_DETL" a
         JOIN "ITEM_MAST" c ON c.tenant_id=a.tenant_id AND c."CO_CODE"=a."CO_CODE" AND c."PR_CODE"=a."PR_CODE"
         LEFT JOIN "PRODUCT_MAST" b ON b.tenant_id=a.tenant_id AND b."CO_CODE"=a."CO_CODE"
          AND b."PR_CODE"=a."PR_CODE"
        WHERE a.tenant_id=$1 AND a."CO_CODE"=$2 AND c."IT_CODE"=$3
        ORDER BY a."BOOK_NAME",a."DESIGN_NO",a."SR_NO"`,
      scope.tenantId,
      scope.coCode,
      text(itCode),
    );
    return rows.map((row) => ({
      designNo: text(row.design),
      bookName: text(row.book),
      product: text(row.product),
      size: text(row.size),
      karigar: text(row.kr),
      grossWt: Number(row.gwt),
      touch: Number(row.touch),
      westPct: Number(row.west),
      labourPct: Number(row.lbrprc),
      labourRate: Number(row.lbrrate),
      imageId: text(row.img),
    }));
  });
}
