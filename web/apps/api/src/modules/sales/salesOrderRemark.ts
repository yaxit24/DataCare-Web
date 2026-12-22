import type { VoucherScope } from '../vouchers/numbering.js';

/**
 * Ac_Tax.Vch_Remark removes the voucher's REMARK_DATA rows before it writes the new one (NextDm Ac_Tax.cs:534), and
 * the order's delete removes them (TR_SALE_ORD.cs:9726). On a new order this also takes away a row left behind by an
 * order deleted before the web cleared this table, whose number is used again. The Tour Order never writes the table.
 */
export async function clearOrderRemarkTx(
  tx: { $executeRawUnsafe: (...args: any[]) => Promise<unknown> },
  scope: VoucherScope,
  vchNo: string,
): Promise<void> {
  await tx.$executeRawUnsafe(
    `DELETE FROM "REMARK_DATA" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4 AND "CO_BOOK"=$5 AND btrim("VCH_NO")=$6`,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
    scope.coYear,
    scope.coBook,
    vchNo.trim(),
  );
}
