import { lineFromTag } from './wholesalePicks';
import {
  blankLine,
  detailFromSaved,
  fineKey,
  type LineField,
  type VoucherLine,
} from './wholesaleVoucher';

/**
 * The Wh Sales helps and imports (TR_WH_SALE; API modules/sales/wholesaleLinks.ts): order-reserved tags on F1 in the
 * tag column (:10287-10343), the approval import behind Apr No and its "A" help (:16224, :16576-16900) with the
 * approval's own tags on F1 (:9902-10097), the quotation import behind "Q" (:17432-17960), and the party/item touch
 * master behind F1 on Touch, West % and Lbr Rate (:10345-10382).
 */

type Row = Record<string, unknown>;

export interface HelpColumn {
  key: string;
  label: string;
  numeric?: boolean;
  /** Decimal places for a numeric column (weights 3, money 2). */
  places?: number;
}

/** F1 on the tag column with no Apr No (TR_WH_SALE.cs:10295): OrdNoL, AcNameL, TagNoL, DesignNoL, ItNameL, ItCodeL, GrWtW, NetWtW, MrpR. */
export const ORDER_TAG_COLUMNS: HelpColumn[] = [
  { key: 'ordNo', label: 'OrdNo' },
  { key: 'partyName', label: 'AcName' },
  { key: 'tagNo', label: 'TagNo' },
  { key: 'designNo', label: 'DesignNo' },
  { key: 'itName', label: 'ItName' },
  { key: 'itCode', label: 'ItCode' },
  { key: 'grossWt', label: 'GrWt', numeric: true, places: 3 },
  { key: 'netWt', label: 'NetWt', numeric: true, places: 3 },
  { key: 'mrp', label: 'Mrp', numeric: true, places: 2 },
];

/** The "A" help (TR_WH_SALE.cs:16224): VchNoL, VchDateL, PartyNameL, TagQtyM, YearL, BookL. */
export const APPROVAL_COLUMNS: HelpColumn[] = [
  { key: 'vchNo', label: 'VchNo' },
  { key: 'vchDate', label: 'VchDate' },
  { key: 'partyName', label: 'PartyName' },
  { key: 'tagQty', label: 'TagQty', numeric: true },
  { key: 'year', label: 'Year' },
  { key: 'book', label: 'Book' },
];

/** AprTag (TR_WH_SALE.cs:9902): TagNoL, DesignNoL, ItNameL, ItCodeL, GrWtW, NetWtW, MrpR. */
export const APPROVAL_TAG_COLUMNS: HelpColumn[] = [
  { key: 'TAG_NO', label: 'TagNo' },
  { key: 'DESIGN_NO', label: 'DesignNo' },
  { key: 'IT_NAME', label: 'ItName' },
  { key: 'IT_CODE', label: 'ItCode' },
  { key: 'ITM_GWT', label: 'GrWt', numeric: true, places: 3 },
  { key: 'ITM_NWT', label: 'NetWt', numeric: true, places: 3 },
  { key: 'ITM_MRP', label: 'Mrp', numeric: true, places: 2 },
];

/** The "Q" help (TR_WH_SALE.cs:17440): VchNoL, VchDateL, BookL, PartyNameL, VchDescL, TotAmtR, TotFineL. */
export const QUOTATION_COLUMNS: HelpColumn[] = [
  { key: 'vchNo', label: 'VchNo' },
  { key: 'vchDate', label: 'VchDate' },
  { key: 'book', label: 'Book' },
  { key: 'partyName', label: 'PartyName' },
  { key: 'vchDesc', label: 'VchDesc' },
  { key: 'totAmt', label: 'TotAmt', numeric: true, places: 2 },
  { key: 'totFine', label: 'TotFine', numeric: true, places: 3 },
];

/** TR_WH_SALE.cs:16622, MsgBoxStyle 260 (Yes/No, No the default). */
export const APPROVAL_IMPORT_PROMPT = 'All Approval Tag In This Voucher Import?';
/** TR_WH_SALE.cs:10382. */
export const TOUCH_UPDATE_MESSAGE = 'Touch Update...';

/** The grid cells whose F1 saves the party-item default, and the TOUCH_MAST column each one sets. */
export const TOUCH_MASTER_CELLS: Partial<Record<LineField, 'touch' | 'west' | 'labour'>> = {
  touch: 'touch',
  westPct: 'west',
  lbrRate: 'labour',
};

export interface IssueRef {
  year: string;
  book: string;
  no: string;
  srno: string | number;
}

/** Cols 42/80/81/82 of the issue grid: the line's source (an order line or an approval line). */
export function withIssueRef(line: VoucherLine, ref: IssueRef): VoucherLine {
  return {
    ...line,
    issueYear: ref.year,
    issueBook: ref.book,
    issueNo: ref.no,
    issueSrno: String(ref.srno ?? ''),
  };
}

/**
 * One open approval line (the import's BAR_DETL-named row) as an issue-grid line carrying its source: F1 on the tag
 * column while Apr No is set (AprTag, TR_WH_SALE.cs:10042-10097), which copies no ghat and reads the tag's own BAR_IDTL
 * stones (:10113-10148) under the row's own col 62.
 */
export function lineFromApproval(row: Row): VoucherLine {
  return withIssueRef(lineFromTag({ ...row, ITM_GHT_WT: 0 }), {
    year: String(row.isuYear ?? ''),
    book: String(row.isuBook ?? ''),
    no: String(row.isuNo ?? ''),
    srno: Number(row.isuSrNo ?? 0),
  });
}

/**
 * One line of the "All Approval Tag In This Voucher Import?" import (tIsuNo_KeyDown): the approval line as above, plus
 * its ghat weight (ITM_GHT_WT into cols 19 and 73, :16785-16789; the ghat % col 18 stays blank), col 62 = the approval
 * line's OLD_SRNO (:16702) and its APR_IDTL rows as the line's own detail rows (:16904, :16943-17055), which the save
 * writes as they came (B144).
 */
export function lineFromApprovalImport(row: Row): VoucherLine {
  const line = lineFromApproval(row);
  const details = Array.isArray(row.details) ? (row.details as Row[]) : [];
  const imported: VoucherLine = {
    ...line,
    // The import takes the approval's own OthWt; only a picked tag works it out from its two weights.
    othWt: row.ITM_OTH_WT == null ? line.othWt : String(Number(row.ITM_OTH_WT) || ''),
    ghtPct: '',
    ghtWt: row.ITM_GHT_WT == null ? '' : String(row.ITM_GHT_WT),
    oldSrNo: Number(row.oldSrNo ?? 0) > 0 ? String(row.oldSrNo) : '',
    // Col 47 KrNwt = APR_DETL.KR_NET_WT (:16864).
    krNetWt: row.KR_NET_WT == null ? '' : String(row.KR_NET_WT),
    // B146: BagWt (:16757), Lbr% (:16836), KrTouch, KrWst%, KrFine (:16868-16876), hidden or shown (no row walk).
    bagWt: row.BAG_WT == null ? '' : String(row.BAG_WT),
    lbrPrc: row.LBR_PRC == null ? '' : String(row.LBR_PRC),
    krTouch: row.KR_TOUCH == null ? '' : String(row.KR_TOUCH),
    krWestPct: row.KR_WEST_PRC == null ? '' : String(row.KR_WEST_PRC),
    krFine: row.KR_FINE == null ? '' : String(row.KR_FINE),
    details: details.map(detailFromSaved),
    detailsCopied: true,
  };
  // The approval's ITM_FINE (col 26) was taken with this ghat: it stays until weight or purity is edited.
  if (imported.storedFine) imported.storedFineKey = fineKey(imported, 'issue');
  return imported;
}

/** tIsuNo_KeyDown answered Yes: the grid is cleared and refilled from the approval (:16633-16900), plus a spare row. */
export function approvalImportLines(rows: Row[]): VoucherLine[] {
  return [...rows.map(lineFromApprovalImport), blankLine()];
}

/** An order-reserved tag picked from F1: the tag's own figures (when the lookup found it) and the order as source. */
export function lineFromOrderTag(order: Row, tag: Row | undefined): VoucherLine {
  const base = tag
    ? lineFromTag(tag)
    : lineFromTag({
        TAG_NO: order.tagNo,
        VCH_SRNO: order.vchSrno,
        IT_CODE: order.itCode,
        IT_NAME: order.itName,
        DESIGN_NO: order.designNo,
        ITM_GWT: order.grossWt,
        ITM_NWT: order.netWt,
        ITM_MRP: order.mrp,
        source: 'TAG_STOCK',
      });
  return withIssueRef(base, {
    year: String(order.ordYear ?? ''),
    book: String(order.ordBook ?? ''),
    no: String(order.ordNo ?? ''),
    srno: Number(order.ordSrNo ?? 0),
  });
}

export function helpCell(row: Row, column: HelpColumn): string {
  const value = row[column.key];
  if (!column.numeric) return String(value ?? '');
  const n = Number(value ?? 0) || 0;
  return column.places == null ? String(n) : n.toFixed(column.places);
}
