import { formatVoucherNo, nextVoucherNoTx, type VoucherScope } from '../vouchers/numbering.js';

/**
 * The number of a new return (TR_SALE_RTN.cs:12320-12362): the one in the Vch No box, which a double click unlocks
 * (:16710-16715). A number the book already has is replaced by MAX + 1; the screen then says so (lib/voucherRenumber.ts).
 * Only digits name a voucher on the web (numbering.ts): a blank box or any other text takes the next number.
 * `nextVoucherNoTx` holds the book's lock, so no other save can take the number between the check and the write.
 */
export async function newReturnNumberTx(
  tx: any,
  scope: VoucherScope,
  typed: unknown,
): Promise<number> {
  const next = await nextVoucherNoTx(tx, scope);
  const raw = String(typed ?? '').trim();
  if (!/^\d{1,5}$/.test(raw) || Number(raw) < 1 || Number(raw) === next) return next;
  const used: unknown[] = await tx.$queryRawUnsafe(
    `SELECT 1 FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4
        AND "CO_BOOK"=$5 AND "VCH_NO"=$6 LIMIT 1`,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
    scope.coYear,
    scope.coBook,
    formatVoucherNo(Number(raw)),
  );
  return used.length ? next : Number(raw);
}
