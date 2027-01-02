import { round } from '@datacare/core';
import { insertRowTx } from '../posting/posting.js';

/**
 * The tag part of an Order Cancel voucher (desktop TR_SL_ORD_ADJ). An order line can hold a tag back from stock
 * (SL_ORD_DETL.TAG_STK_LESS = 'Y', the order's MAIN_STOCK '-' row, Ac_Stock.cs:94). Cancelling the order releases it:
 *
 * - picking an order fills the tag grid with its lines `TAG_SALE = 'N' AND TAG_STK_LESS = 'Y'` (TR_SL_ORD_ADJ.cs:2598);
 * - Save writes, for every tag row with an item, a tag and an MRP, or with pieces or gross weight (:3610):
 *   an APR_DETL line (ENTRY_TYPE 'I', ISU_REC 'Y', the order line's key in ISU_NO/ISU_YRCD/ISU_DBCD/ISU_SRNO,
 *   :3611-3649), a copy of the tag's latest BAR_DETL instance (ENTRY_TYPE 'D', a new VCH_SRNO, the order link
 *   cleared, :3650) and of its stone rows in BAR_IDTL (:3652);
 * - marks the order lines sold, SL_ORD_DETL.TAG_SALE = 'Y' (:3659);
 * - Ac_Stock.Ord_Adj_Stk (Ac_Stock.cs:610-622) puts each copied tag back into MAIN_STOCK: SR_NO 2, TR_TYPE 'I', '+'.
 * Delete sets TAG_SALE back to 'N' first (:3743) and then removes the voucher's rows.
 *
 * ItCode, Counter, Design, Pcs, the weights and Mrp are the operator's (:1666-1713, :2047-2107): APR_DETL keeps them as
 * typed (:3616-3632), and the copied tag takes only the counter (:3650), so its item and weights in stock stay those of
 * the tag. A row without a tag (loose goods) is an APR_DETL row with TAG_NO 'N' and VCH_SRNO 0 (:3617-3621). It has no
 * MAIN_STOCK row: Ord_Adj_Stk reads BAR_DETL only (Ac_Stock.cs:605), and nothing is missing from stock, because an order
 * line without a tag never left it (TAG_STK_LESS is 'Y' only with a tag, TR_SALE_ORD.cs:9267-9287; Ac_Stock.cs:96).
 *
 * Deliberate differences, each a desktop weakness: the desktop restarts the tag grid at row 1 for every order picked,
 * so a second order's tags overwrite the first's; here the rows of all orders are numbered one after another. The
 * desktop copies every BAR_IDTL row ever written for the tag number and instance; here only the stone rows of the
 * BAR_DETL instance that is copied.
 */

/** BAR_DETL columns the desktop copies (TR_SL_ORD_ADJ.cs:3650), in its order. */
const BAR_DETL_COLUMNS =
  `CO_CODE,LC_CODE,CO_YEAR,CO_BOOK,VCH_NO,SR_NO,OLD_SRNO,VCH_DATE,STK_DATE,VCH_TIME,VCH_TYPE,INOUT_TYPE,
ENTRY_TYPE,BOOK_NAME,AC_CODE,IT_CODE,TAG_NO,LOT_NO,DESIGN_NO,TBL_CODE,ITM_SIZE,ITM_PCS,BAG_WT,ITM_GWT,ITM_OTH_WT,ITM_NWT,
ITM_GHT_PRC,ITM_GHT_WT,ITM_TOUCH,ITM_WEST_PRC,ITM_FINE,LBR_PRC,LBR_RATE,LBR_TYPE,LBR_AMT,OTH_AMT,ITM_RATE,ITM_AMT,TAG_COST,
ITM_MARGIN,ITM_MRP,ITM_REMARK,SF_NO,KR_NAME,KR_OTH_WT,KR_NET_WT,KR_GHT_PRC,KR_GHT_WT,KR_TOUCH,KR_WEST_PRC,KR_FINE,KR_LBR_RATE,
KR_LBR_AMT,KR_OTH_AMT,KR_COST,TAG_SRNO,VCH_SRNO,RATE_TYPE,IT_TYPE,TAG_TYPE,PR_CODE,APR_ISU,ORD_NO,ORD_SRNO,ORD_YRCD,ORD_DBCD,
ORD_AC,MAIN_USER,ADD_USER,DATA_TRFR,HD_VCH_NO,OLD_VCH_NO,NEW_VCH_NO,HM_ID2,HM_ID3,HM_ID4,HM_ID_WT,HM_ID2_WT,HM_ID3_WT,
HM_ID4_WT,HM_ID,DATA_TYPE,APP_TRFR,ITM_COLOR,MAIN_MARGIN_PRC,MAIN_MRP,JDT_JDT_WT,JDT_GHT_WT,JDT_KUN_WT,JDT_WAX_WT,KR_WAX_WT,
JDT_KUN_TOUCH,JDT_KUN_NET,EMP_ISU,LBR_CODE,DESIGN_IMG_ID`
    .split(',')
    .map((c) => c.trim());

/** BAR_IDTL columns the desktop copies (TR_SL_ORD_ADJ.cs:3652). */
const BAR_IDTL_COLUMNS =
  `CO_CODE,LC_CODE,CO_YEAR,CO_BOOK,VCH_NO,SR_NO,ISR_NO,VCH_DATE,VCH_TYPE,INOUT_TYPE,ENTRY_TYPE,BOOK_NAME,
AC_CODE,TAG_NO,VCH_SRNO,IT_CODE,IT_TYPE,DM_CODE,DM_SIZE,DM_SFNO,DM_LEB,IT_PCS,IT_PCS_WT,KR_WT,KR_LESS_PRC,IT_GWT,IT_CON_PRC,
IT_CON_WT,IT_RATE_TYPE,IT_RATE,IT_AMT,IT_LBR_RATE,IT_LBR_AMT,IT_NET_AMT,KR_CON_PRC,KR_CON_WT,KR_RATE,KR_AMT,KR_LBR_RATE,
KR_LBR_AMT,KR_NET_AMT,MAIN_USER,DM_NAME,OLD_VCH_NO,NEW_VCH_NO,DM_ORIGIN,DM_REMARK,DM_COLOR,KR_ACT_WT,KR_ACT_PRC`
    .split(',')
    .map((c) => c.trim());

const text = (value: unknown): string => String(value ?? '').trim();
const num = (value: unknown): number => Number(value ?? 0) || 0;

export interface OrderTagScope {
  tenantId: string;
  coCode: string;
  lcCode: string;
  coYear: string;
  coBook: string;
}

export interface OrderTagRow {
  srNo: number;
  ordNo: string;
  ordYear: string;
  ordBook: string;
  ordSrNo: number;
  acCode: string;
  tagNo: string;
  tagSrNo: number;
  itCode: string;
  itName: string;
  tblCode: string;
  designNo: string;
  pcs: number;
  gwt: number;
  othWt: number;
  nwt: number;
  mrp: number;
}

/** VB `Conversion.Val`: the leading number of a text, 0 when there is none. */
const val = (value: unknown): string => {
  const m = /^\s*(\d+(?:\.\d+)?)/.exec(String(value ?? ''));
  return String(m ? Number(m[1]) : 0);
};

/**
 * The tag instance number a copied tag gets (TR_SL_ORD_ADJ.cs:3650): Val(CO_CODE) & Val(LC_CODE) & first character of
 * the year & Val(CO_BOOK) & Val(VCH_NO) & Val(SR_NO), joined as text.
 */
export function orderCancelTagSrNo(scope: OrderTagScope, voucherNo: string, srNo: number): number {
  return Number(
    val(scope.coCode) +
      val(scope.lcCode) +
      String(scope.coYear).slice(0, 1) +
      val(scope.coBook) +
      val(voucherNo) +
      val(srNo),
  );
}

/** The SL_ORD_DETL columns a tag row reads (the grid columns of MSG_TAG, TR_SL_ORD_ADJ.cs:2000-2015, :2598-2631). */
const ORDER_TAG_SELECT = `SELECT a."AC_CODE",a."TAG_NO",a."VCH_NO",a."IT_CODE",b."IT_NAME",a."TBL_CODE",a."DESIGN_NO",
              coalesce(a."ITM_PCS",0)::float pcs,coalesce(a."ITM_GWT",0)::float gwt,coalesce(a."ITM_OTH_WT",0)::float oth,
              coalesce(a."ITM_NWT",0)::float nwt,coalesce(a."ITM_MRP",0)::float mrp,coalesce(a."VCH_SRNO",0)::float vsr,
              a."CO_YEAR",a."CO_BOOK",coalesce(a."OLD_SRNO",0)::float old
         FROM "SL_ORD_DETL" a
         LEFT JOIN LATERAL (SELECT m."IT_NAME" FROM "ITEM_MAST" m
                             WHERE m.tenant_id=a.tenant_id AND m."CO_CODE"=a."CO_CODE" AND m."IT_CODE"=a."IT_CODE"
                             LIMIT 1) b ON true`;

const orderTagRow = (l: Record<string, unknown>, srNo: number): OrderTagRow => {
  const tag = text(l.TAG_NO);
  return {
    srNo,
    ordNo: text(l.VCH_NO),
    ordYear: text(l.CO_YEAR),
    ordBook: text(l.CO_BOOK),
    ordSrNo: num(l.old),
    acCode: text(l.AC_CODE),
    tagNo: tag === 'N' ? '' : tag,
    tagSrNo: num(l.vsr),
    itCode: text(l.IT_CODE),
    itName: text(l.IT_NAME),
    tblCode: text(l.TBL_CODE),
    designNo: text(l.DESIGN_NO),
    pcs: num(l.pcs),
    gwt: round(num(l.gwt), 3),
    othWt: round(num(l.oth), 3),
    nwt: round(num(l.nwt), 3),
    mrp: round(num(l.mrp), 2),
  };
};

/** :3610 — a row is saved when it names an item, a tag and an MRP, or carries pieces or gross weight. */
const savable = (t: OrderTagRow): boolean =>
  Boolean(t.itCode && t.tagNo && t.mrp !== 0) || t.pcs + t.gwt !== 0;

/** The reserved tag lines of the orders, in grid order (TR_SL_ORD_ADJ.cs:2598-2631). */
export async function reservedOrderTagsTx(
  tx: any,
  scope: OrderTagScope,
  orders: Array<{ ordNo: string; ordYear: string; ordBook: string }>,
): Promise<OrderTagRow[]> {
  const out: OrderTagRow[] = [];
  for (const order of orders) {
    const lines: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
      `${ORDER_TAG_SELECT}
        WHERE a.tenant_id=$1 AND a."CO_CODE"=$2 AND a."LC_CODE"=$3 AND a."CO_YEAR"=$4 AND a."CO_BOOK"=$5 AND a."VCH_NO"=$6
          AND a."TAG_SALE"='N' AND a."TAG_STK_LESS"='Y'
        ORDER BY a."SR_NO"`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      order.ordYear,
      order.ordBook,
      order.ordNo,
    );
    for (const l of lines) out.push(orderTagRow(l, out.length + 1));
  }
  return out.filter(savable);
}

/** The cells of a tag row the operator can type (MSG_TAG columns 3 and 5-11, LeaveCell :1666-1713). */
export interface OrderTagCells {
  itCode?: string;
  tblCode?: string;
  designNo?: string;
  pcs?: number;
  gwt?: number;
  othWt?: number;
  nwt?: number;
  mrp?: number;
}

/**
 * One row of the tag grid as the screen sends it: the order line the tag belongs to (MSG_TAG columns 1, 2, 12-14) and
 * its cells. A row without a year and book names no order line: loose goods, whose OrdNo is what was typed.
 */
export interface OrderTagKey extends OrderTagCells {
  ordYear?: string;
  ordBook?: string;
  ordNo?: string;
  ordSrNo?: number;
  tagNo?: string;
  /** The grid row number (MSG_TAG column 0), which APR_DETL.SR_NO keeps; a row blanked with Ctrl+D leaves its gap. */
  srNo?: number;
}

/** Whether a grid row belongs to an order line (columns 12 and 13 are filled by a pick only, :2000-2001, :2622-2623). */
export const isOrderLine = (key: { ordYear?: string; ordBook?: string }): boolean =>
  text(key.ordYear) !== '' && text(key.ordBook) !== '';

async function itemNameTx(tx: any, scope: OrderTagScope, itCode: string): Promise<string> {
  const [item]: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
    `SELECT "IT_NAME" FROM "ITEM_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "IT_CODE"=$3 LIMIT 1`,
    scope.tenantId,
    scope.coCode,
    itCode,
  );
  return text(item?.IT_NAME);
}

export class OrderCancelTagValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'OrderCancelTagValidationError';
  }
}

/**
 * The row with the cells the screen sent over it (LeaveCell :1666-1713: Pcs "0", weights "0.000", Mrp "0.00"). A tag moved
 * to a counter this location does not have is refused: its copy goes into stock at that counter (:3650, Ac_Stock.cs:605).
 */
export async function withCellsTx(
  tx: any,
  scope: OrderTagScope,
  row: OrderTagRow,
  cells: OrderTagCells,
): Promise<OrderTagRow> {
  const number = (value: number | undefined, was: number, digits: number) =>
    value == null || num(value) === was ? was : round(num(value), digits);
  const itCode = cells.itCode == null ? row.itCode : text(cells.itCode);
  const tblCode = cells.tblCode == null ? row.tblCode : text(cells.tblCode);
  if (
    row.tagNo &&
    tblCode &&
    tblCode !== row.tblCode &&
    !(await counterExistsTx(tx, scope, tblCode))
  )
    throw new OrderCancelTagValidationError(
      `Tag ${row.tagNo}: this location has no counter ${tblCode}, so the tag would be in stock where nobody can find it.`,
    );
  return {
    ...row,
    itCode,
    itName: itCode === row.itCode ? row.itName : itCode ? await itemNameTx(tx, scope, itCode) : '',
    tblCode,
    designNo: cells.designNo == null ? row.designNo : text(cells.designNo),
    pcs: number(cells.pcs, row.pcs, 0),
    gwt: number(cells.gwt, row.gwt, 3),
    othWt: number(cells.othWt, row.othWt, 3),
    nwt: number(cells.nwt, row.nwt, 3),
    mrp: number(cells.mrp, row.mrp, 2),
  };
}

async function counterExistsTx(tx: any, scope: OrderTagScope, tblCode: string): Promise<boolean> {
  const rows: unknown[] = await tx.$queryRawUnsafe(
    `SELECT 1 FROM "TABLE_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "TABLE_CODE"=$4 LIMIT 1`,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
    tblCode,
  );
  return rows.length > 0;
}

/**
 * G123: the tag grid as the operator left it (TR_SL_ORD_ADJ.cs:1838-1853 Ctrl+D blanks a row, :1955-2015 the TagNo help
 * fills one, :2047-2107 the other cells are typed). A row of an order line is read again from it, which must still hold
 * its tag (`TAG_SALE = 'N' AND TAG_STK_LESS = 'Y'`, the help's own condition, :1955); a row that does not is answered with
 * `missing`, a tag named twice with `duplicate` ("Duplicate Tag No", :1995). The typed cells then stand over the line's.
 * Rows are numbered in grid order; save keeps those of :3610.
 * A tag typed without its order line is `missing` too.
 */
export async function orderTagsOfGridTx(
  tx: any,
  scope: OrderTagScope,
  keys: OrderTagKey[],
): Promise<{ rows: OrderTagRow[] } | { missing: OrderTagKey } | { duplicate: string }> {
  const seen = new Set<string>();
  const out: OrderTagRow[] = [];
  // Grid row numbers are kept only when they are distinct positive numbers; otherwise the rows count one after another.
  const numbers = keys.map((k) => k.srNo ?? 0);
  const ownNumbers = numbers.every((n) => n > 0) && new Set(numbers).size === numbers.length;
  for (const key of keys) {
    const srNo = ownNumbers ? key.srNo! : out.length + 1;
    const tagNo = text(key.tagNo).toUpperCase();
    if (tagNo) {
      if (seen.has(tagNo)) return { duplicate: tagNo };
      seen.add(tagNo);
    }
    if (!isOrderLine(key)) {
      if (tagNo) return { missing: key };
      out.push(await withCellsTx(tx, scope, looseRow(srNo, text(key.ordNo)), key));
      continue;
    }
    const [line]: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
      `${ORDER_TAG_SELECT}
        WHERE a.tenant_id=$1 AND a."CO_CODE"=$2 AND a."LC_CODE"=$3 AND a."CO_YEAR"=$4 AND a."CO_BOOK"=$5 AND a."VCH_NO"=$6
          AND coalesce(a."OLD_SRNO",0)=$7 AND a."TAG_SALE"='N' AND a."TAG_STK_LESS"='Y'
        LIMIT 1`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      text(key.ordYear),
      text(key.ordBook),
      text(key.ordNo),
      num(key.ordSrNo),
    );
    if (!line) return { missing: key };
    out.push(await withCellsTx(tx, scope, orderTagRow(line, srNo), key));
  }
  return { rows: out.filter(savable) };
}

/** Loose goods: no tag, no order line behind them (AC_CODE and the ISU_* link blank, :3603-3644). */
const looseRow = (srNo: number, ordNo: string): OrderTagRow => ({
  srNo,
  ordNo,
  ordYear: '',
  ordBook: '',
  ordSrNo: 0,
  acCode: '',
  tagNo: '',
  tagSrNo: 0,
  itCode: '',
  itName: '',
  tblCode: '',
  designNo: '',
  pcs: 0,
  gwt: 0,
  othWt: 0,
  nwt: 0,
  mrp: 0,
});

/** One row of the TagNo help (TR_SL_ORD_ADJ.cs:1955), with the grid row its pick fills (:2000-2015). */
export interface OrderTagHelpRow extends OrderTagRow {
  acName: string;
  tagStkLess: string;
}

/**
 * The TagNo cell's help (TR_SL_ORD_ADJ.cs:1955): the location's tags linked to an order line that still holds them
 * (`A.ORD_NO <> '' AND B.TAG_SALE = 'N' AND B.TAG_STK_LESS = 'Y'`), BAR_DETL joined to SL_ORD_DETL on the order link,
 * ITEM_MAST and the order party, ORDER BY A.ORD_NO, A.TAG_NO. A pick fills the row from the order line (:1990-2015).
 */
export async function orderTagHelpTx(tx: any, scope: OrderTagScope): Promise<OrderTagHelpRow[]> {
  const rows: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
    `SELECT b."AC_CODE",b."TAG_NO",b."VCH_NO",b."IT_CODE",coalesce(c."IT_NAME",'') "IT_NAME",b."TBL_CODE",b."DESIGN_NO",
            coalesce(b."ITM_PCS",0)::float pcs,coalesce(b."ITM_GWT",0)::float gwt,coalesce(b."ITM_OTH_WT",0)::float oth,
            coalesce(b."ITM_NWT",0)::float nwt,coalesce(b."ITM_MRP",0)::float mrp,coalesce(b."VCH_SRNO",0)::float vsr,
            b."CO_YEAR",b."CO_BOOK",coalesce(b."OLD_SRNO",0)::float old,coalesce(d."AC_NAME",'') ac_name,
            coalesce(b."TAG_STK_LESS",'') stk_less, a."TAG_NO" bar_tag
       FROM "BAR_DETL" a
       JOIN "SL_ORD_DETL" b ON b.tenant_id=a.tenant_id AND b."CO_CODE"=a."CO_CODE" AND b."LC_CODE"=a."LC_CODE"
                           AND b."CO_YEAR"=a."ORD_YRCD" AND b."CO_BOOK"=a."ORD_DBCD" AND b."VCH_NO"=a."ORD_NO"
                           AND coalesce(b."OLD_SRNO",0)=coalesce(a."ORD_SRNO",0)
       LEFT JOIN LATERAL (SELECT m."IT_NAME" FROM "ITEM_MAST" m
                           WHERE m.tenant_id=a.tenant_id AND m."CO_CODE"=a."CO_CODE" AND m."IT_CODE"=a."IT_CODE" LIMIT 1) c ON true
       LEFT JOIN LATERAL (SELECT x."AC_NAME" FROM "AC_MAST" x
                           WHERE x.tenant_id=a.tenant_id AND x."CO_CODE"=a."CO_CODE" AND x."AC_CODE"=a."ORD_AC" LIMIT 1) d ON true
      WHERE a.tenant_id=$1 AND a."CO_CODE"=$2 AND a."LC_CODE"=$3 AND coalesce(a."ORD_NO",'') <> ''
        AND b."TAG_SALE"='N' AND b."TAG_STK_LESS"='Y'
      ORDER BY a."ORD_NO", a."TAG_NO", b."CO_YEAR", b."CO_BOOK", a.row_id`,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
  );
  return rows.map((r, i) => ({
    ...orderTagRow(r, i + 1),
    acName: text(r.ac_name),
    tagStkLess: text(r.stk_less),
  }));
}

async function columnsOfTx(tx: any, table: string): Promise<Set<string>> {
  const rows: Array<{ column_name: string }> = await tx.$queryRawUnsafe(
    `SELECT column_name FROM information_schema.columns WHERE table_schema=current_schema() AND table_name=$1`,
    table,
  );
  return new Set(rows.map((r) => r.column_name));
}

const pick = (row: Record<string, unknown>, columns: string[], present: Set<string>) =>
  Object.fromEntries(columns.filter((c) => present.has(c) && c in row).map((c) => [c, row[c]]));

export interface OrderCancelTagContext {
  scope: OrderTagScope;
  voucherNo: string;
  hiddenVoucherNo: string;
  vchDate: Date;
  voucherTime: Date;
  book: { shortName: string; inout: string; mainBook: string; dataType: string };
  mainUser: string;
  empCode: string;
}

/** Writes the tag rows of a cancel voucher and returns the MAIN_STOCK rows Ord_Adj_Stk derives from them. */
export async function writeOrderCancelTagsTx(
  tx: any,
  ctx: OrderCancelTagContext,
  tags: OrderTagRow[],
): Promise<void> {
  if (!tags.length) return;
  const { scope, voucherNo } = ctx;
  const key = {
    CO_CODE: scope.coCode,
    LC_CODE: scope.lcCode,
    CO_YEAR: scope.coYear,
    CO_BOOK: scope.coBook,
    VCH_NO: voucherNo,
  };
  const barDetl = await columnsOfTx(tx, 'BAR_DETL');
  const barIdtl = await columnsOfTx(tx, 'BAR_IDTL');
  for (const t of tags) {
    await insertRowTx(tx, 'APR_DETL', scope.tenantId, {
      ...key,
      VCH_DATE: ctx.vchDate,
      HD_VCH_NO: ctx.hiddenVoucherNo,
      AC_CODE: t.acCode,
      VCH_TYPE: ctx.book.shortName,
      INOUT_TYPE: ctx.book.inout,
      ENTRY_TYPE: 'I',
      BOOK_NAME: ctx.book.mainBook,
      SR_NO: t.srNo,
      OLD_SRNO: t.srNo,
      ISU_NO: t.ordNo,
      ISU_AC_NAME: '',
      ITM_REMARK: t.itName,
      MTL_COLOR: '',
      ISU_AC_CODE: t.acCode,
      IT_CODE: t.itCode,
      TAG_NO: t.tagNo || 'N',
      VCH_SRNO: t.tagNo ? t.tagSrNo : 0,
      TBL_CODE: t.tblCode,
      DESIGN_NO: t.designNo,
      ITM_PCS: t.pcs,
      ITM_GWT: t.gwt,
      ITM_OTH_WT: t.othWt,
      ITM_NWT: t.nwt,
      ITM_MRP: t.mrp,
      ISU_REC: 'Y',
      ISU_YRCD: t.ordYear,
      ISU_DBCD: t.ordBook,
      ISU_SRNO: t.ordSrNo,
      EMP_SALE: 'N',
      DESIGN_IMG_ID: 'N',
      ORNA_REC_DATE: ctx.vchDate,
      VCH_TIME: ctx.voucherTime,
      MAIN_USER: ctx.mainUser,
      EMP_CODE: ctx.empCode,
    });
    if (!t.tagNo) continue;
    // TOP 1 ... ORDER BY VCH_TIME DESC: the tag's latest instance with this tag instance number.
    const [source]: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
      `SELECT * FROM "BAR_DETL" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "TAG_NO"=$4
          AND coalesce("VCH_SRNO",0)=$5
        ORDER BY "VCH_TIME" DESC NULLS LAST, row_id DESC LIMIT 1`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      t.tagNo,
      t.tagSrNo,
    );
    if (!source) continue;
    const newSrNo = orderCancelTagSrNo(scope, voucherNo, t.srNo);
    const copy: Record<string, any> = {
      ...pick(source, BAR_DETL_COLUMNS, barDetl),
      custom: source.custom, // S9a: what the shop wrote on the tag stays on it
      ...key,
      SR_NO: t.srNo,
      OLD_SRNO: t.srNo,
      VCH_DATE: ctx.vchDate,
      VCH_TIME: ctx.voucherTime,
      VCH_TYPE: ctx.book.shortName,
      INOUT_TYPE: ctx.book.inout,
      ENTRY_TYPE: 'D',
      BOOK_NAME: ctx.book.mainBook,
      TBL_CODE: t.tblCode,
      VCH_SRNO: newSrNo,
      ORD_NO: '',
      ORD_SRNO: 0,
      ORD_YRCD: '',
      ORD_DBCD: '',
      ORD_AC: '',
    };
    await insertRowTx(tx, 'BAR_DETL', scope.tenantId, copy);
    const stones: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
      `SELECT * FROM "BAR_IDTL" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "TAG_NO"=$4
          AND coalesce("VCH_SRNO",0)=$5 AND "CO_YEAR"=$6 AND "CO_BOOK"=$7 AND "VCH_NO"=$8
        ORDER BY "ISR_NO", row_id`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      t.tagNo,
      t.tagSrNo,
      source.CO_YEAR,
      source.CO_BOOK,
      source.VCH_NO,
    );
    for (const stone of stones)
      await insertRowTx(tx, 'BAR_IDTL', scope.tenantId, {
        ...pick(stone, BAR_IDTL_COLUMNS, barIdtl),
        ...key,
        SR_NO: t.srNo,
        VCH_DATE: ctx.vchDate,
        VCH_TYPE: ctx.book.shortName,
        INOUT_TYPE: ctx.book.inout,
        ENTRY_TYPE: 'D',
        BOOK_NAME: ctx.book.mainBook,
        VCH_SRNO: newSrNo,
      });
    // Ac_Stock.Ord_Adj_Stk, second insert (Ac_Stock.cs:619): the tag is back in stock.
    await insertRowTx(tx, 'MAIN_STOCK', scope.tenantId, {
      ...key,
      SR_NO: 2,
      ISR_NO: t.srNo,
      VCH_DATE: ctx.vchDate,
      STK_DATE: copy.STK_DATE ?? ctx.vchDate,
      VCH_TYPE: ctx.book.shortName,
      BOOK_NAME: ctx.book.mainBook,
      AC_CODE: copy.AC_CODE ?? null,
      IT_CODE: copy.IT_CODE ?? t.itCode,
      TAG_NO: t.tagNo,
      VCH_SRNO: newSrNo,
      TBL_CODE: t.tblCode,
      TR_TYPE: 'I',
      ITM_SIGN: '+',
      ITM_QTY: 1,
      ITM_PCS: copy.ITM_PCS ?? 0,
      ITM_GWT: copy.ITM_GWT ?? 0,
      ITM_NWT: copy.ITM_NWT ?? 0,
      ITM_TOUCH: copy.ITM_TOUCH ?? 0,
      ITM_WEST: copy.ITM_WEST_PRC ?? 0,
      ITM_FINE: copy.ITM_FINE ?? 0,
      ITM_RATE: copy.ITM_RATE ?? 0,
      ITM_AMT: copy.ITM_AMT ?? 0,
      LBR_RATE: copy.LBR_RATE ?? 0,
      LBR_AMT: copy.LBR_AMT ?? 0,
      OTH_AMT: copy.OTH_AMT ?? 0,
      ITM_MRP: copy.ITM_MRP ?? 0,
      NET_AMT: 0,
      KR_NWT: copy.KR_NET_WT ?? 0,
      KR_TOUCH: copy.KR_TOUCH ?? 0,
      KR_WEST: copy.KR_WEST_PRC ?? 0,
      KR_FINE: copy.KR_FINE ?? 0,
      KR_LBR_AMT: copy.KR_LBR_AMT ?? 0,
      KR_OTH_AMT: copy.KR_OTH_AMT ?? 0,
      KR_COST: copy.KR_COST ?? 0,
      EMP_CODE: '',
      ENTRY_TIME: ctx.voucherTime,
      MAIN_USER: copy.MAIN_USER ?? ctx.mainUser,
      DATA_TYPE: copy.DATA_TYPE ?? ctx.book.dataType,
      DESIGN_NO: copy.DESIGN_NO ?? t.designNo,
      ITM_SIZE: copy.ITM_SIZE ?? null,
      ITM_DESC: '',
      GHT_PRC: copy.ITM_GHT_PRC ?? 0,
      ITM_LOT: '',
      ITM_DISC: 0,
    });
  }
  await markOrderTagsTx(tx, scope, voucherNo, 'Y');
}

/** SL_ORD_DETL.TAG_SALE for the order lines this voucher's APR_DETL names (:3659 'Y', :3743 'N'). */
export async function markOrderTagsTx(
  tx: any,
  scope: OrderTagScope,
  voucherNo: string,
  flag: 'Y' | 'N',
): Promise<void> {
  await tx.$executeRawUnsafe(
    `UPDATE "SL_ORD_DETL" o SET "TAG_SALE"=$7
       FROM "APR_DETL" a
      WHERE o.tenant_id=a.tenant_id AND o."CO_CODE"=a."CO_CODE" AND o."LC_CODE"=a."LC_CODE"
        AND o."VCH_NO"=a."ISU_NO" AND o."CO_YEAR"=a."ISU_YRCD" AND o."CO_BOOK"=a."ISU_DBCD"
        AND coalesce(o."OLD_SRNO",0)=coalesce(a."ISU_SRNO",0)
        AND a.tenant_id=$1 AND a."CO_CODE"=$2 AND a."LC_CODE"=$3 AND a."CO_YEAR"=$4 AND a."CO_BOOK"=$5
        AND a."VCH_NO"=$6`,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
    scope.coYear,
    scope.coBook,
    voucherNo,
    flag,
  );
}

/** The saved tag grid of a voucher (OrderTagFeel, TR_SL_ORD_ADJ.cs:3328-3378). */
export async function savedOrderCancelTagsTx(
  tx: any,
  scope: OrderTagScope,
  voucherNo: string,
): Promise<OrderTagRow[]> {
  const rows: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
    `SELECT a."SR_NO",a."ISU_NO",a."ISU_YRCD",a."ISU_DBCD",coalesce(a."ISU_SRNO",0)::float isr,a."AC_CODE",a."TAG_NO",
            coalesce(a."VCH_SRNO",0)::float vsr,a."IT_CODE",coalesce(b."IT_NAME",'') it_name,a."TBL_CODE",a."DESIGN_NO",
            coalesce(a."ITM_PCS",0)::float pcs,coalesce(a."ITM_GWT",0)::float gwt,coalesce(a."ITM_OTH_WT",0)::float oth,
            coalesce(a."ITM_NWT",0)::float nwt,coalesce(a."ITM_MRP",0)::float mrp
       FROM "APR_DETL" a
       LEFT JOIN LATERAL (SELECT m."IT_NAME" FROM "ITEM_MAST" m
                           WHERE m.tenant_id=a.tenant_id AND m."CO_CODE"=a."CO_CODE" AND m."IT_CODE"=a."IT_CODE"
                           LIMIT 1) b ON true
      WHERE a.tenant_id=$1 AND a."CO_CODE"=$2 AND a."LC_CODE"=$3 AND a."CO_YEAR"=$4 AND a."CO_BOOK"=$5 AND a."VCH_NO"=$6
      ORDER BY a."SR_NO"`,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
    scope.coYear,
    scope.coBook,
    voucherNo,
  );
  return rows.map((r) => {
    const tag = text(r.TAG_NO);
    return {
      srNo: num(r.SR_NO),
      ordNo: text(r.ISU_NO),
      ordYear: text(r.ISU_YRCD),
      ordBook: text(r.ISU_DBCD),
      ordSrNo: num(r.isr),
      acCode: text(r.AC_CODE),
      tagNo: tag === 'N' ? '' : tag,
      tagSrNo: num(r.vsr),
      itCode: text(r.IT_CODE),
      itName: text(r.it_name),
      tblCode: text(r.TBL_CODE),
      designNo: text(r.DESIGN_NO),
      pcs: num(r.pcs),
      gwt: num(r.gwt),
      othWt: num(r.oth),
      nwt: num(r.nwt),
      mrp: num(r.mrp),
    };
  });
}
