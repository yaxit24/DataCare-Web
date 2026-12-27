/**
 * Rows of earlier years the desktop's Balance Transfer copies into the database of the next year. The web keeps every
 * year in one database and copies nothing (desktop-adaptations.md "Balance TrFr: open items in one database"), so a report
 * of the open year reads the year's own rows plus these. A voucher lies in its own year, so "up to the closing date" of the
 * desktop's selection is "of a year before the open one" here. Read-only SQL fragments; every value is a bound placeholder.
 */

/**
 * One EXISTS body: a row of `table` that closes the approval issue line `line` (BtmSchm.cs:3935-3949: APR RTN lines of
 * APR_DETL, SALES lines of SL_DETL and WH SALES lines of RATE_CUT_ISU name the issue line through ISU_YRCD, ISU_DBCD,
 * ISU_NO and ISU_SRNO = its CO_YEAR, CO_BOOK, VCH_NO and OLD_SRNO). `bound` limits the closing row, e.g. by date or year.
 */
export function approvalCloserSql(
  table: 'APR_DETL' | 'SL_DETL' | 'RATE_CUT_ISU',
  books: string,
  line: string,
  bound: (closer: string) => string,
): string {
  const r = 'closer';
  return `SELECT 1 FROM "${table}" ${r} WHERE ${r}."CO_CODE"=${line}."CO_CODE" AND ${r}."LC_CODE"=${line}."LC_CODE"
          AND ${r}."BOOK_NAME" IN (${books}) AND coalesce(${r}."ISU_NO",'') <> ''
          AND ${r}."ISU_YRCD"=${line}."CO_YEAR" AND ${r}."ISU_DBCD"=${line}."CO_BOOK" AND ${r}."ISU_NO"=${line}."VCH_NO"
          AND ${r}."ISU_SRNO"::numeric = NULLIF(${line}."OLD_SRNO"::text,'')::numeric
          AND ${bound(r)}`;
}

/** The three closing tables with the book families the carry reads. */
export const APPROVAL_CLOSERS = [
  ['APR_DETL', `'APR RTN'`],
  ['SL_DETL', `'SALES'`],
  ['RATE_CUT_ISU', `'WH SALES','RATE CUT'`],
] as const;

const closedInYears = (line: string, op: '<' | '<=' | '>' | '>=', year: string): string =>
  APPROVAL_CLOSERS.map(
    ([table, books]) =>
      `EXISTS (${approvalCloserSql(table, books, line, (r) => `${r}."CO_YEAR"${op}${year}`)})`,
  ).join(' OR ');

/**
 * B328: an approval issue line still out in the database of `year`. A return or a bill writes ISU_REC 'Y' in the database of
 * its own year only (TR_APR_ISU.cs:6414), so in a year already closed the line stays out for ever; here the one row is 'Y'
 * from that day on, and its closing rows tell the year. They are read only when a later year exists.
 */
export function approvalOutInYearSql(line: string, year: string): string {
  return `(${line}."ISU_REC"='N' OR (${line}."ISU_REC"='Y'
      AND EXISTS (SELECT 1 FROM "YEAR_MAST" later WHERE later."CO_YEAR">${year})
      AND (${closedInYears(line, '>', year)}) AND NOT (${closedInYears(line, '<=', year)})))`;
}

/**
 * An approval issue line the open year's database holds: one of the year, or one of an earlier year still out when that
 * year closed (Rtl_Approval, BtmSchm.cs:3963-3969: `MAIN_BOOK = 'APR ISU' AND ISU_REC = 'N'`, copied with its old
 * CO_YEAR). ISU_REC is the line's state today, so a line returned or sold in the open year or later was still out then:
 * it has a closing row of such a year and none of an earlier one.
 */
export function approvalOfYearSql(line: string, year: string): string {
  const closed = (op: '<' | '>=') => closedInYears(line, op, year);
  return `(${line}."CO_YEAR"=${year} OR (${line}."CO_YEAR"<${year}
      AND NOT (${closed('<')})
      AND (${line}."ISU_REC"='N' OR ${closed('>=')})))`;
}

/**
 * A sales order the open year's database holds: one of the year, or one of an earlier year whose advance was not used up
 * when that year closed (Rtl_Order, BtmSchm.cs:2944: the '+' rows of SL_ORD_ADJ less the others, money + gold + silver,
 * above 0; an order without an adjustment row sums to NULL and is not carried). It keeps its old CO_YEAR.
 */
export function orderOfYearSql(order: string, year: string): string {
  const amount = ['ORD_AMT', 'ORD_GOLD', 'ORD_SILVER']
    .map((c) => `coalesce(adv."${c}",0)`)
    .join('+');
  return `(${order}."CO_YEAR"=${year} OR (${order}."CO_YEAR"<${year}
      AND (SELECT sum(CASE WHEN adv."ORD_SIGN"='+' THEN ${amount} ELSE -(${amount}) END) FROM "SL_ORD_ADJ" adv
            WHERE adv."CO_CODE"=${order}."CO_CODE" AND adv."ORD_LC"=${order}."LC_CODE"
              AND adv."ORD_YRCD"=${order}."CO_YEAR" AND adv."ORD_DBCD"=${order}."CO_BOOK"
              AND adv."ORD_NO"=${order}."VCH_NO" AND adv."CO_YEAR"<${year}) > 0))`;
}
