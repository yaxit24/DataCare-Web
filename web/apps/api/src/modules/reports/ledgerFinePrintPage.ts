import { crystalPage, fieldsOf, headingOf, type HalfLine } from './crystalPage.js';
import {
  dmy,
  voucherKey,
  type FinePrintResult,
  type FinePrintRow,
  type FinePrintStone,
} from './ledgerFinePrints.js';
import { closingFields, halvesHeading, openingFields } from './ledgerHalvesPage.js';
import { acLabel, cmp, groupBy, halfClosings, hzHtml } from './ledgerSummPrint.js';
import { LIST_FORMS } from './listForms.js';

/**
 * The printed pages of Gold, Silver and JmaUdr with "Vch Summ" off, drawn from their Crystal files
 * (extraction_output/rpt_xml/JmUdFineHz.xml, JmUdFineSlHz.xml, JmUdFine.xml, JmUdFineSl.xml, JmUdAmt.xml; G342):
 *
 *   JmUdFineHz / JmUdFineSlHz   question Yes: the Jma and the Udr half, as in the voucher-wise summaries.
 *   JmUdFine / JmUdFineSl       question No: one table, day by day, each day with its Issue and Receive totals.
 *   JmUdAmt                     JmaUdr: the credits (JamaRpt) beside the debits (UdharRpt).
 */

const sum = <T>(rows: readonly T[], g: (r: T) => number): number =>
  rows.reduce((t, r) => t + g(r), 0);

/** Yes: @ItDesc and @AcName of the Gold file read the text of the row first ('RATE CUT', 'INT FINE'), the Silver file only the account and the item. */
function halves(r: FinePrintResult): string {
  const gold = r.report === 'JmUdFineHz';
  return hzHtml({
    kind: gold ? 'gold' : 'silver',
    report: r.report,
    question: r.question ?? '',
    company: r.company,
    title: r.title,
    parameters: r.parameters,
    period: r.period,
    dataType: r.dataType,
    account: r.account,
    opening: r.opening,
    closing: r.closing,
    rows: r.rows.map((x, ord) => ({
      ...x,
      ord,
      gi: x.section,
      acName: x.label,
      ldName: (gold && x.label) || x.ldName,
      itDesc: (gold && x.itDesc) || x.itName,
      itemType: gold ? 'G' : 'S',
      rate: x.othAmt || x.rate, // @Rate_OthAmt
    })),
  });
}

/** @ItemKey puts year, book, voucher and the number of the source in the order of their text ("10.00" before "2.00"). */
const byItemKey = (a: FinePrintRow, b: FinePrintRow): number =>
  cmp(a.date, b.date) ||
  cmp(a.lcCode, b.lcCode) ||
  cmp(a.coYear, b.coYear) ||
  cmp(a.coBook, b.coBook) ||
  cmp(a.vchNo, b.vchNo) ||
  cmp(`${a.section}.00`, `${b.section}.00`);

/**
 * No: a line for every row. Not copied from the file (desktop-adaptations.md): one line for two legs of a voucher with the
 * same key, whose second amount is then missing in the totals; the stones of a bill under each of its lines; and, in the
 * Gold file, the labour total as the closing Cr fine (@FilneCrTot reads #RTotal5, the Silver file #RTotal15).
 */
function dayByDay(r: FinePrintResult): string {
  const page = crystalPage(LIST_FORMS[r.report]!, undefined, true);
  const line = (band: string, values: Record<string, unknown>, kind = band) =>
    page.line(band, fieldsOf(values), { kind });
  const rec = (x: FinePrintRow, v: number): number => (x.sign === '+' ? v : 0);
  const isu = (x: FinePrintRow, v: number): number => (x.sign === '-' ? v : 0);
  /** The figures of a line, and of a day by adding them. */
  const figures = (rows: readonly FinePrintRow[]) => ({
    recGross: sum(rows, (x) => rec(x, x.grossWt)),
    recNet: sum(rows, (x) => rec(x, x.netWt)),
    isuGross: sum(rows, (x) => isu(x, x.grossWt)),
    isuNet: sum(rows, (x) => isu(x, x.netWt)),
    oth: sum(rows, (x) => isu(x, x.othAmt)), // @Rate_OthAmt
    crFine: sum(rows, (x) => rec(x, x.fine)),
    drFine: sum(rows, (x) => (x.coBook === '032' ? 0 : isu(x, x.fine))), // @DrFine
    crAmt: sum(rows, (x) => x.crAmt),
    drAmt: sum(rows, (x) => x.drAmt),
  });
  const stones = new Map<string, FinePrintStone[]>(groupBy(r.stones, (s) => s.voucher));
  const body = [line('opening', openingFields(r.opening))];
  const rows = [...r.rows].sort(byItemKey);
  for (const [, day] of groupBy(rows, (x) => x.date ?? '')) {
    const date = day[0]!.date ? dmy(day[0]!.date) : '';
    body.push(line('day', { date }));
    for (const x of day) {
      body.push(
        line('line', {
          type: x.vchType,
          date,
          vchNo: x.vchNo,
          sign: x.sign,
          // One place for both: the item of a line with a weight, else the text of the row (JmUdFine.xml:1201, 1213).
          name: x.grossWt ? x.itName : '',
          label: x.grossWt ? '' : x.label,
          touch: x.touch,
          west: x.west,
          cut: x.rate,
          ...figures([x]),
        }),
      );
      // Section9 is suppressed for book 032, the Estimate (JmUdFine.xml:1284, JmUdFineSl.xml:1293).
      if (x.coBook !== '032')
        for (const s of stones.get(voucherKey(x)) ?? []) body.push(line('stone', { ...s }));
      stones.delete(voucherKey(x));
    }
    body.push(line('dayTotal', { date, ...figures(day) }, 'day-total'));
  }
  const t = figures(rows);
  body.push(
    line(
      'closing',
      closingFields({
        opening: r.opening,
        closing: r.closing,
        ...halfClosings(r, t.drFine, t.crFine, t.drAmt, t.crAmt),
      }),
    ),
  );
  // The frame and the column rules of the page header end in the page footer (JmUdFine.xml:596, 648-698, 1816): they run
  // to the foot of every page, not only to the closing (D2-gold-no-off-p1-desk.png, G398a).
  return page.html({
    title: r.title,
    heading: halvesHeading(r, acLabel(r)),
    body: body.join(''),
    template: r.report,
    frame: true,
  });
}

/**
 * JmaUdr. The halves of the file read every voucher from the from date on, also past the to date and of the other data type;
 * the web lists the rows its totals add up (desktop-adaptations.md). "Closing Balance" is the sum of the lines, without the
 * opening, as in the file; the account's balance stands in "Net Closing Balance".
 */
function jamaUdhar(r: FinePrintResult): string {
  const page = crystalPage(LIST_FORMS.JmUdAmt!, undefined, true);
  const half = (side: 'Jma' | 'Udr', amountOf: (x: FinePrintRow) => number): HalfLine[] =>
    r.rows
      .filter((x) => amountOf(x) !== 0)
      .sort((a, b) => cmp(a.date, b.date) || cmp(a.vchNo, b.vchNo))
      .map((x) => ({
        half: side,
        kind: 'ledger',
        band: `${side.toLowerCase()}Line`,
        value: fieldsOf({
          amount: amountOf(x),
          date: x.date ? dmy(x.date) : '',
          vchNo: x.vchNo,
          type: x.vchType,
          name: x.ldName,
        }),
      }));
  const jma = half('Jma', (x) => x.crAmt);
  const udr = half('Udr', (x) => x.drAmt);
  const head = (side: 'Jma' | 'Udr'): HalfLine => ({
    half: side,
    kind: 'caption',
    band: `${side.toLowerCase()}Head`,
    value: () => undefined,
  });
  const closing = closingFields({
    opening: r.opening,
    closing: r.closing,
    jma: { fine: 0, amount: sum(r.rows, (x) => x.crAmt) },
    udr: { fine: 0, amount: sum(r.rows, (x) => x.drAmt) },
  });
  const line = (band: string, values: Record<string, unknown>) =>
    page.line(band, fieldsOf(values), { kind: band });
  return page.html({
    title: r.title,
    heading: headingOf(r.company, r.title),
    body: [
      line('account', { acCode: r.account.acCode, name: acLabel(r) }),
      // Section4 is suppressed when {@OpBal} = 0 (JmUdAmt.xml:1197).
      r.opening.amount ? line('opening', openingFields(r.opening)) : '',
      page.pair(head('Jma'), head('Udr')),
      ...Array.from({ length: Math.max(jma.length, udr.length) }, (_, i) =>
        page.pair(jma[i], udr[i]),
      ),
      page.pair(undefined, undefined, 60),
      line('closing', closing),
    ].join(''),
    template: r.report,
  });
}

/** The printed HTML of a Gold, Silver or JmaUdr print, by its template. */
export function finePrintHtml(r: FinePrintResult): string {
  if (r.report === 'JmUdAmt') return jamaUdhar(r);
  return r.report.endsWith('Hz') ? halves(r) : dayByDay(r);
}
