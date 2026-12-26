import { yearStockRowsSql } from '../shared/carriedStock.js';
/**
 * The reads the Purchase Return screen makes while a voucher is typed (TR_KR_ISU, `PURC RETURN` mode): the settings and
 * account lists of a new voucher, the Purc Bill help and the item stock label. Lite source line numbers.
 */
import { toIsoDate } from '@datacare/core';
import { withTxBudget } from '../shared/txBudget.js';
import type { VoucherScope } from '../vouchers/numbering.js';
import { purchaseEntryHelps } from './purchaseBookRules.js';
import { PurchaseValidationError } from './purchaseValidation.js';

const text = (value: unknown): string => String(value ?? '').trim();
const num = (value: unknown): number => (value == null ? 0 : Number(value));

export interface ReturnAccountOption {
  code: string;
  name: string;
  group: string;
  groupName: string;
}

/** `GET /purchase-returns/entry-helps`: the shared helps and what this form alone reads when it opens. */
export async function purchaseReturnEntryHelps(
  prisma: any,
  scope: Pick<VoucherScope, 'tenantId' | 'coCode'>,
  user: string,
) {
  const shared = await purchaseEntryHelps(prisma, scope, user);
  const own = await withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    const settings: Array<{ dup: unknown; row_change: unknown }> = await tx.$queryRawUnsafe(
      `SELECT "DUP_PRINT" AS dup,"SL_ROW_CHANGE" AS row_change
         FROM "CO_SET" WHERE tenant_id=$1 AND "CO_CODE"=$2 LIMIT 1`,
      scope.tenantId,
      scope.coCode,
    );
    // The company's column setup of this grid (:3154-3181): YES_NO 'N' hides a column, COL_NEW_NAME is its caption.
    const columns: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
      `SELECT "COL_NAME","COL_NEW_NAME","YES_NO" FROM "COL_MAST"
        WHERE tenant_id=$1 AND "CO_CODE"=$2 AND btrim("BOOK_NAME")='PURC RETURN' ORDER BY row_id`,
      scope.tenantId,
      scope.coCode,
    );
    // The cheque's and the card's account helps (:6283-6289).
    const accounts: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
      `SELECT DISTINCT ON (a."AC_NAME",a."AC_CODE") a."AC_CODE",a."AC_NAME",a."AC_GR",g."AC_GR_NAME"
         FROM "AC_MAST" a
         LEFT JOIN "AC_GROUP" g ON g.tenant_id=a.tenant_id AND g."CO_CODE"=a."CO_CODE" AND g."AC_GR"=a."AC_GR"
        WHERE a.tenant_id=$1 AND a."CO_CODE"=$2 AND a."AC_GR" IN ('02','03','19','22','23')
        ORDER BY a."AC_NAME",a."AC_CODE"`,
      scope.tenantId,
      scope.coCode,
    );
    const options = accounts.map((a) => ({
      code: text(a.AC_CODE),
      name: text(a.AC_NAME),
      group: text(a.AC_GR),
      groupName: text(a.AC_GR_NAME),
    }));
    const inGroups = (...groups: string[]): ReturnAccountOption[] =>
      options.filter((o) => groups.includes(o.group));
    return {
      duplicatePrint: text(settings[0]?.dup).toUpperCase() === 'Y',
      rowChange: text(settings[0]?.row_change).toUpperCase() === 'Y',
      columns: columns.map((c) => ({
        name: text(c.COL_NAME),
        caption: text(c.COL_NEW_NAME) || text(c.COL_NAME),
        shown: text(c.YES_NO).toUpperCase() !== 'N',
      })),
      chequeAccounts: inGroups('02', '22', '03', '23'),
      cardAccounts: inGroups('19', '22', '23'),
    };
  });
  return { ...shared, ...own };
}

/**
 * The Purc Bill help (btnConsiNo_Click, :6772-6803): every purchase of the company and location on a book whose
 * MAIN_BOOK is PURCHASE, whatever its year, by book and number, with its weights.
 */
export async function purchaseReturnBills(
  prisma: any,
  scope: VoucherScope,
): Promise<Array<Record<string, unknown>>> {
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    const rows: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
      `SELECT a."VCH_NO",a."VCH_DATE"::text AS vch_date,c."AC_NAME",a."CO_YEAR",a."CO_BOOK",
              sum(coalesce(a."ITM_GWT",0))::float8 AS gwt,sum(coalesce(a."ITM_NWT",0))::float8 AS nwt,
              sum(coalesce(a."ITM_GWT",0)-coalesce(a."ITM_NWT",0))::numeric(18,3)::float8 AS oth
         FROM "PR_DETL" a
         LEFT JOIN LATERAL (SELECT m."AC_NAME" FROM "AC_MAST" m
                WHERE m.tenant_id=a.tenant_id AND m."CO_CODE"=a."CO_CODE" AND m."AC_CODE"=a."AC_CODE"
                ORDER BY (m."LC_CODE"=a."LC_CODE") DESC,m.row_id LIMIT 1) c ON true
        WHERE a.tenant_id=$1 AND a."CO_CODE"=$2 AND a."LC_CODE"=$3
          AND EXISTS (SELECT 1 FROM "BOOK_DATA" d WHERE d.tenant_id=a.tenant_id AND d."CO_CODE"=a."CO_CODE"
                AND d."LC_CODE"=a."LC_CODE" AND d."CO_BOOK"=a."CO_BOOK" AND d."MAIN_BOOK"='PURCHASE')
        GROUP BY a."VCH_NO",a."VCH_DATE",c."AC_NAME",a."CO_YEAR",a."CO_BOOK"
        ORDER BY a."CO_BOOK",a."VCH_NO",a."CO_YEAR"`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
    );
    return rows.map((r) => ({
      vchNo: text(r.VCH_NO),
      vchDate: toIsoDate(r.vch_date),
      party: text(r.AC_NAME),
      grossWt: num(r.gwt),
      otherWt: num(r.oth),
      netWt: num(r.nwt),
      year: text(r.CO_YEAR),
      book: text(r.CO_BOOK),
    }));
  });
}

/**
 * The "Itm Stock" label (ItmStk, :6957-6986): the item's stock of the year up to the voucher date, of its loose rows
 * (TAG_NO 'N') for an untagged row and of every row for a tagged one. Null when the item has no stock row.
 */
export async function purchaseReturnItemStock(
  prisma: any,
  scope: VoucherScope,
  query: { itCode?: unknown; date?: unknown; tagged?: unknown },
): Promise<{ stock: { pcs: number; grossWt: number; netWt: number } | null }> {
  const itCode = text(query.itCode);
  const date = toIsoDate(text(query.date));
  if (!itCode) return { stock: null };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new PurchaseValidationError('invalid voucher date');
  const loose = text(query.tagged).toUpperCase() !== 'Y';
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    const signed = (column: string) =>
      `sum(CASE WHEN "ITM_SIGN"='+' THEN coalesce("${column}",0) ELSE -coalesce("${column}",0) END)::float8`;
    const yearRows = yearStockRowsSql(
      { tenant: '$1', company: '$2', location: '$3', year: '$4' },
      { tags: !loose },
    );
    const rows: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
      `SELECT count(*)::int n,${signed('ITM_PCS')} pcs,${signed('ITM_GWT')} gwt,${signed('ITM_NWT')} nwt
         FROM ${yearRows} y
        WHERE "IT_CODE"=$5
          AND "VCH_DATE"::date <= $6::date ${loose ? `AND btrim(coalesce("TAG_NO"::text,''))='N'` : ''}`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      scope.coYear,
      itCode,
      date,
    );
    const row = rows[0];
    if (!num(row?.n)) return { stock: null };
    return { stock: { pcs: num(row!.pcs), grossWt: num(row!.gwt), netWt: num(row!.nwt) } };
  });
}
