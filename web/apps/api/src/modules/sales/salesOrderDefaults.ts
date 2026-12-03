import { taxHeadsTx, type SaleTaxHead } from '../shared/taxPolicy.js';
import { companyLabourType } from './rateCutMasters.js';
import type { VoucherScope } from '../vouchers/numbering.js';

/** The tax row of the Sales Order totals grid (MSG2_TOTAL row 1: name, rate, hidden code). */
export interface SalesOrderTax {
  code: string;
  name: string;
  pct: number;
}

/** The order book's tax list and the tax a new order opens with (`GET /sales-orders/configuration`). */
export interface SalesOrderTaxes {
  /** BOOK_DATA.BOOK_TYPE 'T' (FormBookType): a tax-invoice order book. */
  taxInvoice: boolean;
  /** The TAX_MAST header rows the tax cell's help lists (TR_SALE_ORD.cs:11013, ORDER BY TAX_CODE). */
  rows: SaleTaxHead[];
  /** The tax a new order opens with. */
  opening: SalesOrderTax;
}

/** The desktop's literal tax-free row (TR_SALE_ORD.cs:11032-11035, :11054-11059). */
export const SALES_ORDER_TAX_FREE: SalesOrderTax = { code: '00', name: 'TAX FREE', pct: 0 };
const NO_TAX: SalesOrderTax = { code: '', name: '', pct: 0 };

const trimmed = (value: unknown): string => String(value ?? '').trim();

/**
 * B210: the tax of a new Sales Order follows the order book's type, as the desktop's CLEAR_DATA does.
 *
 * - On a T book the row opens with the company tax `MsTaxCode` (TR_SALE_ORD.cs:8462-8477): CO_SET.TAX_CODE, '10' when
 *   blank (MS_OPNCOMP.cs:704, :869-872), its TAX_NAME, TAX_PRC and code; a code with no header row leaves it blank.
 *   (The extra `SSRegSrNo == "VK133NEVK"` term is one registration's branch, not ported.)
 * - On any other book (the Lite "Sales Order" book is 'F'; a web-provisioned SOR has none) the row opens blank, and
 *   the operator's Enter on the blank name fills `TAX FREE`, 0.00, code `00` (:11054-11059). The web opens with that
 *   row already filled (desktop-adaptations.md, "Sales Order tax row"): the save stores TAX_CODE '00', TAX_PRC 0.
 *
 * The book is the one `resolveOrderBookTx` has just checked (same active-book rule).
 */
export async function salesOrderTaxesTx(tx: any, scope: VoucherScope): Promise<SalesOrderTaxes> {
  const [kind]: Array<{ book_type: unknown }> = await tx.$queryRawUnsafe(
    `SELECT "BOOK_TYPE" AS book_type FROM "BOOK_DATA"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_BOOK"=$4
        AND coalesce(nullif(btrim("CUR_USE"::text),''),'Y') <> 'N'
      ORDER BY row_id LIMIT 1`,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
    scope.coBook,
  );
  const taxInvoice = trimmed(kind?.book_type).toUpperCase() === 'T';
  const rows = await taxHeadsTx(tx, scope);
  if (!taxInvoice) return { taxInvoice, rows, opening: SALES_ORDER_TAX_FREE };
  const [company]: Array<{ tax_code: unknown }> = await tx.$queryRawUnsafe(
    `SELECT "TAX_CODE" AS tax_code FROM "CO_SET" WHERE tenant_id=$1 AND "CO_CODE"=$2 LIMIT 1`,
    scope.tenantId,
    scope.coCode,
  );
  const companyCode = trimmed(company?.tax_code) || '10';
  const head = rows.find((row) => row.code === companyCode);
  return { taxInvoice, rows, opening: head ? { ...head } : NO_TAX };
}

/**
 * B212: the customer name a new order saves. The desktop fills tAcName from AC_MAST when the code is entered
 * (tAcCode_KeyDown, TR_SALE_ORD.cs:10505-10510) and saves `AC_NAME = tAcName.Text` (:9118). A request whose name is
 * blank (the name box cleared, or a client that never filled it) takes the master's name, so the order list and the
 * Order Cancel grid, which copies it (TR_SL_ORD_ADJ.cs:3545), are never nameless. A typed name is kept as typed.
 *
 * `fill` is true for a new Sales Order only: an edit keeps what the order stores, so an unchanged save changes
 * nothing, and the Tour Order (TR_TOUR_ORD) keeps its own rule.
 */
export async function orderPartyNameTx(
  tx: any,
  input: { scope: VoucherScope; acCode?: unknown; acName?: string | null },
  fill: boolean,
): Promise<string | null> {
  const typed = input.acName ?? null;
  if (!fill || trimmed(typed)) return typed;
  const code = trimmed(input.acCode);
  if (!code) return typed;
  const { scope } = input;
  const rows: Array<{ name: unknown }> = await tx.$queryRawUnsafe(
    `SELECT "AC_NAME" AS name FROM "AC_MAST"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND btrim("AC_CODE")=$3
        AND ("LC_CODE" IS NULL OR btrim("LC_CODE"::text)='' OR "LC_CODE"::text=$4)
      ORDER BY CASE WHEN "LC_CODE"::text=$4 THEN 0 ELSE 1 END,row_id LIMIT 1`,
    scope.tenantId,
    scope.coCode,
    code,
    scope.lcCode,
  );
  return trimmed(rows[0]?.name) || typed;
}

/**
 * What a new Sales Order row and the totals grid open with (`GET /sales-orders/configuration`): the tax row (B210) and
 * the company labour type `MsLbrType` (CO_SET.LBR_TYPE, blank read as 'G', MS_OPNCOMP.cs:664, :733-735), which
 * CommPassAdd puts in a new row's LType cell (TR_SALE_ORD.cs:5542; U222).
 */
export async function salesOrderEntryDefaultsTx(
  tx: any,
  scope: VoucherScope,
): Promise<{ taxes: SalesOrderTaxes; labourType: string }> {
  const [settings]: Array<{ lbr_type: unknown }> = await tx.$queryRawUnsafe(
    `SELECT "LBR_TYPE" AS lbr_type FROM "CO_SET" WHERE tenant_id=$1 AND "CO_CODE"=$2 LIMIT 1`,
    scope.tenantId,
    scope.coCode,
  );
  return {
    taxes: await salesOrderTaxesTx(tx, scope),
    labourType: companyLabourType(settings?.lbr_type),
  };
}
