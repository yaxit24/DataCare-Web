import type { VoucherScope } from '../vouchers/numbering.js';
import { resolveBookPolicyTx } from '../shared/bookPolicy.js';
import { gstTaxRows } from '../shared/taxDataRows.js';
import { taxHeadsTx, type ResolvedTaxPolicy, type SaleTaxes } from '../shared/taxPolicy.js';

/** The code CLEAR_DATA presets on a tax-invoice return book (TR_SALE_RTN.cs:10019). */
export const SALE_RETURN_TAX_CODE = '10';

/**
 * B211: the Sales Return's tax follows its book, as on the desktop.
 *
 * - A new voucher (CLEAR_DATA) empties the totals grid and presets its tax row only on a tax-invoice book:
 *   `FormBookType = "T"` reads `TAX_MAST` code '10' and fills the row's name, rate and code (TR_SALE_RTN.cs:10017-10031).
 *   Code '10' is the form's literal, not CO_SET.TAX_CODE. Any other book (the Lite "Sales Return" book is 'F') opens
 *   with no tax.
 * - Importing a bill does not touch the tax row (tIsuNo_KeyDown, TR_SALE_RTN.cs:16521-16709), so the bill's own rate is not carried.
 * - The operator may still pick a tax by name on any book (TR_SALE_RTN.cs:16195-16256): the list is the header rows of
 *   TAX_MAST (`SR_NO = 0 ORDER BY TAX_CODE`, :16201), the same list the Sales Invoice offers (taxPolicy.taxHeadsTx); an
 *   empty name is TAX FREE on a non-T book and changes nothing on a T book (:16241-16250).
 *
 * The answer has the Sales Invoice's shape (`GET /sales/taxes`), so the screen uses the same tax field.
 */
export async function saleReturnTaxesTx(tx: any, scope: VoucherScope): Promise<SaleTaxes> {
  const book = await resolveBookPolicyTx(tx, scope, 'SALES RETURN');
  const taxInvoice = (await saleReturnBookTypeTx(tx, { ...scope, coBook: book.coBook })) === 'T';
  const rows = await taxHeadsTx(tx, scope);
  return {
    defaultCode:
      taxInvoice && rows.some((row) => row.code === SALE_RETURN_TAX_CODE)
        ? SALE_RETURN_TAX_CODE
        : '',
    taxInvoice,
    rows,
  };
}

/**
 * BOOK_DATA.BOOK_TYPE of the return book, upper case ('' when blank). Sales_Rtn_GST writes the GST register only for
 * 'T' (Ac_Tax.cs:191-195) and SaleReturn_RojMel's party/line rows depend on it (Ac_Rojmel.cs:588-591). The row is the
 * one resolveBookPolicyTx accepted: the active book, or with `includeRetired` (Data Refresh) the only one.
 */
export async function saleReturnBookTypeTx(
  tx: any,
  scope: VoucherScope,
  options: { includeRetired?: boolean } = {},
): Promise<string> {
  const rows: Array<{ BOOK_TYPE: unknown }> = await tx.$queryRawUnsafe(
    `SELECT "BOOK_TYPE" FROM "BOOK_DATA"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_BOOK"=$4
        ${options.includeRetired ? '' : `AND upper(btrim(coalesce("CUR_USE"::text,''))) = 'Y'`}
      ORDER BY row_id LIMIT 1`,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
    scope.coBook,
  );
  return String(rows[0]?.BOOK_TYPE ?? '')
    .trim()
    .toUpperCase();
}

/**
 * Sales_Rtn_GST (Ac_Tax.cs:191-195; B43): the GST register rows of a return, written only for a tax-invoice book
 * (`B.BOOK_TYPE = 'T' AND A.RTN_NET_AMT <> 0`). Each row carries the return's own amounts, not the taxable value after a
 * discount: NET_AMT = RTN_NET_AMT, DISC_AMT 0, TOT_AMT = RTN_TOT_AMT, with the component's group and rate (C.SR_NO 1 and
 * 2, TAX_AMT/2 each, for a local party; C.SR_NO 3, the whole TAX_AMT, for AC_GST_TYPE 'I'), R_CHARG 'N', ISR_NO 0,
 * TAX_FREE_AMT 0 and ZERO_RATED_AMT 0. The desktop has no TAX_AMT condition: a code with component rows is written
 * even when its amount is 0. A code without them (a legacy single-row master) keeps the web's G90 fallback when it
 * carries tax (taxDataRows.ts). The UAE branch (:181-189) is not part of the Lite edition.
 */
export function saleReturnGstRows(p: {
  bookType: string;
  key: Record<string, unknown>;
  bookName: string;
  vchDate: unknown;
  acCode: string;
  acName: unknown;
  taxCode: string;
  policy: Pick<ResolvedTaxPolicy, 'components' | 'taxGroup'>;
  interState: boolean;
  ratePct: number;
  rtnNet: number;
  rtnTotal: number;
  tax: { total: number; igst: number; sgst: number; cgst: number };
}): Record<string, unknown>[] {
  if (p.bookType !== 'T' || p.rtnNet === 0 || !p.taxCode) return [];
  if (p.policy.components.size === 0 && p.tax.total === 0) return [];
  const rows = gstTaxRows(
    {
      ...p.key,
      TRAN_TYPE: 'S',
      BOOK_NAME: p.bookName,
      VCH_DATE: p.vchDate,
      AC_CODE: p.acCode,
      TAX_CODE: p.taxCode,
      NET_AMT: p.rtnNet,
      DISC_AMT: 0,
      TOT_AMT: p.rtnTotal,
      TAX_SIGN: '-',
      PARTY_NAME: p.acName ?? null,
      ISR_NO: 0,
      TAX_FREE_AMT: 0,
      ZERO_RATED_AMT: 0,
    },
    p.policy,
    {
      interState: p.interState,
      ratePct: p.ratePct,
      igst: p.tax.igst,
      sgst: p.tax.sgst,
      cgst: p.tax.cgst,
    },
  );
  return p.policy.components.size === 0
    ? rows
    : rows.filter((row) => p.policy.components.has(Number(row.SR_NO)));
}
