import { companyLabourType, type ItemInfo } from './rateCutMasters.js';
import type { LineMath, RateCutBookGuard, RateCutLine } from './rateCut.js';
import { readRowChangeTx } from './saleRowChange.js';
import { whSaleForm, withTagCells } from './wholesaleCarriedCells.js';
import {
  readWhIsuHiddenColumnsTx,
  STONE_RETURN_COL,
  walkHiddenIssueCells,
} from './wholesaleHiddenCells.js';

const num = (v: unknown): number => (v == null || v === '' ? 0 : Number(v));
const hasValue = (v: unknown): boolean => v != null && String(v).trim() !== '';

const LABOUR_TYPES = new Set(['G', 'N', 'K', 'P']);
const RATE_TYPES = new Set(['G', '1', 'K', 'P']);

/**
 * Fill what the desktop grid fills when a tag or item is entered, leaving everything the caller supplied alone.
 *
 * A tag (TR_WH_SALE.cs:10641-10736) brings its weights, ghat %, touch, wastage and stored fine, its counter,
 * design, size, hallmark, karigar and product, its labour basis, labour rate, labour and other amounts, its item
 * rate, rate type, MRP and cost (`KR_COST` → TagCost, col 58). An item (:11109-11116) brings its name, product
 * and rate type. So an API caller can sell a tag by number alone, as the operator does, and the rows carry the
 * desktop's values instead of blanks. The receive grid has no tags and does not save a product (:13255-13320).
 */
export function withDesktopDefaults(
  line: RateCutLine,
  side: 'issue' | 'receive',
  tag: Record<string, unknown> | undefined,
  item: ItemInfo | undefined,
): RateCutLine {
  const out: RateCutLine = { ...line };
  const text = (value: unknown): string => String(value ?? '').trim();
  if (tag) {
    const weighed = line.grossWt != null || line.netWt != null;
    if (!weighed) {
      if (tag.ITM_GWT != null) out.grossWt = num(tag.ITM_GWT);
      if (tag.ITM_NWT != null) out.netWt = num(tag.ITM_NWT);
      if (line.othWt == null && tag.ITM_OTH_WT != null) out.othWt = num(tag.ITM_OTH_WT);
    }
    if (line.pcs == null && tag.ITM_PCS != null) out.pcs = num(tag.ITM_PCS);
    if (line.ghtPct == null && tag.ITM_GHT_PRC != null) out.ghtPct = num(tag.ITM_GHT_PRC);
    // A tag may carry a ghat weight without a percent (:10655-10656). Its fine counts that weight, so the walk that blanks
    // a hidden GhtWt must see it (`walkHiddenIssueCells`).
    if (line.ghtPct == null && line.ghtWt == null && !num(tag.ITM_GHT_PRC) && num(tag.ITM_GHT_WT))
      out.ghtWt = num(tag.ITM_GHT_WT);
    if (line.touch == null && tag.ITM_TOUCH != null) out.touch = num(tag.ITM_TOUCH);
    if (line.westPct == null && tag.ITM_WEST_PRC != null) out.westPct = num(tag.ITM_WEST_PRC);
    // The tag's stored fine stands while the operator changes neither weight nor purity (:10697).
    if (
      line.fine == null &&
      !weighed &&
      line.touch == null &&
      line.westPct == null &&
      line.ghtPct == null &&
      line.ghtWt == null &&
      tag.ITM_FINE != null
    ) {
      out.fine = num(tag.ITM_FINE);
    }
    if (line.lbrRate == null && tag.LBR_RATE != null) out.lbrRate = num(tag.LBR_RATE);
    if (line.lbrAmt == null && tag.LBR_AMT != null) out.lbrAmt = num(tag.LBR_AMT);
    if (line.othAmt == null && tag.OTH_AMT != null) out.othAmt = num(tag.OTH_AMT);
    if (line.rate == null && tag.ITM_RATE != null) out.rate = num(tag.ITM_RATE);
    if (line.mrp == null && tag.ITM_MRP != null) out.mrp = num(tag.ITM_MRP);
    if (line.tagCost == null && tag.KR_COST != null) out.tagCost = num(tag.KR_COST);
    if (!hasValue(line.tblCode) && text(tag.TBL_CODE)) out.tblCode = text(tag.TBL_CODE);
    if (!hasValue(line.designNo) && text(tag.DESIGN_NO)) out.designNo = text(tag.DESIGN_NO);
    if (!hasValue(line.itemSize) && text(tag.ITM_SIZE)) out.itemSize = text(tag.ITM_SIZE);
    if (!hasValue(line.hallmarkId) && text(tag.HM_ID)) out.hallmarkId = text(tag.HM_ID);
    if (line.hallmarkIdWt == null && tag.HM_ID_WT != null) out.hallmarkIdWt = num(tag.HM_ID_WT);
    if (!hasValue(line.karigarName) && text(tag.KR_NAME)) out.karigarName = text(tag.KR_NAME);
    if (!hasValue(line.prCode) && text(tag.PR_CODE)) out.prCode = text(tag.PR_CODE);
    // The tag's basis replaces the row's company default, a blank one included (:10702, Next23 034/4 saves '').
    const labourType = text(tag.LBR_TYPE).toUpperCase();
    if (line.lbrType == null && (labourType === '' || LABOUR_TYPES.has(labourType))) {
      out.lbrType = labourType as RateCutLine['lbrType'];
    }
    const rateType = text(tag.RATE_TYPE).toUpperCase();
    if (line.rateType == null && RATE_TYPES.has(rateType)) {
      out.rateType = rateType as RateCutLine['rateType'];
    }
  }
  if (item) {
    if (!hasValue(line.itemName) && item.name) out.itemName = item.name;
    if (side === 'issue' && !tag && !hasValue(line.prCode) && item.prCode) {
      out.prCode = item.prCode;
    }
    if (out.rateType == null && RATE_TYPES.has(item.rateType)) {
      out.rateType = item.rateType as RateCutLine['rateType'];
    }
  }
  return out;
}

/**
 * The issue grid's defaults for one save: `withDesktopDefaults`, then (B248, B148) the cells the TR_WH_SALE form's
 * COL_MAST hides as the walked desktop row leaves them (wholesaleHiddenCells.ts). Wh Sales, Rate Cut and Wh Quotation
 * are that form (MDI_FORM.cs:8112, :8242); the other books of the engine read no column setup. `itemAmountOf` is the
 * row's item amount by the grid arithmetic (rateCut.ts `computeLine`). Only rows entered in the grid are walked.
 */
export async function issueLineDefaultsTx(
  tx: any,
  {
    tenantId,
    coCode,
    bookGuard,
  }: { tenantId: string; coCode: string; bookGuard?: RateCutBookGuard },
  itemAmountOf: (line: RateCutLine) => number,
): Promise<
  (
    line: RateCutLine,
    tag: Record<string, unknown> | undefined,
    item: ItemInfo | undefined,
  ) => RateCutLine
> {
  const hidden = whSaleForm(bookGuard)
    ? await readWhIsuHiddenColumnsTx(tx, tenantId, coCode)
    : new Set<string>();
  // B265: under SL_ROW_CHANGE 'Y' a picked tag opens a new row (TR_WH_SALE.cs:11004-11021), so a tag line keeps its cells;
  // the screen blanks them itself on a tag picked again on an earlier row.
  const rowChange = hidden.size > 0 && (await readRowChangeTx(tx, { tenantId, coCode }));
  // A row the save writes as it came (`detailsCopied`: the bulk approval import, which ends on tAcCode.Focus() at
  // :16997, the quotation import :17709, or the reopened voucher, :12448) fills the grid without the Enter walk, so
  // its hidden cells keep their values (the approval's ghat weight, :16721-16725 of the NextDm build).
  // G357: such a row whose stones the operator then edits was walked only from OthWt on (the stone grid closes onto
  // col 16, TR_WH_SALE.cs:7398-7405), so Style, Color and BagWt keep their stored values (`stonesEdited`).
  return (line, tag, item) => {
    const plain = withDesktopDefaults(line, 'issue', tag, item);
    const filled = whSaleForm(bookGuard) ? withTagCells(line, plain, tag) : plain;
    if (line.detailsCopied) return filled;
    if (line.stonesEdited)
      return walkHiddenIssueCells(filled, hidden, itemAmountOf, STONE_RETURN_COL);
    return rowChange && tag ? filled : walkHiddenIssueCells(filled, hidden, itemAmountOf);
  };
}

/**
 * The TR_WH_SALE grid arithmetic (labour from its basis, conversion rate, less weight / hallmark fine, other fine, MRP
 * pricing on that form's books, B148) on the wholesale workflow; TR_BUL_SALE's grid is not derived yet and keeps the
 * older rule. Tour Sales is its own form (TR_TOUR_SALE): no TR_WH_SALE MRP pricing.
 */
export function wholesaleLineMath(
  workflow: 'wholesale' | 'bullion',
  behavior: { labourIncludesGhat: boolean; labourType: unknown },
  bookGuard: RateCutBookGuard | undefined,
): LineMath {
  if (workflow !== 'wholesale') return {};
  return {
    wholesale: {
      labourIncludesGhat: behavior.labourIncludesGhat,
      companyLabourType: companyLabourType(behavior.labourType),
      mrpPricing: bookGuard !== 'tour-sale',
    },
  };
}
