/** The book name, item type and party name a purchase header takes from the masters. Kept out of `purchase.ts` (size ceiling). */
import type { VoucherScope } from '../vouchers/numbering.js';
import { PurchaseValidationError } from './purchaseValidation.js';

const text = (value: unknown): string => String(value ?? '').trim();

export async function configuredPurchaseBookNameTx(
  tx: any,
  scope: VoucherScope & { coBook: string },
): Promise<string> {
  const rows: Array<{ BOOK_NAME: unknown }> = await tx.$queryRawUnsafe(
    `SELECT "BOOK_NAME" FROM "BOOK_DATA"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_BOOK"=$4
        AND coalesce(nullif(btrim("CUR_USE"::text),''),'Y') <> 'N'
      ORDER BY row_id`,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
    scope.coBook,
  );
  if (rows.length !== 1) {
    throw new PurchaseValidationError(`purchase book configuration is ambiguous: ${scope.coBook}`);
  }
  return String(rows[0]?.BOOK_NAME ?? '').trim();
}

/**
 * `PR_DATA.IT_TYPE` is the header Item Type combo, not the metal of the first line.
 *
 * Both purchase forms save `Strings.Mid(cboItemTyp.Text, 1, 1)` (TR_PURC.cs:12972, TR_PURC_HM.cs:7832). The combo
 * is hidden on a purchase book (TR_PURC.cs:4870; shown only for OLD ITEM SALES, :11849), so the operator never
 * changes it: a new voucher takes the company metal type, Gold when `MsMetalType = 'G'` and Silver otherwise
 * (TR_PURC.cs:11880-11889, :11991-11997; TR_PURC_HM.cs:6971-6977, :7088-7094), where `MsMetalType` is
 * `CO_MAST.METAL_TYPE` with blank read as 'G' (MS_OPNCOMP.cs:481-485). A reopened voucher shows its stored value,
 * Gold for 'G' and Silver for anything else (TR_PURC.cs:12144-12149), and saves that back.
 */
export async function purchaseHeaderItemTypeTx(
  tx: any,
  scope: VoucherScope,
  ctx: { isEdit: boolean; persistedHeader?: Record<string, unknown> },
): Promise<'G' | 'S'> {
  if (ctx.isEdit && ctx.persistedHeader) {
    return text(ctx.persistedHeader.IT_TYPE).toUpperCase() === 'G' ? 'G' : 'S';
  }
  const rows: Array<{ METAL_TYPE: unknown }> = await tx.$queryRawUnsafe(
    `SELECT "METAL_TYPE" FROM "CO_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 LIMIT 1`,
    scope.tenantId,
    scope.coCode,
  );
  const metalType = text(rows[0]?.METAL_TYPE).toUpperCase() || 'G';
  return metalType === 'G' ? 'G' : 'S';
}

export async function authoritativePurchaseAccountNameTx(
  tx: any,
  scope: VoucherScope,
  acCode: string,
): Promise<string> {
  const rows: Array<{ AC_NAME: unknown }> = await tx.$queryRawUnsafe(
    `WITH candidates AS (
       SELECT "AC_NAME",row_id,CASE WHEN "LC_CODE"::text=$4 THEN 0 ELSE 1 END priority
         FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "AC_CODE"=$3
          AND ("LC_CODE" IS NULL OR btrim("LC_CODE"::text)='' OR "LC_CODE"::text=$4)
     )
     SELECT "AC_NAME" FROM candidates
      WHERE priority=(SELECT min(priority) FROM candidates) ORDER BY row_id LIMIT 2`,
    scope.tenantId,
    scope.coCode,
    acCode,
    scope.lcCode,
  );
  if (rows.length !== 1) {
    throw new PurchaseValidationError(
      rows.length
        ? `supplier account is ambiguous: ${acCode}`
        : `supplier account not found: ${acCode}`,
    );
  }
  return text(rows[0]?.AC_NAME);
}
