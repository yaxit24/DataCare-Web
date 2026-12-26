import { withTxBudget } from '../shared/txBudget.js';
import type { VoucherListScope } from './list.js';

/**
 * The voucher help of a transaction form: BtnF1_Click, MS_HELP over the open book's vouchers in number order, with the
 * form's own columns (HelpSelect = 0, so the last voucher is current). One row for each voucher.
 *
 * - purchase        TR_PURC.cs:13786-13800: RefNo, VchDesc, User, NetWt, Fine, TotAmt
 * - purchase-return TR_KR_ISU.cs:5598-5611: RefNo, VchDesc, User, Grwt; the party's name from AC_MAST
 * - sales-return    TR_SALE_RTN.cs:15172-15186: VchDesc, User
 * - wholesale       TR_WH_SALE.cs:13874-13900: RefNo, VchDesc, User, FineCr, FineDr, CrAmt, DrAmt; name from AC_MAST
 * - order           TR_SALE_ORD.cs:10054-10066: VchDesc, User, OrdAmt, AdjAmt, only orders whose advance is still open
 * - order-all       TR_SALE_ORD.cs:11673-11686: the same for every order (BtnAll)
 * - tag-opening     TR_TAG_OPBL.cs:11445-11456: StkItCode, Remark (VCH_DESC), User; no party
 *
 * Read-only and scoped to the session's company, location and year (RLS keeps the tenant).
 */
const text = (column: string): string => `coalesce(${column}::text,'')`;
const fixed = (column: string, places: 2 | 3): string =>
  `to_char(coalesce(${column},0)::numeric,'FM999999999999990.${'0'.repeat(places)}')`;

const AC_MAST_NAME = `coalesce((SELECT m."AC_NAME" FROM "AC_MAST" m WHERE m.tenant_id=a.tenant_id AND m."CO_CODE"=a."CO_CODE"
  AND m."AC_CODE"=a."AC_CODE" ORDER BY (m."LC_CODE"=a."LC_CODE") DESC, m.row_id LIMIT 1),'')`;
const detailSum = (table: string, column: string): string =>
  `(SELECT sum(c.${column}) FROM "${table}" c WHERE c.tenant_id=a.tenant_id AND c."CO_CODE"=a."CO_CODE" AND c."LC_CODE"=a."LC_CODE"
     AND c."CO_YEAR"=a."CO_YEAR" AND c."CO_BOOK"=a."CO_BOOK" AND c."VCH_NO"=a."VCH_NO")`;
/** SL_ORD_ADJ of an order: `+` its advance, `-` what a bill or a cancel used of it. */
const orderSum = (amount: string): string =>
  `(SELECT sum(${amount}) FROM "SL_ORD_ADJ" b WHERE b.tenant_id=a.tenant_id AND b."CO_CODE"=a."CO_CODE" AND b."ORD_LC"=a."LC_CODE"
     AND b."ORD_YRCD"=a."CO_YEAR" AND b."ORD_DBCD"=a."CO_BOOK" AND b."ORD_NO"=a."VCH_NO")`;
const ORDER_COLUMNS = {
  ordAmt: fixed('a."ADV_AMT"', 2),
  adjAmt: fixed(orderSum(`CASE WHEN b."ORD_SIGN"='-' THEN b."ORD_AMT" ELSE 0 END`), 2),
};

interface Layout {
  table: string;
  /** The party's name: the voucher's own, or AC_MAST's as the form's query joins it. */
  name: string;
  columns: Record<string, string>;
  where?: string;
}

const LAYOUTS: Record<string, Layout> = {
  purchase: {
    table: 'PR_DATA',
    name: text('a."AC_NAME"'),
    columns: {
      refNo: text('a."BILL_NO"'),
      netWt: fixed(detailSum('PR_DETL', '"ITM_NWT"'), 3),
      fine: fixed('a."PARTY_FINE"', 3),
      totAmt: fixed('a."TOT_AMT"', 2),
    },
  },
  'purchase-return': {
    table: 'PR_DATA',
    name: AC_MAST_NAME,
    columns: { refNo: text('a."BILL_NO"'), grossWt: fixed(detailSum('PR_DETL', '"ITM_GWT"'), 3) },
  },
  'sales-return': { table: 'SL_DATA', name: text('a."AC_NAME"'), columns: {} },
  wholesale: {
    table: 'RATE_CUT_DATA',
    name: AC_MAST_NAME,
    columns: {
      refNo: text('a."BILL_NO"'),
      fineCr: fixed('a."TOT_FINE_CR"', 3),
      fineDr: fixed('a."TOT_FINE_DR"', 3),
      crAmt: fixed('a."PR_NET_AMT"', 2),
      drAmt: fixed('a."SL_NET_AMT"', 2),
    },
  },
  order: {
    table: 'SL_ORD_DATA',
    name: text('a."AC_NAME"'),
    columns: ORDER_COLUMNS,
    where: `${orderSum(`CASE WHEN b."ORD_SIGN"='+' THEN b."ORD_AMT" ELSE -b."ORD_AMT" END`)} > 0`,
  },
  'tag-opening': {
    table: 'BAR_DATA',
    name: `''`,
    columns: { stkItCode: text('a."STK_IT_CODE"') },
  },
  'order-all': { table: 'SL_ORD_DATA', name: text('a."AC_NAME"'), columns: ORDER_COLUMNS },
};

export type VoucherHelpRow = Record<string, string>;

export async function voucherHelp(
  prisma: any,
  scope: VoucherListScope,
  layoutName: string,
  book: string,
): Promise<VoucherHelpRow[]> {
  const layout = Object.hasOwn(LAYOUTS, layoutName) ? LAYOUTS[layoutName] : undefined;
  // Fail closed, as the recent list does: no complete scope, no rows.
  if (!layout || !scope.coCode || !scope.lcCode || !scope.coYear || !book) return [];
  const extra = Object.entries(layout.columns)
    .map(([key, sql]) => `, ${sql} AS "${key}"`)
    .join('');
  return withTxBudget(prisma, scope.tenantId, 'read', (tx: any) =>
    tx.$queryRawUnsafe(
      `SELECT DISTINCT ON (a."VCH_NO") a."VCH_NO" AS "vchNo", coalesce(to_char(a."VCH_DATE",'DD/MM/YYYY'),'') AS "vchDate",
              ${layout.name} AS "partyName", ${text('a."VCH_DESC"')} AS "vchDesc", ${text('a."MAIN_USER"')} AS "user"${extra}
         FROM "${layout.table}" a
        WHERE a.tenant_id=$1 AND a."CO_CODE"=$2 AND a."LC_CODE"=$3 AND a."CO_YEAR"=$4 AND a."CO_BOOK"=$5
              ${layout.where ? `AND ${layout.where}` : ''}
        ORDER BY a."VCH_NO", (coalesce(a."AC_CODE",'')='') , a.row_id`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      scope.coYear,
      book,
    ),
  );
}
