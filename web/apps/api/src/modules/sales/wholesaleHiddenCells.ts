import type { RateCutLine } from './rateCut.js';

/**
 * B248, B148: the Wh Sales issue grid's cells under the company's column setup.
 *
 * TR_WH_SALE (`MSG_CLEAR`, TR_WH_SALE.cs:8228-8245 of the NextDm Lite build) reads the COL_MAST rows of BOOK_NAME
 * 'WH_ISU' (:8234) and gives a column with `YES_NO = 'N'` width 0 (:8237-8240). The installer template company
 * (fixtures/desktop-template/COL_MAST.json, copied to every company by provisioning, #469) hides, among others, Ght%,
 * GhtWt, LTouch, HmFine, SlvrFine, Lbr%, LType, LbrRate, LbrAmt, ORate, OFine and Mrp (and LessWt, ConRate, Con% in its
 * second block).
 *
 * A hidden cell does not keep its value. After a tag (col 1) Enter moves the cursor one column on (`MSG.Col += 1`,
 * :11356-11358) up to NetAmt (col 41, `MsgLastCol`, :8261; its Enter starts the next row, :11301-11330), and
 * `MSG_EnterCell` blanks every zero-width cell it passes (`mSG[Row, Col] = ""` for all but cols 5, 6 and 9, :8423-8449)
 * before it reaches the next shown one. A hidden cell's `MSG_LeaveCell` does nothing (:8618), so only the next shown
 * cell's `CommPassTotal` sees the blank: for the cells before OthAmt (col 37, the last shown cell before NetAmt) the
 * row is worked out again without them; ORate, OFine and Mrp (cols 38-40) are blanked after that last pass and the
 * amounts stay as it left them.
 *
 * Rate Cut and Wh Quotation are the same form on their own books (MDI_FORM.cs:8112, :8242), so they read the same
 * rows. A company that shows a cell keeps its value, as before.
 */
export const WH_ISU_BOOK = 'WH_ISU';

/**
 * The hidden cells the walk passes that the web line carries, by COL_MAST name (the grid captions, :8060-8120), in
 * column order. Of the other cells it blanks, BagTot (13), PsWt (14) and NetFine (27) have no field on the web line: they
 * are not saved. Counter, Design and Size (5, 6, 9) keep their value (:8426). Cells past NetAmt (PrCost, col 56) are never reached.
 */
const CELL_FIELDS: ReadonlyArray<readonly [string, keyof RateCutLine]> = [
  ['STYLE', 'itemStyle'], // col 7
  ['COLOR', 'itemColor'], // col 8
  ['BAGWT', 'bagWt'], // col 11
  ['GHT%', 'ghtPct'], // col 18
  ['GHTWT', 'ghtWt'], // col 19
  ['FIXWST%', 'fixWestPct'], // col 22
  ['LTOUCH', 'lessTouch'], // col 23
  ['LESSWT', 'lessWt'], // col 24
  ['HMFINE', 'hallmarkFine'], // col 25
  ['SLVRFINE', 'silverFine'], // col 28
  ['CONRATE', 'convRate'], // col 29
  ['CON%', 'convPct'], // col 30
  ['LBR%', 'lbrPrc'], // col 33
  ['LTYPE', 'lbrType'], // col 34
  ['LBRRATE', 'lbrRate'], // col 35
  ['LBRAMT', 'lbrAmt'], // col 36
  ['ORATE', 'otherRate'], // col 38
  ['OFINE', 'otherFine'], // col 39
];

const TEXT_CELLS = new Set<string>(['itemStyle', 'itemColor', 'lbrType']);

/**
 * Every WH_ISU cell the Enter walk passes, by COL_MAST name and grid column (captions :8060-8120): cols 2-40 but 5, 6
 * and 9, which MSG_EnterCell does not blank (:8426). Cells past NetAmt (col 41) are never reached: KrNwt (47), KrTouch
 * (50), KrWst% (51), KrFine (52), PrCost (56). The one test for "does the walk blank this hidden cell" for every caller
 * (`blankedByWalk`).
 */
export const WALKED_CELLS: Readonly<Record<string, number>> = {
  ITMLOT: 2,
  ITCODE: 3,
  ITNAME: 4,
  STYLE: 7,
  COLOR: 8,
  HUID: 10,
  BAGWT: 11,
  PCS: 12,
  BAGTOT: 13,
  PSWT: 14,
  GRWT: 15,
  OTHWT: 16,
  NETWT: 17,
  'GHT%': 18,
  GHTWT: 19,
  TOUCH: 20,
  'WEST%': 21,
  'FIXWST%': 22,
  LTOUCH: 23,
  LESSWT: 24,
  HMFINE: 25,
  FINE: 26,
  NETFINE: 27,
  SLVRFINE: 28,
  CONRATE: 29,
  'CON%': 30,
  ITRATE: 31,
  ITAMT: 32,
  'LBR%': 33,
  LTYPE: 34,
  LBRRATE: 35,
  LBRAMT: 36,
  OTHAMT: 37,
  ORATE: 38,
  OFINE: 39,
  MRP: 40,
};

/**
 * G357: the column the Enter walk starts from once the stone grid (MSG_IDTL) closes. GrWt Enter (col 15) opens the stone
 * grid (TR_WH_SALE.cs:11259-11285); an empty ItCode Enter there closes it with `MSG.Col = 16` and `MSG_EnterCell`
 * (:7398-7405), so only the cells from OthWt on are walked again. A reopened row (DISPLAY_DATA puts Style, Color and BagWt
 * back, :12439-12443) whose stones are edited keeps the cells before GrWt, and the save writes them as they stand
 * (:13067-13071). The csharp copy has the same code at :11283-11309, :7404-7411, :12463-12467 and :13091-13095.
 */
export const STONE_RETURN_COL = 16;

/**
 * Whether a row walked by Enter from the tag to NetAmt (or, with `fromCol`, from that column on) comes out with this
 * cell blank: hidden and on the way.
 */
export function blankedByWalk(hidden: ReadonlySet<string>, name: string, fromCol = 0): boolean {
  const key = name.trim().toUpperCase();
  const col = WALKED_CELLS[key];
  return hidden.has(key) && col != null && col >= fromCol;
}

/** The original names of the WH_ISU columns the company hides (`YES_NO = 'N'`), upper-cased. */
export async function readWhIsuHiddenColumnsTx(
  tx: any,
  tenantId: string,
  coCode: string,
): Promise<Set<string>> {
  const rows: Array<{ name: unknown }> = await tx.$queryRawUnsafe(
    `SELECT "COL_NAME" AS name FROM "COL_MAST"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND upper(btrim("BOOK_NAME"))=$3
        AND upper(btrim(coalesce("YES_NO",'')))='N'`,
    tenantId,
    coCode,
    WH_ISU_BOOK,
  );
  return new Set(
    rows.map((row) =>
      String(row.name ?? '')
        .trim()
        .toUpperCase(),
    ),
  );
}

const num = (v: unknown): number => (v == null || v === '' ? 0 : Number(v) || 0);

/**
 * An issue line as the walked desktop row saves it.
 *
 * - Each hidden cell the web carries is blank (LType '', the numbers 0), so the labour of a tag (B248), its ghat, an
 *   other rate or fine, a conversion are gone and the row is worked out without them.
 * - A tag's ghat the walk removes: the next `CommPassTotal` sees net + ghat differ from what it last priced
 *   (:9336) and works the fine out again without it (:9343-9369), while ItAmt stays, since ItRate did not change
 *   (col 83, :9641). So the stored fine is dropped and the item amount the row had is kept.
 * - Mrp (col 40) hidden: the row was priced at it before the walk (ItAmt = NetAmt = Mrp, LbrAmt and OthAmt blank,
 *   :9823-9845), and blanking the cell after the last pass leaves those amounts. So ITM_MRP is 0 and the item amount
 *   is the Mrp, with no labour or other amount.
 *
 * `itemAmountOf` is the row's item amount as the grid works it out (rateCut.ts `computeLine`), taken before the walk.
 * `fromCol` starts the walk later (G357: `STONE_RETURN_COL` for a reopened row whose stones were edited); the cells
 * before it keep what the row holds.
 */
export function walkHiddenIssueCells(
  line: RateCutLine,
  hidden: ReadonlySet<string>,
  itemAmountOf: (line: RateCutLine) => number,
  fromCol = 0,
): RateCutLine {
  if (!hidden.size) return line;
  const out: Record<string, unknown> = { ...line };
  for (const [name, field] of CELL_FIELDS) {
    if (blankedByWalk(hidden, name, fromCol)) out[field] = TEXT_CELLS.has(field) ? '' : 0;
  }
  const hadGhat = num(line.ghtPct) !== 0 || num(line.ghtWt) !== 0;
  const hasGhat = num(out.ghtPct) !== 0 || num(out.ghtWt) !== 0;
  const ghatGone = hadGhat && !hasGhat && line.fine != null;
  const pricedAtMrp = blankedByWalk(hidden, 'MRP', fromCol) && num(line.mrp) !== 0;
  if ((ghatGone || pricedAtMrp) && line.itemAmount == null) out.itemAmount = itemAmountOf(line);
  if (ghatGone) delete out.fine;
  if (pricedAtMrp) {
    out.lbrAmt = 0;
    out.othAmt = 0;
    out.mrp = 0;
  }
  return out as RateCutLine;
}
