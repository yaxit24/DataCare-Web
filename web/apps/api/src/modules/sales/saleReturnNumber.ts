import { formatVoucherNo, nextVoucherNoTx, type VoucherScope } from '../vouchers/numbering.js';

/**
 * The number of a new return (TR_SALE_RTN.cs:12320-12362): the one in the Vch No box, which a double click unlocks
 * (:16710-16715). A number the book already has is replaced by MAX + 1; the screen then says so (lib/voucherRenumber.ts).
 * Only digits name a voucher on the web (numbering.ts): a blank box or any other text takes the next number.
 * `nextVoucherNoTx` holds the book's lock, so no other save can take the number between the check and the write.
 */
export const newReturnNumberTx = (tx: any, scope: VoucherScope, typed: unknown): Promise<number> =>
  typedVoucherNumberTx(tx, scope, typed, 'SL_DATA');

/** The Order number box of a new Sales Order: the same rule on SL_ORD_DATA (TR_SALE_ORD.cs:9052-9071, :10241-10243). */
export const newOrderNumberTx = (tx: any, scope: VoucherScope, typed: unknown): Promise<number> =>
  typedVoucherNumberTx(tx, scope, typed, 'SL_ORD_DATA');

async function typedVoucherNumberTx(
  tx: any,
  scope: VoucherScope,
  typed: unknown,
  table: 'SL_DATA' | 'SL_ORD_DATA',
): Promise<number> {
  const next = await nextVoucherNoTx(tx, scope);
  const raw = String(typed ?? '').trim();
  if (!/^\d{1,5}$/.test(raw) || Number(raw) < 1 || Number(raw) === next) return next;
  const used: unknown[] = await tx.$queryRawUnsafe(
    `SELECT 1 FROM "${table}" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4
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
