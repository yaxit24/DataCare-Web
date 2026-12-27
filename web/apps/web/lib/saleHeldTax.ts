import { vbVal } from '@datacare/core';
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
  held && held.key === key ? vbVal(held.amount) : undefined;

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

/**
 * SAL-500: the TCS rupees, typed or stored. With a TCS % BILL_TOTAL works them out again when the net, the discount, the
 * tax or the % changes (TR_SALE.cs:18961-18966, :19014-19023); rupees typed without a % stand.
 */
export const saleTcsKey = (taxKey: string, tcsPct: number): string =>
  tcsPct ? `${taxKey}|${tcsPct}` : '';

/** A reopened bill's stored TCS, beside its tax key. */
export const heldTcsOfView = (
  view: { tcsPct?: unknown; tcsAmount?: unknown } & Parameters<typeof heldTaxOfView>[0],
): HeldSaleTax | null =>
  Number(view.tcsAmount ?? 0) || Number(view.tcsPct ?? 0)
    ? {
        key: saleTcsKey(
          saleTaxKey(
            Number(view.totals?.net ?? 0),
            Number(view.totals?.discount ?? 0),
            Number(view.taxRatePct ?? 0),
          ),
          Number(view.tcsPct ?? 0),
        ),
        amount: String(view.tcsAmount ?? 0),
      }
    : null;
