import type { VoucherScope } from '../vouchers/numbering.js';
import { resolveBookPolicyTx } from './bookPolicy.js';
import { resolveSettingsBehaviorTx } from './settingsBehavior.js';

export class TransactionTaxValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TransactionTaxValidationError';
  }
}

/**
 * The Gst Type of the party was changed after the voucher was made. The desktop saves such a voucher with its old type
 * and its GST register rows with the new one (TR_SALE.cs:14095, :15109; Ac_Tax.cs joins AC_MAST), so the web asks for the
 * party again, which sets the type of today on both (U354).
 */
export const PARTY_GST_TYPE_CHANGED =
  'The Gst Type of this party is not the one of this voucher. Enter the party again, then save.';

export interface ResolvedTaxPolicy {
  interState: boolean;
  accountGstType: string;
  taxCode: string;
  taxGroup: string;
  taxAc: string | null;
  taxPct: number;
  /**
   * The tax code's component rows keyed by SR_NO: 1 SGST, 2 CGST, 3 IGST for a GST code.
   *
   * `taxGroup` is the PARENT's group ('N' for GST) because the resolver pins SR_NO 0. A TAX_DATA row needs the
   * component's own group, which `Ac_Tax.cs` reads from the master in all ~20 of its book families rather than
   * hardcoding a literal.
   */
  components: Map<number, { group: string; ac: string | null; pct: number }>;
}

/** Desktop Ac_Tax derives geography from AC_MAST.AC_GST_TYPE='I' and tax identity/account from
 * TAX_MAST. Missing or conflicting persisted data fails before any voucher write. */
export async function resolveTaxPolicyTx(
  tx: any,
  scope: VoucherScope,
  args: { acCode: string; taxPct: number; taxCode?: string; srNo?: number },
): Promise<ResolvedTaxPolicy> {
  const accounts: Array<{ gst_type: unknown }> = await tx.$queryRawUnsafe(
    `SELECT "AC_GST_TYPE" AS gst_type FROM "AC_MAST"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "AC_CODE"=$3
        AND ("LC_CODE" IS NULL OR btrim("LC_CODE"::text)='' OR "LC_CODE"::text=$4)
      ORDER BY CASE WHEN "LC_CODE"::text=$4 THEN 0 ELSE 1 END,row_id LIMIT 2`,
    scope.tenantId,
    scope.coCode,
    args.acCode,
    scope.lcCode,
  );
  if (accounts.length === 0) {
    throw new TransactionTaxValidationError(`account not found for tax policy: ${args.acCode}`);
  }
  const gstTypes = new Set(
    accounts.map((row) =>
      String(row.gst_type ?? '')
        .trim()
        .toUpperCase(),
    ),
  );
  if (gstTypes.size > 1) {
    throw new TransactionTaxValidationError(`conflicting GST types for account: ${args.acCode}`);
  }
  const accountGstType = [...gstTypes][0] ?? '';
  const interState = accountGstType === 'I';
  const pct = Number(args.taxPct ?? 0);

  /**
   * A 0% voucher with no code named gets NO tax code.
   *
   * With no `taxCode` the lookup below selects a master BY PERCENTAGE, so an untaxed voucher matched the 0% master
   * and was stamped with its code. The desktop distinguishes the two cases: of 51 captured purchases, 39 store
   * `TAX_CODE ''` at 0% and 7 store an explicit `'00'` at 0% — the same rate, differing only in whether the
   * operator recorded a code. Resolving one by rate erases that distinction and invents a tax configuration for a
   * voucher that has none.
   *
   * A supplied code still resolves normally, including `'00'`, which is how those 7 keep their value.
   */
  if (!args.taxCode?.trim() && pct === 0) {
    return {
      interState,
      accountGstType,
      taxCode: '',
      taxGroup: '',
      taxAc: null,
      taxPct: 0,
      components: new Map(),
    };
  }

  const params: unknown[] = [scope.tenantId, scope.coCode];
  let selector: string;
  if (args.taxCode?.trim()) {
    params.push(args.taxCode.trim());
    selector = `"TAX_CODE"::text=$${params.length}`;
  } else {
    params.push(pct);
    selector = `coalesce("TAX_PRC",0)::numeric=$${params.length}::numeric`;
  }
  let rowSelector = '';
  if (args.srNo != null) {
    params.push(args.srNo);
    rowSelector = `AND coalesce("SR_NO",0)::numeric=$${params.length}::numeric`;
  } else if (args.taxCode?.trim()) {
    // Selecting BY CODE pins the PARENT row, SR_NO 0. The rows at SR_NO 1..n are not alternative
    // configurations of the code - they are its component breakdown (SGST / CGST / IGST), and comparing the
    // parent against a component is comparing a total to one of its parts.
    //
    // Without this the web could not post a sale against ANY real GST tax master. Measured on the real
    // customer database: every one of the five GST codes has its parent colliding with its IGST row on
    // percentage with a different account - 10 at 3%, 11 at 5%, 12 at 12%, 13 at 18%, 14 at 28% - and each
    // also has SGST and CGST colliding at the half rate. So the conflict check fired on all of them and the
    // first attempt to replay a real desktop voucher failed with "tax code has conflicting configuration: 10".
    //
    // The desktop pins the parent the same way: its tax queries carry `AND D.SR_NO = 0`, in the sale
    // (Ac_Rojmel.Sales_Rojmel type 05), the TCS row, and the rate-cut tax rows.
    rowSelector = `AND coalesce("SR_NO",0)::numeric=0`;
  }
  const taxes: Array<{
    tax_code: unknown;
    tax_group: unknown;
    tax_ac: unknown;
    tax_pct: unknown;
    sr_no: unknown;
  }> = await tx.$queryRawUnsafe(
    `SELECT "TAX_CODE" AS tax_code,"TAX_GROUP" AS tax_group,"TAX_AC" AS tax_ac,
            coalesce("TAX_PRC",0) AS tax_pct, coalesce("SR_NO",0) AS sr_no
       FROM "TAX_MAST"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND ${selector} ${rowSelector}
      ORDER BY coalesce("SR_NO",0),row_id LIMIT 8`,
    ...params,
  );
  if (taxes.length === 0) {
    throw new TransactionTaxValidationError(
      args.taxCode?.trim()
        ? `tax code is not configured: ${args.taxCode.trim()}`
        : `tax rate is not configured: ${pct}`,
    );
  }
  // The conflict check still matters on the percentage-only path: two different tax CODES sharing a rate
  // with different accounts is a genuine ambiguity the caller must resolve. What it must not do is treat a
  // code's own component rows as rivals: once provisioning writes the parent + SGST/CGST/IGST rows (G82),
  // a rate like 3% is carried by BOTH the code-10 parent and its IGST component, which share the tax code
  // and are one configuration, not two. So the ambiguity is measured by DISTINCT tax code, and the parent
  // (ordered first by SR_NO) is the row returned.
  const codes = new Set(taxes.map((row) => String(row.tax_code)));
  if (codes.size > 1) {
    throw new TransactionTaxValidationError(
      args.taxCode?.trim()
        ? `tax code has conflicting configuration: ${args.taxCode.trim()}`
        : `tax rate maps to multiple configurations: ${pct}`,
    );
  }
  const tax = taxes[0];
  // The code's COMPONENT rows, keyed by SR_NO.
  //
  // `taxGroup` above is the PARENT's group - 'N' for a GST code - because selecting by code pins SR_NO 0. The
  // components carry the names that belong on a TAX_DATA row, and `Ac_Tax.cs` takes them from the master rather
  // than hardcoding: every one of its ~20 book families writes `C.TAX_GROUP` joined at
  //
  //     C.SR_NO = 1  with  AC_GST_TYPE <> 'I'   ->  SGST, TAX_AMT/2
  //     C.SR_NO = 2  with  AC_GST_TYPE <> 'I'   ->  CGST, TAX_AMT/2
  //     C.SR_NO = 3  with  AC_GST_TYPE  = 'I'   ->  IGST, the full TAX_AMT
  //
  // Confirmed by data for the intra-state case: all 184 real TAX_DATA rows are two per voucher, SGST then CGST,
  // and TAX_TYPE never holds anything else - so 'N' was never a value the desktop wrote.
  //
  // The components belong to the RESOLVED code, whether the caller named it or gave only a rate: a sale entered
  // by rate that matches a code's parent row (SR_NO 0) is that code, the header stores it, and Ac_Tax.cs writes
  // its SGST/CGST rows from the same master. Only a legacy single-row master (one row at SR_NO 1 carrying the
  // total rate) has no component breakdown, so a by-rate match on a non-parent row keeps the parent-group
  // fallback the writers already apply.
  const matchedParent = args.srNo == null && Number(tax?.sr_no ?? -1) === 0;
  const code = args.taxCode?.trim() || (matchedParent ? String(tax?.tax_code ?? '').trim() : '');
  const componentRows: Array<{
    sr_no: unknown;
    tax_group: unknown;
    tax_ac: unknown;
    tax_pct: unknown;
  }> = code
    ? await tx.$queryRawUnsafe(
        `SELECT coalesce("SR_NO",0) AS sr_no,"TAX_GROUP" AS tax_group,"TAX_AC" AS tax_ac,
                  coalesce("TAX_PRC",0) AS tax_pct
             FROM "TAX_MAST"
            WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "TAX_CODE"::text=$3
              AND coalesce("SR_NO",0)::numeric > 0
            ORDER BY coalesce("SR_NO",0)`,
        scope.tenantId,
        scope.coCode,
        code,
      )
    : [];
  const components = new Map(
    componentRows.map((r) => [
      Number(r.sr_no),
      {
        group: String(r.tax_group ?? '').trim(),
        ac: String(r.tax_ac ?? '').trim() || null,
        pct: Number(r.tax_pct ?? 0),
      },
    ]),
  );

  return {
    interState,
    accountGstType,
    taxCode: String(tax?.tax_code ?? ''),
    taxGroup: String(tax?.tax_group ?? ''),
    taxAc: String(tax?.tax_ac ?? '').trim() || null,
    taxPct: Number(tax?.tax_pct ?? 0),
    components,
  };
}

/** One tax the bill can take: a TAX_MAST header row (SR_NO 0). */
export interface SaleTaxHead {
  code: string;
  name: string;
  pct: number;
}

/** The Sales Invoice tax list (`GET /sales/taxes`). */
export interface SaleTaxes {
  /** The code a new bill opens with, '' for none. */
  defaultCode: string;
  /** BOOK_TYPE 'T': on a tax-invoice book an empty tax name keeps the bill's tax (TR_SALE.cs:18709-18716). */
  taxInvoice: boolean;
  rows: SaleTaxHead[];
}

const trimmed = (value: unknown): string => String(value ?? '').trim();

/** The company's header rows (SR_NO 0) in code order, one per code (TR_SALE.cs:18668). */
export async function taxHeadsTx(tx: any, scope: VoucherScope): Promise<SaleTaxHead[]> {
  const heads: Array<{ code: unknown; name: unknown; pct: number }> = await tx.$queryRawUnsafe(
    `SELECT "TAX_CODE" AS code,"TAX_NAME" AS name,coalesce("TAX_PRC",0)::float8 AS pct
       FROM "TAX_MAST"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND coalesce("SR_NO",0)=0
      ORDER BY "TAX_CODE",row_id`,
    scope.tenantId,
    scope.coCode,
  );
  const rows: SaleTaxHead[] = [];
  for (const head of heads) {
    const code = trimmed(head.code);
    // A duplicated header row would offer the same code twice.
    if (!code || rows.some((row) => row.code === code)) continue;
    rows.push({ code, name: trimmed(head.name), pct: head.pct });
  }
  return rows;
}

/**
 * The taxes a Sales Invoice offers, and the code a new bill opens with (B100).
 *
 * The desktop takes a bill's tax by CODE and never looks a master up by its rate, so a second master at a rate another
 * code already has changes nothing for the bills that keep their code:
 *
 * - The tax cell's help lists every header row, `TAX_NAME`, `TAX_PRC` and the hidden `TAX_CODE`, `SR_NO = 0 ORDER BY
 *   TAX_CODE` (TR_SALE.cs:18668-18672); picking one sets the rate and the code (:18681-18683), as does typing a name
 *   that has a header row (:18664, :18700-18701).
 * - A new bill (CLEAR_DATA) opens with `MsTaxCode` on a T book or when `MsTaxWithEstmate` is 'Y'
 *   (TR_SALE.cs:14168-14184): `MsTaxCode` is CO_SET.TAX_CODE, '10' when blank (MS_OPNCOMP.cs:657-658, :704, :869-872),
 *   and `MsTaxWithEstmate` is CO_SET_NEW.ESTMATE_TAX, 'N' when blank (:948, :992, :1184-1187). A code with no
 *   header row leaves the cells blank (:14172), so `defaultCode` is '' then, and on an estimate book.
 * - The save stores the code (SL_DATA.TAX_CODE = MSG2_TOTAL[2, 4], :15203), which `resolveTaxPolicyTx` resolves.
 *
 * The book and the settings come from the resolvers the sale writer uses, so the list answers only where the save
 * would: `resolveBookPolicyTx(..., 'SALES')` refuses a book of another family, direction or data type, and
 * `resolveSettingsBehaviorTx` gives ESTMATE_TAX and refuses a company without exactly one CO_SET row or with a flag it
 * does not know. Only CO_SET.TAX_CODE and BOOK_DATA.BOOK_TYPE, which neither carries, are read here, from the rows
 * they have just checked.
 */
export async function saleTaxesTx(tx: any, scope: VoucherScope): Promise<SaleTaxes> {
  const book = await resolveBookPolicyTx(tx, scope, 'SALES');
  const { estimateTax } = await resolveSettingsBehaviorTx(tx, scope);
  const [company]: Array<{ tax_code: unknown }> = await tx.$queryRawUnsafe(
    `SELECT "TAX_CODE" AS tax_code FROM "CO_SET" WHERE tenant_id=$1 AND "CO_CODE"=$2`,
    scope.tenantId,
    scope.coCode,
  );
  // The row resolveBookPolicyTx has just checked: its active-book rule, CUR_USE = 'Y' (WP-C1), so a retired copy of
  // the book is never read in its place.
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
  const companyCode = trimmed(company?.tax_code) || '10';
  const taxInvoice = trimmed(kind?.book_type).toUpperCase() === 'T';
  const opensWithTax = taxInvoice || estimateTax;
  return {
    defaultCode: opensWithTax && rows.some((row) => row.code === companyCode) ? companyCode : '',
    taxInvoice,
    rows,
  };
}
