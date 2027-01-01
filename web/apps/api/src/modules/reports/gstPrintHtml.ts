import { formatDesktopDate, round } from '@datacare/core';
import { esc, num } from '../documents/docChrome.js';
import { crystalPage, fieldsOf } from './crystalPage.js';
import type { GstBillPrint, GstPrintDoc, GstReturnPrint, GstSupplySet } from './gstPrintFigures.js';
import { LIST_FORMS } from './listForms.js';

/**
 * The statutory GST prints as documents: Gstr 1, Gstr 2 and Gstr 3 (RP_GST.cs:1758-2207), with the text, the columns and
 * the order of Gstr_1.RPT, Gstr_2.RPT and GSTR_3.RPT (web/apps/api/report-specs/Gstr_*.spec.json), as the Win(2) Lite
 * desktop prints them (B224, B225; the Jun 2026 layout differences are recorded on the plan rows). A zero rate or
 * amount prints '-' in the bill rows and the Gstr 3 summary lines (U244: the desktop's Crystal number format; the
 * grand totals keep their numbers). The two bill lists are a table on A4 landscape, as the .RPT is, drawn as the March
 * Gstr_1.xml / Gstr_2.xml draw it (G502): the head in a ruled grid, the two-row tax head, the column widths of the
 * layout, figures without thousand separators, and the Grand Total once at the end. Gstr 3 is the page of GSTR_3.RPT
 * (crystalPage.ts).
 */
export interface GstPrintContext {
  company: { CO_NAME?: string | null; CO_GST_NO?: string | null } | null;
  fromDate: string;
  toDate: string;
  /** Gstr 1 only: the heading of the section chosen on the screen (see gstr1SectionTitle). */
  sectionTitle?: string;
}

/** RP_GST.cs:2136, :2190 `'YEAR : ' + Year(From) + ' / MONTH : ' + Month(To)`: the month is not zero padded. */
export function gstPrintTitle(fromDate: string, toDate: string): string {
  return `YEAR : ${Number(fromDate.slice(0, 4))} / MONTH : ${Number(toDate.slice(5, 7))}`;
}

type BillDoc = Exclude<GstPrintDoc, 'gstr3'>;

const DECLARATION: Record<BillDoc, string> = {
  gstr1:
    'I hereby solemnly affirm and declare that the information given herein above is true and correct to the best of my ' +
    'knowledge and belief and nothing has been concealed there from and in case of any reduction in output tax liability ' +
    'the benefit thereof has been/will be passed on to the recipient of supply.',
  gstr2:
    'I hereby solemnly affirm and declare that the information given herein above is true and correct to the best of my ' +
    'knowledge and belief and nothing has been concealed therefrom',
};

const CSS = `
  *{box-sizing:border-box} body{font:11px Arial,sans-serif;color:#111;margin:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}
  h1{font-size:16px;margin:0 0 2px;text-align:center}.sub{text-align:center;font-size:12px;margin:2px 0}
  table{border-collapse:collapse;width:calc(100% - 1px)}th,td{border:1px solid #888;padding:3px 5px;vertical-align:top}
  .form{margin-top:8px;table-layout:fixed}.form td{border:1px solid #000;padding:3px 6px;vertical-align:middle}
  .form td.c{text-align:center;font-weight:700;padding:5px}.form td.n,.form td.k{text-align:center;font-weight:700}
  .form td.l1{padding-left:calc(2.53% + 6px)}.form .cm{margin-left:4em}
  table.bills{table-layout:fixed}table.bills tbody td:nth-child(-n+2){white-space:nowrap}
  th{background:#eee;vertical-align:middle}td.r,th.r{text-align:right;font-variant-numeric:tabular-nums}
  thead{display:table-header-group}tr{page-break-inside:avoid}
  tbody.grand td{border:0;border-bottom:1px solid #000;font-weight:700;padding-top:6px}.caption{font-weight:700;margin:10px 0 4px}
  .decl{margin:14px 0 6px}.sign{display:flex;justify-content:space-between;margin-top:26px}
  .sign div{min-width:40%}
`;
const FORM: Record<BillDoc, [string, string]> = {
  gstr1: ['FORM GSTR 1', 'Details of outward supplies of goods or services'],
  gstr2: ['FORM GSTR 2', 'Details of inward supplies of goods or services'],
};

/** A text as a CSS string. */
const cssText = (text: string): string =>
  `"${text.replace(/[^A-Za-z0-9 :/.,-]/gu, (c) => `\\${c.codePointAt(0)!.toString(16)} `)}"`;

/**
 * The number on every page, and from page 2 the short heading of the layout's page header (Gstr_1.xml Section2,
 * suppressed while PageNumber = 1): the form, the period and the company.
 */
const pageRules = (doc: BillDoc, ctx: GstPrintContext): string => {
  const heading = [
    ...FORM[doc],
    gstPrintTitle(ctx.fromDate, ctx.toDate),
    ctx.company?.CO_NAME ?? '',
  ];
  return (
    `@page{size:A4 landscape;margin:22mm 8mm 8mm;@top-right{content:counter(page);font:10pt Arial;vertical-align:top;padding-top:6mm}` +
    `@top-center{content:${heading.map(cssText).join('"\\A"')};white-space:pre;text-align:center;font:9pt Arial}}` +
    `@page :first{margin-top:8mm;@top-center{content:none}@top-right{padding-top:2mm}}`
  );
};

/**
 * The head grid of Gstr_1.xml:383-664 (Gstr_2.xml:374-561): Box1 with the YEAR / MONTH band over Line6, then the
 * numbered rows, each ruled. The columns are the layout's rules: the number (Line4 at 690), the letter (Line9 at 1095),
 * the label and the value (Line18 at 8280), of Box1's 240-16275. Row 1 has no letter rule (Line9 starts below it);
 * the number of rows 2 and 3 stands over its a and b (Line17 and Line19 start right of the number rule).
 */
const HEAD_COLUMNS = [240, 690, 1095, 8280, 16275];

const columnsOf = (rules: number[]): string => {
  const width = rules[rules.length - 1]! - rules[0]!;
  return `<colgroup>${rules
    .slice(1)
    .map((rule, i) => `<col style="width:${round(((rule - rules[i]!) / width) * 100, 2)}%">`)
    .join('')}</colgroup>`;
};

/** One item of the head: its number, then its a / b lines as [letter, label html, value]. */
type HeadItem = [string, Array<[string, string, string]>];

const form = (title: string, items: HeadItem[]): string =>
  `<table class="form">${columnsOf(HEAD_COLUMNS)}` +
  `<tr><td colspan="4" class="c"><b>${esc(title)}</b></td></tr>` +
  items
    .map(([n, lines]) =>
      lines
        .map(([k, label, value], i) => {
          const number =
            i > 0
              ? ''
              : `<td class="n"${lines.length > 1 ? ` rowspan="${lines.length}"` : ''}>${esc(n)}</td>`;
          const text = k
            ? `<td class="k">${esc(k)}</td><td>${label}</td>`
            : `<td colspan="2" class="l1">${label}</td>`;
          return `<tr>${number}${text}<td><b>${esc(value)}</b></td></tr>`;
        })
        .join(''),
    )
    .join('') +
  `</table>`;

const verification = (doc: BillDoc): string =>
  `<div class="caption">${doc === 'gstr2' ? 'Verification (by authorized signatory)' : 'Verification'}</div>` +
  `<div class="decl">${esc(DECLARATION[doc])}</div>` +
  `<div class="sign"><div>Place :<br><br>Date :</div><div>Full Singature of the authorised signatory<br><br>Name :<br><br>Status:</div></div>`;

function shell(title: string, body: string, rules: string): string {
  return (
    `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title>` +
    `<style>${CSS}${rules}</style></head><body>${body}</body></html>`
  );
}

const header = (doc: BillDoc, ctx: GstPrintContext, extra: string): string => {
  const title = gstPrintTitle(ctx.fromDate, ctx.toDate);
  const heading = FORM[doc];
  const gstNo = ctx.company?.CO_GST_NO ?? '';
  const items: HeadItem[] = [
    ['1', [['', 'GST No :', gstNo]]],
    [
      '2',
      [
        ['a', 'Legal name of the registered person', ctx.company?.CO_NAME ?? ''],
        ['b', 'Trade name, if any', ''],
      ],
    ],
  ];
  // Gstr_1.RPT item 3: the turnover lines; `@CurMonth` is RIGHT({@RptTitel}, 10), printed in the label cell of 3b
  // (Field14, Left 3270, after Text36 "Aggregate Turnover - "), the value cell left empty.
  if (doc === 'gstr1')
    items.push([
      '3',
      [
        ['a', 'Aggregate Turnover in the preceding Financial Year', ''],
        ['b', `Aggregate Turnover - <span class="cm">${esc(title.slice(-10).trim())}</span>`, ''],
      ],
    ]);
  return `<h1>${heading[0]}</h1><div class="sub">${heading[1]}</div>` + form(title, items) + extra;
};

/**
 * The number format of every Gstr_1 / Gstr_2 figure (extraction_output/rpt_formats.json): two decimals, a leading
 * minus, no thousand separator (useThousandsSeparator false; the lab's D10-gstr1-desk prints 60000.00).
 */
const plain = (value: number): string => round(num(value), 2).toFixed(2);

/** U244: the desktop's Crystal number format prints '-' for a zero rate or amount in a bill or summary cell. */
const moneyOrDash = (value: number): string => (value === 0 ? '-' : plain(value));

/**
 * The column rules of the bill head (Section4 of Gstr_1.xml:817-1240, Gstr_2.xml:725-1150): Box2's left edge, then
 * Line2, Line3, Line8, Line5, Line12, Line24, Line23, Line13, Line14, Line20, Line15, Line25 and Box2's right edge.
 */
const BILL_COLUMNS: Record<BillDoc, number[]> = {
  gstr1: [240, 1313, 2460, 6090, 7800, 9000, 9610, 10680, 11320, 12360, 13010, 13995, 15435, 16275],
  gstr2: [240, 1313, 2460, 6180, 7850, 9040, 9660, 10720, 11330, 12420, 13035, 14130, 15500, 16275],
};

const tax = (rate: number, amount: number): string =>
  `<td class="r">${moneyOrDash(rate)}</td><td class="r">${moneyOrDash(amount)}</td>`;

/** Gstr_1.RPT and Gstr_2.RPT: one line per bill, the grand total and the verification block. */
export function gstBillsHtml(
  doc: 'gstr1' | 'gstr2',
  print: GstBillPrint,
  ctx: GstPrintContext,
): string {
  const section =
    doc === 'gstr1'
      ? ctx.sectionTitle || 'Gstr 1 Total Entry'
      : 'Inward supplies received from a registered person other than the supplies attracting reverse charge';
  const turnover =
    doc === 'gstr1' ? 'TurnOver Of Outword Taxable Goods' : 'TurnOver Of Inword Taxable Goods';
  const rows = print.lines
    .map(
      (line) =>
        `<tr><td>${esc(line.vchNo)}</td><td>${esc(formatDesktopDate(line.date))}</td><td>${esc(line.party)}</td>` +
        `<td>${esc(line.gstNo)}</td><td class="r">${moneyOrDash(line.goods)}</td>` +
        `${tax(line.igstRate, line.igst)}${tax(line.cgstRate, line.cgst)}${tax(line.sgstRate, line.sgst)}` +
        `<td class="r">${moneyOrDash(line.total)}</td><td>${esc(line.state)}</td></tr>`,
    )
    .join('');
  const totals = print.totals;
  const body =
    header(doc, ctx, `<div class="caption">${esc(section)}</div>`) +
    `<table class="bills">${columnsOf(BILL_COLUMNS[doc])}` +
    `<thead><tr><th colspan="4">Name With GST No Of The Registered/UnRegistered</th>` +
    `<th colspan="9">${turnover}</th></tr>` +
    // The two-row head: IGST, CGST and SGST over Line21 (Top 765), Rate and Amount under it; the rest span both rows.
    `<tr><th rowspan="2">Invoice</th><th rowspan="2">Date</th><th rowspan="2">Party Name</th>` +
    `<th rowspan="2">Gst No</th><th rowspan="2" class="r">Value Of<br>Goods</th>` +
    `<th colspan="2">IGST</th><th colspan="2">CGST</th><th colspan="2">SGST</th>` +
    `<th rowspan="2" class="r">Total</th><th rowspan="2">State<br>Code</th></tr>` +
    `<tr>${'<th class="r">Rate</th><th class="r">Amount</th>'.repeat(3)}</tr></thead>` +
    `<tbody>${rows}</tbody>` +
    // The Grand Total is the layout's ReportFooter (Gstr_1.xml:1503-1608): once, after the last bill. A tfoot would be
    // repeated by the browser at the foot of every printed page, reading as that page's total.
    `<tbody class="grand"><tr class="total"><td colspan="4" class="r">Grand Total :</td>` +
    `<td class="r">${plain(totals.goods)}</td><td></td><td class="r">${plain(totals.igst)}</td><td></td>` +
    // Field29 Sum({@CGST}) is suppressIfZero; the other totals print 0.00 (rpt_formats.json).
    `<td class="r">${totals.cgst === 0 ? '' : plain(totals.cgst)}</td><td></td>` +
    `<td class="r">${plain(totals.sgst)}</td><td class="r">${plain(totals.total)}</td><td></td></tr></tbody></table>` +
    verification(doc);
  return shell(
    `${doc === 'gstr1' ? 'GSTR 1' : 'GSTR 2'} ${gstPrintTitle(ctx.fromDate, ctx.toDate)}`,
    body,
    pageRules(doc, ctx),
  );
}

/**
 * GSTR_3.RPT as the Lite desktop prints it (B225): every supply figure positive, "Payable Tax :" each net sum from
 * zero up and "Balance Tax :" the inward-minus-outward remainder from zero down, printed positive (the layout
 * suppresses a payable figure below zero and a balance figure above it).
 */
export function gstr3Html(print: GstReturnPrint, ctx: GstPrintContext): string {
  const page = crystalPage(LIST_FORMS.Gstr_3!, undefined, true);
  const line = (band: string, kind: string, values: Record<string, unknown> = {}) =>
    page.line(band, fieldsOf(values), { kind });
  const net = ({ taxable, igst, cgst, sgst }: GstReturnPrint['net'], sign: 1 | -1) =>
    Object.fromEntries(
      Object.entries({ taxable, igst, cgst, sgst }).map(([k, v]) => [
        k,
        v * sign >= 0 ? Math.abs(v) : undefined,
      ]),
    );
  const body = print.sets.flatMap(({ caption, lines, ...sums }: GstSupplySet) => [
    line('set', 'set', { name: caption }),
    ...lines.map((l) => line('line', 'line', { ...l })),
    line('setTotal', 'set-total', sums),
  ]);
  body.push(
    line('payable', 'payable', net(print.net, 1)),
    line('balance', 'balance', net(print.net, -1)),
    line('declaration', 'declaration'),
    line('sign', 'sign'),
  );
  const title = gstPrintTitle(ctx.fromDate, ctx.toDate);
  return page.html({
    title: `GSTR 3 ${title}`,
    heading: {
      '@company': ctx.company?.CO_NAME ?? '',
      '@title': title,
      gstNo: ctx.company?.CO_GST_NO ?? '',
    },
    body: body.join(''),
    template: 'Gstr_3',
  });
}
