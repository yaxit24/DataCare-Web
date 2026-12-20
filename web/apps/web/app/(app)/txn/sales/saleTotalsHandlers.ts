import type { Dispatch, SetStateAction } from 'react';
import {
  commitSaleLineTotals,
  type SaleLineTotalsRow,
  type TotalsCell,
} from '../../../../lib/saleLineTotals';

/** U209: a cell leave runs the row's CommPassTotal for cells 35-37 (lib/saleLineTotals.ts); typing only drafts it. */
export function saleTotalsHandlers<L extends SaleLineTotalsRow>(
  setLines: Dispatch<SetStateAction<L[]>>,
  preview: (
    l: L,
  ) => Parameters<typeof commitSaleLineTotals>[2] extends (x: never) => infer P ? P : never,
  context: (l: L) => Parameters<typeof commitSaleLineTotals>[3],
) {
  return {
    leaveTotalsCell: (i: number, cell: TotalsCell | null) =>
      setLines((ls) =>
        ls.map((l, j) => (j === i ? (commitSaleLineTotals(l, cell, preview, context(l)) as L) : l)),
      ),
    totalsDraft: (i: number, cell: TotalsCell, value: string) =>
      setLines((ls) =>
        ls.map((l, j) =>
          j === i ? { ...l, totalsDraft: { ...l.totalsDraft, [cell]: value } } : l,
        ),
      ),
  };
}
