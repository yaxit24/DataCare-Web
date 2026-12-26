import { formatDesktopDate } from '@datacare/core';
import { esc, money } from '../documents/docChrome.js';
import type { GstBillPrint, GstPrintDoc, GstReturnPrint, GstSupplySet } from './gstPrintFigures.js';

/**
 * The statutory GST prints as documents: Gstr 1, Gstr 2 and Gstr 3 (RP_GST.cs:1758-2207), with the text, the columns and
 * the order of Gstr_1.RPT, Gstr_2.RPT and GSTR_3.RPT (web/apps/api/report-specs/Gstr_*.spec.json), as the Win(2) Lite
 * desktop prints them (B224, B225; the Jun 2026 layout differences are recorded on the plan rows). A zero rate or
 * amount prints '-' in the bill rows and the Gstr 3 summary lines (U244: the desktop's Crystal number format; the
 * grand totals keep their numbers). The layout is the web's: a table instead of the Crystal page, A4 landscape for the
 * two bill lists as the .RPT is.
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

const DECLARATION: Record<GstPrintDoc, string> = {
  gstr1:
    'I hereby solemnly affirm and declare that the information given herein above is true and correct to the best of my ' +
    'knowledge and belief and nothing has been concealed there from and in case of any reduction in output tax liability ' +
    'the benefit thereof has been/will be passed on to the recipient of supply.',
  gstr2:
    'I hereby solemnly affirm and declare that the information given herein above is true and correct to the best of my ' +
    'knowledge and belief and nothing has been concealed therefrom',
  gstr3:
    'I hereby solemnly affirm and declare that the information given herein above is true and correct to the best of my ' +
    'knowledge and belief and nothing has been concealed therefrom',
};

const CSS = `
  *{box-sizing:border-box} body{font:11px Arial,sans-serif;color:#111;margin:0}
  h1{font-size:16px;margin:0 0 2px;text-align:center}.sub{text-align:center;font-size:12px;margin:2px 0}
  .title{text-align:center;font-weight:700;margin:4px 0 8px}
  .form td{border:0;padding:2px 6px}.form td.n{width:26px}.form td.k{width:26px;padding-left:22px}
  table{border-collapse:collapse;width:calc(100% - 1px)}th,td{border:1px solid #888;padding:3px 5px;vertical-align:top}
  th{background:#eee}td.r,th.r{text-align:right;font-variant-numeric:tabular-nums}
  thead{display:table-header-group}tr{page-break-inside:avoid}
  tr.total td{font-weight:700;background:#f3f3f3}.caption{font-weight:700;margin:10px 0 4px}
  .decl{margin:14px 0 6px}.sign{display:flex;justify-content:space-between;margin-top:26px}
  .sign div{min-width:40%}
`;
const LANDSCAPE = '@page{size:A4 landscape;margin:8mm}';
const PORTRAIT = '@page{size:A4 portrait;margin:8mm}';

const form = (rows: Array<[string, string, string, string]>): string =>
  `<table class="form">${rows
    .map(
      ([n, k, label, value]) =>
        `<tr><td class="n">${esc(n)}</td><td class="k">${esc(k)}</td><td>${esc(label)}</td><td><b>${esc(value)}</b></td></tr>`,
    )
    .join('')}</table>`;

const verification = (doc: GstPrintDoc): string =>
  `${doc === 'gstr3' ? '' : `<div class="caption">${doc === 'gstr2' ? 'Verification (by authorized signatory)' : 'Verification'}</div>`}` +
  `<div class="decl">${esc(DECLARATION[doc])}</div>` +
  `<div class="sign"><div>Place :<br><br>Date :</div><div>Full Singature of the authorised signatory<br><br>Name :<br><br>Status:</div></div>`;

function shell(doc: GstPrintDoc, title: string, body: string): string {
  return (
    `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title>` +
    `<style>${CSS}${doc === 'gstr3' ? PORTRAIT : LANDSCAPE}</style></head><body>${body}</body></html>`
  );
}

const header = (doc: GstPrintDoc, ctx: GstPrintContext, extra: string): string => {
  const title = gstPrintTitle(ctx.fromDate, ctx.toDate);
  const heading =
    doc === 'gstr3'
      ? ['FORM GSTR 3', 'Monthly Return']
      : doc === 'gstr1'
        ? ['FORM GSTR 1', 'Details of outward supplies of goods or services']
        : ['FORM GSTR 2', 'Details of inward supplies of goods or services'];
  const gstNo = ctx.company?.CO_GST_NO ?? '';
  const rows: Array<[string, string, string, string]> = [
    ['1', '', 'GST No :', gstNo],
    ['2', 'a', 'Legal name of the registered person', ctx.company?.CO_NAME ?? ''],
    ['', 'b', 'Trade name, if any', ''],
  ];
  // Gstr_1.RPT item 3: the turnover lines; `@CurMonth` is RIGHT({@RptTitel}, 10).
  if (doc === 'gstr1')
    rows.push(
      ['3', 'a', 'Aggregate Turnover in the preceding Financial Year', ''],
      ['', 'b', 'Aggregate Turnover -', title.slice(-10).trim()],
    );
  return (
    `<h1>${heading[0]}</h1><div class="sub">${heading[1]}</div><div class="title">${esc(title)}</div>` +
    form(rows) +
    extra
  );
};

/** U244: the desktop's Crystal number format prints '-' for a zero rate or amount in a bill or summary cell. */
const moneyOrDash = (value: number): string => (value === 0 ? '-' : money(value));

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
    `<table><thead><tr><th colspan="4">Name With GST No Of The Registered/UnRegistered</th>` +
    `<th colspan="9">${turnover}</th></tr>` +
    `<tr><th>Invoice</th><th>Date</th><th>Party Name</th><th>Gst No</th><th class="r">Value Of Goods</th>` +
    `<th class="r">IGST Rate</th><th class="r">IGST Amount</th><th class="r">CGST Rate</th><th class="r">CGST Amount</th>` +
    `<th class="r">SGST Rate</th><th class="r">SGST Amount</th><th class="r">Total</th><th>State Code</th></tr></thead>` +
    `<tbody>${rows}</tbody>` +
    `<tfoot><tr class="total"><td colspan="4" class="r">Grand Total :</td><td class="r">${money(totals.goods)}</td>` +
    `<td></td><td class="r">${money(totals.igst)}</td><td></td><td class="r">${money(totals.cgst)}</td><td></td>` +
    `<td class="r">${money(totals.sgst)}</td><td class="r">${money(totals.total)}</td><td></td></tr></tfoot></table>` +
    verification(doc);
  return shell(
    doc,
    `${doc === 'gstr1' ? 'GSTR 1' : 'GSTR 2'} ${gstPrintTitle(ctx.fromDate, ctx.toDate)}`,
    body,
  );
}

const setTable = (set: GstSupplySet): string =>
  `<div class="caption">${esc(set.caption)}</div><table><thead><tr><th>Sr No</th><th>Section Name</th>` +
  `<th class="r">Total Taxable Value</th><th class="r">Total IGST</th><th class="r">Total CGST</th>` +
  `<th class="r">Total SGST</th></tr></thead><tbody>${set.lines
    .map(
      (line) =>
        `<tr><td>${line.srNo}</td><td>${esc(line.name)}</td><td class="r">${moneyOrDash(line.taxable)}</td>` +
        `<td class="r">${moneyOrDash(line.igst)}</td><td class="r">${moneyOrDash(line.cgst)}</td><td class="r">${moneyOrDash(line.sgst)}</td></tr>`,
    )
    .join(
      '',
    )}</tbody><tfoot><tr class="total"><td></td><td></td><td class="r">${money(set.taxable)}</td>` +
  `<td class="r">${money(set.igst)}</td><td class="r">${money(set.cgst)}</td><td class="r">${money(set.sgst)}</td></tr></tfoot></table>`;

/**
 * GSTR_3.RPT as the Lite desktop prints it (B225): every supply figure positive, "Payable Tax :" each net sum from
 * zero up and "Balance Tax :" the inward-minus-outward remainder from zero down, printed positive (the layout
 * suppresses a payable figure below zero and a balance figure above it).
 */
export function gstr3Html(print: GstReturnPrint, ctx: GstPrintContext): string {
  const net = print.net;
  const cells = (keep: (value: number) => boolean) =>
    [net.taxable, net.igst, net.cgst, net.sgst]
      .map((value) => `<td class="r">${keep(value) ? money(value) : ''}</td>`)
      .join('');
  const balance = [net.taxable, net.igst, net.cgst, net.sgst]
    .map((value) => `<td class="r">${value <= 0 ? money(-value) : ''}</td>`)
    .join('');
  const body =
    header('gstr3', ctx, '') +
    print.sets.map(setTable).join('') +
    `<table style="margin-top:10px"><tbody>` +
    `<tr class="total"><td colspan="2" class="r">Payable Tax :</td>${cells((value) => value >= 0)}</tr>` +
    `<tr class="total"><td colspan="2" class="r">Balance Tax :</td>${balance}</tr>` +
    `</tbody></table>` +
    verification('gstr3');
  return shell('gstr3', `GSTR 3 ${gstPrintTitle(ctx.fromDate, ctx.toDate)}`, body);
}
