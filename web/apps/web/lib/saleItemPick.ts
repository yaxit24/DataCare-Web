/**
 * The cells a chosen item fills in a Sales grid row (NextDm TR_SALE.cs:12700-12790), from GET /sales/item-pick. Only cells
 * the desktop finds empty are filled:
 * - LType 'P' on a new row that is the grid's last, for a RATE_TYPE 'P' item (:12701-12704);
 * - ItRate, the day's rate, while ItRate and Mrp are 0 (:12719-12753);
 * - LbrRate and, when the company shows the Lbr% column, Lbr% on a new row while they are 0 (:12760-12788).
 */
export interface SaleItemPickCells {
  found: boolean;
  rateType: string;
  rate?: number | null;
  labourRate: number;
  labourPct: number;
}

export interface SalePickRow {
  itCode: string;
  rate: string;
  mrp: string;
  making: string;
  lbrPct: string;
  /** A reopened bill's row (column 63 is not 'A'). */
  savedRow?: boolean;
}

const n = (v: string | undefined) => Number(v || 0) || 0;

export function salePickedCells<L extends SalePickRow>(
  line: L,
  pick: SaleItemPickCells,
  at: {
    lastRow: boolean;
    lbrPctShown: boolean;
    editLine: (line: L, key: 'rate' | 'making' | 'lbrPct' | 'lbrType', value: string) => L;
  },
): L {
  if (!pick.found) return line;
  const fresh = !line.savedRow;
  let next = line;
  if (fresh && at.lastRow && pick.rateType === 'P') next = at.editLine(next, 'lbrType', 'P');
  if (pick.rate != null && n(next.rate) === 0 && n(next.mrp) === 0)
    next = at.editLine(next, 'rate', pick.rate.toFixed(2));
  if (fresh && pick.labourRate !== 0 && n(next.making) === 0)
    next = at.editLine(next, 'making', pick.labourRate.toFixed(2));
  if (fresh && at.lbrPctShown && pick.labourPct !== 0 && n(next.lbrPct) === 0)
    next = at.editLine(next, 'lbrPct', pick.labourPct.toFixed(2));
  return next;
}
