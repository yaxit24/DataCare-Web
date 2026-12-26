import { nextTagNoTx, type VoucherScope } from '../vouchers/numbering.js';
import {
  nextOpeningTagNoTx,
  tagItemsTx,
  type TagItem,
  type TakenSerials,
} from '../stock/tagOpeningNumbers.js';
import { SaleValidationError, type SaleLineInput } from './sales.js';
import { SALE_RETURN_MESSAGES } from './saleReturnSaveChecks.js';

/**
 * B214: every line taken back on a Sales Return is a tag row of its own, as on the desktop.
 *
 * - Every row of the "Receive Item" grid gets a new id in column 40 when it is added (CommPassAdd_Pr, TR_SALE_RTN.cs:3801)
 *   or imported from the bill (tIsuNo_KeyDown, :16644); a reopened row keeps its stored id (DISPLAY_DATA, :10419). The
 *   save writes that id to SL_DETL_RTN (:14482-14497) and BAR_DETL (:14143-14158), and SaleReturn_Stk copies it to
 *   MAIN_STOCK (Ac_Stock.cs:247). So a sold tag that comes back is a new instance of its number: the sold one stays sold.
 * - A typed row is marked `mSG_PR[row, 57] = "A"` (:3788); choosing the item copies ITEM_MAST.IT_TYPE, TAG_TYPE,
 *   RATE_TYPE and PR_CODE into columns 43, 54, 44 and 52 (:4172-4177). Leaving the item cell of a typed last row with a
 *   blank tag runs NewTagNo (:4596-4604): the next serial of that product and tag type (`SELECT TAG_SRNO FROM BAR_DETL
 *   ... PR_CODE ... TAG_TYPE ... ORDER BY TAG_SRNO DESC` + 1, five digits, :4680-4700, or a higher one a row above already
 *   took, :4704-4719), and the number PR_CODE + IT_TYPE + serial (:4721-4722), e.g. ORG00001.
 * - The save writes BAR_DATA once when the grid has a value (:13073-13132) and a BAR_DETL row ENTRY_TYPE 'P' for every
 *   row with pieces + net + amount and a TagNo cell (:13895-13901), the sold tag and the loose 'N' included (:13952,
 *   :13979).
 *
 * The web numbers a new tag at save, inside the save's transaction, so two counters cannot take one number: a blank Tag
 * cell means "new tag", and 'N' is the desktop's loose marker (an imported or reopened loose row). The id is the web's
 * location counter (numbering.ts nextTagNoTx), as for Tag Opening, not the desktop's time-stamped number. Reuses the Tag
 * Opening generator (B124).
 */

/** A returned line's tag on this voucher. */
export interface ReturnLineTag {
  /** 'made': NewTagNo numbered it, now or on an earlier save; 'returned': a sold tag coming back; 'loose': 'N'. */
  kind: 'made' | 'returned' | 'loose';
  tagNo: string;
  /** The line's own id: its BAR_DETL, SL_DETL_RTN and MAIN_STOCK rows carry it. */
  vchSrno: number;
  tagSrno: number;
  /** A made tag's item-master columns, as choosing the item fills them (:4172-4177). */
  item?: TagItem;
}

type SavedTag = TagItem & { vchSrno: number; tagSrno: number; itCode: string; made: boolean };

/** A saved return's BAR_DETL rows, read before an edit rewrites the voucher. */
export interface SavedReturnTags {
  /** Its tagged rows by number; `made` when no bill sold another piece of the number, so the return made it. */
  tags: Map<string, SavedTag>;
  /** The ids of its loose ('N') rows. */
  loose: Set<number>;
}

export const noSavedReturnTags = (): SavedReturnTags => ({ tags: new Map(), loose: new Set() });

const text = (value: unknown): string => String(value ?? '').trim();
const n = (value: unknown): number => (value == null || value === '' ? 0 : Number(value) || 0);
const isLoose = (tagNo: string): boolean => tagNo.toUpperCase() === 'N';

/** The tag rows a saved return wrote (its own BAR_DETL rows), read before an edit rewrites the voucher. */
export async function savedReturnTagsTx(
  tx: any,
  scope: VoucherScope,
  voucherNo: string,
): Promise<SavedReturnTags> {
  const rows: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
    `SELECT b."TAG_NO",b."VCH_SRNO",b."TAG_SRNO",b."IT_CODE",b."IT_TYPE",b."PR_CODE",b."TAG_TYPE",b."RATE_TYPE",
            NOT EXISTS (
              SELECT 1 FROM "SL_DATA" h JOIN "SL_DETL" d
                ON d.tenant_id=h.tenant_id AND d."CO_CODE"=h."CO_CODE" AND d."LC_CODE"=h."LC_CODE"
               AND d."CO_YEAR"=h."ISU_YRCD" AND d."CO_BOOK"=h."ISU_DBCD" AND d."VCH_NO"=h."ISU_NO"
             WHERE h.tenant_id=b.tenant_id AND h."CO_CODE"=b."CO_CODE" AND h."LC_CODE"=b."LC_CODE"
               AND h."CO_YEAR"=b."CO_YEAR" AND h."CO_BOOK"=b."CO_BOOK" AND h."VCH_NO"=b."VCH_NO"
               AND d."TAG_NO"::text=b."TAG_NO"::text)
            AND NOT EXISTS (
              SELECT 1 FROM "SL_DETL" d WHERE d.tenant_id=b.tenant_id AND d."CO_CODE"=b."CO_CODE" AND d."LC_CODE"=b."LC_CODE"
               AND d."TAG_NO"::text=b."TAG_NO"::text AND coalesce(d."VCH_SRNO",0)<>coalesce(b."VCH_SRNO",0)) AS made
       FROM "BAR_DETL" b
      WHERE b.tenant_id=$1 AND b."CO_CODE"=$2 AND b."LC_CODE"=$3 AND b."CO_YEAR"=$4 AND b."CO_BOOK"=$5
        AND b."VCH_NO"=$6
      ORDER BY b."SR_NO",b.row_id`,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
    scope.coYear ?? '',
    scope.coBook ?? '',
    voucherNo,
  );
  const saved = noSavedReturnTags();
  for (const row of rows) {
    const tagNo = text(row.TAG_NO) || 'N';
    if (isLoose(tagNo)) {
      saved.loose.add(n(row.VCH_SRNO));
      continue;
    }
    saved.tags.set(tagNo, {
      vchSrno: n(row.VCH_SRNO),
      tagSrno: n(row.TAG_SRNO),
      itCode: text(row.IT_CODE),
      itType: text(row.IT_TYPE),
      prCode: text(row.PR_CODE),
      tagType: text(row.TAG_TYPE),
      rateType: text(row.RATE_TYPE),
      made: row.made === true,
    });
  }
  return saved;
}

/**
 * The tag of each returned line, in line order: a blank tag is made (a new number, serial and id); a tag this voucher
 * made before keeps its number, serial and id, and takes the item master's columns again when the item changed; a sold
 * tag and a loose line take a new id, or on an edit the one their row had (a loose row by the id it was reopened with).
 * A tag number on two lines is the desktop's "Duplicate Tag No" (:9313).
 */
export async function returnLineTagsTx(
  tx: any,
  scope: VoucherScope,
  lines: SaleLineInput[],
  saved: SavedReturnTags,
): Promise<ReturnLineTag[]> {
  const seen = new Set<string>();
  for (const line of lines) {
    const tagNo = text(line.tagNo);
    if (tagNo === '' || isLoose(tagNo)) continue;
    if (seen.has(tagNo)) throw new SaleValidationError(SALE_RETURN_MESSAGES.duplicateTag);
    seen.add(tagNo);
  }
  const makes = (line: SaleLineInput) => {
    const tagNo = text(line.tagNo);
    return tagNo === '' || saved.tags.get(tagNo)?.made === true;
  };
  const items = await tagItemsTx(
    tx,
    scope,
    lines.filter(makes).map((line) => text(line.itCode)),
  );
  const taken: TakenSerials = new Map();
  const looseIds = new Set(saved.loose);
  const newId = async () => (await nextTagNoTx(tx, scope)).srno;
  const tags: ReturnLineTag[] = [];
  for (const line of lines) {
    const tagNo = text(line.tagNo);
    const kept = saved.tags.get(tagNo);
    if (makes(line)) {
      const item = items.get(text(line.itCode)) ?? {
        itType: '',
        prCode: '',
        tagType: '',
        rateType: '',
      };
      if (kept) {
        const master: TagItem = {
          itType: kept.itType,
          prCode: kept.prCode,
          tagType: kept.tagType,
          rateType: kept.rateType,
        };
        tags.push({
          kind: 'made',
          tagNo,
          vchSrno: kept.vchSrno,
          tagSrno: kept.tagSrno,
          item: kept.itCode === text(line.itCode) ? master : item,
        });
        continue;
      }
      const made = await nextOpeningTagNoTx(tx, scope, item, taken, `${item.prCode}${item.itType}`);
      tags.push({
        kind: 'made',
        tagNo: made.tagNo,
        vchSrno: await newId(),
        tagSrno: made.tagSrno,
        item,
      });
      continue;
    }
    if (isLoose(tagNo)) {
      const id = n(line.vchSrno);
      tags.push({
        kind: 'loose',
        tagNo: 'N',
        vchSrno: id && looseIds.delete(id) ? id : await newId(),
        tagSrno: n(line.tagSrNo),
      });
      continue;
    }
    tags.push({
      kind: 'returned',
      tagNo,
      vchSrno: kept ? kept.vchSrno : await newId(),
      tagSrno: n(line.tagSrNo),
    });
  }
  return tags;
}

/** BAR_DATA, once for a return whose grid has a value (TR_SALE_RTN.cs:13073-13132). */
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

/** The desktop's BAR_DATA condition: the grid's MRP, or its pieces + net + other amount, is not 0 (:13073). */
export function returnHasTagHeader(rows: Array<Record<string, unknown>>): boolean {
  const sum = (column: string) => rows.reduce((total, row) => total + n(row[column]), 0);
  return sum('ITM_MRP') !== 0 || sum('ITM_PCS') + sum('ITM_NWT') + sum('OTH_AMT') !== 0;
}

/** The desktop's BAR_DETL condition for one row: pieces + net + amount is not 0 (:13895-13901). */
export function returnRowHasTag(row: Record<string, unknown>): boolean {
  return n(row.ITM_PCS) + n(row.ITM_NWT) + n(row.NET_AMT) !== 0;
}

/**
 * The BAR_DETL row of a returned line (TR_SALE_RTN.cs:13908-14225): the line's SL_DETL_RTN row gives its tag number,
 * id, serial and types, so the three tables name the same instance; the tag's weights, purity and fine; the tag-labour
 * columns of the grid (TgLCode, Tag%, TagLRate, TagLAmt, TagOtAmt, TagCost, columns 29-34) as the tag's own labour;
 * TagMrp (column 35) as its MRP; ITM_RATE and ITM_AMT 0, and ENTRY_TYPE 'P'.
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
  /** The SL_DETL_RTN row of the line. */
  row: Record<string, unknown>;
  /** TagMrp, column 35 (:14099): the sold line's ITM_MRP for a line from the bill (:16613), blank for a typed one. */
  tagMrp: number;
  mainUser: string;
}): Record<string, unknown> {
  const l = p.line;
  const r = p.row;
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
    TAG_NO: text(r.TAG_NO) || 'N',
    TBL_CODE: text(l.tblCode).slice(0, 3) || null,
    DESIGN_NO: text(l.designNo) || null,
    // Column 6 (:13995), the sold line's style for a line from the bill (:16570).
    ITM_STYLE: text(l.style) || null,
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
    LBR_CODE: text(r.LBR_CODE) || null,
    LBR_PRC: n(l.tagLabourPct),
    LBR_RATE: n(l.tagLabourRate),
    LBR_AMT: n(l.tagLabourAmount),
    OTH_AMT: n(l.tagOtherAmount),
    KR_COST: n(l.tagCost),
    TAG_COST: n(l.tagCost),
    ITM_MRP: p.tagMrp,
    KR_NAME: text(l.karigarName).slice(0, 5) || null,
    RATE_TYPE: r.RATE_TYPE ?? null,
    IT_TYPE: r.IT_TYPE ?? null,
    VCH_TIME: p.vchDate,
    PR_CODE: r.PR_CODE ?? null,
    TAG_TYPE: r.TAG_TYPE ?? null,
    KR_LBR_RATE: 0,
    KR_LBR_AMT: 0,
    KR_OTH_AMT: 0,
    TAG_SRNO: n(r.TAG_SRNO),
    VCH_SRNO: n(r.VCH_SRNO),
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
    DATA_TYPE: text(r.DATA_TYPE) || 'A',
    DATA_TRFR: 'N',
    MAIN_USER: text(p.mainUser).slice(0, 15) || null,
  };
}
