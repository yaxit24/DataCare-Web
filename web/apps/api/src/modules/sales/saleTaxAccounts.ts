import { BuiltInAccountValidationError, findBuiltInAccountTx } from '../masters/builtInAccounts.js';
import { SaleValidationError } from './sales.js';

type TaxAccountScope = { tenantId?: string; coCode: string };

const text = (v: unknown): string => String(v ?? '').trim();

export interface SaleTaxAccount {
  ac: string;
  /** AC_MAST.AC_NAME of the account, which the day-book row carries (Ac_Rojmel.cs:58). */
  name: string;
  /** TAX_MAST parent rows of the code: more than one is a drifted configuration. */
  parents: number;
}

/**
 * The account a bill's TCS or TDS posts to: TAX_MAST.TAX_AC of the code's parent row (Ac_Ledr.cs:96, :112-114
 * `D.TAX_AC`, `D.SR_NO = 0`). A web-provisioned company leaves TAX_AC unset (seedCompany.ts TAXES), so an unset or
 * absent one falls back to the company's own TCS / TDS account (00081 / 00013 or the web's name), as the sale tax leg falls back to GST.
 */
export async function saleTaxAccountTx(
  tx: any,
  scope: TaxAccountScope,
  code: unknown,
  fallback: 'TCS' | 'TDS',
): Promise<SaleTaxAccount> {
  const rows: Array<{ ac: unknown }> = text(code)
    ? await tx.$queryRawUnsafe(
        `SELECT "TAX_AC" ac FROM "TAX_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "TAX_CODE"::text=$3::text
          AND coalesce("SR_NO",0)=0 ORDER BY row_id`,
        scope.tenantId,
        scope.coCode,
        text(code),
      )
    : [];
  if (!text(rows[0]?.ac)) {
    const own = await findBuiltInAccountTx(tx, scope, fallback);
    if (!own) throw new BuiltInAccountValidationError(fallback);
    return { ...own, parents: rows.length };
  }
  const ac = text(rows[0]!.ac);
  const [account]: Array<{ name: unknown }> = await tx.$queryRawUnsafe(
    `SELECT "AC_NAME" name FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "AC_CODE"::text=$3::text
      ORDER BY row_id LIMIT 1`,
    scope.tenantId,
    scope.coCode,
    ac,
  );
  return { ac, name: text(account?.name), parents: rows.length };
}

/** A Tax Amt typed over on the totals grid (TR_SALE.cs:18962-18967); it needs the bill's tax, whose accounts it posts to. */
export function typedSaleTax(taxAmount: unknown, taxRatePct: unknown): number | undefined {
  if (taxAmount == null) return undefined;
  const tax = Number(taxAmount);
  if (!Number.isFinite(tax) || tax < 0)
    throw new SaleValidationError('taxAmount must be a number, 0 or more');
  if (tax !== 0 && !Number(taxRatePct || 0))
    throw new SaleValidationError('choose the tax before typing its amount');
  return tax;
}
