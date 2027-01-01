import { liteOnly, LITE_MAIN_BOOKS } from './stockRefreshLite.js';

/**
 * The desktop's stock builders (`Ac_Stock.cs`) for the voucher families the check covers, as declarative statements.
 *
 * Each statement is one `INSERT INTO <table> ... SELECT` of the desktop. `select` is that SELECT list, in the desktop's
 * column order (STOCK_COLUMNS for MAIN_STOCK, `stockRefreshDerivedSpecs.ts` for LOT_DETL and DM_DATA), copied from the
 * decompiled source; only the dialect differs (T-SQL IIF, FORMAT and SUBSTRING became CASE, round and substr, and the
 * stock-view weights come from the company's settings). The check in `stockRefresh.ts` runs every statement as a
 * read-only SELECT over the source rows as the desktop would read them after its corrections
 * (`stockRefreshCorrections.ts`) and compares the rows it would write with the rows that are stored. Nothing here writes.
 *
 * Every builder of a voucher type the Lite edition makes is here (`stockRefreshCoverage.ts` proves it from the source),
 * with the company-type 'P' branch of Sale_Stk (Ac_Stock.cs:104-110). The vendor-registration branches (SSRegSrNo)
 * take the general branch.
 */
export const STOCK_COLUMNS = [
  'CO_CODE',
  'LC_CODE',
  'CO_YEAR',
  'CO_BOOK',
  'VCH_NO',
  'SR_NO',
  'ISR_NO',
  'VCH_DATE',
  'STK_DATE',
  'VCH_TYPE',
  'BOOK_NAME',
  'AC_CODE',
  'IT_CODE',
  'TAG_NO',
  'VCH_SRNO',
  'TBL_CODE',
  'TR_TYPE',
  'ITM_SIGN',
  'ITM_QTY',
  'ITM_PCS',
  'ITM_GWT',
  'ITM_NWT',
  'ITM_TOUCH',
  'ITM_WEST',
  'ITM_FINE',
  'ITM_RATE',
  'ITM_AMT',
  'LBR_RATE',
  'LBR_AMT',
  'OTH_AMT',
  'ITM_MRP',
  'NET_AMT',
  'KR_NWT',
  'KR_TOUCH',
  'KR_WEST',
  'KR_FINE',
  'KR_LBR_AMT',
  'KR_OTH_AMT',
  'KR_COST',
  'EMP_CODE',
  'ENTRY_TIME',
  'MAIN_USER',
  'DATA_TYPE',
  'DESIGN_NO',
  'ITM_SIZE',
  'ITM_DESC',
  'GHT_PRC',
  'ITM_LOT',
  'ITM_DISC',
] as const;

/** The company settings the desktop builders branch on (MS_OPNCOMP.cs:711, :975, :979). */
export interface StockSettings {
  /** CO_SET.STOCK_RPT_TYPE: 'NEW' posts the tag's own weights on a sale, anything else the line's (Ac_Stock.cs:112-113). */
  stockView: 'OLD' | 'NEW';
  /** CO_SET_NEW.SL_TAG_WT_DIFF = 'Y': the tag-versus-line weight difference rows (MsSlAndTagWtDiff). */
  slTagWtDiff: boolean;
  /** CO_SET_NEW.OLD_GOLD_TYPE = 'G': old-metal wholesale lines post their gross weight as net (MsOldGoldType). */
  oldGoldType: string;
  /** CO_MAST.CO_TYPE of the company (one row per company), blank left out. */
  companyTypes: readonly string[];
}

/** Sale_Stk posts the stock of a company of type P another way (Ac_Stock.cs:104-110, `MCo_Type`). */
export const isTypeP = (settings: StockSettings): boolean => settings.companyTypes.includes('P');

/** The tables the desktop's Stock button rebuilds and the check compares. */
export type StockTarget = 'MAIN_STOCK' | 'DM_DATA' | 'LOT_DETL';

/**
 * Joins a statement may name, each the desktop's: `orderBook` (BOOK_DATA C on A.ORD_DBCD), `barData` (BAR_DATA C of
 * the same voucher, inner), `item` (ITEM_MAST C of A's item), `headerPr` / `headerBar` / `headerBarCan` (PR_DATA,
 * BAR_DATA, BAR_CAN_DATA C of A's voucher, outer), `party` (AC_MAST D of C's account), and `detail*` (the line D a stone
 * line A belongs to: D.OLD_SRNO = A.SR_NO, inner).
 */
export type StockJoin =
  | 'orderBook'
  | 'barData'
  | 'item'
  | 'headerPr'
  | 'headerBar'
  | 'headerBarCan'
  | 'party'
  | 'detailBar'
  | 'detailSl'
  | 'detailRateCutIsu'
  | 'detailRateCutRec'
  | 'detailBarCan'
  | 'detailApr';

export interface StockStatement {
  /** Unique within its area and table. */
  id: string;
  area: string;
  /** The table the desktop INSERT fills; MAIN_STOCK when absent. */
  target?: StockTarget;
  /** The desktop INSERT's column list, when it is not the table's usual one. */
  columns?: readonly string[];
  /** What the statement writes and where the desktop writes it. */
  desktop: string;
  /** The source table, alias A. */
  table: string;
  /**
   * BOOK_DATA (alias B) MAIN_BOOK values and BOOK_INOUT of the desktop WHERE; absent when the desktop joins no book. The
   * reader adds the web's 'TAG OPENING' to 'OPSTK' and drops the BOOK_INOUT test of ORDER CANCEL (stockRefreshWebBooks.ts).
   */
  books?: readonly string[];
  inout?: 'I' | 'O';
  /** Extra joins, by name (StockJoin). */
  joins?: readonly StockJoin[];
  /** YEAR_MAST (alias Y) of the voucher's year: its OP_DATE is the desktop's MOp_dt. */
  year?: boolean;
  /** Extra conditions on A, B, C, D, Y (the desktop WHERE after the scope, book and voucher filters). */
  where?: readonly string[];
  groupBy?: string;
  /** The desktop SELECT list, one expression per column of the INSERT. */
  select: string | ((S: StatementTerms) => string);
  /** The statement runs only when the desktop's setting says so. */
  when?: (settings: StockSettings) => boolean;
  /** A row whose value the desktop corrects first in a way the check does not reproduce: the voucher is not checked. */
  unsure?: { when: string; lines: string };
}

/** Weight terms the desktop picks by setting before it builds the SQL (Ac_Stock.cs:112-113, :146-153, :176-183). */
export interface StatementTerms {
  saleGross: string;
  saleNet: string;
  oldMetalNet: string;
}

export interface StockArea {
  id: string;
  title: string;
  /** The desktop builders, shown to the maintainer, not the operator. */
  desktop: string;
  /** BOOK_DATA.MAIN_BOOK values of the family; null when the desktop selects by the source table alone (Item Opening). */
  books: readonly string[] | null;
  /** The BOOK_NAME of the family's rows in each table when `books` is null. */
  bookNames?: Partial<Record<StockTarget, string>>;
}

/** The areas as the desktop's builders group them, before the Lite edition's books are kept (see STOCK_AREAS). */
const DESKTOP_AREAS: readonly StockArea[] = [
  {
    id: 'sales',
    title: 'Sales',
    desktop: 'Sale_Stk, Ac_Stock.cs:98-132',
    books: ['SALES', 'B2B SALES'],
  },
  {
    id: 'sales-return',
    title: 'Sales Return',
    desktop: 'SaleReturn_Stk, Ac_Stock.cs:239-249',
    books: ['SALES RETURNE'],
  },
  {
    id: 'wholesale',
    title: 'Wholesale',
    desktop: 'Wh_Sale_Stk, Ac_Stock.cs:146-175',
    books: ['WH SALES', 'RATE CUT', 'VP PARCEL', 'BUL WH SALE', 'TOUR SALES'],
  },
  {
    id: 'wholesale-return',
    title: 'Wholesale Return',
    desktop: 'Wh_Sale_Rtn_Stk, Ac_Stock.cs:176-188',
    books: ['WH RTN'],
  },
  {
    id: 'sales-order',
    title: 'Sales Order',
    desktop: 'Order_Stk, Ac_Stock.cs:86-97',
    books: ['SALES ORDER', 'TOUR ORDER'],
  },
  {
    id: 'order-cancel',
    title: 'Order Cancel',
    desktop: 'Ord_Adj_Stk, Ac_Stock.cs:610-621',
    books: ['ORDER CANCEL'],
  },
  {
    id: 'purchase',
    title: 'Purchase',
    desktop: 'Purc_Stk, Ac_Stock.cs:134-145',
    books: ['PURCHASE', 'TAG PURCHASE', 'B2B PURC'],
  },
  {
    id: 'purchase-return',
    title: 'Purchase Return',
    desktop: 'Purc_Rtn_Stk, Ac_Stock.cs:325-334',
    books: ['PURC RETURN'],
  },
  {
    id: 'approval',
    title: 'Approval',
    desktop: 'Apr_Isu_Stk and Apr_Rtn_Stk, Ac_Stock.cs:60-85',
    books: ['APR ISU', 'APR RTN'],
  },
  {
    id: 'tag-opening',
    title: 'Tag Opening',
    desktop: 'Tag_Opbl_Stk, Ac_Stock.cs:22-35',
    books: ['OPSTK', 'JDTR TAG', 'MFG TAG', 'TAG GEN'],
  },
  {
    id: 'tag-cancel',
    title: 'Tag Cancel and Stock Adjust',
    desktop: 'Tag_Can_Stk, Ac_Stock.cs:48-59',
    books: ['TAG CANCEL', 'STOCK ADJUST', 'TAG TRFR'],
  },
  {
    id: 'item-opening',
    title: 'Item Opening',
    desktop: 'Itm_Opbl_Stk, Ac_Stock.cs:11-21',
    books: null,
    // Itm_Opbl_Stk writes 'ITM OPBL' (Ac_Stock.cs:16-18), Dm_Itm_Opbl_Detl 'ITOBL' (:737).
    bookNames: { MAIN_STOCK: 'ITM OPBL', DM_DATA: 'ITOBL' },
  },
];

const DESKTOP_STATEMENTS: readonly StockStatement[] = [
  {
    id: 'data-a',
    area: 'item-opening',
    desktop:
      'Ac_Stock.cs:16 Itm_Opbl_Stk ITM_OPBL line of data type A: ISR_NO 1, SR_NO = the line (NextDm Ac_Stock.cs:15; the unified copy swaps them)',
    table: 'ITM_OPBL',
    year: true,
    where: ["A.DATA_TYPE='A'"],
    select: `A.CO_CODE,A.LC_CODE,A.CO_YEAR,A.CO_BOOK,A.VCH_NO,A.SR_NO,1,Y.OP_DATE-1,Y.OP_DATE-1,'ITOBL','ITM OPBL','00000',A.IT_CODE,'N',0,'','P','+',A.ITM_PCS,A.ITM_PCS,A.ITM_GWT,A.ITM_NWT,A.ITM_TOUCH,0,A.ITM_FINE,A.ITM_RATE,A.ITM_AMT,0,A.LBR_AMT,A.OTH_AMT,0,A.NET_AMT,A.ITM_NWT,A.ITM_TOUCH,0,A.ITM_FINE,A.LBR_AMT,A.OTH_AMT,A.NET_AMT,'',Y.OP_DATE-1,A.MAIN_USER,A.DATA_TYPE,'','','',0,'',0`,
  },
  {
    id: 'data-b',
    area: 'item-opening',
    desktop:
      'Ac_Stock.cs:18 Itm_Opbl_Stk ITM_OPBL line of data type B: ISR_NO 2, SR_NO = the line (NextDm Ac_Stock.cs:17)',
    table: 'ITM_OPBL',
    year: true,
    where: ["A.DATA_TYPE='B'"],
    select: `A.CO_CODE,A.LC_CODE,A.CO_YEAR,A.CO_BOOK,A.VCH_NO,A.SR_NO,2,Y.OP_DATE-1,Y.OP_DATE-1,'ITOBL','ITM OPBL','00000',A.IT_CODE,'N',0,'','P','+',A.ITM_PCS,A.ITM_PCS,A.ITM_GWT,A.ITM_NWT,A.ITM_TOUCH,0,A.ITM_FINE,A.ITM_RATE,A.ITM_AMT,0,A.LBR_AMT,A.OTH_AMT,0,A.NET_AMT,A.ITM_NWT,A.ITM_TOUCH,0,A.ITM_FINE,A.LBR_AMT,A.OTH_AMT,A.NET_AMT,'',Y.OP_DATE-1,A.MAIN_USER,A.DATA_TYPE,'','','',0,'',0`,
  },
  {
    id: 'opening',
    area: 'tag-opening',
    desktop: 'Ac_Stock.cs:29 Tag_Opbl_Stk ISR_NO 1: BAR_DETL opening tag',
    table: 'BAR_DETL',
    books: ['OPSTK', 'JDTR TAG', 'MFG TAG'],
    select: `A.CO_CODE,A.LC_CODE,A.CO_YEAR,A.CO_BOOK,A.VCH_NO,A.SR_NO,1,A.VCH_DATE,A.STK_DATE,'TAGOP','TAG OPBL','',A.IT_CODE,A.TAG_NO,A.VCH_SRNO,A.TBL_CODE,'P','+',1,A.ITM_PCS,A.ITM_GWT,A.ITM_NWT,A.ITM_TOUCH,A.ITM_WEST_PRC,A.ITM_FINE,A.ITM_RATE,A.ITM_AMT,A.LBR_RATE,A.LBR_AMT,A.OTH_AMT,A.ITM_MRP,0,A.KR_NET_WT,A.KR_TOUCH,A.KR_WEST_PRC,A.KR_FINE,A.KR_LBR_AMT,A.KR_OTH_AMT,A.KR_COST,'',A.VCH_TIME,A.MAIN_USER,A.DATA_TYPE,A.DESIGN_NO,A.ITM_SIZE,'',A.ITM_GHT_PRC,'',0`,
  },
  {
    id: 'generated',
    area: 'tag-opening',
    desktop: 'Ac_Stock.cs:31 Tag_Opbl_Stk ISR_NO 2: generated tag comes in',
    table: 'BAR_DETL',
    books: ['TAG GEN'],
    select: `A.CO_CODE,A.LC_CODE,A.CO_YEAR,A.CO_BOOK,A.VCH_NO,A.SR_NO,2,A.VCH_DATE,A.STK_DATE,B.BOOK_SNAME,B.MAIN_BOOK,'',A.IT_CODE,A.TAG_NO,A.VCH_SRNO,A.TBL_CODE,'I','+',1,A.ITM_PCS,A.ITM_GWT,A.ITM_NWT,A.ITM_TOUCH,A.ITM_WEST_PRC,A.ITM_FINE,A.ITM_RATE,A.ITM_AMT,A.LBR_RATE,A.LBR_AMT,A.OTH_AMT,A.ITM_MRP,0,A.KR_NET_WT,A.KR_TOUCH,A.KR_WEST_PRC,A.KR_FINE,A.KR_LBR_AMT,A.KR_OTH_AMT,A.KR_COST,'',A.VCH_TIME,A.MAIN_USER,A.DATA_TYPE,A.DESIGN_NO,A.ITM_SIZE,'',A.ITM_GHT_PRC,'',0`,
  },
  {
    id: 'generated-out',
    area: 'tag-opening',
    desktop: 'Ac_Stock.cs:33 Tag_Opbl_Stk ISR_NO 3: stock item goes out for the generated tags',
    table: 'BAR_DETL',
    books: ['TAG GEN'],
    joins: ['barData'],
    where: ["rtrim(coalesce(C.STK_IT_CODE,''))<>''"],
    groupBy:
      'C.CO_CODE,C.LC_CODE,C.CO_YEAR,C.CO_BOOK,C.VCH_NO,C.VCH_DATE,B.BOOK_SNAME,B.MAIN_BOOK,C.STK_IT_CODE,C.VCH_TIME,C.MAIN_USER,B.DATA_TYPE',
    select: `C.CO_CODE,C.LC_CODE,C.CO_YEAR,C.CO_BOOK,C.VCH_NO,0,3,C.VCH_DATE,C.VCH_DATE,B.BOOK_SNAME,B.MAIN_BOOK,'',C.STK_IT_CODE,'N',0,'','O','-',1,SUM(A.ITM_PCS),SUM(A.ITM_GWT),SUM(A.ITM_NWT),0,0,SUM(A.ITM_FINE),0,0,0,0,0,0,0,SUM(A.KR_NET_WT),0,0,SUM(A.KR_FINE),0,0,0,'',C.VCH_TIME,C.MAIN_USER,coalesce(nullif(btrim(B.DATA_TYPE),''),'A'),'','','',0,'',0`,
  },
  {
    id: 'line',
    area: 'tag-cancel',
    desktop: 'Ac_Stock.cs:55 Tag_Can_Stk ISR_NO 1: BAR_CAN_DETL line',
    table: 'BAR_CAN_DETL',
    books: ['TAG CANCEL', 'STOCK ADJUST', 'TAG TRFR'],
    where: ["upper(btrim(coalesce(B.CUR_USE,'')))='Y'"],
    select: `A.CO_CODE,A.LC_CODE,A.CO_YEAR,A.CO_BOOK,A.VCH_NO,A.SR_NO,1,A.VCH_DATE,A.VCH_DATE,B.BOOK_SNAME,B.MAIN_BOOK,'',A.IT_CODE,CASE WHEN rtrim(coalesce(A.TAG_NO,'')) = '' THEN 'N' ELSE A.TAG_NO END,A.VCH_SRNO,A.TBL_CODE,CASE WHEN A.ITM_SIGN = '+' THEN 'I' ELSE 'O' END,A.ITM_SIGN,1,A.ITM_PCS,A.ITM_GWT,A.ITM_NWT,A.ITM_TOUCH,A.ITM_WEST_PRC,A.ITM_FINE,A.ITM_RATE,A.ITM_AMT,A.LBR_RATE,A.LBR_AMT,A.OTH_AMT,A.ITM_MRP,0,A.KR_NET_WT,A.KR_TOUCH,A.KR_WEST_PRC,A.KR_FINE,0,0,0,'',A.VCH_TIME,A.MAIN_USER,coalesce(nullif(btrim(B.DATA_TYPE),''),'A'),A.DESIGN_NO,A.ITM_SIZE,'',0,A.ITM_LOT,0`,
  },
  {
    id: 'transfer-in',
    area: 'tag-cancel',
    desktop: 'Ac_Stock.cs:57 Tag_Can_Stk ISR_NO 2: transferred stock item comes in',
    table: 'BAR_CAN_DETL',
    books: ['TAG TRFR'],
    where: ["rtrim(coalesce(A.TRFR_IT_CODE,''))<>''"],
    select: `A.CO_CODE,A.LC_CODE,A.CO_YEAR,A.CO_BOOK,A.VCH_NO,A.SR_NO,2,A.VCH_DATE,A.VCH_DATE,B.BOOK_SNAME,B.MAIN_BOOK,'',A.TRFR_IT_CODE,'N',0,'001','I','+',1,A.ITM_PCS,A.ITM_GWT,A.ITM_NWT,A.ITM_TOUCH,A.ITM_WEST_PRC,A.ITM_FINE,0,0,0,0,0,0,0,A.KR_NET_WT,A.KR_TOUCH,A.KR_WEST_PRC,A.KR_FINE,0,0,0,'',A.VCH_TIME,A.MAIN_USER,coalesce(nullif(btrim(B.DATA_TYPE),''),'A'),A.DESIGN_NO,A.ITM_SIZE,'',0,'',0`,
  },
  {
    id: 'issue',
    area: 'approval',
    desktop: 'Ac_Stock.cs:69 Apr_Isu_Stk: APR_DETL line goes out',
    table: 'APR_DETL',
    books: ['APR ISU'],
    inout: 'O',
    year: true,
    where: ['A.VCH_DATE>=Y.OP_DATE'],
    select: `A.CO_CODE,A.LC_CODE,A.CO_YEAR,A.CO_BOOK,A.VCH_NO,A.SR_NO,1,A.VCH_DATE,A.VCH_DATE,B.BOOK_SNAME,B.MAIN_BOOK,A.AC_CODE,A.IT_CODE,A.TAG_NO,A.VCH_SRNO,A.TBL_CODE,'O','-',1,A.ITM_PCS,A.ITM_GWT,A.ITM_NWT,A.ITM_TOUCH,A.ITM_WEST_PRC,A.ITM_FINE,A.ITM_RATE,A.ITM_AMT,A.LBR_RATE,A.LBR_AMT,A.OTH_AMT,A.ITM_MRP,0,A.KR_NET_WT,A.KR_TOUCH,A.KR_WEST_PRC,A.KR_FINE,0,0,0,'',A.VCH_TIME,A.MAIN_USER,'A',A.DESIGN_NO,A.ITM_SIZE,'',0,'',0`,
  },
  {
    id: 'return',
    area: 'approval',
    desktop: 'Ac_Stock.cs:82 Apr_Rtn_Stk: APR_DETL line comes back',
    table: 'APR_DETL',
    books: ['APR RTN'],
    inout: 'I',
    select: `A.CO_CODE,A.LC_CODE,A.CO_YEAR,A.CO_BOOK,A.VCH_NO,A.SR_NO,1,A.VCH_DATE,A.VCH_DATE,B.BOOK_SNAME,B.MAIN_BOOK,A.AC_CODE,A.IT_CODE,A.TAG_NO,A.VCH_SRNO,A.TBL_CODE,'I','+',1,A.ITM_PCS,A.ITM_GWT,A.ITM_NWT,A.ITM_TOUCH,A.ITM_WEST_PRC,A.ITM_FINE,A.ITM_RATE,A.ITM_AMT,A.LBR_RATE,A.LBR_AMT,A.OTH_AMT,A.ITM_MRP,0,A.KR_NET_WT,A.KR_TOUCH,A.KR_WEST_PRC,A.KR_FINE,0,0,0,'',A.VCH_TIME,A.MAIN_USER,'A',A.DESIGN_NO,A.ITM_SIZE,'',0,'',0`,
  },
  {
    id: 'advance-metal',
    area: 'sales-order',
    desktop: 'Ac_Stock.cs:93 Order_Stk SR_NO 1: old-metal advance comes in',
    table: 'SL_PR_DETL',
    books: ['SALES ORDER', 'TOUR ORDER'],
    inout: 'I',
    year: true,
    where: ['A.VCH_DATE>=Y.OP_DATE'],
    select: `A.CO_CODE,A.LC_CODE,A.CO_YEAR,A.CO_BOOK,A.VCH_NO,1,A.SR_NO,A.VCH_DATE,A.VCH_DATE,B.BOOK_SNAME,B.MAIN_BOOK,A.AC_CODE,A.IT_CODE,'N',0,'','P','+',1,A.ITM_PCS,A.ITM_GWT,A.ITM_NWT,A.ITM_TOUCH,0,A.ITM_FINE,A.ITM_RATE,A.NET_AMT,0,0,0,0,A.NET_AMT,A.ITM_NWT,A.ITM_TOUCH,0,A.ITM_FINE,0,0,0,'',A.VCH_TIME,A.MAIN_USER,coalesce(nullif(btrim(B.DATA_TYPE),''),'A'),'','','',0,'',0`,
  },
  {
    id: 'tag-less',
    area: 'sales-order',
    desktop: 'Ac_Stock.cs:95 Order_Stk SR_NO 2: ordered tag leaves stock',
    table: 'SL_ORD_DETL',
    books: ['SALES ORDER'],
    inout: 'I',
    where: ["A.TAG_STK_LESS='Y'"],
    select: `A.CO_CODE,A.LC_CODE,A.CO_YEAR,A.CO_BOOK,A.VCH_NO,2,A.SR_NO,A.VCH_DATE,A.VCH_DATE,B.BOOK_SNAME,B.MAIN_BOOK,A.AC_CODE,A.IT_CODE,A.TAG_NO,A.VCH_SRNO,A.TBL_CODE,'O','-',1,A.ITM_PCS,A.ITM_GWT,A.ITM_NWT,A.ITM_TOUCH,0,A.ITM_FINE,A.ITM_RATE,A.ITM_AMT,A.LBR_RATE,A.LBR_AMT,A.OTH_AMT,A.ITM_MRP,A.NET_AMT,A.KR_NET_WT,A.KR_TOUCH,A.KR_WEST_PRC,A.KR_FINE,0,0,A.TAG_COST,A.EMP_CODE,A.VCH_TIME,A.MAIN_USER,'A',A.DESIGN_NO,A.ITM_SIZE,'',A.ITM_GHT_PRC,'',0`,
  },
  {
    id: 'line',
    area: 'sales',
    desktop: 'Ac_Stock.cs:115 Sale_Stk SR_NO 3: one OUT row per SL_DETL line',
    table: 'SL_DETL',
    books: ['SALES', 'B2B SALES'],
    inout: 'O',
    when: (s) => !isTypeP(s),
    select: (S) =>
      `A.CO_CODE,A.LC_CODE,A.CO_YEAR,A.CO_BOOK,A.VCH_NO,3,A.SR_NO,A.VCH_DATE,A.VCH_DATE,B.BOOK_SNAME,B.MAIN_BOOK,A.AC_CODE,A.IT_CODE,A.TAG_NO,A.VCH_SRNO,A.TBL_CODE,'S','-',1,A.ITM_PCS,${S.saleGross},${S.saleNet},A.ITM_TOUCH,0,A.ITM_FINE,A.ITM_RATE,A.ITM_AMT,A.LBR_RATE,A.LBR_AMT,A.OTH_AMT,A.ITM_MRP,A.NET_AMT,A.KR_NET_WT,A.KR_TOUCH,A.KR_WEST_PRC,A.KR_FINE,0,0,A.TAG_COST,A.EMP_CODE,A.VCH_TIME,A.MAIN_USER,coalesce(nullif(btrim(B.DATA_TYPE),''),'A'),A.DESIGN_NO,A.ITM_SIZE,'',A.ITM_GHT_PRC,A.ITM_LOT,coalesce(A.IT_DISC_AMT,0)+coalesce(A.DISC_AMT,0)`,
  },
  {
    id: 'old-metal',
    area: 'sales',
    desktop: 'Ac_Stock.cs:117 Sale_Stk SR_NO 4: one IN row per SL_PR_DETL old-metal line',
    table: 'SL_PR_DETL',
    books: ['SALES', 'B2B SALES'],
    inout: 'O',
    when: (s) => !isTypeP(s),
    select: `A.CO_CODE,A.LC_CODE,A.CO_YEAR,A.CO_BOOK,A.VCH_NO,4,A.SR_NO,A.VCH_DATE,A.VCH_DATE,B.BOOK_SNAME,B.MAIN_BOOK,A.AC_CODE,A.IT_CODE,'N',0,'','P','+',1,A.ITM_PCS,A.ITM_GWT,A.ITM_NWT,A.ITM_TOUCH,0,A.ITM_FINE,A.ITM_RATE,A.NET_AMT,0,0,0,0,A.NET_AMT,A.ITM_NWT,A.ITM_TOUCH,0,A.ITM_FINE,0,0,A.NET_AMT,'',A.VCH_TIME,A.MAIN_USER,coalesce(nullif(btrim(B.DATA_TYPE),''),'A'),'','','',0,'',0`,
  },
  {
    id: 'type-p-line',
    area: 'sales',
    desktop:
      "Ac_Stock.cs:107 Sale_Stk SR_NO 1, company type P: the line goes out as the item's account item",
    table: 'SL_DETL',
    books: ['SALES', 'B2B SALES'],
    inout: 'O',
    joins: ['item'],
    when: isTypeP,
    select: `A.CO_CODE,A.LC_CODE,A.CO_YEAR,A.CO_BOOK,A.VCH_NO,1,A.SR_NO,A.VCH_DATE,A.VCH_DATE,B.BOOK_SNAME,B.MAIN_BOOK,A.AC_CODE,C.AC_ITEM,'',0,A.TBL_CODE,'S','-',1,A.ITM_PCS,A.ITM_GWT,A.ITM_NWT,A.ITM_TOUCH,0,A.ITM_FINE,A.ITM_RATE,A.ITM_AMT,A.LBR_RATE,A.LBR_AMT,A.OTH_AMT,0,A.NET_AMT,A.KR_NET_WT,A.KR_TOUCH,A.KR_WEST_PRC,A.KR_FINE,0,0,0,'',A.VCH_TIME,A.MAIN_USER,coalesce(nullif(btrim(B.DATA_TYPE),''),'A'),A.DESIGN_NO,A.ITM_SIZE,'',A.ITM_GHT_PRC,'',coalesce(A.IT_DISC_AMT,0)+coalesce(A.DISC_AMT,0)`,
  },
  {
    id: 'type-p-old-metal',
    area: 'sales',
    desktop:
      'Ac_Stock.cs:109 Sale_Stk SR_NO 2, company type P: one IN row per SL_PR_DETL old-metal line',
    table: 'SL_PR_DETL',
    books: ['SALES', 'B2B SALES'],
    inout: 'O',
    when: isTypeP,
    select: `A.CO_CODE,A.LC_CODE,A.CO_YEAR,A.CO_BOOK,A.VCH_NO,2,A.SR_NO,A.VCH_DATE,A.VCH_DATE,B.BOOK_SNAME,B.MAIN_BOOK,A.AC_CODE,A.IT_CODE,'N',0,'','P','+',1,A.ITM_PCS,A.ITM_GWT,A.ITM_NWT,A.ITM_TOUCH,0,A.ITM_FINE,A.ITM_RATE,A.NET_AMT,0,0,0,0,A.NET_AMT,A.ITM_NWT,A.ITM_TOUCH,0,A.ITM_FINE,0,0,0,'',A.VCH_TIME,A.MAIN_USER,coalesce(nullif(btrim(B.DATA_TYPE),''),'A'),'','','',0,'',0`,
  },
  {
    id: 'approval-back',
    area: 'sales',
    desktop: 'Ac_Stock.cs:121 Sale_Stk SR_NO 5: line billed from an Approval Isu comes back in',
    table: 'SL_DETL',
    books: ['SALES', 'B2B SALES'],
    inout: 'O',
    where: ["rtrim(coalesce(A.ISU_NO,''))<>''"],
    when: (s) => !isTypeP(s),
    select: `A.CO_CODE,A.LC_CODE,A.CO_YEAR,A.CO_BOOK,A.VCH_NO,5,A.SR_NO,A.VCH_DATE,A.VCH_DATE,B.BOOK_SNAME,B.MAIN_BOOK,A.AC_CODE,A.IT_CODE,A.TAG_NO,A.VCH_SRNO,A.TBL_CODE,'I','+',1,A.ITM_PCS,A.ITM_GWT,A.ITM_NWT,A.ITM_TOUCH,0,A.ITM_FINE,A.ITM_RATE,A.ITM_AMT,A.LBR_RATE,A.LBR_AMT,A.OTH_AMT,A.ITM_MRP,A.NET_AMT,A.KR_NET_WT,A.KR_TOUCH,A.KR_WEST_PRC,A.KR_FINE,0,0,0,'',A.VCH_TIME,A.MAIN_USER,'A',A.DESIGN_NO,A.ITM_SIZE,'',A.ITM_GHT_PRC,'',0`,
  },
  {
    id: 'order-tag',
    area: 'sales',
    desktop: 'Ac_Stock.cs:124 Sale_Stk SR_NO 6: order tag added back',
    table: 'SL_DETL',
    books: ['SALES', 'B2B SALES'],
    inout: 'O',
    joins: ['orderBook'],
    where: ["rtrim(coalesce(A.ORD_NO,''))<>''", "A.ORD_TAG_STK_ADD='Y'"],
    when: (s) => !isTypeP(s),
    select: `A.CO_CODE,A.LC_CODE,A.CO_YEAR,A.CO_BOOK,A.VCH_NO,6,A.SR_NO,A.VCH_DATE,A.VCH_DATE,C.BOOK_SNAME,B.MAIN_BOOK,A.AC_CODE,A.IT_CODE,A.TAG_NO,A.VCH_SRNO,A.TBL_CODE,'I','+',1,A.ITM_PCS,A.ITM_GWT,A.ITM_NWT,A.ITM_TOUCH,0,A.ITM_FINE,A.ITM_RATE,A.ITM_AMT,A.LBR_RATE,A.LBR_AMT,A.OTH_AMT,A.ITM_MRP,A.NET_AMT,A.KR_NET_WT,A.KR_TOUCH,A.KR_WEST_PRC,A.KR_FINE,0,0,0,'',A.VCH_TIME,A.MAIN_USER,'A',A.DESIGN_NO,A.ITM_SIZE,'',A.ITM_GHT_PRC,'',0`,
  },
  {
    id: 'tag-short',
    area: 'sales',
    desktop: 'Ac_Stock.cs:128 Sale_Stk SR_NO 7: tag weight above the sold weight',
    table: 'SL_DETL',
    books: ['SALES', 'B2B SALES'],
    inout: 'O',
    where: ['A.TAG_GWT<>0', '((A.ITM_GWT+A.ITM_NWT)-(A.TAG_GWT+A.TAG_NWT))<0'],
    when: (s) => !isTypeP(s) && s.slTagWtDiff,
    select: `A.CO_CODE,A.LC_CODE,A.CO_YEAR,A.CO_BOOK,A.VCH_NO,7,A.SR_NO,A.VCH_DATE,A.VCH_DATE,B.BOOK_SNAME,B.MAIN_BOOK,A.AC_CODE,A.IT_CODE,A.TAG_NO,111,A.TBL_CODE,'O','-',0,0,A.TAG_GWT-A.ITM_GWT,A.TAG_NWT-A.ITM_NWT,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,'',A.VCH_TIME,A.MAIN_USER,coalesce(nullif(btrim(B.DATA_TYPE),''),'A'),A.DESIGN_NO,A.ITM_SIZE,'',A.ITM_GHT_PRC,'',0`,
  },
  {
    id: 'tag-over',
    area: 'sales',
    desktop: 'Ac_Stock.cs:130 Sale_Stk SR_NO 8: sold weight above the tag weight',
    table: 'SL_DETL',
    books: ['SALES', 'B2B SALES'],
    inout: 'O',
    where: ['A.TAG_GWT<>0', '((A.ITM_GWT+A.ITM_NWT)-(A.TAG_GWT+A.TAG_NWT))>0'],
    when: (s) => !isTypeP(s) && s.slTagWtDiff,
    select: `A.CO_CODE,A.LC_CODE,A.CO_YEAR,A.CO_BOOK,A.VCH_NO,8,A.SR_NO,A.VCH_DATE,A.VCH_DATE,B.BOOK_SNAME,B.MAIN_BOOK,A.AC_CODE,A.IT_CODE,A.TAG_NO,222,'','I','+',0,0,A.ITM_GWT-A.TAG_GWT,A.ITM_NWT-A.TAG_NWT,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,'',A.VCH_TIME,A.MAIN_USER,coalesce(nullif(btrim(B.DATA_TYPE),''),'A'),A.DESIGN_NO,A.ITM_SIZE,'',A.ITM_GHT_PRC,'',0`,
  },
  {
    id: 'untagged',
    area: 'purchase',
    desktop: 'Ac_Stock.cs:141 Purc_Stk SR_NO 1: PR_DETL line with stock',
    table: 'PR_DETL',
    books: ['PURCHASE', 'TAG PURCHASE', 'B2B PURC'],
    inout: 'I',
    where: ["A.WITH_STOCK='Y'"],
    select: `A.CO_CODE,A.LC_CODE,A.CO_YEAR,A.CO_BOOK,A.VCH_NO,1,A.SR_NO,A.VCH_DATE,A.VCH_DATE,B.BOOK_SNAME,B.MAIN_BOOK,A.AC_CODE,A.IT_CODE,'N',0,A.TBL_CODE,'P','+',1,A.ITM_PCS-coalesce(A.FINE_CUT_PCS,0),A.ITM_GWT-coalesce(A.FINE_CUT_GWT,0),A.ITM_NWT-coalesce(A.FINE_CUT_NWT,0),A.ITM_TOUCH,A.ITM_WEST_PRC,A.ITM_FINE-coalesce(A.FINE_CUT_FINE,0),A.ITM_RATE,A.ITM_AMT,A.LBR_RATE,A.LBR_AMT,A.OTH_AMT,0,A.NET_AMT,A.ITM_NWT,A.ITM_TOUCH,A.ITM_WEST_PRC,A.ITM_FINE,0,0,CASE WHEN A.RATE_TYPE = 'P' THEN A.NET_AMT ELSE 0 END,'',A.VCH_TIME,A.MAIN_USER,coalesce(nullif(btrim(B.DATA_TYPE),''),'A'),A.DESIGN_NO,'','',A.ITM_GHT_PRC,A.ITM_LOT,0`,
  },
  {
    id: 'tag',
    area: 'purchase',
    desktop: 'Ac_Stock.cs:143 Purc_Stk SR_NO 2: one IN row per purchased tag (BAR_DETL)',
    table: 'BAR_DETL',
    books: ['PURCHASE', 'TAG PURCHASE', 'B2B PURC'],
    inout: 'I',
    select: `A.CO_CODE,A.LC_CODE,A.CO_YEAR,A.CO_BOOK,A.VCH_NO,2,A.SR_NO,A.VCH_DATE,A.VCH_DATE,B.BOOK_SNAME,B.MAIN_BOOK,A.AC_CODE,A.IT_CODE,A.TAG_NO,A.VCH_SRNO,A.TBL_CODE,'P','+',1,A.ITM_PCS,A.ITM_GWT,A.ITM_NWT,CASE WHEN A.ITM_TOUCH = 0 THEN A.KR_TOUCH ELSE A.ITM_TOUCH END,CASE WHEN A.ITM_TOUCH = 0 THEN A.KR_WEST_PRC ELSE A.ITM_WEST_PRC END,CASE WHEN A.ITM_TOUCH = 0 THEN A.KR_FINE ELSE A.ITM_FINE END,A.ITM_RATE,A.ITM_AMT,A.LBR_RATE,A.LBR_AMT,A.OTH_AMT,A.ITM_MRP,0,A.KR_NET_WT,A.KR_TOUCH,A.KR_WEST_PRC,A.KR_FINE,A.KR_LBR_AMT,A.KR_OTH_AMT,A.KR_COST,'',A.VCH_TIME,A.MAIN_USER,A.DATA_TYPE,A.DESIGN_NO,A.ITM_SIZE,'',A.ITM_GHT_PRC,'',0`,
  },
  {
    id: 'issue',
    area: 'wholesale',
    desktop: 'Ac_Stock.cs:154 Wh_Sale_Stk SR_NO 1: RATE_CUT_ISU line goes out',
    table: 'RATE_CUT_ISU',
    books: ['WH SALES', 'RATE CUT', 'VP PARCEL', 'BUL WH SALE', 'TOUR SALES'],
    inout: 'O',
    select: (S) =>
      `A.CO_CODE,A.LC_CODE,A.CO_YEAR,A.CO_BOOK,A.VCH_NO,1,A.SR_NO,A.VCH_DATE,A.VCH_DATE,B.BOOK_SNAME,B.MAIN_BOOK,A.AC_CODE,A.IT_CODE,A.TAG_NO,A.VCH_SRNO,A.TBL_CODE,'S','-',1,A.ITM_PCS,A.ITM_GWT,CASE WHEN A.IT_CODE IN ('OG','OS') THEN ${S.oldMetalNet} ELSE A.ITM_NWT END,A.ITM_TOUCH,A.ITM_WEST_PRC,A.ITM_FINE,A.ITM_RATE,A.ITM_AMT,A.LBR_RATE,A.LBR_AMT,A.OTH_AMT,A.ITM_MRP,A.NET_AMT,A.KR_NET_WT,A.KR_TOUCH,A.KR_WEST_PRC,A.KR_FINE,0,0,A.TAG_COST,A.EMP_CODE,A.VCH_TIME,substr(A.MAIN_USER,1,15),coalesce(nullif(btrim(B.DATA_TYPE),''),'A'),A.DESIGN_NO,A.ITM_SIZE,A.ITM_REMARK,0,A.ITM_LOT,0`,
  },
  {
    id: 'receive',
    area: 'wholesale',
    desktop: 'Ac_Stock.cs:156 Wh_Sale_Stk SR_NO 2: RATE_CUT_REC line comes in',
    table: 'RATE_CUT_REC',
    books: ['WH SALES', 'RATE CUT', 'VP PARCEL', 'BUL WH SALE', 'TOUR SALES'],
    inout: 'O',
    select: (S) =>
      `A.CO_CODE,A.LC_CODE,A.CO_YEAR,A.CO_BOOK,A.VCH_NO,2,A.SR_NO,A.VCH_DATE,A.VCH_DATE,B.BOOK_SNAME,B.MAIN_BOOK,A.AC_CODE,A.IT_CODE,'N',0,A.TBL_CODE,'P','+',1,A.ITM_PCS,A.ITM_GWT,CASE WHEN A.IT_CODE IN ('OG','OS') THEN ${S.oldMetalNet} ELSE A.ITM_NWT END,A.ITM_TOUCH,A.ITM_WEST_PRC,A.ITM_FINE,A.ITM_RATE,A.ITM_AMT,A.LBR_RATE,A.LBR_AMT,A.OTH_AMT,0,A.NET_AMT,A.ITM_NWT,A.ITM_TOUCH,A.ITM_WEST_PRC,A.ITM_FINE,0,0,0,A.EMP_CODE,A.VCH_TIME,A.MAIN_USER,coalesce(nullif(btrim(B.DATA_TYPE),''),'A'),A.DESIGN_NO,A.ITM_SIZE,A.ITM_REMARK,0,'',0`,
  },
  {
    id: 'approval-back',
    area: 'wholesale',
    desktop: 'Ac_Stock.cs:160 Wh_Sale_Stk SR_NO 7: line billed from an Approval Isu comes back in',
    table: 'RATE_CUT_ISU',
    books: ['WH SALES', 'RATE CUT'],
    inout: 'O',
    where: ["rtrim(coalesce(A.ISU_NO,''))<>''"],
    select: `A.CO_CODE,A.LC_CODE,A.CO_YEAR,A.CO_BOOK,A.VCH_NO,7,A.SR_NO,A.VCH_DATE,A.VCH_DATE,'APRTN',B.MAIN_BOOK,A.AC_CODE,A.IT_CODE,A.TAG_NO,A.VCH_SRNO,A.TBL_CODE,'I','+',1,A.ITM_PCS,A.ITM_GWT,A.ITM_NWT,A.ITM_TOUCH,A.ITM_WEST_PRC,A.ITM_FINE,A.ITM_RATE,A.ITM_AMT,A.LBR_RATE,A.LBR_AMT,A.OTH_AMT,A.ITM_MRP,A.NET_AMT,A.KR_NET_WT,A.KR_TOUCH,A.KR_WEST_PRC,A.KR_FINE,0,0,A.TAG_COST,'',A.VCH_TIME,A.MAIN_USER,'A',A.DESIGN_NO,A.ITM_SIZE,A.ITM_REMARK,0,A.ITM_LOT,0`,
  },
  {
    id: 'tour-untagged',
    area: 'wholesale',
    desktop: 'Ac_Stock.cs:165 Wh_Sale_Stk SR_NO 4: untagged tour sale line comes in',
    table: 'RATE_CUT_ISU',
    books: ['TOUR SALES'],
    inout: 'O',
    where: ["A.TAG_NO='N'"],
    select: (S) =>
      `A.CO_CODE,A.LC_CODE,A.CO_YEAR,A.CO_BOOK,A.VCH_NO,4,A.SR_NO,A.VCH_DATE,A.VCH_DATE,B.BOOK_SNAME,B.MAIN_BOOK,A.AC_CODE,A.IT_CODE,A.TAG_NO,A.VCH_SRNO,A.TBL_CODE,'I','+',1,A.ITM_PCS,A.ITM_GWT,CASE WHEN A.IT_CODE IN ('OG','OS') THEN ${S.oldMetalNet} ELSE A.ITM_NWT END,A.ITM_TOUCH,A.ITM_WEST_PRC,A.ITM_FINE,A.ITM_RATE,A.ITM_AMT,A.LBR_RATE,A.LBR_AMT,A.OTH_AMT,A.ITM_MRP,A.NET_AMT,A.KR_NET_WT,A.KR_TOUCH,A.KR_WEST_PRC,A.KR_FINE,0,0,A.TAG_COST,A.EMP_CODE,A.VCH_TIME,A.MAIN_USER,coalesce(nullif(btrim(B.DATA_TYPE),''),'A'),A.DESIGN_NO,A.ITM_SIZE,A.ITM_REMARK,0,'',0`,
  },
  {
    id: 'tag-short',
    area: 'wholesale',
    desktop: 'Ac_Stock.cs:170 Wh_Sale_Stk SR_NO 5: tag weight above the sold weight',
    table: 'RATE_CUT_ISU',
    books: ['WH SALES', 'RATE CUT', 'VP PARCEL', 'BUL WH SALE', 'TOUR SALES'],
    inout: 'O',
    where: ['A.TAG_GWT<>0', '((A.ITM_GWT+A.ITM_NWT)-(A.TAG_GWT+A.TAG_NWT))<0'],
    when: (s) => s.slTagWtDiff,
    select: `A.CO_CODE,A.LC_CODE,A.CO_YEAR,A.CO_BOOK,A.VCH_NO,5,A.SR_NO,A.VCH_DATE,A.VCH_DATE,B.BOOK_SNAME,B.MAIN_BOOK,A.AC_CODE,A.IT_CODE,A.TAG_NO,111,A.TBL_CODE,'O','-',0,0,round((A.TAG_GWT-A.ITM_GWT)::numeric,3),round((A.TAG_NWT-A.ITM_NWT)::numeric,3),0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,'',A.VCH_TIME,A.MAIN_USER,coalesce(nullif(btrim(B.DATA_TYPE),''),'A'),A.DESIGN_NO,A.ITM_SIZE,'',0,'',0`,
  },
  {
    id: 'tag-over',
    area: 'wholesale',
    desktop: 'Ac_Stock.cs:172 Wh_Sale_Stk SR_NO 6: sold weight above the tag weight',
    table: 'RATE_CUT_ISU',
    books: ['WH SALES', 'RATE CUT', 'VP PARCEL', 'BUL WH SALE', 'TOUR SALES'],
    inout: 'O',
    where: ['A.TAG_GWT<>0', '((A.ITM_GWT+A.ITM_NWT)-(A.TAG_GWT+A.TAG_NWT))>0'],
    when: (s) => s.slTagWtDiff,
    select: `A.CO_CODE,A.LC_CODE,A.CO_YEAR,A.CO_BOOK,A.VCH_NO,6,A.SR_NO,A.VCH_DATE,A.VCH_DATE,B.BOOK_SNAME,B.MAIN_BOOK,A.AC_CODE,A.IT_CODE,A.TAG_NO,222,'','I','+',0,0,round((A.ITM_GWT-A.TAG_GWT)::numeric,3),round((A.ITM_NWT-A.TAG_NWT)::numeric,3),0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,'',A.VCH_TIME,A.MAIN_USER,coalesce(nullif(btrim(B.DATA_TYPE),''),'A'),A.DESIGN_NO,A.ITM_SIZE,'',0,'',0`,
  },
  {
    id: 'untagged',
    area: 'wholesale-return',
    desktop: 'Ac_Stock.cs:184 Wh_Sale_Rtn_Stk SR_NO 1: untagged line comes in',
    table: 'RATE_CUT_REC',
    books: ['WH RTN'],
    inout: 'I',
    where: ["A.TAG_NO='N'"],
    select: (S) =>
      `A.CO_CODE,A.LC_CODE,A.CO_YEAR,A.CO_BOOK,A.VCH_NO,1,A.SR_NO,A.VCH_DATE,A.VCH_DATE,B.BOOK_SNAME,B.MAIN_BOOK,A.AC_CODE,A.IT_CODE,A.TAG_NO,A.VCH_SRNO,A.TBL_CODE,'I','+',1,A.ITM_PCS,A.ITM_GWT,CASE WHEN A.IT_CODE IN ('OG','OS') THEN ${S.oldMetalNet} ELSE A.ITM_NWT END,A.ITM_TOUCH,A.ITM_WEST_PRC,A.ITM_FINE,A.ITM_RATE,A.ITM_AMT,A.LBR_RATE,A.LBR_AMT,A.OTH_AMT,0,A.NET_AMT,A.ITM_NWT,A.ITM_TOUCH,A.ITM_WEST_PRC,A.ITM_FINE,0,0,0,A.EMP_CODE,A.VCH_TIME,A.MAIN_USER,coalesce(nullif(btrim(B.DATA_TYPE),''),'A'),A.DESIGN_NO,A.ITM_SIZE,A.ITM_REMARK,0,'',0`,
  },
  {
    id: 'tagged',
    area: 'wholesale-return',
    desktop: 'Ac_Stock.cs:186 Wh_Sale_Rtn_Stk SR_NO 2: tagged line comes in',
    table: 'RATE_CUT_REC',
    books: ['WH RTN'],
    inout: 'I',
    where: ["A.TAG_NO<>'N'"],
    select: (S) =>
      `A.CO_CODE,A.LC_CODE,A.CO_YEAR,A.CO_BOOK,A.VCH_NO,2,A.SR_NO,A.VCH_DATE,A.VCH_DATE,B.BOOK_SNAME,B.MAIN_BOOK,A.AC_CODE,A.IT_CODE,A.TAG_NO,A.VCH_SRNO,A.TBL_CODE,'I','+',1,A.ITM_PCS,A.ITM_GWT,CASE WHEN A.IT_CODE IN ('OG','OS') THEN ${S.oldMetalNet} ELSE A.ITM_NWT END,A.ITM_TOUCH,A.ITM_WEST_PRC,A.ITM_FINE,A.ITM_RATE,A.ITM_AMT,A.LBR_RATE,A.LBR_AMT,A.OTH_AMT,0,A.NET_AMT,A.KR_NWT,A.KR_TOUCH,A.KR_WEST_PRC,A.KR_FINE,A.KR_LBR_AMT,A.KR_OTH_AMT,A.KR_COST,A.EMP_CODE,A.VCH_TIME,A.MAIN_USER,coalesce(nullif(btrim(B.DATA_TYPE),''),'A'),A.DESIGN_NO,A.ITM_SIZE,A.ITM_REMARK,0,'',0`,
  },
  {
    id: 'sold-back',
    area: 'sales-return',
    desktop: 'Ac_Stock.cs:246 SaleReturn_Stk SR_NO 1: SL_DETL line goes out',
    table: 'SL_DETL',
    books: ['SALES RETURNE'],
    inout: 'I',
    select: `A.CO_CODE,A.LC_CODE,A.CO_YEAR,A.CO_BOOK,A.VCH_NO,1,A.SR_NO,A.VCH_DATE,A.VCH_DATE,B.BOOK_SNAME,B.MAIN_BOOK,A.AC_CODE,A.IT_CODE,A.TAG_NO,A.VCH_SRNO,A.TBL_CODE,'O','-',1,A.ITM_PCS,A.ITM_GWT,A.ITM_NWT,A.ITM_TOUCH,0,A.ITM_FINE,A.ITM_RATE,A.ITM_AMT,A.LBR_RATE,A.LBR_AMT,A.OTH_AMT,0,A.NET_AMT,A.KR_NET_WT,A.KR_TOUCH,A.KR_WEST_PRC,A.KR_FINE,0,0,0,A.EMP_CODE,A.VCH_TIME,A.MAIN_USER,coalesce(nullif(btrim(B.DATA_TYPE),''),'A'),A.DESIGN_NO,A.ITM_SIZE,'',A.ITM_GHT_PRC,'',0`,
  },
  {
    id: 'returned',
    area: 'sales-return',
    desktop: 'Ac_Stock.cs:248 SaleReturn_Stk SR_NO 2: SL_DETL_RTN line comes in',
    table: 'SL_DETL_RTN',
    books: ['SALES RETURNE'],
    inout: 'I',
    select: `A.CO_CODE,A.LC_CODE,A.CO_YEAR,A.CO_BOOK,A.VCH_NO,2,A.SR_NO,A.VCH_DATE,A.VCH_DATE,B.BOOK_SNAME,B.MAIN_BOOK,A.AC_CODE,A.IT_CODE,A.TAG_NO,A.VCH_SRNO,A.TBL_CODE,'I','+',1,A.ITM_PCS,A.ITM_GWT,A.ITM_NWT,A.ITM_TOUCH,A.ITM_WEST_PRC,A.ITM_FINE,A.ITM_RATE,A.ITM_AMT,A.LBR_RATE,A.LBR_AMT,A.OTH_AMT,0,A.NET_AMT,A.ITM_NWT,A.ITM_TOUCH,A.ITM_WEST_PRC,A.ITM_FINE,0,0,A.TAG_COST,A.EMP_CODE,A.VCH_TIME,A.MAIN_USER,A.DATA_TYPE,A.DESIGN_NO,A.ITM_SIZE,'',A.ITM_GHT_PRC,'',0`,
  },
  {
    id: 'line',
    area: 'purchase-return',
    desktop: 'Ac_Stock.cs:332 Purc_Rtn_Stk SR_NO 1: PR_DETL line goes out',
    table: 'PR_DETL',
    books: ['PURC RETURN'],
    inout: 'O',
    select: `A.CO_CODE,A.LC_CODE,A.CO_YEAR,A.CO_BOOK,A.VCH_NO,1,A.SR_NO,A.VCH_DATE,A.VCH_DATE,B.BOOK_SNAME,B.MAIN_BOOK,A.AC_CODE,A.IT_CODE,A.TAG_NO,A.VCH_SRNO,A.TBL_CODE,'O','-',1,A.ITM_PCS,A.ITM_GWT,A.ITM_NWT,A.ITM_TOUCH,A.ITM_WEST_PRC,A.ITM_FINE,A.ITM_RATE,A.ITM_AMT,A.LBR_RATE,A.LBR_AMT,A.OTH_AMT,0,A.NET_AMT,A.ITM_NWT,A.ITM_TOUCH,A.ITM_WEST_PRC,A.ITM_FINE,0,0,0,'',A.VCH_TIME,A.MAIN_USER,coalesce(nullif(btrim(B.DATA_TYPE),''),'A'),A.DESIGN_NO,A.ITM_SIZE,'',A.ITM_GHT_PRC,'',0`,
  },
  {
    id: 'returned-tag',
    area: 'order-cancel',
    desktop: 'Ac_Stock.cs:617 Ord_Adj_Stk SR_NO 1: BAR_CAN_DETL line comes in',
    table: 'BAR_CAN_DETL',
    books: ['ORDER CANCEL'],
    inout: 'I',
    select: `A.CO_CODE,A.LC_CODE,A.CO_YEAR,A.CO_BOOK,A.VCH_NO,1,A.SR_NO,A.VCH_DATE,A.VCH_DATE,B.BOOK_SNAME,B.MAIN_BOOK,A.AC_CODE,A.IT_CODE,A.TAG_NO,A.VCH_SRNO,A.TBL_CODE,'I','+',1,A.ITM_PCS,A.ITM_GWT,A.ITM_NWT,A.ITM_TOUCH,0,A.ITM_FINE,A.ITM_RATE,A.ITM_AMT,A.LBR_RATE,A.LBR_AMT,A.OTH_AMT,0,0,A.KR_NET_WT,A.KR_TOUCH,A.KR_WEST_PRC,A.KR_FINE,0,0,0,'',A.VCH_TIME,A.MAIN_USER,coalesce(nullif(btrim(B.DATA_TYPE),''),'A'),A.DESIGN_NO,A.ITM_SIZE,'',0,'',0`,
  },
  {
    id: 'tag',
    area: 'order-cancel',
    desktop: 'Ac_Stock.cs:619 Ord_Adj_Stk SR_NO 2: BAR_DETL tag comes in',
    table: 'BAR_DETL',
    books: ['ORDER CANCEL'],
    select: `A.CO_CODE,A.LC_CODE,A.CO_YEAR,A.CO_BOOK,A.VCH_NO,2,A.SR_NO,A.VCH_DATE,A.STK_DATE,B.BOOK_SNAME,B.MAIN_BOOK,A.AC_CODE,A.IT_CODE,A.TAG_NO,A.VCH_SRNO,A.TBL_CODE,'I','+',1,A.ITM_PCS,A.ITM_GWT,A.ITM_NWT,A.ITM_TOUCH,A.ITM_WEST_PRC,A.ITM_FINE,A.ITM_RATE,A.ITM_AMT,A.LBR_RATE,A.LBR_AMT,A.OTH_AMT,A.ITM_MRP,0,A.KR_NET_WT,A.KR_TOUCH,A.KR_WEST_PRC,A.KR_FINE,A.KR_LBR_AMT,A.KR_OTH_AMT,A.KR_COST,'',A.VCH_TIME,A.MAIN_USER,A.DATA_TYPE,A.DESIGN_NO,A.ITM_SIZE,'',A.ITM_GHT_PRC,'',0`,
  },
];

/** Each area keeps only the books a Lite menu opens; one with none left (Wholesale Return) is not a Lite area. */
export const STOCK_AREAS: readonly StockArea[] = DESKTOP_AREAS.flatMap((a) => {
  if (!a.books) return [a];
  const books = a.books.filter((b) => LITE_MAIN_BOOKS.has(b));
  return books.length ? [{ ...a, books }] : [];
});

/** The statements of the Lite books only. */
export const STOCK_STATEMENTS: readonly StockStatement[] = liteOnly(DESKTOP_STATEMENTS);
