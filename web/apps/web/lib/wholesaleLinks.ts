import { blankLine, lineFromTag, type LineField, type VoucherLine } from './wholesaleVoucher';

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

/** One open approval line (the import's BAR_DETL-named row) as an issue-grid line carrying its source. */
export function lineFromApproval(row: Row): VoucherLine {
  return withIssueRef(lineFromTag(row), {
    year: String(row.isuYear ?? ''),
    book: String(row.isuBook ?? ''),
    no: String(row.isuNo ?? ''),
    srno: Number(row.isuSrNo ?? 0),
  });
}

/** tIsuNo_KeyDown answered Yes: the grid is cleared and refilled from the approval (:16633-16900), plus a spare row. */
export function approvalImportLines(rows: Row[]): VoucherLine[] {
  return [...rows.map(lineFromApproval), blankLine()];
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
