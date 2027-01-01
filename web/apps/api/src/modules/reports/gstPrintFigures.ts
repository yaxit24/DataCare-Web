import { PRECISION, round } from '@datacare/core';

/**
 * The figures of the statutory GST prints, from TAX_DATA rows (RP_GST.cs:1758-2207): Gstr 1 (Gstr_1.RPT), Gstr 2
 * (Gstr_2.RPT) and Gstr 3 (GSTR_3.RPT). The layouts and their formulas are in web/apps/api/report-specs/Gstr_*.spec.json;
 * grouping and sort order are in extraction_output/rpt_xml/Gstr_*.xml (the spec JSON drops them), the number formats in
 * extraction_output/rpt_formats.json. One own change (B224: Gstr 2 Value Of Goods is NET_AMT, not the layout's TOT_AMT,
 * a WEB-CHANGE decided by the Mac on 1 Jan 2027). Gstr 3 (B225) prints what its file prints: outward first, every
 * figure positive, Balance Tax = inward - outward come from the file's sort and number formats. Pure, so they are
 * tested with hand-worked desktop figures.
 *
 * Amounts are summed as integer thousandths: TAX_DATA.TAX_AMT has three decimals, and the sums are shown at two.
 */
const AMT = PRECISION.amount;

export type GstPrintDoc = 'gstr1' | 'gstr2' | 'gstr3';

/** One TAX_DATA row with the columns of the joined tables the layouts read. */
export interface GstTaxRecord {
  /** The row's place in the table, which breaks ties the way the desktop's unsorted table does. */
  order: number;
  lcCode: string;
  coYear: string;
  coBook: string;
  vchNo: string;
  /** `YYYY-MM-DD`. */
  vchDate: string;
  taxCode: string;
  taxType: string;
  taxSign: string;
  taxPrc: string;
  netAmt: string;
  taxAmt: string;
  discAmt: string;
  totAmt: string;
  isrNo: string;
  partyName: string;
  billNo: string;
  /** BOOK_DATA.BOOK_SR_NAME. */
  bookSrName: string;
  acName: string;
  acGstNo: string;
  /** AC_MAST.AC_GST_TYPE: 'I' for an inter-state party. */
  acGstType: string;
  stateShort: string;
  stateCode: string;
}

/** A decimal text as integer thousandths, through the kernel's exact rounding (the float product is only fuzz). */
const milli = (text: string): number => round(round(text || 0, 3) * 1000, 0);
/** `|| 0` turns a negative zero into 0, which would otherwise print as "-0.00". */
const fromMilli = (value: number): number => round(value / 1000, AMT) || 0;
const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** The first row of a group wins for every field that is not a sum (the group header prints the first record). */
function first<T>(items: readonly T[]): T {
  return items[0] as T;
}

export interface GstBillRow {
  /** @VchNo: the bill's number as the layout builds it. */
  vchNo: string;
  date: string;
  party: string;
  /** Gstr_2 prints AC_MAST.AC_GSTNO in its own column; Gstr_1 has the caption without a field (see the print). */
  gstNo: string;
  /** @GrossVal of the group's first record. */
  goods: number;
  igstRate: number;
  igst: number;
  cgstRate: number;
  cgst: number;
  sgstRate: number;
  sgst: number;
  /** @TotAmt of the group's first record. */
  total: number;
  /** STATE_MAST.STATE_SHORT (Gstr 1) or STATE_CODE (Gstr 2). */
  state: string;
}

export interface GstBillTotals {
  /** RTotal1 and RTotal0: running totals "on change of group", so one value per bill group. */
  goods: number;
  igst: number;
  cgst: number;
  sgst: number;
  total: number;
}

export interface GstBillPrint {
  lines: GstBillRow[];
  totals: GstBillTotals;
}

interface Signs {
  /** The TAX_SIGN that keeps a figure positive: '+' for sales, '-' for purchases. */
  positive: string;
}

/** @VchGroup of the layouts. */
const vchGroup = (r: GstTaxRecord): string =>
  `${r.coYear}${r.coBook}${r.vchNo}${r.taxCode}${r.netAmt}${r.isrNo}`;

/**
 * Gstr_1 and Gstr_2: one printed line per bill group, the group being @VchGroup
 * (CO_YEAR + CO_BOOK + VCH_NO + TAX_CODE + NET_AMT + ISR_NO), the groups ordered by VCH_DATE then @VchGroup and the
 * records inside a group by VCH_NO. B425: the location is part of a bill here, which @VchGroup leaves out, so two
 * bills of two locations with one number, tax code and amount stay two lines (the desktop prints one, with the value of
 * the first and the tax of both). They stand in the order of their locations.
 *
 *   @CGST/@SGST/@IGST  the row's TAX_AMT when TAX_TYPE matches, negated unless TAX_SIGN is the positive sign
 *   @GrossVal          Gstr 1: NET_AMT - DISC_AMT on '+' rows, negated otherwise. Gstr 2: NET_AMT, negated on '+'
 *                      rows. B224 is our own WEB-CHANGE, decided by the Mac on 1 Jan 2027, not a copy of the lab's
 *                      picture: in the March Gstr_2.xml (:262-266) @GrossVal is the same formula as @TotAmt (signed
 *                      TOT_AMT), so the two columns would print one figure and Value Of Goods would carry the GST,
 *                      while Gstr 1 of the same month prints the value without tax
 *   @TotAmt            TOT_AMT with the same sign rule as @GrossVal's
 *   @IgstRate          TAX_PRC when TAX_TYPE is IGST;  @CgstRate and @SgstRate: TAX_PRC when @CGST + @SGST <> 0
 *   Group line         the first record's rates, goods value, total, party and state; Sum({@IGST},{@VchGroup}) etc.
 *   Grand total        Sum({@IGST}) over all rows; {#RTotal1} and {#RTotal0} add the first record of each group once
 */
export function assembleBills(
  doc: 'gstr1' | 'gstr2',
  records: readonly GstTaxRecord[],
): GstBillPrint {
  const signs: Signs = { positive: doc === 'gstr1' ? '+' : '-' };
  const signed = (record: GstTaxRecord, value: number): number =>
    record.taxSign === signs.positive ? value : -value;
  const taxOf = (record: GstTaxRecord, type: string): number =>
    record.taxType === type ? signed(record, milli(record.taxAmt)) : 0;
  const goodsOf = (record: GstTaxRecord): number =>
    doc === 'gstr1'
      ? signed(record, milli(record.netAmt) - milli(record.discAmt))
      : signed(record, milli(record.netAmt));
  const totalOf = (record: GstTaxRecord): number => signed(record, milli(record.totAmt));

  const groups = new Map<string, GstTaxRecord[]>();
  for (const record of records) {
    const key = `${vchGroup(record)}|${record.lcCode}`;
    const group = groups.get(key);
    if (group) group.push(record);
    else groups.set(key, [record]);
  }
  const ordered = [...groups.values()]
    .map((group) => ({
      key: vchGroup(first(group)),
      group: [...group].sort((a, b) => compareText(a.vchNo, b.vchNo) || a.order - b.order),
    }))
    .sort(
      (a, b) =>
        compareText(first(a.group).vchDate, first(b.group).vchDate) ||
        compareText(a.key, b.key) ||
        compareText(first(a.group).lcCode, first(b.group).lcCode),
    );

  const totals = { goods: 0, igst: 0, cgst: 0, sgst: 0, total: 0 };
  const lines = ordered.map(({ group }): GstBillRow => {
    const head = first(group);
    const sum = (type: string) => group.reduce((acc, record) => acc + taxOf(record, type), 0);
    const igst = sum('IGST');
    const cgst = sum('CGST');
    const sgst = sum('SGST');
    // The rates read the first record: @CgstRate and @SgstRate are TAX_PRC when its own CGST + SGST is not zero.
    const ownCgstSgst = taxOf(head, 'CGST') + taxOf(head, 'SGST');
    const prc = Number(head.taxPrc || 0);
    totals.goods += goodsOf(head);
    totals.total += totalOf(head);
    for (const record of group) {
      totals.igst += taxOf(record, 'IGST');
      totals.cgst += taxOf(record, 'CGST');
      totals.sgst += taxOf(record, 'SGST');
    }
    return {
      vchNo:
        doc === 'gstr2' && head.billNo !== '' && head.coBook !== '220'
          ? head.billNo
          : `${head.bookSrName}-${head.vchNo}`,
      date: head.vchDate,
      party: head.partyName === '' ? head.acName : head.partyName,
      gstNo: head.acGstNo,
      goods: fromMilli(goodsOf(head)),
      igstRate: head.taxType === 'IGST' ? prc : 0,
      igst: fromMilli(igst),
      cgstRate: ownCgstSgst !== 0 ? prc : 0,
      cgst: fromMilli(cgst),
      sgstRate: ownCgstSgst !== 0 ? prc : 0,
      sgst: fromMilli(sgst),
      total: fromMilli(totalOf(head)),
      state: doc === 'gstr1' ? head.stateShort : head.stateCode,
    };
  });
  return {
    lines,
    totals: {
      goods: fromMilli(totals.goods),
      igst: fromMilli(totals.igst),
      cgst: fromMilli(totals.cgst),
      sgst: fromMilli(totals.sgst),
      total: fromMilli(totals.total),
    },
  };
}

export interface GstSummaryLine {
  /** @SrNo: counts the party-type groups in the order they print, across the whole report. */
  srNo: number;
  /** GroupName({@PartyType}). */
  name: string;
  taxable: number;
  igst: number;
  cgst: number;
  sgst: number;
}

export interface GstSupplySet {
  /** @TaxTypeName: the heading of the supplies set. */
  caption: string;
  lines: GstSummaryLine[];
  /** Sum(.., {@TaxInOutGroup}): the set's own total. */
  taxable: number;
  igst: number;
  cgst: number;
  sgst: number;
}

export interface GstReturnPrint {
  sets: GstSupplySet[];
  /** Outward minus inward, per column: the footer prints Payable Tax from zero up and Balance Tax from zero down. */
  net: { taxable: number; igst: number; cgst: number; sgst: number };
}

/** @PartyType (GSTR_3.RPT): the inter/intra-state and registered/consumer class of the party. */
export function partyType(record: Pick<GstTaxRecord, 'acGstType' | 'acGstNo'>): string {
  const registered = record.acGstNo !== '';
  if (record.acGstType === 'I')
    return registered ? 'Inter State Registered Taxpayer' : 'Inter State Consumers';
  return registered ? 'Intra State Registered Taxpayer' : 'Intra State Consumers';
}

/**
 * GSTR_3.RPT as it prints (B225, WIN2-BATCH-10 #c7-13; the lab's installed file is the March file): the outward
 * supplies of GSTR - 1 first, then the inward supplies of GSTR - 2, every figure positive on both sides. The file's
 * formulas negate the inward rows, but every printed sum is NotNegative (or suppressed below / above zero in the
 * footer), and its descending TAX_SIGN group sort puts '+' first in the Windows word sort, where '-' ranks below '+'
 * (Gstr_3.xml:203, :225-254; rpt_formats.json:1268-1288). TAX_SIGN is the direction: '+' rows are outward, every
 * other sign inward, so a sales return (S, '-') counts with the inward supplies and a purchase return (P, '+') with
 * the outward ones, as the layouts' TAX_SIGN grouping puts them. @GrossVal counts NET_AMT once per bill, on its SGST
 * or IGST row. `net` is outward minus inward per column; Balance Tax on the print is its negation (inward - outward).
 */
export function assembleReturn(records: readonly GstTaxRecord[]): GstReturnPrint {
  const taxOf = (record: GstTaxRecord, type: string): number =>
    record.taxType === type ? milli(record.taxAmt) : 0;
  const taxableOf = (record: GstTaxRecord): number =>
    record.taxType === 'SGST' || record.taxType === 'IGST' ? milli(record.netAmt) : 0;
  const figures = (rows: readonly GstTaxRecord[]) => ({
    taxable: rows.reduce((acc, record) => acc + taxableOf(record), 0),
    igst: rows.reduce((acc, record) => acc + taxOf(record, 'IGST'), 0),
    cgst: rows.reduce((acc, record) => acc + taxOf(record, 'CGST'), 0),
    sgst: rows.reduce((acc, record) => acc + taxOf(record, 'SGST'), 0),
  });
  const shown = (value: { taxable: number; igst: number; cgst: number; sgst: number }) => ({
    taxable: fromMilli(value.taxable),
    igst: fromMilli(value.igst),
    cgst: fromMilli(value.cgst),
    sgst: fromMilli(value.sgst),
  });

  const outward = records.filter((record) => record.taxSign === '+');
  const inward = records.filter((record) => record.taxSign !== '+');
  let srNo = 0;
  const setOf = (rows: readonly GstTaxRecord[], caption: string): GstSupplySet => {
    const byParty = new Map<string, GstTaxRecord[]>();
    for (const record of rows) {
      const type = partyType(record);
      const group = byParty.get(type);
      if (group) group.push(record);
      else byParty.set(type, [record]);
    }
    const lines = [...byParty.entries()]
      .sort(([a], [b]) => compareText(b, a))
      .map(([name, group]): GstSummaryLine => {
        srNo += 1;
        return { srNo, name, ...shown(figures(group)) };
      });
    return { caption, lines, ...shown(figures(rows)) };
  };
  const sets: GstSupplySet[] = [];
  if (outward.length) sets.push(setOf(outward, 'Detail Of Outward Supplies From GSTR - 1'));
  if (inward.length) sets.push(setOf(inward, 'Detail Of Inward Supplies From GSTR - 2'));
  const out = figures(outward);
  const inFigures = figures(inward);
  return {
    sets,
    net: shown({
      taxable: out.taxable - inFigures.taxable,
      igst: out.igst - inFigures.igst,
      cgst: out.cgst - inFigures.cgst,
      sgst: out.sgst - inFigures.sgst,
    }),
  };
}
