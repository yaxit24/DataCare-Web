/**
 * SAL-497: the bill's tax rupees typed over, or stored on a reopened bill. BILL_TOTAL works the tax out again only when
 * Net + Disc or the Tax % is another than at the last time (TR_SALE.cs:18962-18967; a reopened bill sets both, :14097,
 * :14102), so the figure stands until one of them changes.
 */
export interface HeldSaleTax {
  key: string;
  amount: string;
}

/** What the tax was fixed on: Net + Disc and the Tax %. */
export const saleTaxKey = (net: number, discount: number, pct: number): string =>
  `${(net + discount).toFixed(2)}|${pct}`;

/** The held tax while its key still fits the bill; undefined = work it out. An emptied cell is 0 (`Val("")`, :18006). */
export const heldSaleTax = (held: HeldSaleTax | null, key: string): number | undefined =>
  held && held.key === key ? Number(held.amount || 0) : undefined;

/** A reopened bill's stored tax. */
export const heldTaxOfView = (view: {
  taxRatePct?: unknown;
  totals?: { net?: unknown; discount?: unknown; tax?: unknown };
}): HeldSaleTax | null =>
  view.totals && Number(view.taxRatePct ?? 0) !== 0
    ? {
        key: saleTaxKey(
          Number(view.totals.net ?? 0),
          Number(view.totals.discount ?? 0),
          Number(view.taxRatePct),
        ),
        amount: String(view.totals.tax ?? 0),
      }
    : null;
