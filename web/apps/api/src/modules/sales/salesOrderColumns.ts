import type { VoucherScope } from '../vouchers/numbering.js';

/**
 * The Sales Order's column setup: COL_MAST rows of BOOK_NAME 'SALE_ORDER' for the item grid (NextDm TR_SALE_ORD.cs:5444-
 * 5460) and 'TAG_IDTL' for the stone grid (:4690-4706). YES_NO 'N' gives the column no width, COL_NEW_NAME is its
 * caption. A company without the rows shows every column under its own name.
 */
export interface OrderColumn {
  name: string;
  caption: string;
  hidden: boolean;
}

const text = (value: unknown): string => String(value ?? '').trim();

export async function salesOrderColumnsTx(
  tx: any,
  scope: Pick<VoucherScope, 'tenantId' | 'coCode'>,
): Promise<{ columns: OrderColumn[]; stoneColumns: OrderColumn[] }> {
  const rows: Array<{ book: unknown; name: unknown; caption: unknown; shown: unknown }> =
    await tx.$queryRawUnsafe(
      `SELECT upper(btrim("BOOK_NAME")) AS book,"COL_NAME" AS name,"COL_NEW_NAME" AS caption,"YES_NO" AS shown
         FROM "COL_MAST"
        WHERE tenant_id=$1 AND "CO_CODE"=$2 AND upper(btrim("BOOK_NAME")) IN ('SALE_ORDER','TAG_IDTL')
        ORDER BY 1,2`,
      scope.tenantId,
      scope.coCode,
    );
  const of = (book: string) =>
    rows
      .filter((row) => text(row.book) === book)
      .map((row) => ({
        name: text(row.name),
        caption: text(row.caption) || text(row.name),
        hidden: text(row.shown).toUpperCase() === 'N',
      }));
  return { columns: of('SALE_ORDER'), stoneColumns: of('TAG_IDTL') };
}

/** The UPI types used before, which the UPI grid's type cell lists (:3898: SELECT DISTINCT UPI_TYPE FROM UPI_DATA). */
export async function usedUpiTypesTx(tx: any, tenantId: string): Promise<string[]> {
  const rows: Array<{ type: string }> = await tx.$queryRawUnsafe(
    `SELECT DISTINCT btrim("UPI_TYPE") AS type FROM "UPI_DATA"
      WHERE tenant_id=$1 AND btrim(coalesce("UPI_TYPE",''))<>'' ORDER BY 1`,
    tenantId,
  );
  return rows.map((row) => row.type);
}

/**
 * RATE_FIX as the save writes it (:9235-9245): the RtFix cell while the column is shown; with the column hidden, 'Y' on
 * a row with a rate and 'N' on one without.
 */
export function savedRateFix(columns: readonly OrderColumn[], typed: unknown, rate: number) {
  if (columns.some((column) => column.name === 'RtFix' && column.hidden)) return rate ? 'Y' : 'N';
  return text(typed).slice(0, 1) || null;
}
