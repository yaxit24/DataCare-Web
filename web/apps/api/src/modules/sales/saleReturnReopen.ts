import { toIsoDate } from '@datacare/core';
import { legacyLabourModeFor } from '../shared/labourDesktop.js';
import { storedReturnAmounts } from './saleReturnHeaderAmounts.js';
import type { SaleLineInput } from './sales.js';

/**
 * A saved Sales Return read back as the input that saved it (WP-27, N242, G254; decision D12).
 *
 * The desktop reopens a voucher by loading its stored rows into the grid and saves it again by deleting and
 * rewriting them (TR_SALE_RTN.cs:12496-13463). The web edit does the same in one transaction, so a reopened return
 * saved unchanged must produce the same rows: every column the writer stores is mapped back to the input field it
 * came from. Blank text comes back as `undefined` so that a NULL stays NULL and '' stays ''. The stored item amount
 * and fine come back as given values, as the desktop loads them into grid columns 20 and 18 (TR_SALE_RTN.cs:10411,
 * :10388); the form drops them when the operator changes a weight or the rate, and the server then re-prices. Labour is
 * read from `LBR_PRC` (percentage), else the desktop `LBR_TYPE` basis with `LBR_RATE`, else the stored `LBR_AMT` as a
 * fixed charge.
 */
const text = (value: unknown): string => String(value ?? '').trim();
const optionalText = (value: unknown): string | undefined => text(value) || undefined;
const num = (value: unknown): number => (value == null ? 0 : Number(value));
const optionalNum = (value: unknown): number | undefined =>
  value == null ? undefined : Number(value);

/**
 * A stored line's labour as the input that saved it: LBR_PRC, else the LBR_TYPE basis with LBR_RATE, else LBR_AMT. N
 * and P read back as per_gram and per_piece, the received grid's Making/g; G and K, which the legacy vocabulary cannot
 * say, read back as the desktop code with the rate (saleReturnLabour.ts), so an unchanged save keeps LBR_TYPE and
 * LBR_RATE instead of turning them into a fixed amount with no rate.
 */
function savedLabour(row: Record<string, unknown>): Partial<SaleLineInput> {
  const labourPct = num(row.LBR_PRC);
  const labourRate = num(row.LBR_RATE);
  const mode = legacyLabourModeFor(row.LBR_TYPE);
  const code = text(row.LBR_TYPE).toUpperCase();
  return labourPct !== 0
    ? { labourType: 'percentage' as const, labourPct }
    : mode && labourRate !== 0
      ? { labourType: mode, labourRate }
      : (code === 'G' || code === 'K') && labourRate !== 0
        ? { labourType: code as SaleLineInput['labourType'], labourRate }
        : num(row.LBR_AMT) !== 0
          ? { labourType: 'fixed' as const, labourFixed: num(row.LBR_AMT) }
          : {};
}

/**
 * An item given's labour as the top grid holds it (LType, LbrRate, LbrAmt, columns 19-21): the stored code, rate and
 * amount, so a reopened line saved unchanged keeps a typed amount whose rate was derived from it (TR_SALE_RTN.cs:
 * 7104-7144, 450 on 4 g is 112). A percentage line keeps its LBR_PRC.
 */
function savedIssuedLabour(row: Record<string, unknown>): Partial<SaleLineInput> {
  const code = text(row.LBR_TYPE).toUpperCase();
  if (num(row.LBR_PRC) !== 0 || !['G', 'N', 'K', 'P'].includes(code)) return savedLabour(row);
  if (num(row.LBR_RATE) === 0 && num(row.LBR_AMT) === 0) return {};
  return {
    labourType: code as SaleLineInput['labourType'],
    labourRate: num(row.LBR_RATE),
    labourFixed: num(row.LBR_AMT),
  };
}

/**
 * G202: an item given on the voucher (SL_DETL, ENTRY_TYPE 'C') read back as the input that saved it, so a reopened
 * exchange saved unchanged rewrites the same rows. A loose item ('N') comes back with a blank tag; the stored amount,
 * fine and karigar columns come back as given values (the desktop reloads the grid, DISPLAY_DATA).
 */
export function savedIssuedLine(
  row: Record<string, unknown>,
): SaleLineInput & Record<string, unknown> {
  const tagNo = text(row.TAG_NO);
  return {
    srNo: num(row.SR_NO),
    oldSrNo: num(row.OLD_SRNO),
    vchSrno: num(row.VCH_SRNO),
    itCode: text(row.IT_CODE),
    tagNo: tagNo === 'N' ? '' : tagNo,
    remark: optionalText(row.ITM_REMARK),
    pcs: num(row.ITM_PCS),
    grossWt: num(row.ITM_GWT),
    otherWt: num(row.ITM_OTH_WT),
    netWt: num(row.ITM_NWT),
    ghtWt: num(row.ITM_GHT_WT),
    ghtPct: optionalNum(row.ITM_GHT_PRC),
    touch: num(row.ITM_TOUCH),
    westPct: num(row.ITM_WEST_PRC),
    fineWt: num(row.ITM_FINE),
    rate: num(row.ITM_RATE),
    metalAmount: num(row.ITM_AMT),
    ...savedIssuedLabour(row),
    otherAmount: num(row.OTH_AMT),
    mrp: num(row.ITM_MRP),
    designNo: optionalText(row.DESIGN_NO),
    itmSize: optionalText(row.ITM_SIZE),
    tblCode: optionalText(row.TBL_CODE),
    huid: optionalText(row.HM_ID),
    rateType: optionalText(row.RATE_TYPE),
    itType: optionalText(row.IT_TYPE),
    prCode: optionalText(row.PR_CODE),
    tagCost: num(row.TAG_COST),
    karigarNetWt: num(row.KR_NET_WT),
    karigarTouch: num(row.KR_TOUCH),
    karigarWestPct: num(row.KR_WEST_PRC),
    karigarFine: num(row.KR_FINE),
    karigarName: optionalText(row.KR_NAME),
    designImageId: optionalText(row.DESIGN_IMG_ID),
  };
}

export function savedReturnLine(
  row: Record<string, unknown>,
): SaleLineInput & Record<string, unknown> {
  const rate = num(row.ITM_RATE);
  const labour = savedLabour(row);
  const tagNo = text(row.TAG_NO);
  return {
    srNo: num(row.SR_NO),
    vchSrno: num(row.VCH_SRNO),
    // Columns 35 and 37, for the screen (it sends them back as lineTotal and lineNet).
    totalAmount: num(row.TOT_AMT),
    netAmount: num(row.NET_AMT),
    // The stored LAmt and LCode beside the labour input below.
    labourAmount: num(row.LBR_AMT),
    storedLabourCode: text(row.LBR_TYPE),
    storedLabourRate: num(row.LBR_RATE),
    lbrCode: optionalText(row.LBR_CODE),
    tagMrp: optionalNum(row.TAG_MRP),
    itCode: text(row.IT_CODE),
    // B214: a blank tag on a save means "make a new tag", so a loose line comes back as the desktop's 'N'.
    tagNo: tagNo || 'N',
    pcs: num(row.ITM_PCS),
    grossWt: num(row.ITM_GWT),
    netWt: num(row.ITM_NWT),
    touch: num(row.ITM_TOUCH),
    westPct: num(row.ITM_WEST_PRC),
    otherWt: num(row.ITM_OTH_WT),
    ghtWt: num(row.ITM_GHT_WT),
    rate,
    // The desktop reloads the stored amount and fine into the grid (TR_SALE_RTN.cs:10411, :10388), so a typed amount
    // or fine survives an unchanged save. The grid drops them when the operator changes a weight or the rate.
    metalAmount: num(row.ITM_AMT),
    fineWt: num(row.ITM_FINE),
    ...labour,
    otherAmount: num(row.OTH_AMT),
    designNo: optionalText(row.DESIGN_NO),
    itmSize: optionalText(row.ITM_SIZE),
    style: optionalText(row.ITM_STYLE),
    tblCode: optionalText(row.TBL_CODE),
    oldSrNo: num(row.OLD_SRNO),
    tagLabourPct: num(row.TAG_LBR_PRC),
    tagLabourRate: num(row.TAG_LBR_RATE),
    tagLabourAmount: num(row.TAG_LBR_AMT),
    tagOtherAmount: num(row.TAG_OTH_AMT),
    mrp: num(row.ITM_MRP),
    rateType: optionalText(row.RATE_TYPE),
    itType: optionalText(row.IT_TYPE),
    dataTransfer: optionalText(row.DATA_TRFR),
    karigarName: optionalText(row.KR_NAME),
    tagCost: num(row.TAG_COST),
    // B222: a reopened row keeps its stored Tax% cell (TR_SALE_RTN.cs:10415).
    taxPct: num(row.TAX_PRC),
    margin: num(row.ITM_MARGIN),
    prCode: optionalText(row.PR_CODE),
    tagSrNo: num(row.TAG_SRNO),
    tagType: optionalText(row.TAG_TYPE),
    huid: optionalText(row.HM_ID),
    hallmarkId2: optionalText(row.HM_ID2),
    hallmarkId3: optionalText(row.HM_ID3),
    hallmarkId4: optionalText(row.HM_ID4),
    hallmarkIdWt: optionalNum(row.HM_ID_WT),
    hallmarkId2Wt: optionalNum(row.HM_ID2_WT),
    hallmarkId3Wt: optionalNum(row.HM_ID3_WT),
    hallmarkId4Wt: optionalNum(row.HM_ID4_WT),
    ghtPct: optionalNum(row.ITM_GHT_PRC),
    itemLot: optionalText(row.ITM_LOT),
    remark: optionalText(row.ITM_REMARK),
    discountPct: optionalNum(row.DISC_PRC),
    // G115: column 26 LDiscAmt, reloaded from the row (TR_SALE_RTN.cs:10397-10398).
    discountAmount: optionalNum(row.DISC_AMT),
    employeeCode: optionalText(row.EMP_CODE),
    designImageId: optionalText(row.DESIGN_IMG_ID),
  };
}

/** The header half of the same round trip, named as `POST /sales-returns` takes it. */
export function savedReturnHeader(h: Record<string, unknown>): Record<string, unknown> {
  // B04: the return side lives in RTN_* (TR_SALE_RTN.cs:10128-10138 reloads it from there).
  const amounts = storedReturnAmounts(h);
  return {
    voucherNo: text(h.VCH_NO),
    hiddenVoucherNo: text(h.HD_VCH_NO),
    mainUser: text(h.MAIN_USER),
    vchDate: toIsoDate(h.VCH_DATE),
    vchTime: text(h.VCH_CLOCK),
    billNo: optionalText(h.BILL_NO),
    acCode: text(h.AC_CODE),
    acName: optionalText(h.AC_NAME),
    origVchNo: optionalText(h.ISU_NO),
    origBook: optionalText(h.ISU_DBCD),
    origYear: optionalText(h.ISU_YRCD),
    description: optionalText(h.VCH_DESC),
    chequeNo: optionalText(h.CHQ_NO),
    cardAc: optionalText(h.CARD_AC),
    empCode: optionalText(h.EMP_CODE),
    discountAmount: num(h.DISC_AMT),
    taxCode: optionalText(h.TAX_CODE),
    taxRatePct: num(h.TAX_PRC),
    // The party's GST type, which the save checks: an untaxed interstate return (a Received exchange) has no IGST.
    interState: text(h.AC_GST_TYPE).toUpperCase() === 'I' || num(h.IGST_TAX) !== 0,
    cashAmt: amounts.cash,
    chequeAmt: amounts.cheque,
    cardAmt: amounts.card,
    upiAmt: num(h.UPI_AMT),
    kasar: amounts.kasar,
    bankAc: optionalText(h.BANK_AC),
    // MSG2_TOTAL [1,3]: what the two grids leave for the shop to pay, which the stored tax stands on.
    settlementNet: Math.max(0, num(h.RTN_NET_AMT) - num(h.NET_AMT)),
    totals: { net: amounts.net, tax: num(h.TAX_AMT), total: amounts.total },
  };
}
