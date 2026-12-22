/**
 * The keys of the Sales totals grid MSG2_TOTAL (TR_SALE.cs:18287-18947). A cell is `row,column` as on the desktop: rows
 * 1 Discount, 2 Tax, 3 TCS, 4 Round-off or TDS, 6 Cheque, 7 Card, 8 Order advance, 9 Old Gold, 10 Old Silver, 11 Scheme,
 * 12 Cash, 13 Cash Paid, 14 Kasar (0 Net, 5 Total and 15 Os are figures only); columns 1 name, 2 per cent or number,
 * 3 amount. After Kasar come Employee, Bank Name, Cr Days, Vch Desc and Save (:17648, :19225, :20357), rows 21 to 24.
 */
export type TotalsCellAt = { row: number; column: number };
export const EMPLOYEE_ROW = 21;
const AMOUNT = 3;

/**
 * Where Enter goes: from the name or per-cent column to the amount, except that the tax, TCS and TDS names go to Cheque
 * (:18425-18615) and Discount's amount to the tax name (:18936); from the tax or round-off amount to Cheque (:18632-18645);
 * from any other amount to the next row's. `exists` tells the cells this bill shows.
 */
export function nextTotalsCell(
  at: TotalsCellAt,
  exists: (cell: TotalsCellAt) => boolean,
): TotalsCellAt | null {
  const from = (row: number, column = AMOUNT): TotalsCellAt | null => {
    for (let r = row; r <= EMPLOYEE_ROW + 3; r++)
      for (const c of [column, AMOUNT, 1, 2])
        if (exists({ row: r, column: c })) return { row: r, column: c };
    return null;
  };
  const { row, column } = at;
  if (row > 14) return from(row + 1);
  if (column === 1 && row >= 2 && row <= 4) return from(6);
  if (column < AMOUNT) {
    for (let c = column + 1; c <= AMOUNT; c++)
      if (exists({ row, column: c })) return { row, column: c };
  }
  if (row === 2 || row === 4) return from(6);
  if (row === 1 || row === 3) return from(row + 1, 1);
  return from(row + 1);
}

/** Where an arrow goes (:18351-18374): one cell, over what this bill does not show; null at the edge. */
export function arrowTotalsCell(
  at: TotalsCellAt,
  key: string,
  exists: (cell: TotalsCellAt) => boolean,
): TotalsCellAt | null {
  const step = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[key];
  if (!step || at.row > 14) return null;
  let { row, column } = at;
  for (;;) {
    row += step[0]!;
    column += step[1]!;
    if (row < 1 || row > 14 || column < 1 || column > AMOUNT) return null;
    if (exists({ row, column })) return { row, column };
  }
}
