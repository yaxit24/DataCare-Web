/**
 * Shared types of the RP_ALL report engine (WP-11).
 *
 * The desktop `RP_ALL` form (unified/src/csharp/DataCareNext/RP_ALL.cs) serves several Report-tab menus
 * with one screen: the menu caption picks a button panel (RP_ALL.cs:6658-6707), each button builds a
 * Crystal record-selection formula from the shared selectors and opens a named `.rpt` template, and the
 * template does the grouping, the column layout and the totals. The web engine splits that into:
 *
 *   selection (branch + mode)  →  adapter: parameterised read-only SQL  →  flat records
 *   records + layout           →  engine (pure): sort, group, rows, count-once totals
 *
 * so every branch (Sales first; Purchase, Approval and Order later) supplies only its layouts and its
 * query, and the grouping, totalling and formatting rules are written and tested once.
 */

/** The menu captions RP_ALL serves (RP_ALL.cs:6676-6770). Sales, Purchase, Order and Approval adapters exist. */
export type RpAllBranch = 'sales' | 'purchase' | 'order' | 'approval';

/** Kind of a cell: decides precision, alignment and how a total is rounded. */
export type RpAllColumnKind = 'text' | 'date' | 'money' | 'weight' | 'pcs' | 'rate';

/**
 * The record level a value belongs to. A Crystal record set joins header → line → sub-line, so a header
 * value repeats on every line record and a line value on every sub-line record. Each value is counted once
 * per distinct key of its own level (see `RpAllLayout.keys`).
 */
export type RpAllLevel = 'voucher' | 'line' | 'sub';

/** A primitive record value as the adapter returns it (numbers already parsed, dates as ISO yyyy-mm-dd). */
export type RpAllValue = string | number | null;
export type RpAllRecord = Readonly<Record<string, RpAllValue>>;

export interface RpAllColumn {
  /** Key into the record. */
  key: string;
  /** Desktop caption (template text object; `captionSource` says when it is derived instead). */
  caption: string;
  kind: RpAllColumnKind;
  level: RpAllLevel;
  /** True when the template prints a total of this column. */
  total?: boolean;
  /** 'template' = a text object of the .rpt; 'field' = no caption printed, named from the bound field. */
  captionSource?: 'template' | 'field';
  /**
   * Header a screen prints for the column slot this column sits in. Columns of different levels that share a
   * slot (a voucher's Pcs total and a line's Pcs) print under one header, as the template's bands share x-positions.
   * Defaults to the caption.
   */
  slot?: string;
  /**
   * What a printed zero shows in each kind of band, where the template's field format does not print `0.00`
   * (U270): Crystal's "show zero values as" format is per field and the extracted .rpt XML does not record it, so the
   * values come from the Lite desktop prints (WIN2-QA-3 Q5-02). `row` = detail rows, `header` = a group band that
   * prints its sums in the header, `footer` = a group footer's sums, `grand` = the report footer. A band left out
   * prints the number.
   */
  zeroText?: Readonly<Partial<Record<RpAllBand, string>>>;
  /** The value the template does not print: EnableSuppress of the field (a stock tag without a number, TAG_NO = 'N'). */
  hiddenValue?: string;
  /** A date column the template prints dd/MM/yy (SalesItem `01/12/23`, WIN2-QA-3 Q5-02) instead of dd/MM/yyyy. */
  shortYear?: boolean;
}

/** The band a printed value sits in (see `RpAllColumn.zeroText`). */
export type RpAllBand = 'row' | 'header' | 'footer' | 'grand';

export interface RpAllGroupLevel {
  /** Record key the template groups on (Crystal `Group ConditionField`). */
  key: string;
  /** Record keys joined with ' ' to label the group header (for example book code + book name). */
  labelKeys: readonly string[];
  /**
   * Whether the template prints sums for this group, and where: 'header' (summary in the group header,
   * as SalesItem does), 'footer' ("DATE TOTAL :"), or 'none' (header only; footer sections suppressed).
   */
  subtotal: 'header' | 'footer' | 'none';
  /** Caption printed beside a footer subtotal, verbatim. */
  subtotalCaption?: string;
  /**
   * The footer prints the group's own label before the caption (WhSalesIsuRec.xml Section9: `{@ItemType}` then
   * "Total :"; WhSalesEmp.xml Section17: `{@EmpName}` alone). The engine records the result on the group.
   */
  captionFromLabel?: boolean;
  /** The group header section is suppressed (Crystal EnableSuppress): no band line precedes the rows. */
  headerSuppressed?: boolean;
  /**
   * The header band prints its label fields in their own columns, under the column captions, instead of as one
   * label text (OrdAdvAdj @OrdGroup header: VCH_NO, VCH_DATE, AC_NAME under Order No / Order Date / Name, U269).
   * The engine then records the formatted cells on the group and leaves its label blank.
   */
  labelInColumns?: boolean;
  /** Keep the label's fields one by one for the print, which gives each its own place (WhSalesEmp.xml Section6). */
  labelFields?: boolean;
  /** Map raw key values to a printed label (Crystal formula such as @ItemType). */
  labelMap?: Readonly<Record<string, string>>;
  labelDefault?: string;
  /**
   * Conditional footer suppression (Crystal `EnableSuppress`, e.g. AprPan.xml:936
   * `Sum ({@PanPcs}, {@Group}) = 0`). Suppression hides the band and never removes its records or totals.
   */
  footerSuppressedWhen?: (records: readonly RpAllRecord[]) => boolean;
  /**
   * Total a column from another record key in this band's sums: column key → record key. AcPurcSummRpt prints
   * the Party Total from the in/out-signed fields ({@Pcs}, {@NetAmt}) while the lines print the raw fields.
   */
  totalKeys?: Readonly<Record<string, string>>;
}

/** One record-sort key; groups are always sorted ascending first, in group order (Crystal GroupSortField). */
export interface RpAllSortKey {
  key: string;
}

export interface RpAllLayout {
  /** Crystal template the desktop opens, without extension. */
  template: string;
  /** Title prefix the desktop passes as RptTitel ("Sales Report" → "Sales Report From d To d"). */
  titlePrefix: string;
  columns: readonly RpAllColumn[];
  groups: readonly RpAllGroupLevel[];
  /** Record sort fields applied after the group keys (Crystal RecordSortField). */
  sort: readonly RpAllSortKey[];
  /** Record keys identifying a voucher, a line and a sub-line, for count-once totals and row emission. */
  keys: { voucher: readonly string[]; line?: readonly string[]; sub?: readonly string[] };
  /** Which levels print as rows (a suppressed band is left out). */
  rowLevels: readonly RpAllLevel[];
  /** Whether the template prints a report-footer (grand total) band. */
  grandTotal: boolean;
  /** As `RpAllGroupLevel.totalKeys`, for the grand total band. */
  grandTotalKeys?: Readonly<Record<string, string>>;
  /** The columns the report footer sums, where it prints fewer than the group footers do (PurcItem Section11). */
  grandTotalColumns?: readonly string[];
  /**
   * The voucher band is the group header, so it prints once per group, with the first voucher's figures, even when two
   * vouchers share the group's key (OrdDetlRpt groups on VCH_NO alone).
   */
  voucherRowPerGroup?: boolean;
  /**
   * Print each voucher's own band after its last line instead of before its first (AcPurcRpt prints the
   * voucher sums in the group footer, AcPurcSummRpt in the group header).
   */
  voucherRowAfter?: boolean;
  /** Caption of the grand-total band, verbatim, when the template prints one. */
  grandTotalCaption?: string;
  /**
   * Conditional band suppression (Crystal `EnableSuppress` condition formula): a row of that level is not
   * printed when the predicate holds. Suppression never changes a total, exactly as in Crystal.
   */
  suppress?: Partial<Record<RpAllLevel, (record: RpAllRecord) => boolean>>;
}

export interface RpAllRow {
  level: RpAllLevel;
  /** Group key values from the outermost group inwards. */
  groupPath: string[];
  /** Voucher key values (joined with '|'), for drill-down to the voucher. */
  voucherKey: string;
  cells: Record<string, RpAllValue>;
}

export interface RpAllGroup {
  depth: number;
  key: string;
  label: string;
  groupPath: string[];
  rowCount: number;
  /** Effective subtotal placement after conditional suppression (a suppressed footer becomes 'none'). */
  subtotal: 'header' | 'footer' | 'none';
  totals: Record<string, number>;
  /** Footer caption of this band when its level prints the label in the footer (`captionFromLabel`). */
  caption?: string;
  /** Formatted label fields of a `labelInColumns` band, by column key. */
  cells?: Record<string, string>;
  /** Formatted label fields of a `labelFields` band; the print only. */
  fields?: Record<string, string>;
}

export interface RpAllEngineResult {
  rows: RpAllRow[];
  groups: RpAllGroup[];
  totals: Record<string, number>;
  voucherCount: number;
}
