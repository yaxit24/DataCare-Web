import { saleResidualBody, sumRows, type SaleResidual } from '../../../../lib/saleResidual';

/**
 * G16: the request fields of the Hallmark Sale's UPI and order grids.
 *
 * TR_SALE_HM deletes and rewrites SL_ORD_ADJ and UPI_DATA from the grids on every save (TR_SALE_HM.cs:11439-11493,
 * :11544-11575), so a grid the operator emptied must clear what was stored. The shared Sales Invoice body omits empty
 * grids (lib/saleResidual.ts), and a reopened bill would then keep its stored UPI amount and order reference. Here:
 * - the order grid always travels, empty included, so the writer never falls back to the loaded `orderRef`;
 * - the UPI grid travels with its total as UPI_AMT (MSG2_TOTAL[13, 1], :11114) whenever it has rows or the loaded bill
 *   had UPI rows; a bill that never used the grid keeps the typed UPI amount.
 */
export function hallmarkTenderBody(
  residual: SaleResidual,
  loadedUpiRows: number,
): Record<string, unknown> {
  const body: Record<string, unknown> = saleResidualBody(residual);
  body.orders = (body.orders as unknown[] | undefined) ?? [];
  if (residual.upiRows.length === 0 && loadedUpiRows > 0) {
    body.upiRows = [];
    body.upiAmt = 0;
  }
  return body;
}

/** The UPI amount the grid gives, or null when the grid is not in use. */
export const hallmarkGridUpi = (residual: SaleResidual): number | null =>
  residual.upiRows.length
    ? sumRows(residual.upiRows.filter((row) => row.acCode.trim() !== ''))
    : null;
