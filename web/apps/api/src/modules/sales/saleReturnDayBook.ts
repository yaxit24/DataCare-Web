import type { VoucherScope } from '../vouchers/numbering.js';

/**
 * SRT-220: the account of the day book's GST row. SaleReturn_RojMel writes the literal '00085' there
 * (Ac_Rojmel.cs:608-609), whatever TAX_MAST.TAX_AC the tax code posts its ledger legs to (Ac_Ledr.cs:1349-1351). 00085 is
 * the installer's "GST TAX" account; a company created on the web has it under the code GST (seedCompany.ts). So the row
 * names 00085 when the company has that account, else GST, else the code's own account: never one that does not exist.
 */
export async function saleReturnDayBookTaxAcTx(
  tx: any,
  scope: VoucherScope,
  codeTaxAc: string,
): Promise<string> {
  const rows: Array<{ ac: string }> = await tx.$queryRawUnsafe(
    `SELECT btrim("AC_CODE"::text) AS ac FROM "AC_MAST"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND btrim("AC_CODE"::text) IN ('00085','GST')
      ORDER BY 1 LIMIT 1`,
    scope.tenantId,
    scope.coCode,
  );
  return rows[0]?.ac ?? codeTaxAc;
}
