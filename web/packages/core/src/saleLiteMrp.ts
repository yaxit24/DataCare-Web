import { formatCell2, saleLineTaxNet } from './saleLine.js';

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

/**
 * B157 (issue #480 D2, B258 refinement): the other hidden cells the Lite Sales Enter walk crosses on a grid row.
 *
 * The path after a tag pick (TR_SALE.cs of the NextDm Lite build): the tag cell's Enter ends in `MSG.Col += 1`
 * (:13012-13015), so the cursor goes to col 2; Enter on GrWt (col 12) opens the stone grid (:12955-12961), whose blank
 * Enter returns to NetWt, col 14 (:8198-8202); every other Enter steps one column on, up to NetAmt (col 37,
 * `MsgLastCol`, :8982). Each step fires `MSG_EnterCell`, which blanks a zero-width cell (all but cols 4, 6 and 8) and
 * steps on to the next one (:9143-9173), firing it again. So the walk blanks exactly the hidden cells of cols 2-11 and
 * 14-36 but 4, 6, 8: of those the web line carries Style (7), BagWt (10), Ght% (15), GhtWt (17), Touch (18), West% (19)
 * and Fine (20). FixGht% (16) has no web column. Win(2)'s live Lite Sales (026/00007, tag ORG00010) saved exactly that:
 * ITM_STYLE '', BAG_WT / ITM_GHT_PRC / FIX_WEST_PRC / ITM_GHT_WT / ITM_TOUCH / ITM_WEST_PRC 0, TBL_CODE kept (col 4),
 * RATE_WITH as set at row add (col 21, shown on the live company, :9161).
 *
 * A cell is blanked when the company hides it (COL_MAST 'SALES' `YES_NO = 'N'`, :8963-8979); Style also outside
 * editions A and E, which give it no width (:8710-8718). Fine is then worked out again by the next `CommPassTotal`:
 * with Touch + West% 0 it is NetWt + GhtWt (:10753-10760). A changed West% resets the ItAmt tracker (col 82,
 * :10727-10734), so the item amount is priced again from that fine at the row's rate.
 *
 * The walk is applied for the Lite edition (deployment edition L, or none configured, as the test harnesses run).
 */
export interface SaleLiteHiddenCellsInput {
  style?: string;
  bagWt?: number;
  ghtPct?: number;
  ghtWt?: number;
  touch?: number;
  westPct?: number;
}

/** The crossed cells the web line carries, by COL_MAST name, with the value the walk leaves. */
const WALKED_CELLS: ReadonlyArray<readonly [string, keyof SaleLiteHiddenCellsInput, '' | 0]> = [
  ['STYLE', 'style', ''], // col 7
  ['BAGWT', 'bagWt', 0], // col 10
  ['GHT%', 'ghtPct', 0], // col 15
  ['GHTWT', 'ghtWt', 0], // col 17
  ['TOUCH', 'touch', 0], // col 18
  ['WEST%', 'westPct', 0], // col 19
];

/** Whether the Lite Enter walk applies: deployment edition L, or none configured. */
export function saleLiteWalksHiddenCells(edition?: string | null): boolean {
  return edition == null || edition === '' || edition === 'L';
}

/**
 * The cells the walk blanks on this company: each crossed cell it hides (Style always, outside A and E), and whether
 * Fine (col 20) is hidden, so blanked and worked out again.
 */
export function saleLiteWalkedBlanks(
  hidden: ReadonlySet<string>,
  edition?: string | null,
): { blanks: SaleLiteHiddenCellsInput; fineAgain: boolean } {
  if (!saleLiteWalksHiddenCells(edition)) return { blanks: {}, fineAgain: false };
  const blanks: Record<string, '' | 0> = {};
  for (const [name, field, value] of WALKED_CELLS)
    if (name === 'STYLE' || hidden.has(name)) blanks[field] = value;
  // A shown Fine (col 20) comes after the walked cells, so a sent one is the operator's; a hidden one is blanked and
  // worked out again from the walked row.
  const fineAgain = hidden.has('FINE');
  return { blanks: blanks as SaleLiteHiddenCellsInput, fineAgain };
}

/**
 * B265: CO_SET.SL_ROW_CHANGE, the company's "new row after a tag" setting. The desktop reads it for the open company
 * (MS_OPNCOMP.cs:673), takes a blank one as 'N' (:749-751) and compares it with an exact "Y" on the tag pick of Sales
 * (TR_SALE.cs:12716-12733) and Wh Sales (TR_WH_SALE.cs:11004-11021): after the pick's own CommPassTotal, a tag on the
 * grid's LAST row then adds a row and puts the cursor in its TagNo, so the picked row is never walked and keeps every
 * hidden cell the tag filled. With any other value, or on an earlier row, the cursor steps through the row and blanks
 * them; a row without a tag is always walked.
 */
export function rowChangeSkipsWalk(slRowChange: unknown): boolean {
  return slRowChange === 'Y';
}

/** What decides whether a row's Mrp prices it; `storedRow`: a row of the reopened bill whose tag and item were not changed. */
interface SaleMrpLine {
  tagNo?: string;
  isuNo?: unknown;
  ordNo?: unknown;
  mrp?: unknown;
  storedRow?: boolean;
}

/**
 * Whether a Sales row keeps a hidden Mrp (col 30): a tag picked in the grid under SL_ROW_CHANGE 'Y' (B265), and a row of the
 * reopened bill, whose cells hold what was stored (TR_SALE.cs:14408).
 */
export function saleKeepsHiddenMrp(
  hidden: ReadonlySet<string>,
  rowChange: boolean,
  line: SaleMrpLine,
): boolean {
  return (
    (line.storedRow || (rowChange && !!line.tagNo)) &&
    saleMrpHidden(hidden) &&
    !line.isuNo &&
    !line.ordNo &&
    num(Number(line.mrp || 0)) !== 0
  );
}

/**
 * Whether a Sales row's Mrp cell holds a figure when `CommPassTotal` prices it, so the row is billed at its Mrp
 * (TR_SALE.cs:11109-11165): any row typed or picked in the grid of a company that shows the Mrp cell, and the row that
 * keeps a hidden one (`saleKeepsHiddenMrp`). A row filled in one go from an approval or an order keeps its saved cells.
 */
export function saleMrpPricesRow(
  hidden: ReadonlySet<string>,
  rowChange: boolean,
  line: SaleMrpLine,
): boolean {
  if (saleMrpHidden(hidden)) return saleKeepsHiddenMrp(hidden, rowChange, line);
  return !line.isuNo && !line.ordNo && num(Number(line.mrp || 0)) !== 0;
}

/**
 * The totals of a row that keeps its Mrp: the MRP branch of every `CommPassTotal` (TR_SALE.cs:11109-11165 NextDm) makes
 * Tot Amt the Mrp, less `Math.Round(Mrp x LDisc% / 100, MsLbrRof)` when the row has an LDisc%, takes a line Tax% out of
 * Net Amt, and blanks ItRate, ItAmt, LbrAmt, LbrRate and OthAmt. Lbr% and Mrp stay.
 */
export function saleMrpRowTotals(
  line: { mrp: number; discountPct: number; taxPct: number },
  policy: { roundLabourRate(value: number): number; allRoundingRemoved?: boolean },
): { totAmt: number; netAmt: number } {
  const discount =
    line.discountPct !== 0 ? policy.roundLabourRate((line.mrp * line.discountPct) / 100) : 0;
  const totAmt = formatCell2(line.mrp - discount);
  return { totAmt, netAmt: saleLineTaxNet(totAmt, line.taxPct, !!policy.allRoundingRemoved) };
}
