import {
  computeSaleLine,
  formatCell2,
  lineTotalDesktop,
  saleGhatWeight,
  saleLineTaxNet,
  saleMrpRowTotals,
  type RoundingPolicy,
} from '@datacare/core';
import { SaleValidationError, type SaleLineInput } from './sales.js';
import { desktopLabourTypeFor } from '../shared/labourDesktop.js';

/**
 * A Sale line as it posts: the ONE shared Sale line (core `computeSaleLine`, TR_SALE.cs CommPassTotal in IEEE double
 * with .NET Math.Round), the same function the Sale and Sales Quotation previews run, so a preview and a posting
 * cannot differ.
 *
 * The request carries the grid's cells. A supplied `labourRate` is LBR_RATE as the grid holds it and stands; a
 * percentage line without one derives it from LBR_PRC (TR_SALE.cs:10999-11021). A supplied `metalAmount` is a typed
 * ITM_AMT, kept as its "0.00" cell (:9478, :9495). `per_gram` and `per_piece` are the N and P bases with a typed rate;
 * a percentage multiplies the LBR_TYPE the writer persists (`basis`).
 */
export function postedSaleLine(
  line: SaleLineInput,
  fine: number,
  itemRate: number,
  rateWith: string,
  basis: string | undefined,
  policy: RoundingPolicy,
  labourWithGhat: boolean,
): { fine: number; metal: number; labour: number; net: number; labourRate?: number } {
  const num = (v: number | null | undefined): number => Number(v ?? 0);
  const type = line.labourType;
  const r = computeSaleLine(
    {
      pcs: num(line.pcs),
      grossWt: num(line.grossWt),
      netWt: num(line.netWt),
      ghtWt: num(line.ghtWt),
      fineWt: fine,
      rateWith,
      rateType: line.rateType,
      itemRate,
      itemAmount: line.metalAmount == null ? null : num(line.metalAmount),
      labourMode: !type
        ? 'none'
        : type === 'fixed'
          ? 'fixed'
          : type === 'percentage'
            ? type
            : 'rate',
      // The line's LBR_TYPE (saleLineBasis): a per-gram rate multiplies it, as a percentage's derived rate does. A
      // blank column 25 the line carries stays blank: CommPassTotal's default branch, (net + ghat) x rate (:11099).
      labourBasis: type === 'per_piece' ? 'P' : (basis ?? (type === 'per_gram' ? 'N' : '')),
      labourPct: num(line.labourPct),
      labourRate:
        line.labourRate == null ? (type === 'percentage' ? null : 0) : num(line.labourRate),
      labourFixed: num(line.labourFixed),
      otherAmount: num(line.otherAmount),
    },
    {
      labourRateDecimals: policy.labourDecimals,
      allRoundingRemoved: !!policy.allRoundingRemoved,
      labourWithGhat,
    },
  );
  return {
    fine,
    metal: r.itemAmount,
    labour: r.labourAmount,
    net: r.netAmount,
    labourRate: r.labourRate,
  };
}

/**
 * A Sale line's LBR_TYPE, grid column 25 (B114, B36, B120, G107): the basis its labour rate multiplies. A new row takes
 * the company LBR_TYPE (TR_SALE.cs:9135); a scanned tag or an imported approval line brings its own (:12586-12589,
 * :20245-20257); CommPassTotal then computes by it: G on gross (:11104), N on net (+ ghat, :11112-11123), K as
 * (net + ghat) x rate / 1000 (:11108), P on pieces (:11127), any other code (net + ghat) x rate (:11099). The save
 * writes the cell whatever priced the amount (:15425), so a fixed LbrAmt keeps the LType beside it and a blank cell
 * stays blank. `labourBasis` is that cell, blank included; without it the legacy vocabulary decides (per_gram N,
 * per_piece P, a percentage or fixed amount the company type).
 */
export function saleLineBasis(
  line: Pick<SaleLineInput, 'labourType' | 'labourBasis'>,
  companyDefault: string | undefined,
): string {
  const code = String(line.labourBasis ?? '')
    .trim()
    .toUpperCase();
  // The cell is copied as stored (an approval can carry another code, e.g. 'W'); CommPassTotal's switch then takes its
  // default branch, (net + ghat) x rate (:11084-11127), as core computeSaleLine does for an unknown code.
  if (code.length > 1) throw new SaleValidationError(`labourBasis must be one letter: ${code}`);
  if (line.labourType === 'per_piece') return 'P';
  if (line.labourBasis != null) return code;
  return desktopLabourTypeFor(line.labourType, companyDefault);
}

/**
 * The quantity LBR_RATE_GEN divides LBR_AMT by (TR_SALE.cs:11138-11186, the switch at :11145): P the pieces (:11182),
 * N the net weight, + ghat unless LBR_WITH_GHT is 'N' (:11167-11179), K (net + ghat) / 1000 (:11163), and every other
 * code, G and blank included, the gross weight (the default branch, :11159-11160).
 */
export function saleLineBasisQuantity(
  line: Pick<SaleLineInput, 'pcs' | 'grossWt' | 'netWt' | 'ghtWt'>,
  basis: string,
  labourWithGhat = true,
): number {
  const n = (v: unknown) => Number(v ?? 0) || 0;
  if (basis === 'P') return n(line.pcs);
  if (basis === 'N') return labourWithGhat ? n(line.netWt) + n(line.ghtWt) : n(line.netWt);
  if (basis === 'K') return (n(line.netWt) + n(line.ghtWt)) / 1000;
  return n(line.grossWt);
}

/**
 * A Sale line that sends Ghat % without a ghat weight takes the grid's own derivation, ITM_GHT_WT =
 * Format(ITM_NWT x ITM_GHT_PRC / 100, "0.000") (TR_SALE.cs:10581), as the page preview does; a sent weight wins.
 */
export function withSaleGhat<T extends Pick<SaleLineInput, 'ghtWt' | 'ghtPct' | 'netWt'>>(
  line: T,
): T {
  if (line.ghtWt != null || !line.ghtPct) return line;
  return { ...line, ghtWt: saleGhatWeight(Number(line.netWt ?? 0), Number(line.ghtPct)) };
}

/**
 * U209: a line with its own Tax% stores its Tot Amt cell and the Net Amt taken out of it (TR_SALE.cs:11596-11614), and
 * the bill totals column 37 (:19192); without one Tot Amt = Net Amt = the parts (:11548, :11570).
 */
export function saleLineTotals<P extends { net: number; metal: number; labour: number }>(
  line: SaleLineInput,
  parts: P,
  policy: RoundingPolicy,
): { totAmt: number; calc: P } {
  const num = (v: number | null | undefined): number => Number(v ?? 0);
  const ownTax = num(line.taxPct);
  if (line.mrpPriced) {
    // B265: the MRP branch of CommPassTotal (TR_SALE.cs:11109-11165 NextDm).
    const row = { mrp: num(line.mrp), discountPct: num(line.discountPct), taxPct: ownTax };
    const { totAmt, netAmt } = saleMrpRowTotals(row, policy);
    return { totAmt, calc: { ...parts, metal: 0, labour: 0, net: netAmt } };
  }
  const partsTotal = lineTotalDesktop({
    itemAmount: parts.metal,
    labourAmount: parts.labour,
    otherAmount: num(line.otherAmount),
  });
  const totAmt = ownTax !== 0 && line.totAmt != null ? num(line.totAmt) : partsTotal;
  if (!Number.isFinite(totAmt) || (line.netAmt != null && !Number.isFinite(num(line.netAmt))))
    throw new SaleValidationError('line totAmt / netAmt must be numbers');
  if (ownTax === 0) return { totAmt, calc: parts };
  const net =
    line.netAmt != null
      ? formatCell2(num(line.netAmt))
      : saleLineTaxNet(totAmt, ownTax, !!policy.allRoundingRemoved);
  return { totAmt, calc: { ...parts, net } };
}
