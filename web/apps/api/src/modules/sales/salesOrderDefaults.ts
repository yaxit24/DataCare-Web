import { ORDER_COUNTER_ACCOUNTS } from '../masters/walkInParty.js';
import { employeeForUserTx } from '../purchase/purchaseBookRules.js';
import { resolveSettingsBehaviorTx } from '../shared/settingsBehavior.js';
import { companyLabourType } from './rateCutMasters.js';
import type { VoucherScope } from '../vouchers/numbering.js';

/** The tax row of the Sales Order totals grid (MSG2_TOTAL row 1: name, rate, hidden code). */
export interface SalesOrderTax {
  code: string;
  name: string;
  pct: number;
  /** TAX_MAST.SR_NO of a listed row (0 the head, 1.. its parts). */
  srNo?: number;
}

/** The order book's tax list and the tax a new order opens with (`GET /sales-orders/configuration`). */
export interface SalesOrderTaxes {
  /** BOOK_DATA.BOOK_TYPE 'T' (FormBookType): a tax-invoice order book. */
  taxInvoice: boolean;
  /** Every TAX_MAST row of the company, as the tax cell's help lists them (TR_SALE_ORD.cs:11013, ORDER BY TAX_CODE). */
  rows: SalesOrderTax[];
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
  // The desktop's help has no SR_NO filter: the head and its parts (e.g. SGST / CGST) are all listed (B210, L2).
  const listed: Array<{ code: unknown; name: unknown; pct: unknown; sr: unknown }> =
    await tx.$queryRawUnsafe(
      `SELECT "TAX_CODE" AS code,"TAX_NAME" AS name,coalesce("TAX_PRC",0)::float8 AS pct,
            coalesce("SR_NO",0)::int AS sr
       FROM "TAX_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2
      ORDER BY "TAX_CODE","SR_NO",row_id`,
      scope.tenantId,
      scope.coCode,
    );
  const rows: SalesOrderTax[] = listed.map((row) => ({
    code: trimmed(row.code),
    name: trimmed(row.name),
    pct: Number(row.pct) || 0,
    srNo: Number(row.sr) || 0,
  }));
  if (!taxInvoice) return { taxInvoice, rows, opening: SALES_ORDER_TAX_FREE };
  const [company]: Array<{ tax_code: unknown }> = await tx.$queryRawUnsafe(
    `SELECT "TAX_CODE" AS tax_code FROM "CO_SET" WHERE tenant_id=$1 AND "CO_CODE"=$2 LIMIT 1`,
    scope.tenantId,
    scope.coCode,
  );
  const companyCode = trimmed(company?.tax_code) || '10';
  // `SELECT * FROM TAX_MAST WHERE TAX_CODE = MsTaxCode`, its first row: the head (lowest SR_NO).
  const head = rows.find((row) => row.code === companyCode);
  return {
    taxInvoice,
    rows,
    opening: head ? { code: head.code, name: head.name, pct: head.pct } : NO_TAX,
  };
}

/** What the header of a new order opens with, beside the tax (CLEAR_DATA, TR_SALE_ORD.cs:8441-8494). */
export interface SalesOrderOpening {
  /** The order counter party 00020 as the company holds it (:8447; SOR-015), null when it has none. */
  party: { code: string; name: string } | null;
  /** The signed-in user's employee under CO_SET_NEW.EMP_AS_USER 'Y' (:8491-8494; SOR-023). */
  employee: { empCode: string; empName: string } | null;
  /** ESTMATE_BANK_LOCK 'Y' on a book that is not a tax invoice: Cheque and Card take nothing (:10780-10784; SOR-162). */
  bankLocked: boolean;
}

async function salesOrderOpeningTx(
  tx: any,
  scope: VoucherScope,
  taxInvoice: boolean,
  user: string,
): Promise<SalesOrderOpening> {
  const [party]: Array<{ code: unknown; name: unknown }> = await tx.$queryRawUnsafe(
    `SELECT "AC_CODE" AS code,"AC_NAME" AS name FROM "AC_MAST"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND btrim("AC_CODE")=ANY($3::text[])
      ORDER BY "AC_CODE",row_id LIMIT 1`,
    scope.tenantId,
    scope.coCode,
    [...ORDER_COUNTER_ACCOUNTS],
  );
  const { estimateBankLocked } = await resolveSettingsBehaviorTx(tx, scope);
  return {
    party: party ? { code: trimmed(party.code), name: trimmed(party.name) } : null,
    employee: user ? await employeeForUserTx(tx, scope, user) : null,
    bankLocked: estimateBankLocked && !taxInvoice,
  };
}

/**
 * What a new Sales Order row and the totals grid open with (`GET /sales-orders/configuration`): the tax row (B210) and
 * the company labour type `MsLbrType` (CO_SET.LBR_TYPE, blank read as 'G', MS_OPNCOMP.cs:664, :733-735), which
 * CommPassAdd puts in a new row's LType cell (TR_SALE_ORD.cs:5542; U222).
 */
export async function salesOrderEntryDefaultsTx(
  tx: any,
  scope: VoucherScope,
  user = '',
): Promise<{ taxes: SalesOrderTaxes; labourType: string; opening: SalesOrderOpening }> {
  const [settings]: Array<{ lbr_type: unknown }> = await tx.$queryRawUnsafe(
    `SELECT "LBR_TYPE" AS lbr_type FROM "CO_SET" WHERE tenant_id=$1 AND "CO_CODE"=$2 LIMIT 1`,
    scope.tenantId,
    scope.coCode,
  );
  const taxes = await salesOrderTaxesTx(tx, scope);
  return {
    taxes,
    labourType: companyLabourType(settings?.lbr_type),
    opening: await salesOrderOpeningTx(tx, scope, taxes.taxInvoice, user),
  };
}
