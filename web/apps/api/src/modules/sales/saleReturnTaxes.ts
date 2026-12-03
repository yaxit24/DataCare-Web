import { resolveBookPolicyTx } from '../shared/bookPolicy.js';
import { taxHeadsTx, type SaleTaxes } from '../shared/taxPolicy.js';
import type { VoucherScope } from '../vouchers/numbering.js';

/**
 * B211: the taxes a Sales Return offers, and the tax a new return opens with.
 *
 * TR_SALE_RTN CLEAR_DATA presets the bill-total grid's tax row only when the book is a tax-invoice book:
 * `if (FormBookType == "T")` it reads `TAX_MAST ... AND TAX_CODE = '10'` and fills the name, the rate and the code
 * (TR_SALE_RTN.cs:10017-10032). Any other book (the Lite "Sales Return" book 046 is 'F') opens with the row blank, so
 * the return carries no tax unless the operator picks one from the help (`SR_NO = 0 ORDER BY A.TAX_CODE`,
 * :16197-16215); an empty name there is "TAX FREE", 0.00, code 00 (:16217-16222). Importing a sale (tIsuNo_KeyDown,
 * :16521-16700) loads its lines only and never touches the tax row, so a taxed bill returned into a plain book is
 * reversed without GST, as the desktop does.
 *
 * The code '10' is the desktop's own literal for this form (not MsTaxCode, which the Sales Invoice uses); a company
 * without a code-10 header row opens with no tax, as the desktop's `RsTax.Rows.Count > 0` test does. The book is
 * resolved by the writer's own resolver, so the list answers only for a book the save accepts.
 */
export const SALE_RETURN_DEFAULT_TAX_CODE = '10';

export async function saleReturnTaxesTx(tx: any, scope: VoucherScope): Promise<SaleTaxes> {
  const book = await resolveBookPolicyTx(tx, scope, 'SALES RETURN');
  const [kind]: Array<{ book_type: unknown }> = await tx.$queryRawUnsafe(
    `SELECT "BOOK_TYPE" AS book_type FROM "BOOK_DATA"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_BOOK"=$4
        AND upper(btrim(coalesce("CUR_USE"::text,''))) = 'Y'`,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
    book.coBook,
  );
  const rows = await taxHeadsTx(tx, scope);
  const taxInvoice =
    String(kind?.book_type ?? '')
      .trim()
      .toUpperCase() === 'T';
  return {
    defaultCode:
      taxInvoice && rows.some((row) => row.code === SALE_RETURN_DEFAULT_TAX_CODE)
        ? SALE_RETURN_DEFAULT_TAX_CODE
        : '',
    taxInvoice,
    rows,
  };
}
