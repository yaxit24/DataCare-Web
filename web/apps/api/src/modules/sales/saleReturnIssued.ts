import { saleLiteMrpRow } from '@datacare/core';
import { resolveLiveTagIdentityTx } from '../stock/stock.js';
import type { TagItem } from '../stock/tagOpeningNumbers.js';
import type { VoucherScope } from '../vouchers/numbering.js';
import { SaleValidationError, type SaleLineInput } from './sales.js';
import { readSalesHiddenColumnsTx } from './saleLiteMrp.js';
import { SALE_RETURN_MESSAGES } from './saleReturnSaveChecks.js';

/**
 * G202: the items handed out on a Sales Return, the top grid of TR_SALE_RTN (MSG: TagNo, ItCode, ItName, Design, Size,
 * HmId, Pcs, GrWt, OthWt, NetWt, ItRate, ItAmt, LType, LbrRate, LbrAmt, OthAmt), saved beside the "Receive Item" grid so
 * an exchange is one voucher. Each row with an item and an MRP, or with a weight or other amount, is one SL_DETL row
 * ENTRY_TYPE 'C' (TR_SALE_RTN.cs:14789-15031) and goes out of stock (SaleReturn_Stk SR_NO 1, Ac_Stock.cs:245).
 */

type Row = Record<string, unknown>;
const text = (value: unknown): string => String(value ?? '').trim();
const n = (value: unknown): number => (value == null || value === '' ? 0 : Number(value) || 0);

/** The desktop's row test: `(IT_CODE <> "" & MRP <> 0) | (NetWt + OthAmt <> 0)` (:14789). */
export function issuedLineCounts(line: SaleLineInput): boolean {
  return (
    (text(line.itCode) !== '' && n(line.mrp) !== 0) || n(line.netWt) + n(line.otherAmount) !== 0
  );
}

const tagged = (line: SaleLineInput): boolean => {
  const tag = text(line.tagNo);
  return tag !== '' && tag.toUpperCase() !== 'N';
};

/**
 * SRT-131: a tag with an MRP given on a company that hides the grid's Mrp column (COL_MAST 'SALES', TR_SALE_RTN.cs:5930-
 * 5945; the Lite installer hides it). CommPassTotal puts the MRP in NetAmt and blanks ItRate, ItAmt, LbrRate, LbrAmt and
 * OthAmt (:6951-6978); the Enter walk then blanks the hidden Mrp cell (:6061-6090) and leaving NetAmt gives the whole of
 * it to the labour (:6982-6989). Windows measured SL_DETL ITM_MRP 0, LBR_TYPE G, LBR_RATE 0, LBR_AMT = NET_AMT = the MRP.
 */
export async function walkIssuedMrpTx(
  tx: any,
  scope: { tenantId: string; coCode: string },
  lines: SaleLineInput[],
): Promise<SaleLineInput[]> {
  if (!lines.some((line) => tagged(line) && n(line.mrp) !== 0)) return lines;
  const hidden = await readSalesHiddenColumnsTx(tx, scope.tenantId, scope.coCode);
  return lines.map((line) => {
    const walked = tagged(line)
      ? saleLiteMrpRow(hidden, {
          mrp: n(line.mrp),
          taxPct: 0,
          discountPct: 0,
          discountAmount: 0,
        })
      : null;
    if (!walked) return line;
    return {
      ...line,
      mrp: 0,
      rate: 0,
      metalAmount: 0,
      otherAmount: 0,
      labourFixed: walked.labourAmount,
      labourRate: 0,
      labourPct: 0,
    };
  });
}

/**
 * The stock tag of each tagged item given, by index: a live tag of the location (in stock now), taken under the tag's
 * advisory lock (stock.ts resolveLiveTagIdentityTx) so two vouchers cannot hand out one piece. A tag given twice is
 * the desktop's "Duplicate Tag No" (:9313). A web-only TAG_STOCK tag is refused: the desktop has no such stock.
 */
export async function issuedTagsTx(
  tx: any,
  scope: VoucherScope,
  lines: SaleLineInput[],
): Promise<Map<number, Row>> {
  const tags = new Map<number, Row>();
  const seen = new Set<string>();
  for (const [index, line] of lines.entries()) {
    if (!tagged(line)) continue;
    const tagNo = text(line.tagNo);
    if (seen.has(tagNo)) throw new SaleValidationError(SALE_RETURN_MESSAGES.duplicateTag);
    seen.add(tagNo);
    const identity = await resolveLiveTagIdentityTx(tx, {
      CO_CODE: scope.coCode,
      LC_CODE: scope.lcCode,
      TAG_NO: tagNo,
      ...(line.vchSrno ? { VCH_SRNO: line.vchSrno } : {}),
      IT_CODE: text(line.itCode),
    });
    if (identity.source !== 'BAR_DETL')
      throw new SaleValidationError(`tag not available for issue: ${tagNo}`);
    tags.set(index, { ...identity.stock, VCH_SRNO: identity.VCH_SRNO });
  }
  return tags;
}

/**
 * The SL_DETL row of an item given (TR_SALE_RTN.cs:14796-15027): ENTRY_TYPE 'C', the book's direction, TAG_NO 'N'
 * without a tag (:14860-14871), BAG_WT and HM_AMT 0, ORD_TAG_STK_ADD 'N', DATA_TRFR 'N'. The item's name is the row's
 * ITM_REMARK (grid column 3). A tagged row takes its product, metal and rate type and id from the tag; a typed one from
 * the item master (as choosing the item fills them, columns 30, 32 and 39). The karigar block is issuedKarigar's.
 */
/**
 * The karigar block of an item given (SL_DETL KR_NET_WT, KR_TOUCH, KR_WEST_PRC, KR_FINE, TR_SALE_RTN.cs:14975-14987). A
 * typed line has CommPassTotal's: KrNwt = GrWt - KrOthWt and KrFine = KrNwt x (KrTouch + KrWst%) / 100, or KrNwt when
 * both are 0 (:6687, :6758-6784), so with no karigar touch its karigar fine is its gross weight. A tagged line keeps the
 * tag's block (:9050-9062), as a sale line copies it (stock.ts, measured equal on every real tagged sale line). Values
 * the caller sends (a reopened line) are kept.
 */
export function issuedKarigar(
  line: SaleLineInput,
  tag: Row | undefined,
): { netWt: number; touch: number; westPct: number; fine: number } {
  const netWt =
    line.karigarNetWt != null
      ? n(line.karigarNetWt)
      : n(tag?.KR_NET_WT) || Math.round((n(line.grossWt) - n(tag?.KR_OTH_WT)) * 1000) / 1000;
  const touch = line.karigarTouch != null ? n(line.karigarTouch) : n(tag?.KR_TOUCH);
  const westPct = line.karigarWestPct != null ? n(line.karigarWestPct) : n(tag?.KR_WEST_PRC);
  const fine =
    line.karigarFine != null
      ? n(line.karigarFine)
      : tag
        ? n(tag.KR_FINE)
        : touch + westPct !== 0 && netWt !== 0
          ? Math.round(((netWt * (touch + westPct)) / 100) * 1000) / 1000
          : netWt;
  return { netWt, touch, westPct, fine };
}

export function issuedDetailRow(p: {
  key: Row;
  vchDate: unknown;
  hdVchNo: string;
  acCode: string;
  vchType: string;
  inout: string;
  bookName: string;
  empCode: string;
  mainUser: string;
  srNo: number;
  line: SaleLineInput;
  calc: { fine: number; metal: number; labour: number; net: number; labourRate?: number };
  labourType: string | null;
  tag: Row | undefined;
  item: (TagItem & { name: string }) | undefined;
}): Row {
  const l = p.line;
  const t = p.tag;
  const pick = (given: unknown, ...fallbacks: unknown[]): string =>
    [given, ...fallbacks].map(text).find((value) => value !== '') ?? '';
  const karigar = issuedKarigar(l, t);
  return {
    ...p.key,
    VCH_DATE: p.vchDate,
    HD_VCH_NO: p.hdVchNo,
    AC_CODE: p.acCode,
    VCH_TYPE: p.vchType,
    INOUT_TYPE: text(p.inout).slice(0, 1) || 'I',
    ENTRY_TYPE: 'C',
    BOOK_NAME: p.bookName,
    SR_NO: p.srNo,
    OLD_SRNO: n(l.oldSrNo) || p.srNo,
    IT_CODE: text(l.itCode),
    ITM_REMARK: (text(l.remark) || text(p.item?.name)).slice(0, 50) || null,
    TAG_NO: tagged(l) ? text(l.tagNo) : 'N',
    TBL_CODE: pick(l.tblCode, t?.TBL_CODE).slice(0, 3) || null,
    DESIGN_NO: pick(l.designNo, t?.DESIGN_NO) || null,
    ITM_SIZE: pick(l.itmSize, t?.ITM_SIZE) || null,
    HM_ID: pick(l.huid, t?.HM_ID).slice(0, 10) || null,
    ITM_PCS: n(l.pcs),
    BAG_WT: 0,
    ITM_GWT: n(l.grossWt),
    ITM_OTH_WT: n(l.otherWt),
    ITM_NWT: n(l.netWt),
    ITM_GHT_WT: n(l.ghtWt),
    ITM_GHT_PRC: l.ghtPct == null ? null : n(l.ghtPct),
    ITM_TOUCH: n(l.touch),
    ITM_WEST_PRC: n(l.westPct),
    ITM_FINE: p.calc.fine,
    RATE_TYPE: pick(l.rateType, t?.RATE_TYPE, p.item?.rateType).slice(0, 1) || null,
    ITM_RATE: n(l.rate),
    ITM_AMT: p.calc.metal,
    LBR_PRC: n(l.labourPct),
    LBR_TYPE: p.labourType,
    LBR_RATE: p.calc.labourRate ?? n(l.labourRate),
    LBR_AMT: p.calc.labour,
    OTH_AMT: n(l.otherAmount),
    NET_AMT: p.calc.net,
    HM_AMT: 0,
    ITM_MRP: n(l.mrp),
    TAG_COST: l.tagCost != null ? n(l.tagCost) : n(t?.KR_COST),
    KR_NET_WT: karigar.netWt,
    KR_TOUCH: karigar.touch,
    KR_WEST_PRC: karigar.westPct,
    KR_FINE: karigar.fine,
    KR_NAME: pick(l.karigarName, t?.KR_NAME).slice(0, 5) || null,
    IT_TYPE: pick(l.itType, t?.IT_TYPE, p.item?.itType).slice(0, 1) || null,
    PR_CODE: pick(l.prCode, t?.PR_CODE, p.item?.prCode).slice(0, 2) || null,
    VCH_SRNO: t ? n(t.VCH_SRNO) : 0,
    DATA_TRFR: 'N',
    VCH_TIME: p.vchDate,
    MAIN_USER: p.mainUser,
    EMP_CODE: text(p.empCode) || null,
    ORD_TAG_STK_ADD: 'N',
    DESIGN_IMG_ID: text(l.designImageId).slice(0, 50) || null,
  };
}
