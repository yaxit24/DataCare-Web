import { voucherKeyWhere } from './voucherDocument.js';

/**
 * One SL_IDTL record printed under its sale line. SalesBillA4Gst groups its records by the line (Section9) and prints a
 * Detail section (Section5) for each SL_IDTL record of that line: `ITEM_MAST_IDTL.IT_NAME`, `SL_IDTL.IT_PCS`,
 * `SL_IDTL.IT_GWT`, `SL_IDTL.IT_RATE` and `SL_IDTL.IT_AMT`, under the Product, Pcs, Gr Wt., Rate and Amount columns
 * (web/apps/api/report-specs/SalesBillA4Gst.spec.json, Section5).
 */
export interface SaleSubItem {
  name: string;
  pcs: number;
  grossWt: number;
  rate: number;
  amount: number;
  /** SL_IDTL.IT_NET_AMT, which SalesBillHz and SalesBillVr print. */
  netAmount: number;
}

/**
 * Hands every line of the sale its own SL_IDTL rows as `SUB_ITEMS`, in ISR_NO order (`[]` for a line with none). The
 * rows are read by the complete voucher key (`params` are `voucherKeyParams`), like the lines themselves, so a voucher
 * of another book, year or location with the same number never shows up. An item without a name prints its code, as a
 * line does.
 */
export async function attachSaleSubItemsTx(
  tx: any,
  params: unknown[],
  lines: Array<Record<string, any>>,
): Promise<void> {
  const rows: any[] = lines.length
    ? await tx.$queryRawUnsafe(
        `SELECT d."SR_NO"::float AS sr, d."IT_CODE" AS code, i."IT_NAME" AS name, d."IT_PCS"::float AS pcs,
                d."IT_GWT"::float AS gwt, d."IT_RATE"::float AS rate, d."IT_AMT"::float AS amt,
                d."IT_NET_AMT"::float AS net
           FROM "SL_IDTL" d
           LEFT JOIN "ITEM_MAST" i ON i.tenant_id=d.tenant_id AND i."CO_CODE"=d."CO_CODE" AND i."IT_CODE"=d."IT_CODE"
          WHERE ${voucherKeyWhere('d')} ORDER BY d."SR_NO", d."ISR_NO", d.row_id`,
        ...params,
      )
    : [];
  for (const line of lines) {
    line.SUB_ITEMS = rows
      .filter((row) => Number(row.sr) === Number(line.SR_NO))
      .map((row): SaleSubItem => ({
        name: String(row.name ?? '').trim() || String(row.code ?? '').trim(),
        pcs: Number(row.pcs) || 0,
        grossWt: Number(row.gwt) || 0,
        rate: Number(row.rate) || 0,
        amount: Number(row.amt) || 0,
        netAmount: Number(row.net) || 0,
      }));
  }
}
