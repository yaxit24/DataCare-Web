import { nextTagNoTx, type VoucherScope } from '../vouchers/numbering.js';
import {
  nextOpeningTagNoTx,
  tagItemsTx,
  type TagItem,
  type TakenSerials,
} from '../stock/tagOpeningNumbers.js';
import type { SaleLineInput } from './sales.js';

/**
 * B214: a returned item typed without a tag becomes a new tag, as on the desktop.
 *
 * - A typed row of the "Receive Item" grid is marked `mSG_PR[row, 57] = "A"` (CommPassAdd_Pr, TR_SALE_RTN.cs:3788);
 *   imported rows are 'E' (:10436) and keep the sold line's TAG_NO, 'N' for loose stock.
 * - Choosing the item copies ITEM_MAST.IT_TYPE, TAG_TYPE, RATE_TYPE and PR_CODE into columns 43, 54, 44 and 52
 *   (:4172-4177). Leaving the item cell of a typed last row with a blank tag runs NewTagNo (:4596-4604): the next
 *   serial of that product and tag type (`SELECT TAG_SRNO FROM BAR_DETL ... PR_CODE ... TAG_TYPE ... ORDER BY TAG_SRNO
 *   DESC` + 1, five digits, :4680-4700, or a higher one a row above already took, :4704-4719), and the number
 *   PR_CODE + IT_TYPE + serial (:4721-4722), e.g. ORG00001.
 * - The save writes the tag: BAR_DATA once (:13057-13136), a BAR_DETL row ENTRY_TYPE 'P' per tagged row (:13901-14229)
 *   and the returned line with the same TAG_NO, VCH_SRNO and TAG_SRNO into SL_DETL_RTN and MAIN_STOCK.
 *
 * The web numbers the tag at save, inside the save's transaction, so two counters cannot take one number: a blank Tag
 * cell means "new tag", and 'N' keeps a typed line loose as clearing the desktop's cell does (TAG_NO 'N' and no
 * BAR_DETL row, :13901, :14330). The tag's id (VCH_SRNO) is the web's location counter (numbering.ts nextTagNoTx), as
 * for Tag Opening, not the desktop's time-stamped number (:14150). Reuses the Tag Opening generator (B124).
 */

/** A returned line's own tag: made by this voucher now, or before and kept by an edit. */
export interface ReturnTag extends TagItem {
  tagNo: string;
  vchSrno: number;
  tagSrno: number;
}

const text = (value: unknown): string => String(value ?? '').trim();
const n = (value: unknown): number => (value == null || value === '' ? 0 : Number(value) || 0);

/** The tags a saved return made: its own BAR_DETL rows, read before an edit rewrites the voucher. */
export async function savedReturnTagsTx(
  tx: any,
  scope: VoucherScope,
  voucherNo: string,
): Promise<Map<string, ReturnTag & { itCode: string }>> {
  const rows: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
    `SELECT "TAG_NO","VCH_SRNO","TAG_SRNO","IT_CODE","IT_TYPE","PR_CODE","TAG_TYPE","RATE_TYPE" FROM "BAR_DETL"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4 AND "CO_BOOK"=$5 AND "VCH_NO"=$6
        AND coalesce(nullif(btrim("TAG_NO"::text),''),'N') <> 'N'`,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
    scope.coYear ?? '',
    scope.coBook ?? '',
    voucherNo,
  );
  return new Map(
    rows.map((row) => [
      text(row.TAG_NO),
      {
        tagNo: text(row.TAG_NO),
        vchSrno: n(row.VCH_SRNO),
        tagSrno: n(row.TAG_SRNO),
        itCode: text(row.IT_CODE),
        itType: text(row.IT_TYPE),
        prCode: text(row.PR_CODE),
        tagType: text(row.TAG_TYPE),
        rateType: text(row.RATE_TYPE),
      },
    ]),
  );
}

/**
 * The own tag of each line, by its index: a blank tag takes a new number; a tag this voucher made before keeps its
 * number, id and serial, and takes the item master's columns again when the item changed (:4172-4177). Every other
 * line (a sold tag, or 'N') is not the voucher's own and is left out.
 */
export async function returnTagsTx(
  tx: any,
  scope: VoucherScope,
  lines: SaleLineInput[],
  saved: Map<string, ReturnTag & { itCode: string }>,
): Promise<Map<number, ReturnTag>> {
  const own = lines
    .map((line, index) => ({ line, index, tagNo: text(line.tagNo) }))
    .filter(({ tagNo }) => tagNo === '' || saved.has(tagNo));
  const tags = new Map<number, ReturnTag>();
  if (!own.length) return tags;
  const items = await tagItemsTx(
    tx,
    scope,
    own.map(({ line }) => text(line.itCode)),
  );
  const taken: TakenSerials = new Map();
  for (const { line, index, tagNo } of own) {
    const item = items.get(text(line.itCode)) ?? {
      itType: '',
      prCode: '',
      tagType: '',
      rateType: '',
    };
    const kept = saved.get(tagNo);
    if (kept) {
      const { itCode, ...identity } = kept;
      tags.set(index, itCode === text(line.itCode) ? identity : { ...identity, ...item });
      continue;
    }
    const { tagNo: made, tagSrno } = await nextOpeningTagNoTx(
      tx,
      scope,
      item,
      taken,
      `${item.prCode}${item.itType}`,
    );
    const { srno } = await nextTagNoTx(tx, scope);
    tags.set(index, { ...item, tagNo: made, vchSrno: srno, tagSrno });
  }
  return tags;
}

/** BAR_DATA, once for a voucher that writes tags (TR_SALE_RTN.cs:13080-13124). */
export function returnTagHeader(p: {
  key: Record<string, unknown>;
  vchDate: unknown;
  empCode?: string;
  mainUser: string;
}): Record<string, unknown> {
  return {
    ...p.key,
    VCH_DATE: p.vchDate,
    STK_IT_CODE: '',
    VCH_TIME: p.vchDate,
    EMP_CODE: text(p.empCode).slice(0, 3) || null,
    VCH_DESC: null,
    DATA_TRFR: 'N',
    MAIN_USER: text(p.mainUser).slice(0, 15) || null,
  };
}

/**
 * The BAR_DETL row of a returned line's own tag (TR_SALE_RTN.cs:13908-14225): the tag's weights, purity and fine, the
 * tag-labour columns of the grid (TgLCode, Tag%, TagLRate, TagLAmt, TagOtAmt, TagCost, columns 29-34) as the tag's own
 * labour, ITM_RATE and ITM_AMT 0, and ENTRY_TYPE 'P'.
 */
export function returnTagDetail(p: {
  key: Record<string, unknown>;
  vchDate: unknown;
  hdVchNo: string;
  acCode: string;
  vchType: string;
  inout: string;
  bookName: string;
  srNo: number;
  line: SaleLineInput;
  fine: number;
  labourType: string | null;
  tag: ReturnTag;
  mainUser: string;
}): Record<string, unknown> {
  const l = p.line;
  return {
    ...p.key,
    VCH_DATE: p.vchDate,
    STK_DATE: p.vchDate instanceof Date ? p.vchDate.toISOString().slice(0, 10) : p.vchDate,
    HD_VCH_NO: p.hdVchNo,
    AC_CODE: p.acCode,
    VCH_TYPE: text(p.vchType).slice(0, 6),
    INOUT_TYPE: text(p.inout).slice(0, 1) || 'I',
    ENTRY_TYPE: 'P',
    BOOK_NAME: text(p.bookName).slice(0, 20),
    SR_NO: p.srNo,
    OLD_SRNO: n(l.oldSrNo) || p.srNo,
    IT_CODE: text(l.itCode),
    TAG_NO: p.tag.tagNo,
    TBL_CODE: text(l.tblCode).slice(0, 3) || null,
    DESIGN_NO: text(l.designNo) || null,
    ITM_STYLE: null,
    ITM_SIZE: text(l.itmSize).slice(0, 20) || null,
    HM_ID: text(l.huid).slice(0, 10) || null,
    ITM_PCS: n(l.pcs),
    ITM_GWT: n(l.grossWt),
    ITM_OTH_WT: n(l.otherWt),
    ITM_NWT: n(l.netWt),
    ITM_GHT_PRC: n(l.ghtPct),
    ITM_GHT_WT: n(l.ghtWt),
    ITM_TOUCH: n(l.touch),
    ITM_WEST_PRC: n(l.westPct),
    ITM_FINE: p.fine,
    KR_GHT_WT: n(l.ghtWt),
    KR_TOUCH: n(l.touch),
    KR_WEST_PRC: n(l.westPct),
    KR_FINE: p.fine,
    ITM_RATE: 0,
    ITM_AMT: 0,
    LBR_TYPE: p.labourType,
    LBR_CODE: null,
    LBR_PRC: n(l.tagLabourPct),
    LBR_RATE: n(l.tagLabourRate),
    LBR_AMT: n(l.tagLabourAmount),
    OTH_AMT: n(l.tagOtherAmount),
    KR_COST: n(l.tagCost),
    TAG_COST: n(l.tagCost),
    ITM_MRP: 0,
    KR_NAME: text(l.karigarName).slice(0, 5) || null,
    RATE_TYPE: p.tag.rateType.slice(0, 1) || null,
    IT_TYPE: p.tag.itType.slice(0, 1) || null,
    VCH_TIME: p.vchDate,
    PR_CODE: p.tag.prCode.slice(0, 2) || null,
    TAG_TYPE: p.tag.tagType.slice(0, 1) || null,
    KR_LBR_RATE: 0,
    KR_LBR_AMT: 0,
    KR_OTH_AMT: 0,
    TAG_SRNO: p.tag.tagSrno,
    VCH_SRNO: p.tag.vchSrno,
    APR_ISU: 'N',
    EMP_ISU: 'N',
    DESIGN_IMG_ID: text(l.designImageId).slice(0, 50) || null,
    HM_ID2: text(l.hallmarkId2).slice(0, 10) || null,
    HM_ID3: text(l.hallmarkId3).slice(0, 10) || null,
    HM_ID4: text(l.hallmarkId4).slice(0, 10) || null,
    HM_ID_WT: n(l.hallmarkIdWt),
    HM_ID2_WT: n(l.hallmarkId2Wt),
    HM_ID3_WT: n(l.hallmarkId3Wt),
    HM_ID4_WT: n(l.hallmarkId4Wt),
    DATA_TYPE: 'A',
    DATA_TRFR: 'N',
    MAIN_USER: text(p.mainUser).slice(0, 15) || null,
  };
}
