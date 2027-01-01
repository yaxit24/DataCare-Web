import { round, wholesaleRateFromAmount, type WholesaleLineResult } from '@datacare/core';
import {
  LABOUR_TYPES,
  RATE_TYPES,
  blankLine,
  cell,
  codeOf,
  filled,
  fineKey,
  itemAmountKey,
  n,
  seededWestPct,
  withRollup,
  withoutHiddenCells,
  type DetailRow,
  type Row,
  type VoucherLine,
  type WholesaleSettings,
} from './wholesaleVoucher';

/** What a pick or a figure typed over the row leaves on a Wh Sales grid line (TR_WH_SALE `TEXT_ENTRY_KeyDown`). */

/**
 * B265: the issue line of a picked tag under the company's hidden cells and CO_SET.SL_ROW_CHANGE (`rowChange`: it is 'Y').
 * - Not 'Y': the walked row (`withoutHiddenCells`).
 * - 'Y' on the last row (`last`): the desktop adds a row and moves the cursor to its TagNo (TR_WH_SALE.cs:11004-11021), so
 *   this one keeps the tag's cells; a row with an Mrp is still priced at it (:9823-9845).
 * - 'Y' on an earlier row: walked as with 'N'. The server walks no tag line of such a company, so the hidden Mrp is
 *   blanked here, with the item amount it priced held until the row is edited (col 83, :9641).
 */
export function pickedTagLine(
  line: VoucherLine,
  walk: { hidden: ReadonlySet<string>; rowChange: boolean; last: boolean },
  settings: WholesaleSettings,
): VoucherLine {
  if (walk.rowChange && walk.last) return withoutHiddenCells(line, new Set(), settings);
  const walked = withoutHiddenCells(line, walk.hidden, settings);
  const mrp = n(walked.mrp);
  if (!walk.rowChange || !settings.line.mrpPricing || !walk.hidden.has('MRP') || mrp === 0)
    return walked;
  const out = { ...walked, mrp: '', storedItemAmount: String(mrp) };
  return { ...out, storedItemAmountKey: itemAmountKey(out) };
}

/**
 * A tag chosen from `/lookup/available-tags` fills the row as TR_WH_SALE does (:10641-10736): weights, ghat %,
 * touch, wastage and the stored fine; counter, design, size, hallmark, karigar and product; labour basis, rate
 * and amount; other charges; item rate, rate type, MRP and cost (`KR_COST` → TagCost, col 58). The tag's labour
 * basis replaces the company default, blank included (Next23 034/4 saves ''). A non-zero header West %
 * (`nWestPrc`) overwrites the tag's own West % and the row's fine is the recomputed one — the desktop drops the
 * tag's stored fine there (:10686-10692, TR_TOUR_SALE.cs:8916-8926).
 */
export function lineFromTag(
  row: Row,
  previous: VoucherLine = blankLine(),
  headerWestPct = '',
): VoucherLine {
  const labourType = codeOf(row.LBR_TYPE);
  const rateType = codeOf(row.RATE_TYPE);
  const line: VoucherLine = {
    ...blankLine(),
    // Receive-side links and col 62 of the row the operator started are kept; everything else comes from the tag.
    issueLcCode: previous.issueLcCode,
    oldSrNo: previous.oldSrNo,
    tagNo: cell(row.code ?? row.TAG_NO),
    vchSrno: row.VCH_SRNO == null ? '' : String(row.VCH_SRNO),
    itCode: cell(row.IT_CODE),
    itemName: cell(row.IT_NAME),
    tblCode: cell(row.TBL_CODE),
    designNo: cell(row.DESIGN_NO),
    itemSize: cell(row.ITM_SIZE),
    hallmarkId: cell(row.HM_ID),
    hallmarkIdWt: cell(row.HM_ID_WT),
    karigarName: cell(row.KR_NAME),
    prCode: cell(row.PR_CODE),
    pcs: cell(row.ITM_PCS),
    grossWt: cell(row.ITM_GWT),
    // The tag's OthWt is what lies between its two weights (TR_WH_SALE.cs:10635-10641).
    othWt: cell(round(n(cell(row.ITM_GWT)) - n(cell(row.ITM_NWT)), 3)),
    netWt: cell(row.ITM_NWT),
    itemStyle: cell(row.ITM_STYLE),
    itemColor: cell(row.ITM_COLOR),
    bagWt: cell(row.BAG_WT),
    lbrPrc: cell(row.LBR_PRC),
    designImgId: cell(row.DESIGN_IMG_ID),
    hallmarkId2: cell(row.HM_ID2),
    hallmarkId2Wt: cell(row.HM_ID2_WT),
    hallmarkId3: cell(row.HM_ID3),
    hallmarkId3Wt: cell(row.HM_ID3_WT),
    hallmarkId4: cell(row.HM_ID4),
    hallmarkId4Wt: cell(row.HM_ID4_WT),
    pickedItCode: cell(row.IT_CODE),
    ghtPct: cell(row.ITM_GHT_PRC),
    // A ghat weight without a percent (:10655-10656); the tag's fine counts it.
    ghtWt: n(cell(row.ITM_GHT_PRC)) === 0 && Number(row.ITM_GHT_WT) ? cell(row.ITM_GHT_WT) : '',
    touch: cell(row.ITM_TOUCH),
    westPct: cell(row.ITM_WEST_PRC),
    // An unrecognised basis is left to the company's, as the server's tag defaults leave it.
    lbrType: LABOUR_TYPES.has(labourType) ? labourType : '',
    lbrTypeFromCompany: !LABOUR_TYPES.has(labourType),
    lbrRate: cell(row.LBR_RATE),
    lbrAmt: cell(row.LBR_AMT),
    othAmt: cell(row.OTH_AMT),
    rate: cell(row.ITM_RATE),
    rateType: RATE_TYPES.has(rateType) ? rateType : '',
    mrp: cell(row.ITM_MRP),
    tagCost: cell(row.KR_COST),
    // B345: the tag's own weights stay on the line when its weights are typed over (:10632-10634, saved :13076-13077).
    tagGrossWt: cell(row.ITM_GWT),
    tagNetWt: cell(row.ITM_NWT),
    explicit: true,
  };
  // A BAR_DETL tag carries its fine; a web-created tag (TAG_STOCK only) has none and is computed.
  if (String(row.source ?? '') !== 'TAG_STOCK' && row.ITM_FINE != null) {
    line.storedFine = String(row.ITM_FINE);
    line.storedFineKey = fineKey(line, 'issue');
  }
  // A header West % that is not zero overwrites the tag's own and the stored fine no longer applies: the row's
  // fine is the recomputed net × (touch + West %) / 100 (TR_WH_SALE.cs:10686-10692).
  const headerWest = seededWestPct(headerWestPct);
  if (headerWest) {
    line.westPct = headerWest;
    line.storedFine = '';
    line.storedFineKey = '';
    // :10690 leaves the ghat out of that fine, and it stands until a weight or purity moves.
    if (n(line.ghtPct) !== 0 || n(line.ghtWt) !== 0) {
      line.storedFine = String(round((n(line.netWt) * (n(line.touch) + n(headerWest))) / 100, 3));
      line.storedFineKey = fineKey(line, 'issue');
    }
  }
  return line;
}

/**
 * An item chosen from `/lookup/items` (TR_WH_SALE.cs:11088-11232; the receive grid takes name and rate type). A code that
 * is already the row's fills nothing. On the issue grid the item also brings its labour rate while LbrRate is shown, and on
 * the last new row its bag weight while BagWt is shown and labour by the piece for an item priced by the piece.
 */
export function lineWithItem(
  line: VoucherLine,
  row: Row,
  grid: { side: 'issue' | 'receive'; last: boolean; shown: (column: string) => boolean } = {
    side: 'receive',
    last: false,
    shown: () => true,
  },
): VoucherLine {
  const code = cell(row.code ?? row.IT_CODE);
  if (line.pickedItCode === code && filled(line.itemName))
    return { ...line, itCode: code, spare: undefined };
  const rateType = codeOf(row.RATE_TYPE);
  const out: VoucherLine = {
    ...line,
    itCode: code,
    pickedItCode: code,
    itemName: cell(row.name ?? row.IT_NAME) || line.itemName,
    rateType: RATE_TYPES.has(rateType) ? rateType : line.rateType,
  };
  delete out.spare;
  if (grid.side === 'receive') return out;
  out.prCode = cell(row.PR_CODE); // the item's product, or none (:11096; B434)
  if (grid.last && grid.shown('BAGWT')) out.bagWt = cell(row.IT_BAG_WT);
  if (grid.last && rateType === 'P') {
    out.lbrType = 'P';
    out.lbrTypeFromCompany = false;
  }
  if (grid.shown('LBRRATE') && n(cell(row.IT_LBR_RATE)) !== 0) {
    out.lbrRate = cell(row.IT_LBR_RATE);
    out.lbrAmt = '';
  }
  return out;
}

/**
 * ItAmt typed over the row, applied on leaving the cell (TR_WH_SALE.cs:9690-9738; receive :6952-6972). A priced row takes
 * the rate worked back from the amount; the issue row keeps the typed amount beside it, the receive row is priced again at
 * the next cell. A row without a rate holds the amount alone. A row priced by its Mrp or its ConRate gets that price back
 * on the next pass, so typing over it changes nothing.
 */
export function withTypedItemAmount(
  line: VoucherLine,
  text: string,
  side: 'issue' | 'receive',
  result: WholesaleLineResult,
  settings: WholesaleSettings,
  ratePlaces: number,
): VoucherLine {
  const amount = round(n(text), 2);
  if (amount === result.itemAmount) return line;
  if (result.rate !== 0 && n(line.convRate) !== 0) return line;
  if (settings.line.mrpPricing && n(line.mrp) !== 0) return line;
  const out: VoucherLine = { ...line };
  const priced = result.rate !== 0 && result.fine + n(line.pcs) !== 0;
  if (priced)
    out.rate = String(
      wholesaleRateFromAmount(
        amount,
        { rate: result.rate, rateType: line.rateType, pcs: n(line.pcs), fine: result.fine },
        ratePlaces,
      ),
    );
  out.storedItemAmount = side === 'receive' && priced ? '' : String(amount);
  out.storedItemAmountKey = itemAmountKey(out, side);
  return out;
}

/**
 * Fine typed over the row (col 26, receive col 15): it stands until weight or purity moves, and the issue row's item amount
 * stays as it was while the rate does (col 83, :9641). Without Touch and West% the row's fine is always worked out
 * (:9514-9532; receive :6898-6901).
 */
export function withTypedFine(
  line: VoucherLine,
  text: string,
  side: 'issue' | 'receive',
  result: WholesaleLineResult,
): VoucherLine {
  const fine = round(n(text), 3);
  if (fine === result.fine || n(line.touch) + n(line.westPct) === 0) return line;
  const out = { ...line, storedFine: String(fine), storedFineKey: fineKey(line, side) };
  if (side === 'issue' && result.rate !== 0 && result.itemAmount !== 0) {
    out.storedItemAmount = String(result.itemAmount);
    out.storedItemAmountKey = itemAmountKey(out, side);
  }
  return out;
}

/**
 * The stones of a tag picked with the Oth Wt Less box ticked, rolled into its row (TR_WH_SALE.cs:14026-14045): their ConWt is
 * the row's OthWt, and without any the row has none and its net is its gross (WHS-049).
 */
export function withOthWtLess(line: VoucherLine, details: DetailRow[]): VoucherLine {
  const out = withRollup({ ...line, details, detailsTyped: true });
  return details.some((row) => n(row.conWt) !== 0)
    ? out
    : { ...out, othWt: '', netWt: line.grossWt };
}

/** The new row under `above` (CommPassAdd): the header West %, and the columns the company repeats (COL_RPT 'Y', :8375-8390). */
export function spareLine(
  above: VoucherLine | undefined,
  repeated: ReadonlyArray<keyof VoucherLine>,
  westPct = '',
): VoucherLine {
  const out = { ...blankLine(), westPct } as VoucherLine;
  let copied = false;
  for (const field of repeated) {
    const value = above?.[field];
    if (typeof value !== 'string' || value === '') continue;
    Object.assign(out, { [field]: value });
    copied = true;
  }
  if (copied) out.spare = true;
  return out;
}

/** The decimals of a rate worked back from an amount: ITM_RATE_ROF, 0 above 3, and 2 when the company rounds nothing. */
export function itemRatePlaces(setting: unknown, noRounding: boolean): number {
  if (noRounding) return 2;
  const places = Number(setting ?? 0) || 0;
  return places >= 0 && places <= 3 ? places : 0;
}
