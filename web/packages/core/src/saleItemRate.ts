import type { SaleLineCells } from './saleLine.js';

/**
 * The ItRate a typed ItAmt gives back on a Sale grid row (TR_SALE.cs:12982-12986 clears the rate, :10819-10874 works it
 * out when the ItAmt cell is left): the amount over the weight that `computeSaleLine` prices, x 10 for a rate per 10 g,
 * x 1000 per kg, over the pieces for rate type P. `roundItemRate` is Math.Round(.., ITM_RATE_ROF). The typed amount
 * itself stands (tracker 82 takes the new rate, :10874). 0 when there is no weight or no pieces to divide by.
 *
 * One expression is not copied: for the default type the desktop writes `amount / net + ghat` (:10858), which adds
 * grams to rupees. The price of the row is `(net + ghat) x rate` (:10799), so the rate here is `amount / (net + ghat)`;
 * without a ghat weight both give the same rate (docs/handbook/web/desktop-adaptations.md).
 */
export function saleItemRateFromAmount(
  cells: Pick<
    SaleLineCells,
    'pcs' | 'grossWt' | 'netWt' | 'ghtWt' | 'fineWt' | 'rateWith' | 'rateType'
  >,
  amount: number,
  roundItemRate: (rate: number) => number,
): number {
  if (!amount) return 0;
  const type = String(cells.rateType ?? '')
    .trim()
    .toUpperCase();
  const code = String(cells.rateWith ?? '')
    .trim()
    .toUpperCase()
    .slice(0, 1);
  const over = (quantity: number, factor = 1): number =>
    quantity === 0 ? 0 : roundItemRate((amount / quantity) * factor);
  if (type === 'P') return over(cells.pcs);
  const fine = cells.fineWt === 0 ? cells.netWt + cells.ghtWt : cells.fineWt;
  const weight = code === 'F' ? fine : code === 'G' ? cells.grossWt : cells.netWt;
  if (type === '1') return over(weight + cells.ghtWt, 10);
  if (type === 'K') return over(weight + cells.ghtWt, 1000);
  if (code === 'F') return over(weight);
  if (code === 'P') return over(cells.pcs);
  return over(weight + cells.ghtWt);
}
