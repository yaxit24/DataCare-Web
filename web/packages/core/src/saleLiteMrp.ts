/**
 * B157: a Sales row picked from a tag with an MRP on a company that hides the Sales grid's Mrp cell (the Lite edition).
 *
 * Desktop (NextDm Lite build, TR_SALE.cs):
 * - `MSG_CLEAR` reads the COL_MAST rows of BOOK_NAME 'SALES' and gives a column with `YES_NO = 'N'` width 0
 *   (:8963-8979). The installer company 01, which every new company copies (MS_YEAR.cs:1571-1572), hides Mrp (col 30,
 *   caption :8867-8869), Lbr% (24), LDisc% (31) and LDiscAmt (32), among others.
 * - The tag pick fills Mrp from BAR_DETL.ITM_MRP (:12481). While Mrp is non-zero every `CommPassTotal` takes the MRP
 *   branch (:11109-11165): TotAmt = Mrp (less LDiscAmt only when LDisc% is non-zero, :11116-11131), Net Amt reversed
 *   only with a line Tax% (:11135-11145), and ItRate, ItAmt, LbrAmt, LbrRate and OthAmt blanked (:11146-11165).
 * - The Enter walk then reaches the hidden Mrp cell after OthAmt: `MSG_EnterCell` blanks a zero-width cell
 *   (`mSG[Row, Col] = ""` for all but cols 4, 6 and 8, :9148-9154) and steps on to the next shown one (:9155-9173), and a
 *   hidden cell's `MSG_LeaveCell` does nothing (:9331). The next shown cell is TotAmt (live Lite grid: OthAmt, TotAmt,
 *   Tax%), whose leave runs `CommPassTotal` with Mrp now blank (:9394-9397): TotAmt unchanged against the cell
 *   (:11166-11180), no line discount and Tax% 0, so a total above OthAmt + ItAmt becomes the labour,
 *   LbrAmt = TotAmt - OthAmt - ItAmt (:11245-11252); LbrRate stays blank (:11327-11341 needs a rate), and
 *   TotAmt = NetAmt = LbrAmt + OthAmt + ItAmt - LDiscAmt (:11426, :11437).
 * - The save writes those cells: LBR_PRC col 24, LBR_AMT col 27, ITM_RATE 22, ITM_AMT 23, ITM_MRP 30, TOT_AMT 35,
 *   NET_AMT 37 (:15257-15271). Win(2)'s live Lite test (issue #480, D1 item 2): a tag with Mrp 25000 saved SL_DETL
 *   ITM_RATE 0, ITM_AMT 0, LBR_RATE 0, LBR_AMT 25000, ITM_MRP 0, NET_AMT 25000.
 *
 * So the walked row is a fixed labour of the MRP with no item rate, item amount or other amount, and ITM_MRP 0. With
 * Lbr% hidden the walk blanks it too, so LBR_PRC is 0; hidden LDisc% / LDiscAmt are blank before TotAmt is left.
 *
 * A row the TotAmt leave would price otherwise (a line discount left on a company that shows it, or a Tax% already on
 * the row: then the total becomes the item amount, :11184-11216, :11220-11241, :11278) is not walked here and keeps
 * its cells: neither can come from a Lite tag pick (Tax% is typed after TotAmt, and LDisc% is hidden).
 */

/** The COL_MAST names (upper-cased) the walk reads, as the Sales grid captions them. */
export const SALE_MRP_CELL = 'MRP';
const LBR_PCT_CELL = 'LBR%';
const DISC_PCT_CELL = 'LDISC%';
const DISC_AMT_CELL = 'LDISCAMT';

export interface SaleLiteMrpInput {
  /** Col 30 Mrp, as the tag pick filled it. */
  mrp: number;
  /** Col 36 Tax% of the row. */
  taxPct: number;
  /** Cols 31 LDisc% and 32 LDiscAmt. */
  discountPct: number;
  discountAmount: number;
}

export interface SaleLiteMrpResult {
  /** LbrAmt (col 27): the MRP. ItRate, ItAmt, LbrRate, OthAmt and Mrp are blank. */
  labourAmount: number;
  /** Lbr% (col 24) is hidden, so the walk blanks it. */
  blankLabourPct: boolean;
  /** LDisc% / LDiscAmt (cols 31, 32) are hidden, so the walk blanks them. */
  blankDiscountPct: boolean;
  blankDiscountAmount: boolean;
}

const num = (v: number): number => (Number.isFinite(v) ? v : 0);

/** The upper-cased names of a company's hidden COL_MAST columns, from any spelling. */
export function hiddenColumnSet(names: Iterable<string>): Set<string> {
  const out = new Set<string>();
  for (const name of names)
    out.add(
      String(name ?? '')
        .trim()
        .toUpperCase(),
    );
  return out;
}

/** Whether the company hides the Sales grid's Mrp cell (COL_MAST 'SALES' Mrp `YES_NO = 'N'`). */
export function saleMrpHidden(hidden: ReadonlySet<string>): boolean {
  return hidden.has(SALE_MRP_CELL);
}

/**
 * The walked cells of a Sales row whose Mrp the company hides, or null when the row is not such a row (Mrp shown or 0)
 * or the TotAmt leave would not put the MRP in the labour (see the module note).
 */
export function saleLiteMrpRow(
  hidden: ReadonlySet<string>,
  row: SaleLiteMrpInput,
): SaleLiteMrpResult | null {
  const mrp = num(row.mrp);
  if (!saleMrpHidden(hidden) || mrp === 0) return null;
  const blankDiscountPct = hidden.has(DISC_PCT_CELL);
  const blankDiscountAmount = hidden.has(DISC_AMT_CELL);
  const discountPct = blankDiscountPct ? 0 : num(row.discountPct);
  const discountAmount = blankDiscountAmount ? 0 : num(row.discountAmount);
  if (num(row.taxPct) !== 0 || discountPct !== 0 || discountAmount !== 0) return null;
  // :11245-11252: LbrAmt = TotAmt - OthAmt - ItAmt, the last two blanked by the MRP branch; a total of 0 or less
  // leaves no labour (:11256-11263), and an MRP below 0 never reaches it as labour.
  if (!(mrp > 0)) return null;
  return {
    labourAmount: mrp,
    blankLabourPct: hidden.has(LBR_PCT_CELL),
    blankDiscountPct,
    blankDiscountAmount,
  };
}
