import { Decimal } from 'decimal.js';
import { dotNetRoundDouble } from './money.js';

/**
 * One Sale grid row, computed the way `TR_SALE.cs` CommPassTotal computes it. This is the ONE implementation the Sale
 * and Sales Quotation previews and the API's `computeLine` share, so a preview can never differ from a posting.
 *
 * Arithmetic is IEEE double in the desktop's statement order (`Conversion.Val` returns a double), rounded with .NET
 * `Math.Round(double, digits)` (half to even on the scaled double, `dotNetRoundDouble`) at exactly the points the
 * desktop rounds, and a cell the desktop writes with `Strings.Format(.., "0.00")` goes through `formatCell2`.
 */

/**
 * VB `Strings.Format(Val(x), "0.00")` read back with `Val`: .NET Framework formats a double from its 15 significant
 * digits and rounds the last place half away from zero. So a typed 0.315 becomes "0.32" (TR_SALE.cs:9479-9496 for
 * the labour rate cell, :9478/:9495 for the amount cell).
 */
export function formatCell2(value: number): number {
  return formatCell(value, 2);
}

/** `Strings.Format(x, "0.000")` (or any fixed places) read back with `Val`, as `formatCell2`. */
export function formatCell(value: number, places: number): number {
  if (!Number.isFinite(value)) return 0;
  return new Decimal(value.toPrecision(15))
    .toDecimalPlaces(places, Decimal.ROUND_HALF_UP)
    .toNumber();
}

/**
 * The Sale grid's ghat weight from Ghat %: `ITM_GHT_WT = Format(ITM_NWT * ITM_GHT_PRC / 100, "0.000")`
 * (TR_SALE.cs:10581). Used by the preview and by the API for a line that sends Ghat % without a ghat weight.
 */
export function saleGhatWeight(netWt: number, ghtPct: number): number {
  return formatCell((netWt * ghtPct) / 100, 3);
}

/** How the row's labour is priced. `rate` and `percentage` multiply an LBR_TYPE basis; `fixed` is a web amount. */
export type SaleLineLabourMode = 'none' | 'rate' | 'percentage' | 'fixed';

export interface SaleLineCells {
  /** ITM_PCS, ITM_GWT, ITM_NWT, ITM_GHT_WT, ITM_FINE: grid columns 11, 12, 14, 17, 20. */
  pcs: number;
  grossWt: number;
  netWt: number;
  ghtWt: number;
  fineWt: number;
  /** The line's effective RtWith (column 21: N, G, F or P) and the item RATE_TYPE (column 58). */
  rateWith: string;
  rateType?: string;
  /** ITM_RATE, column 22, as the grid holds it; it is never rounded before it is multiplied. */
  itemRate: number;
  /** A TYPED ITM_AMT (column 23). Absent: the amount is computed from the rate. */
  itemAmount?: number | null;
  labourMode: SaleLineLabourMode;
  /** LBR_TYPE, column 25: the basis LBR_RATE multiplies (G, N, K, P, else blank). */
  labourBasis: string;
  /** LBR_PRC, column 24. */
  labourPct: number;
  /** LBR_RATE, column 26. Absent on a percentage row: it is derived from LBR_PRC (TR_SALE.cs:11021). */
  labourRate?: number | null;
  labourFixed?: number;
  otherAmount: number;
}

export interface SaleLineSettings {
  /** CO_SET.LBR_ROF: the decimals of a derived labour rate (MsLbrRof). */
  labourRateDecimals: number;
  /** CO_SET.ALL_ROF_REMOVE = 'Y': line amounts keep 2 decimals instead of 0 (TR_SALE.cs:10343-10362). */
  allRoundingRemoved: boolean;
  /** CO_SET_NEW.LBR_WITH_GHT <> 'N' (blank default Y). */
  labourWithGhat: boolean;
  /** The Sales Return's basis switch falls back to gross weight (TR_SALE_RTN.cs:4975-4993). */
  basisRule?: 'sale' | 'saleReturn';
}

export interface SaleLineResult {
  itemAmount: number;
  /** LBR_RATE as stored (column 26), or undefined on a row with no rate-priced labour. */
  labourRate?: number;
  labourAmount: number;
  /** NET_AMT = ITM_AMT + LBR_AMT + OTH_AMT, the 2 dp sum (TR_SALE.cs:11548). */
  netAmount: number;
}

/** `Math.Round(ITM_RATE * LBR_PRC / 100.0, MsLbrRof)`, then the "0.00" cell (TR_SALE.cs:11021). */
export function derivedLabourRate(itemRate: number, pct: number, decimals: number): number {
  const raw = (itemRate * pct) / 100;
  return raw === 0 ? 0 : formatCell2(dotNetRoundDouble(raw, decimals));
}

/** The ITM_AMT expression of TR_SALE.cs:10802-10932, in double, before rounding. */
function itemAmountRaw(c: SaleLineCells): number {
  const rateType = String(c.rateType ?? '')
    .trim()
    .toUpperCase();
  const code = String(c.rateWith ?? '')
    .trim()
    .toUpperCase()
    .slice(0, 1);
  if (rateType === 'P') return c.pcs * c.itemRate;
  // num5: the weight column the rate applies to (gross for G, fine for F, else net).
  const num5 =
    code === 'F'
      ? c.fineWt === 0
        ? c.netWt + c.ghtWt
        : c.fineWt
      : code === 'G'
        ? c.grossWt
        : c.netWt;
  if (rateType === '1') return (num5 + c.ghtWt) * (c.itemRate / 10);
  if (rateType === 'K') return (num5 + c.ghtWt) * (c.itemRate / 1000);
  if (code === 'F') return num5 * c.itemRate;
  if (code === 'P') return c.pcs * c.itemRate;
  return (num5 + c.ghtWt) * c.itemRate;
}

/** The LBR_AMT expression of TR_SALE.cs:11084-11127 (Sales Return :4975-4993), in double, before rounding. */
function labourAmountRaw(c: SaleLineCells, rate: number, s: SaleLineSettings): number {
  const code = String(c.labourBasis ?? '')
    .trim()
    .toUpperCase()
    .slice(0, 1);
  switch (code) {
    case 'P':
      return c.pcs * rate;
    case 'N':
      return s.labourWithGhat ? (c.netWt + c.ghtWt) * rate : c.netWt * rate;
    case 'K':
      return (c.netWt + c.ghtWt) * (rate / 1000);
    case 'G':
      return c.grossWt * rate;
    default:
      return s.basisRule === 'saleReturn' ? c.grossWt * rate : (c.netWt + c.ghtWt) * rate;
  }
}

export function computeSaleLine(c: SaleLineCells, s: SaleLineSettings): SaleLineResult {
  // `digits` / `digits2`: 0, or 2 under ALL_ROF_REMOVE (TR_SALE.cs:10343-10362).
  const digits = s.allRoundingRemoved ? 2 : 0;
  const itemAmount =
    c.itemAmount != null
      ? formatCell2(c.itemAmount)
      : c.itemRate === 0
        ? 0
        : formatCell2(dotNetRoundDouble(itemAmountRaw(c), digits));
  let labourRate: number | undefined;
  let labourAmount = 0;
  if (c.labourMode === 'rate' || c.labourMode === 'percentage') {
    labourRate =
      c.labourRate != null
        ? formatCell2(c.labourRate)
        : c.labourMode === 'percentage'
          ? derivedLabourRate(c.itemRate, c.labourPct, s.labourRateDecimals)
          : 0;
    labourAmount = formatCell2(dotNetRoundDouble(labourAmountRaw(c, labourRate, s), digits));
  } else if (c.labourMode === 'fixed') {
    labourAmount = formatCell2(dotNetRoundDouble(c.labourFixed ?? 0, digits));
  }
  const netAmount = new Decimal(itemAmount)
    .plus(labourAmount)
    .plus(c.otherAmount || 0)
    .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
    .toNumber();
  return { itemAmount, labourRate, labourAmount, netAmount };
}

/** The grid cells one edit touches, with the column-83 tracker (the LBR_PRC the stored LBR_RATE came from). */
export interface SaleGridLabourCells {
  rate?: string;
  making?: string;
  lbrPct?: string;
  /** Column 83: the LBR_PRC last applied to LBR_RATE ('' = none). Restored from LBR_PRC on reopen (:21091-21096). */
  lbrPctApplied?: string;
  metalAmount?: string;
  pcs?: string;
  grossWt?: string;
  ghtPct?: string;
  /** Cells 17 and 28, ghat weight and amount; '' is worked out from the percentage, the net weight and the rate. */
  ghtWt?: string;
  ghatAmount?: string;
}

const val = (v: string | number | undefined | null): number => {
  const x = Number(String(v ?? '').trim() || 0);
  return Number.isFinite(x) ? x : 0;
};

/**
 * One cell edit followed by CommPassTotal's own bookkeeping, in the desktop's order:
 *
 * - a changed item rate, weight, pieces, touch or RtWith on a row with weight or pieces re-prices ITM_AMT, so a typed
 *   amount is dropped, and resets column 83 (TR_SALE.cs:10413-10790, :10822-10880);
 * - Lbr% set to 0 clears LBR_RATE (:11033-11048);
 * - whenever LBR_PRC differs from column 83 and the item rate is not 0, LBR_RATE is re-derived and column 83 takes
 *   LBR_PRC (:10999-11021). A percentage entered before the item rate therefore waits for it, and a Making/g typed
 *   after the percentage stands.
 */
/**
 * Cells whose edit makes CommPassTotal price the row again: the rate (column 22 against its tracker 82) and the
 * weights, pieces, touch and RtWith, whose edits reset column 82 (TR_SALE.cs:10413-10790). Re-pricing also resets
 * column 83, so a percentage row re-derives its labour rate (:10876-10880).
 */
const AMOUNT_INPUTS = new Set([
  'rate',
  'pcs',
  'grossWt',
  'lessWt',
  'netWt',
  'ghtWt',
  'ghtPct',
  'touch',
  'westPct',
  'rateWith',
]);

/** The weights whose edit changes cell 14, Net Wt. */
const NET_INPUTS = new Set(['grossWt', 'lessWt', 'netWt']);

/**
 * B335: a changed Ghat % gives the ghat weight anew, 0 when it is emptied (TR_SALE.cs:10456-10471), and so does a changed net
 * weight on a row with a percentage (:10505-10520). The ghat amount is ghat weight x rate again after either, a typed ghat
 * weight or another rate (:10483-10537). A reopened row holds both as stored, so they are emptied here and worked out.
 */
function withGhatAnew<T extends SaleGridLabourCells>(row: T, key: string): T {
  const anew = key === 'ghtPct' || (NET_INPUTS.has(key) && val(row.ghtPct) !== 0);
  if (!anew && key !== 'ghtWt' && key !== 'rate') return row;
  return {
    ...row,
    ...(anew && row.ghtWt !== undefined ? { ghtWt: '' } : {}),
    ...(row.ghatAmount !== undefined ? { ghatAmount: '' } : {}),
  };
}

export function applySaleGridEdit<T extends SaleGridLabourCells>(
  row: T,
  key: keyof T,
  value: string,
  labourRateDecimals: number,
): T {
  const cur = row[key] as unknown as string | undefined;
  const edited: T = { ...row, [key]: value };
  const next = val(value) !== val(cur) ? withGhatAnew(edited, String(key)) : edited;
  const repriced = AMOUNT_INPUTS.has(String(key)) && String(value ?? '') !== String(cur ?? '');
  if (repriced && val(next.grossWt) + val(next.pcs) !== 0) {
    next.lbrPctApplied = '';
    next.metalAmount = '';
  }
  if (key === 'lbrPct' && val(value) === 0) {
    next.making = '';
    next.lbrPctApplied = '';
    return next;
  }
  const itemRate = val(next.rate);
  if (val(next.lbrPct) !== 0 && val(next.lbrPct) !== val(next.lbrPctApplied) && itemRate !== 0) {
    next.making = derivedLabourRate(itemRate, val(next.lbrPct), labourRateDecimals).toFixed(2);
    next.lbrPctApplied = String(next.lbrPct);
  }
  return next;
}

/**
 * The line's Net Amt (grid column 37) from its Tot Amt (35) and its own Tax% (36), TR_SALE.cs CommPassTotal
 * :11570 / :11614: with Tax% 0 Net Amt is Tot Amt; otherwise the tax-inclusive Tot Amt is reversed,
 * `Math.Round(TotAmt / (Tax% + 100) * 100, digits)` with `digits` 0, or 2 under ALL_ROF_REMOVE (:10343-10362).
 */
export function saleLineTaxNet(
  totAmt: number,
  taxPct: number,
  allRoundingRemoved: boolean,
): number {
  if (taxPct === 0) return formatCell2(totAmt);
  const digits = allRoundingRemoved ? 2 : 0;
  return formatCell2(dotNetRoundDouble((totAmt / (taxPct + 100)) * 100, digits));
}

/** The desktop cells one Tot Amt / Tax% / Net Amt step reads and writes (TR_SALE.cs MSG columns). */
export interface SaleLineTotalsCells {
  /** 11 Pcs, 12 GrWt, 14 NetWt, 17 GhtWt, 20 Fine. */
  pcs: number;
  grossWt: number;
  netWt: number;
  ghtWt: number;
  fineWt: number;
  /** 21 RtWith (effective) and 58 RATE_TYPE. */
  rateWith: string;
  rateType?: string;
  /** 22 ItRate, 23 ItAmt. */
  rate: number;
  amount: number;
  /** 24 Lbr%, 25 LType, 26 LbrRate, 27 LbrAmt. */
  lbrPct: number;
  lbrType: string;
  making: number;
  lbrAmt: number;
  /** 29 OthAmt, 30 Mrp, 31 LDisc%, 32 LDiscAmt. */
  othAmt: number;
  mrp: number;
  discPct: number;
  discAmt: number;
  /** 35 TotAmt, 36 Tax%, 37 NetAmt and 93, 'Y' once the tax was taken out of Tot Amt. */
  totAmt: number;
  taxPct: number;
  netAmt: number;
  taxApplied: boolean;
}

export interface SaleLineTotalsSettings {
  /** ALL_ROF_REMOVE = 'Y': `digits` / `digits2` 2 instead of 0 (TR_SALE.cs:10343-10362). */
  allRoundingRemoved: boolean;
  /** CO_SET.LBR_ROF (MsLbrRof) and ITM_RATE_ROF (MsItmRateRof). */
  labourRateDecimals: number;
  itemRateDecimals: number;
  /** CO_SET_NEW.LBR_WITH_GHT <> 'N'. */
  labourWithGhat: boolean;
  /** CO_SET.LBR_RATE_GEN = 'Y' (MsLbrGen). */
  labourRateGeneration: boolean;
}

export interface SaleLineTotalsResult extends SaleLineTotalsCells {
  /** Column 27 was written by this step (it is no longer the rate x basis amount: the save sends it as it stands). */
  lbrAmtChanged: boolean;
  /** Column 23 was written by this step (a typed item amount, the rate derived from it). */
  amountChanged: boolean;
  /** Column 24 was written. */
  lbrPctChanged: boolean;
  /** Column 83 (the Lbr% the rate came from) took the new Lbr%: the Tax% step sets it (:11800), the Tot Amt step not. */
  lbrPctTracked: boolean;
}

const nz = (v: number) => (Number.isFinite(v) ? v : 0);

/**
 * One cell leave's CommPassTotal for the line-total cells, in the desktop's statement order (TR_SALE.cs
 * :11290-11816, the generic branch for a registration without its own code):
 *
 * - `edit` 35 (Tot Amt typed): a line discount absorbs a lower total (:11316-11360); else a total above Oth + ItAmt
 *   becomes the labour, LbrAmt = typed - Oth - ItAmt (:11362-11398); a labour of 0 or less clears LbrRate / LbrAmt and
 *   puts the total in ItAmt = typed - Oth, the rate derived from it by RATE_TYPE (:11400-11460). A changed labour
 *   re-derives LbrRate by LType, rounded by LBR_ROF, and Lbr% from it (:11462-11546). The cell then shows the typed
 *   total (MSG_LeaveCell :9487-9496).
 * - every leave: with 93 'N' or Tax% 0 Tot Amt = LbrAmt + Oth + ItAmt - LDiscAmt (:11548, :11558); Tax% 0 makes Net Amt
 *   Tot Amt (:11570); `edit` 36 with a new Tax% stores it and sets 93 'N' (:11576-11592); a non-zero Tax% with 93 'N'
 *   reverses Tot Amt into Net Amt and, with labour and no line discount, moves the difference out of LbrAmt
 *   (LbrAmt = Net - ItAmt - Oth, `digits2`), re-deriving LbrRate ("0.00") and, when Tax% was the cell typed, Lbr%
 *   (:11596-11805); 93 becomes 'Y'.
 * - `edit` 37 (Net Amt typed) keeps the typed figure only while Tax% is non-zero and 93 is 'Y' (:9487-9496).
 *
 * An MRP line (column 30 non-zero) is priced from its MRP (:11270-11288): not handled here, the cells come back as given.
 */
export function saleLineTotalsStep(
  input: SaleLineTotalsCells,
  edit: { column: 35 | 36 | 37; typed: number } | null,
  s: SaleLineTotalsSettings,
): SaleLineTotalsResult {
  const c: SaleLineTotalsCells = { ...input };
  const out = {
    lbrAmtChanged: false,
    amountChanged: false,
    lbrPctChanged: false,
    lbrPctTracked: false,
  };
  if (c.mrp !== 0) return { ...c, ...out };
  const digits = s.allRoundingRemoved ? 2 : 0;
  const typed = edit ? nz(edit.typed) : 0;
  const code = (v: string | undefined) =>
    String(v ?? '')
      .trim()
      .toUpperCase()
      .slice(0, 1);
  const lbrType = code(c.lbrType);
  if (edit?.column === 35) {
    if (c.totAmt !== typed) c.taxApplied = false; // :11304-11306
    const parts = c.othAmt + c.amount + c.lbrAmt;
    if (c.discAmt !== 0) {
      if (typed < parts) {
        c.discAmt = formatCell2(parts - typed);
        if (c.discPct !== 0 && c.lbrAmt !== 0)
          c.discPct = formatCell2((c.discAmt * 100) / c.lbrAmt);
      }
    } else if ((c.taxPct === 0 || input.totAmt !== typed) && typed > c.othAmt + c.amount) {
      c.lbrAmt = formatCell2(typed - c.othAmt - c.amount);
      out.lbrAmtChanged = true;
    }
    if (c.lbrAmt <= 0) {
      // :11400-11460: no labour; the total is the item amount and the rate follows it.
      c.lbrAmt = 0;
      c.making = 0;
      out.lbrAmtChanged = true;
      c.amount = formatCell2(typed - c.othAmt);
      out.amountChanged = true;
      const rw = code(c.rateWith);
      const rt = code(c.rateType);
      const num5 =
        rw === 'F'
          ? c.fineWt === 0
            ? c.netWt + c.ghtWt
            : c.fineWt
          : rw === 'G'
            ? c.grossWt
            : c.netWt;
      let rate: number;
      if (rt === 'P') rate = c.amount / c.pcs;
      else if (rt === '1') rate = (c.amount / (num5 + c.ghtWt)) * 10;
      else if (rt === 'K') rate = (c.amount / (num5 + c.ghtWt)) * 1000;
      else if (rw === 'F') rate = c.amount / num5;
      else rate = c.amount / (num5 + c.ghtWt);
      c.rate = formatCell2(dotNetRoundDouble(nz(rate), s.itemRateDecimals));
    } else if (out.lbrAmtChanged && c.making !== 0) {
      // :11462-11546: column 27 differs from its tracker 77, so LbrRate is derived from it, rounded by LBR_ROF.
      let rate: number;
      if (lbrType === 'P') rate = c.lbrAmt / c.pcs;
      else if (lbrType === 'N')
        rate = s.labourWithGhat ? c.lbrAmt / (c.netWt + c.ghtWt) : c.lbrAmt / c.netWt;
      else if (lbrType === 'K') rate = (c.lbrAmt / (c.netWt + c.ghtWt)) * 1000;
      else rate = c.lbrAmt / c.grossWt;
      c.making = formatCell2(dotNetRoundDouble(nz(rate), s.labourRateDecimals));
      if (c.lbrPct !== 0 && c.rate !== 0) {
        c.lbrPct = formatCell((c.making * 100) / c.rate, 3);
        out.lbrPctChanged = true;
      }
    }
  }
  // :11548-11570
  const oldTax = c.taxPct;
  if (!c.taxApplied || oldTax === 0)
    c.totAmt = formatCell2(c.lbrAmt + c.othAmt + c.amount - c.discAmt);
  if (oldTax === 0) c.netAmt = formatCell2(c.totAmt);
  // :11576-11592
  if (edit?.column === 36 && typed !== c.taxPct) {
    c.taxPct = formatCell2(typed);
    c.taxApplied = false;
  }
  if (c.taxPct !== 0) {
    if (!c.taxApplied) {
      c.taxApplied = true;
      c.netAmt = saleLineTaxNet(c.totAmt, c.taxPct, s.allRoundingRemoved);
      // :11683-11690, the generic branch: labour takes the difference.
      if (c.lbrAmt !== 0 && c.discAmt === 0) {
        c.lbrAmt = formatCell2(dotNetRoundDouble(c.netAmt - c.amount - c.othAmt, digits));
        out.lbrAmtChanged = true;
      }
      // :11692-11760
      if (c.lbrAmt !== 0 && (s.labourRateGeneration || c.making !== 0)) {
        // Each code only with its divisor non-zero; anything else falls to (net + ghat) (:11760).
        let rate: number;
        if (lbrType === 'P' && c.pcs !== 0) rate = c.lbrAmt / c.pcs;
        else if (lbrType === 'N' && c.netWt !== 0)
          rate = s.labourWithGhat ? c.lbrAmt / (c.netWt + c.ghtWt) : c.lbrAmt / c.netWt;
        else if (lbrType === 'K' && c.grossWt !== 0) rate = (c.lbrAmt / c.grossWt) * 1000;
        else if (lbrType === 'G' && c.grossWt !== 0) rate = c.lbrAmt / c.grossWt;
        else rate = c.lbrAmt / (c.netWt + c.ghtWt);
        c.making = formatCell2(nz(rate));
      }
      // :11762-11800
      if (c.lbrPct !== 0 && c.rate !== 0 && edit?.column === 36 && typed !== 0 && c.making !== 0) {
        c.lbrPct = formatCell2((c.making * 100) / c.rate);
        out.lbrPctChanged = true;
        out.lbrPctTracked = true;
      }
    }
  } else {
    c.netAmt = formatCell2(c.totAmt); // :11813
  }
  // MSG_LeaveCell :9487-9496: the typed cell is stored after CommPassTotal.
  if (edit?.column === 35) c.totAmt = formatCell2(typed);
  if (edit?.column === 37 && c.taxPct !== 0 && c.taxApplied) c.netAmt = formatCell2(typed);
  return { ...c, ...out };
}
