import { round } from '@datacare/core';
import { fineFor } from '../shared/finePolicy.js';
import type { TagOpeningInput, TagOpeningLine } from './tagOpeningLifecycle.js';
import { withLotKarigarFill } from './tagOpeningLifecycle.js';
import { tagKarigarLineColumns } from './tagKarigarLine.js';
import { tagIdentityColumns, type TagRowIdentity } from './tagOpeningNumbers.js';
import { tagStoneRows } from './tagOpeningStones.js';

/**
 * The rows a Tag Opening / Only Tag Entry save writes, and the same rows read back into the grid (TR_TAG_OPBL
 * BtnSave_Click, NextDm :10658-11138; DISPLAY_DATA, :10255-10420).
 *
 * TOP-072 / TOP-073: the save deletes the voucher's rows and writes them again, as the desktop does. The desktop's
 * grid carries every column of a saved row through that (HM_ID, BAG_WT, ITM_GHT_PRC, ITM_AMT, ITM_REMARK, APR_ISU,
 * STK_DATE, OLD_SRNO, DATA_TYPE), so a saved tag's row is the base of the row written again: the columns the form owns
 * are laid over it, and a column the form does not own, or that the request leaves out, stays as saved.
 */

/** BAR_DETL as read, without the tenant and the surrogate key. */
export type SavedTagRow = Record<string, unknown>;

export interface TagRowContext {
  key: Record<string, unknown>;
  date: Date;
  /** VCH_TIME of the voucher. */
  stamp: unknown;
  voucherType: string;
  /** BOOK_DATA.MAIN_BOOK: the desktop's FormMainBook. */
  mainBook: string;
  /** BOOK_DATA.DATA_TYPE of the book: the stock item's out row (Ac_Stock.cs:32). */
  bookDataType: string;
  hiddenVoucherNo: string;
  mainUser: string;
  lotNo: string;
  /** The stock item Only Tag Entry draws on; blank in an opening book. */
  stockItCode: string;
  tagGen: boolean;
}

const n = (value: unknown): number => (value == null || value === '' ? 0 : Number(value));
const text = (value: unknown): string => String(value ?? '').trim();

/**
 * The tag's counter code. The desktop counter cell (mSG column 6) is a 3-character entry box
 * (TR_TAG_OPBL.cs:5712-5714, TEXT_ENTRY.MaxLength = 3) whose text BtnSave_Click writes as is (:10957), so
 * the code never exceeds BAR_DETL.TBL_CODE varchar(3). A new row has none (CommPassAdd fills no counter, NextDm
 * :5452-5480; TOP-019), and a blank cell is saved blank.
 */
const counterOf = (line: TagOpeningLine): string => text(line.tblCode).slice(0, 3);

/** The fine of a line: as typed or loaded, else the desktop's formula. */
export const tagFine = (line: TagOpeningLine): number =>
  line.fineWt != null ? n(line.fineWt) : fineFor('tagOpening', line);

/**
 * TOP-068: BtnSave_Click writes a grid row only when it has weight, labour, other amount or MRP
 * (`Mrp + GrWt + LbrAmt + OthAmt <> 0`, NextDm TR_TAG_OPBL.cs:10734); an item picked by mistake makes no tag.
 */
export const isWrittenTagLine = (line: TagOpeningLine): boolean =>
  round(n(line.mrp) + n(line.grossWt) + n(line.lbrAmt) + n(line.othAmt), 3) !== 0;

/** The voucher's saved tag rows, in grid order. */
export async function savedTagRowsTx(tx: any, params: unknown[]): Promise<SavedTagRow[]> {
  const rows: SavedTagRow[] = await tx.$queryRawUnsafe(
    `SELECT * FROM "BAR_DETL" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4
        AND "CO_BOOK"=$5 AND "VCH_NO"=$6 ORDER BY "SR_NO"`,
    ...params,
  );
  return rows.map(({ tenant_id: _tenant, row_id: _row, ...row }) => row);
}

/**
 * OLD_SRNO of each row: a saved row keeps its own; a new one takes its place in a new voucher and the last row's
 * number plus one in an opened voucher (CommPassAdd, NextDm TR_TAG_OPBL.cs:5462-5470).
 */
function oldSerials(identities: TagRowIdentity[]): number[] {
  const used = identities.map((identity) => n(identity.saved?.OLD_SRNO));
  let last = 0;
  return used.map((own, index) => {
    last = own || (used.some((value) => value > 0) ? Math.max(last, ...used) + 1 : index + 1);
    return last;
  });
}

/** The BAR_DETL, BAR_IDTL and MAIN_STOCK rows of the voucher. */
export function tagOpeningRows(
  input: TagOpeningInput,
  identities: TagRowIdentity[],
  types: Map<string, string>,
  ctx: TagRowContext,
) {
  const { key, date, stamp, tagGen, stockItCode } = ctx;
  const { lines } = input;
  const oldSrnos = oldSerials(identities);
  const stockDate = date.toISOString().slice(0, 10);
  // The karigar weight block as BtnSave_Click writes it (TR_TAG_OPBL.cs:10975-11022, N204).
  // The lot header's karigar fill runs before the block is worked out (TR_TAG_OPBL.cs:10990-10996); it
  // changes only karigar values, one filled line per input line.
  const karigar = withLotKarigarFill({
    ...input,
    // Only a new row takes the lot's touch (mSG 69 = 'A', :10990); a saved row keeps its own.
    lines: lines.map((line, index) =>
      identities[index]!.saved ? { ...line, sourceType: 'E' } : line,
    ),
  }).map((line) => tagKarigarLineColumns(line, tagFine(line)));
  // CommPassAdd starts SlType, EmpIsu and the design picture of a new row on 'N' (NextDm :5487-5491).
  // A saved row's mark is what the grid carries: one the request leaves out stays as saved.
  const mark = (value: unknown, column: string, index: number, max: number) => {
    const { saved } = identities[index]!;
    return text(value).slice(0, max) || (saved ? text(saved[column]) || null : 'N');
  };
  const details = lines.map((line, index) => ({
    ...identities[index]!.saved,
    ...key,
    SR_NO: index + 1,
    OLD_SRNO: oldSrnos[index]!, // mSG[i,62]
    VCH_DATE: date,
    STK_DATE: text(identities[index]!.saved?.STK_DATE) || stockDate, // mSG[i,102]
    VCH_TIME: stamp,
    VCH_TYPE: ctx.voucherType,
    BOOK_NAME: ctx.mainBook.slice(0, 20), // FormMainBook
    INOUT_TYPE: 'I',
    LOT_NO: ctx.lotNo.slice(0, 15), // tLotNo
    ENTRY_TYPE: 'O',
    TBL_CODE: counterOf(line), // mSG[i,6] :10957, a 3-character cell (:5712-5714)
    TAG_NO: identities[index]!.tagNo,
    VCH_SRNO: identities[index]!.vchSrno,
    IT_CODE: text(line.itCode),
    IT_TYPE: types.get(text(line.itCode)) || null,
    ...keptCells(line, identities[index]!.saved),
    ...tagIdentityColumns(identities[index]!),
    ITM_PCS: n(line.pcs),
    ITM_GWT: n(line.grossWt),
    ITM_NWT: n(line.netWt),
    ITM_TOUCH: n(line.touch),
    ITM_GHT_WT: n(line.ghtWt),
    ITM_WEST_PRC: n(line.westPct),
    ITM_FINE: tagFine(line),
    ITM_RATE: n(line.rate),
    ITM_MRP: n(line.mrp),
    DESIGN_NO: text(line.designNo) || null,
    ITM_SIZE: text(line.itmSize) || null,
    ITM_OTH_WT: n(line.lessWt),
    LBR_PRC: n(line.lbrPct),
    LBR_TYPE: text(line.lbrType) || null,
    LBR_RATE: n(line.lbrRate),
    LBR_AMT: n(line.lbrAmt),
    OTH_AMT: n(line.othAmt),
    TAG_COST: n(line.tagCost),
    HD_VCH_NO: ctx.hiddenVoucherNo,
    MAIN_USER: ctx.mainUser || null,
    DATA_TRFR: 'N',
    DATA_TYPE: text(identities[index]!.saved?.DATA_TYPE) || 'A', // mSG[i,89]
    APR_ISU: text(identities[index]!.saved?.APR_ISU) || 'N', // mSG[i,81] (TOP-073)
    // Desktop BAR_DETL columns from the tag grid (TR_TAG_OPBL.cs:9294-9400, 10925-11130).
    // A blank grid cell persists as '' / 0 on the desktop, so the same defaults apply here.
    ITM_STYLE: text(line.itmStyle).slice(0, 20) || null, // mSG[L,8]  :9317
    ITM_COLOR: text(line.itmColor).slice(0, 15) || null, // mSG[i,9]  :10967
    ITM_MARGIN: n(line.itmMargin), // mSG[L,49] :9348
    LBR_CODE: text(line.lbrCode).slice(0, 4) || null, // mSG[i,24] :11028
    SL_TYPE: mark(line.slType, 'SL_TYPE', index, 1), // mSG[i,38] :11038
    EMP_ISU: mark(line.empIsu, 'EMP_ISU', index, 1), // mSG[i,100]:11111
    DESIGN_IMG_ID: mark(line.designImageId, 'DESIGN_IMG_ID', index, 50), // mSG[i,101]:11112
    MAIN_MARGIN_PRC: n(line.mainMarginPct), // mSG[i,47] :11060
    MAIN_MRP: n(line.mainMrp), // mSG[i,48] :11061
    HM_ID2: text(line.hallmarkId2).slice(0, 10) || null, // mSG[L,82] :9376
    HM_ID3: text(line.hallmarkId3).slice(0, 10) || null, // mSG[L,83] :9377
    HM_ID4: text(line.hallmarkId4).slice(0, 10) || null, // mSG[L,84] :9378
    HM_ID_WT: n(line.hallmarkIdWt), // mSG[L,85] :9379
    HM_ID2_WT: n(line.hallmarkId2Wt), // mSG[L,86] :9380
    HM_ID3_WT: n(line.hallmarkId3Wt), // mSG[L,87] :9381
    HM_ID4_WT: n(line.hallmarkId4Wt), // mSG[L,88] :9382
    ...karigar[index]!.detail, // mSG 17-23 :10975-11022
    KR_LBR_RATE: n(line.karigarLbrRate), // mSG[L,35] :9341
    KR_LBR_AMT: n(line.karigarLbrAmt), // mSG[L,36] :9342
    KR_OTH_AMT: n(line.karigarOthAmt), // mSG[L,37] :9343
    KR_OTH_RATE: n(line.karigarOthRate), // mSG[i,39] :11039
    KR_OTH_FINE: n(line.karigarOthFine), // mSG[i,40] :11040
    KR_TOT_FINE: n(line.karigarTotFine), // mSG[i,41] :11041
    KR_GWT_TOUCH: n(line.karigarGwtTouch), // mSG[i,42] :11042
    KR_COST: n(line.karigarCost), // mSG[L,45] :9344
    KR_NAME: text(line.karigarName).slice(0, 5) || null, // mSG[L,53] :9351
    KR_WAX_WT: n(line.karigarWaxWt), // mSG[i,60] :11110
    JDT_JDT_WT: n(line.jdtJdtWt), // mSG[i,54] :11104
    JDT_GHT_WT: n(line.jdtGhtWt), // mSG[i,55] :11105
    JDT_KUN_WT: n(line.jdtKunWt), // mSG[i,56] :11106
    JDT_KUN_TOUCH: n(line.jdtKunTouch), // mSG[i,57] :11107
    JDT_KUN_NET: n(line.jdtKunNet), // mSG[i,58] :11108
    JDT_WAX_WT: n(line.jdtWaxWt), // mSG[i,59] :11109
    ORD_NO: text(line.ordNo).slice(0, 10) || null, // mSG[i,4]  :11097
    ORD_SRNO: n(line.ordSrno), // mSG[i,90] :11098
    ORD_YRCD: text(line.ordYrcd).slice(0, 9) || null, // mSG[i,91] :11099
    ORD_DBCD: text(line.ordDbcd).slice(0, 3) || null, // mSG[i,92] :11100
    ORD_AC: text(line.ordAc).slice(0, 10) || null, // mSG[i,94] :11101
    ORD_LC_CODE: text(line.ordLcCode).slice(0, 2) || null, // mSG[i,95] :11102
    SF_NO: text(line.sfNo).slice(0, 15) || null, // mSG[i,97] :11103
    MFG_NO: text(line.mfgNo).slice(0, 10) || null, // mSG[i,2]  :11116
    MFG_YRCD: text(line.mfgYrcd).slice(0, 10) || null, // mSG[i,103]:11123
    MFG_DBCD: text(line.mfgDbcd).slice(0, 3) || null, // mSG[i,104]:11124
    MFG_SRNO: n(line.mfgSrno), // mSG[i,106]:11125
  }));
  // B112 / G103: BAR_IDTL holds only the operator's stone/component rows (MSG_IDTL), one per row with a non-zero Pcs,
  // Weight, KrWt or NetAmt (TR_TAG_OPBL.cs:11188-11287), ISR_NO counting from 1 under each tag; a blank grid writes
  // none. The tag's own item is never copied into it.
  const itemDetails = tagStoneRows(
    lines,
    {
      ...key,
      VCH_DATE: date,
      VCH_TYPE: ctx.voucherType,
      BOOK_NAME: ctx.mainBook.slice(0, 20),
      INOUT_TYPE: 'I',
      ENTRY_TYPE: 'O',
    },
    // BAR_IDTL.SR_NO is the tag's OLD_SRNO (Dm_Tag_Detl joins on it, Ac_Stock.cs:730).
    identities.map((identity, index) => ({ ...identity, srNo: oldSrnos[index]! })),
    types,
    ctx.mainUser,
  );
  // The stock rows of Ac_Stock.Tag_Opbl_Stk (Ac_Stock.cs:22-36): an opening book's tag is a purchase-in ('P', VCH_TYPE
  // 'TAGOP', BOOK_NAME 'TAG OPBL'); an Only Tag Entry tag is an issue-in ('I', the book's short name and family), and
  // the stock item it was made from goes out once, by the voucher's totals ('O', '-', TAG_NO 'N'). A tag row's quantity
  // is always 1, and the row carries the tag's karigar weight block (Ac_Stock.cs:28), karigar costing and design.
  const sum = (pick: (line: TagOpeningLine) => number) =>
    lines.reduce((total, line) => total + pick(line), 0);
  const tagStock = lines.map((line, index) => ({
    ...key,
    SR_NO: index + 1,
    ISR_NO: tagGen ? 2 : 1,
    VCH_DATE: date,
    STK_DATE: details[index]!.STK_DATE,
    VCH_TYPE: tagGen ? ctx.voucherType : 'TAGOP',
    BOOK_NAME: tagGen ? 'TAG GEN' : 'TAG OPBL',
    AC_CODE: '',
    TBL_CODE: counterOf(line),
    IT_CODE: text(line.itCode),
    TAG_NO: identities[index]!.tagNo,
    VCH_SRNO: identities[index]!.vchSrno,
    TR_TYPE: tagGen ? 'I' : 'P',
    ITM_SIGN: '+',
    ITM_QTY: 1,
    ITM_PCS: n(line.pcs), // A.ITM_PCS as typed: 0 stays 0
    ITM_GWT: n(line.grossWt),
    ITM_NWT: n(line.netWt),
    ITM_TOUCH: n(line.touch),
    ITM_WEST: n(line.westPct),
    ITM_FINE: tagFine(line),
    ITM_RATE: n(line.rate),
    ITM_AMT: n(details[index]!.ITM_AMT),
    GHT_PRC: n(details[index]!.ITM_GHT_PRC),
    LBR_RATE: n(line.lbrRate),
    LBR_AMT: n(line.lbrAmt),
    OTH_AMT: n(line.othAmt),
    ITM_MRP: n(line.mrp),
    NET_AMT: 0,
    ...karigar[index]!.stock,
    KR_LBR_AMT: n(line.karigarLbrAmt),
    KR_OTH_AMT: n(line.karigarOthAmt),
    KR_COST: n(line.karigarCost),
    ENTRY_TIME: stamp,
    MAIN_USER: ctx.mainUser || null,
    DATA_TYPE: details[index]!.DATA_TYPE,
    DESIGN_NO: text(line.designNo),
    ITM_SIZE: text(line.itmSize),
  }));
  const relief = tagGen
    ? [
        {
          ...key,
          SR_NO: 0,
          ISR_NO: 3,
          VCH_DATE: date,
          STK_DATE: stockDate,
          VCH_TYPE: ctx.voucherType,
          BOOK_NAME: 'TAG GEN',
          AC_CODE: '',
          IT_CODE: stockItCode,
          TAG_NO: 'N',
          VCH_SRNO: 0,
          TR_TYPE: 'O',
          ITM_SIGN: '-',
          ITM_QTY: 1,
          ITM_PCS: sum((line) => n(line.pcs)),
          ITM_GWT: round(
            sum((line) => n(line.grossWt)),
            3,
          ),
          ITM_NWT: round(
            sum((line) => n(line.netWt)),
            3,
          ),
          ITM_FINE: round(
            sum((line) => tagFine(line)),
            3,
          ),
          // SUM(A.KR_NET_WT) and SUM(A.KR_FINE) (Ac_Stock.cs:32).
          KR_NWT: round(
            details.reduce((total, row) => total + n(row.KR_NET_WT), 0),
            3,
          ),
          KR_FINE: round(
            details.reduce((total, row) => total + n(row.KR_FINE), 0),
            3,
          ),
          ENTRY_TIME: stamp,
          MAIN_USER: ctx.mainUser || null,
          DATA_TYPE: ctx.bookDataType || 'A',
        },
      ]
    : [];
  return { details, itemDetails, stock: [...tagStock, ...relief] };
}

/**
 * HuId, BagWt, Ght%, ItAmt and Remark (mSG 11, 12, 25, 44, 52). A request that names one writes it; one that leaves it
 * out keeps what the tag has, so a caller that does not know these cells cannot wipe them.
 */
function keptCells(line: TagOpeningLine, saved: SavedTagRow | undefined) {
  const amount = (typed: number | undefined, column: string) =>
    typed === undefined ? n(saved?.[column]) : n(typed);
  return {
    HM_ID: line.hallmarkId === undefined ? text(saved?.HM_ID) : text(line.hallmarkId).slice(0, 10),
    BAG_WT: amount(line.bagWt, 'BAG_WT'),
    ITM_GHT_PRC: amount(line.ghtPct, 'ITM_GHT_PRC'),
    ITM_AMT: amount(line.itmAmt, 'ITM_AMT'),
    ITM_REMARK:
      line.remark === undefined ? text(saved?.ITM_REMARK) : text(line.remark).slice(0, 150),
  };
}

/** A saved row as the grid holds it: every field `tagOpeningRows` writes, asserted by tagOpeningRoundTrip.db.test.ts. */
export function tagOpeningLineView(row: SavedTagRow) {
  return {
    srNo: n(row.SR_NO),
    // Text: a HUID is alphanumeric.
    hallmarkId: text(row.HM_ID),
    bagWt: n(row.BAG_WT),
    ghtPct: n(row.ITM_GHT_PRC),
    itmAmt: n(row.ITM_AMT),
    remark: text(row.ITM_REMARK),
    prCode: text(row.PR_CODE),
    tagType: text(row.TAG_TYPE),
    rateType: text(row.RATE_TYPE),
    tagNo: text(row.TAG_NO),
    vchSrno: n(row.VCH_SRNO),
    itCode: text(row.IT_CODE),
    tblCode: text(row.TBL_CODE),
    designNo: text(row.DESIGN_NO),
    itmSize: text(row.ITM_SIZE),
    pcs: n(row.ITM_PCS),
    grossWt: n(row.ITM_GWT),
    lessWt: n(row.ITM_OTH_WT),
    netWt: n(row.ITM_NWT),
    ghtWt: n(row.ITM_GHT_WT),
    touch: n(row.ITM_TOUCH),
    westPct: n(row.ITM_WEST_PRC),
    fineWt: n(row.ITM_FINE),
    rate: n(row.ITM_RATE),
    mrp: n(row.ITM_MRP),
    lbrPct: n(row.LBR_PRC),
    lbrType: text(row.LBR_TYPE),
    lbrRate: n(row.LBR_RATE),
    lbrAmt: n(row.LBR_AMT),
    othAmt: n(row.OTH_AMT),
    tagCost: n(row.TAG_COST),
    // The rich desktop grid, restored. Order follows the writer so the two can be read side by side.
    itmStyle: text(row.ITM_STYLE),
    itmColor: text(row.ITM_COLOR),
    itmMargin: n(row.ITM_MARGIN),
    lbrCode: text(row.LBR_CODE),
    slType: text(row.SL_TYPE),
    empIsu: text(row.EMP_ISU),
    designImageId: text(row.DESIGN_IMG_ID),
    mainMarginPct: n(row.MAIN_MARGIN_PRC),
    mainMrp: n(row.MAIN_MRP),
    // Hallmark ids are TEXT on both sides. The desktop's HUID is alphanumeric, so reading them as numbers
    // would corrupt every id containing a letter — P0-06 records the page doing exactly that.
    hallmarkId2: text(row.HM_ID2),
    hallmarkId3: text(row.HM_ID3),
    hallmarkId4: text(row.HM_ID4),
    hallmarkIdWt: n(row.HM_ID_WT),
    hallmarkId2Wt: n(row.HM_ID2_WT),
    hallmarkId3Wt: n(row.HM_ID3_WT),
    hallmarkId4Wt: n(row.HM_ID4_WT),
    // The grid reloads the karigar block into mSG 17-23 (TR_TAG_OPBL.cs:10478-10491).
    karigarOthWt: n(row.KR_OTH_WT),
    karigarNetWt: n(row.KR_NET_WT),
    karigarGhtPct: n(row.KR_GHT_PRC),
    karigarGhtWt: n(row.KR_GHT_WT),
    karigarTouch: n(row.KR_TOUCH),
    karigarWestPct: n(row.KR_WEST_PRC),
    karigarFine: n(row.KR_FINE),
    karigarLbrRate: n(row.KR_LBR_RATE),
    karigarLbrAmt: n(row.KR_LBR_AMT),
    karigarOthAmt: n(row.KR_OTH_AMT),
    karigarOthRate: n(row.KR_OTH_RATE),
    karigarOthFine: n(row.KR_OTH_FINE),
    karigarTotFine: n(row.KR_TOT_FINE),
    karigarGwtTouch: n(row.KR_GWT_TOUCH),
    karigarCost: n(row.KR_COST),
    karigarName: text(row.KR_NAME),
    karigarWaxWt: n(row.KR_WAX_WT),
    jdtJdtWt: n(row.JDT_JDT_WT),
    jdtGhtWt: n(row.JDT_GHT_WT),
    jdtKunWt: n(row.JDT_KUN_WT),
    jdtKunTouch: n(row.JDT_KUN_TOUCH),
    jdtKunNet: n(row.JDT_KUN_NET),
    jdtWaxWt: n(row.JDT_WAX_WT),
    ordNo: text(row.ORD_NO),
    ordSrno: n(row.ORD_SRNO),
    ordYrcd: text(row.ORD_YRCD),
    ordDbcd: text(row.ORD_DBCD),
    ordAc: text(row.ORD_AC),
    ordLcCode: text(row.ORD_LC_CODE),
    sfNo: text(row.SF_NO),
    mfgNo: text(row.MFG_NO),
    mfgYrcd: text(row.MFG_YRCD),
    mfgDbcd: text(row.MFG_DBCD),
    mfgSrno: n(row.MFG_SRNO),
  };
}
