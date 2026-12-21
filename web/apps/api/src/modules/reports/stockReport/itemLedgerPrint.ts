import { round } from '@datacare/core';
import { escapeHtml as esc } from '../render.js';
import type { XlsxSheet } from '../xlsx.js';
import type { ItemLedger, LedgerRow } from './index.js';

/**
 * The Stock Report InOut print, ItemLedger.RPT (RP_STOCK.cs:5943-5973, G120), from extraction_output/rpt_xml/ItemLedger.xml:
 *
 *   A4 landscape. Page header: @Company, @CoAdd1 (CO_ADD1 + ' ' + CO_ADD2 + ' ' + CO_CITY), @RptTitel ("Stock Ledger
 *   Report From <From> To <To>"), the page number; captions Item Name, Isu Gross, Isu Net, Rec Gross, Rec Net, Balance
 *   Gross, Balance Net. One group per MAIN_STOCK.IT_CODE (ascending), records sorted VCH_DATE, VCH_NO.
 *   Section5   @ItemName (ITEM_MAST.IT_NAME).
 *   Section4   "Opening Balance :" with @ItOpIsuGwt under Isu Gross and @ItOpCr under Isu Net; suppressed when
 *              @ItOpCr + @ItOpDr = 0. @ItOpCr = Σ+net - Σ-net before From when positive, else 0; @ItOpDr the reverse;
 *              @ItOpIsuGwt = Σ+gross - Σ-gross before From when positive, else 0. The section also resets the running
 *              balances: Balance Net starts at @ItOpCr - @ItOpDr (@AcOpBal), Balance Gross at 0 (@ResetGrWt).
 *   Section6   one line per movement, suppressed before From: VCH_TYPE, VCH_NO, VCH_DATE, AC_MAST.AC_NAME, Isu Gross / Isu
 *              Net (the - side), Rec Gross / Rec Net (the + side), @AcBalanceGwt (running Rec - Isu gross) and @AcBalance
 *              (running Rec - Isu net from the opening).
 *   Section7   "Closing Balance :" with the period sums of the four columns and @ItemClosing = (@ItOpCr + Σ Rec net) -
 *              (@ItOpDr + Σ Isu net) under Balance Net.
 * The report footer holds only a suppressed field. Weights print with three decimals; a zero movement cell is blank.
 * The book column is the book's short name (BOOK_DATA.BOOK_SNAME), as the year's stock relation carries no VCH_TYPE.
 * The Crystal positions are not reproduced.
 */

export interface ItemLedgerPrintLine extends LedgerRow {
  isuGross: number;
  isuNet: number;
  recGross: number;
  recNet: number;
  balGross: number;
  balNet: number;
}

export interface ItemLedgerPrintItem {
  code: string;
  name: string;
  opening: { shown: boolean; isuGross: number; isuNet: number; cr: number; dr: number };
  lines: ItemLedgerPrintLine[];
  closing: { isuGross: number; isuNet: number; recGross: number; recNet: number; balNet: number };
}

const r3 = (v: number): number => round(v, 3);
const byText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Pure: the figures of ItemLedger.RPT for each item of the ledger. */
export function buildItemLedgerPrint(ledger: ItemLedger): ItemLedgerPrintItem[] {
  return [...ledger.items]
    .sort((a, b) => byText(a.code, b.code))
    .map((item) => {
      const crNet = r3(item.openingRecNetWt - item.openingIsuNetWt);
      const itOpCr = crNet > 0 ? crNet : 0;
      const itOpDr = crNet < 0 ? -crNet : 0;
      const grossNet = r3(item.openingRecGrossWt - item.openingIsuGrossWt);
      const itOpIsuGwt = grossNet > 0 ? grossNet : 0;
      let balNet = r3(itOpCr - itOpDr);
      let balGross = 0;
      const lines = [...item.rows]
        .map((row, i) => ({ row, i }))
        .sort(
          (a, b) => byText(a.row.date, b.row.date) || byText(a.row.vchNo, b.row.vchNo) || a.i - b.i,
        )
        .map(({ row }): ItemLedgerPrintLine => {
          const isu = row.sign === '-';
          const isuGross = isu ? r3(row.grossWt) : 0;
          const isuNet = isu ? r3(row.netWt) : 0;
          const recGross = isu ? 0 : r3(row.grossWt);
          const recNet = isu ? 0 : r3(row.netWt);
          balGross = r3(balGross + recGross - isuGross);
          balNet = r3(balNet + recNet - isuNet);
          return { ...row, isuGross, isuNet, recGross, recNet, balGross, balNet };
        });
      const s = (g: (l: ItemLedgerPrintLine) => number): number =>
        r3(lines.reduce((t, l) => t + g(l), 0));
      const closing = {
        isuGross: s((l) => l.isuGross),
        isuNet: s((l) => l.isuNet),
        recGross: s((l) => l.recGross),
        recNet: s((l) => l.recNet),
        balNet: 0,
      };
      closing.balNet = r3(itOpCr + closing.recNet - (itOpDr + closing.isuNet));
      return {
        code: item.code,
        name: item.name,
        opening: {
          shown: itOpCr + itOpDr !== 0,
          isuGross: itOpIsuGwt,
          isuNet: itOpCr,
          cr: itOpCr,
          dr: itOpDr,
        },
        lines,
        closing,
      };
    });
}

const w = (v: number): string => r3(v).toFixed(3);
const blank = (v: number): string => (v === 0 ? '' : w(v));
const td = (v: string, cls = '', colspan = 0): string =>
  `<td${cls ? ` class="${cls}"` : ''}${colspan ? ` colspan="${colspan}"` : ''}>${esc(v)}</td>`;
const num = (v: string): string => td(v, 'num');
const tr = (kind: string, cells: string, cls = ''): string =>
  `<tr data-row="${kind}"${cls ? ` class="${cls}"` : ''}>${cells}</tr>`;
const dmy = (iso: string): string => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

const STYLE = `@page{size:A4 landscape;margin:8mm}@page{@top-right{content:counter(page);font:10px Arial}}
body{font:11px Arial,Helvetica,sans-serif;color:#111;margin:10px}
h1{font-size:15px;margin:0;text-align:center}.sub{text-align:center;margin:1px 0}.ttl{text-align:center;font-weight:bold;margin:3px 0 6px}
table{border-collapse:collapse;width:100%}th,td{padding:2px 4px;white-space:nowrap;vertical-align:top}
thead th{border-top:1px solid #000;border-bottom:1px solid #000;text-align:left;font-weight:bold}
thead{display:table-header-group}td.num,th.num{text-align:right}tr.grp td{font-weight:bold}
tr.tot td{font-weight:bold;border-top:1px solid #000}`;

export function itemLedgerPrintHtml(
  ledger: ItemLedger,
  company: { name: string; address: string },
): string {
  const head = [
    'Item Name',
    '',
    '',
    '',
    'Isu Gross',
    'Isu Net',
    'Rec Gross',
    'Rec Net',
    'Balance Gross',
    'Balance Net',
  ]
    .map((h, i) => `<th${i >= 4 ? ' class="num"' : ''}>${esc(h)}</th>`)
    .join('');
  const out: string[] = [];
  for (const item of buildItemLedgerPrint(ledger)) {
    out.push(tr('item', td(item.name || item.code, '', 10), 'grp'));
    if (item.opening.shown)
      out.push(
        tr(
          'opening',
          td('Opening Balance :', 'num', 4) +
            num(w(item.opening.isuGross)) +
            num(w(item.opening.isuNet)) +
            td('', '', 4),
          'grp',
        ),
      );
    for (const l of item.lines)
      out.push(
        tr(
          'line',
          td(l.vchType) +
            td(l.vchNo) +
            td(dmy(l.date)) +
            td(l.party) +
            num(blank(l.isuGross)) +
            num(blank(l.isuNet)) +
            num(blank(l.recGross)) +
            num(blank(l.recNet)) +
            num(w(l.balGross)) +
            num(w(l.balNet)),
        ),
      );
    out.push(
      tr(
        'closing',
        td('Closing Balance :', 'num', 4) +
          num(w(item.closing.isuGross)) +
          num(w(item.closing.isuNet)) +
          num(w(item.closing.recGross)) +
          num(w(item.closing.recNet)) +
          td('') +
          num(w(item.closing.balNet)),
        'tot',
      ),
    );
  }
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(ledger.title)}</title><style>${STYLE}</style></head>
<body data-template="ItemLedger">
<h1 data-section="company">${esc(company.name)}</h1>
<div class="sub" data-section="address">${esc(company.address)}</div>
<div class="ttl" data-section="title">${esc(ledger.title)}</div>
<table data-table="ItemLedger"><thead><tr>${head}</tr></thead><tbody>${out.join('')}</tbody></table>
</body></html>`;
}

export function itemLedgerSheet(ledger: ItemLedger): XlsxSheet {
  const rows: Record<string, unknown>[] = [];
  for (const item of buildItemLedgerPrint(ledger)) {
    rows.push({ name: item.name || item.code });
    if (item.opening.shown)
      rows.push({
        name: 'Opening Balance :',
        isuGross: item.opening.isuGross,
        isuNet: item.opening.isuNet,
      });
    for (const l of item.lines)
      rows.push({
        vchType: l.vchType,
        vchNo: l.vchNo,
        date: dmy(l.date),
        name: l.party,
        isuGross: l.isuGross || null,
        isuNet: l.isuNet || null,
        recGross: l.recGross || null,
        recNet: l.recNet || null,
        balGross: l.balGross,
        balNet: l.balNet,
      });
    rows.push({ name: 'Closing Balance :', ...item.closing, balGross: null });
  }
  const n = (header: string, key: string) => ({
    header,
    key,
    type: 'number' as const,
    format: '0.000',
    width: 14,
  });
  return {
    name: 'ItemLedger',
    columns: [
      { header: 'Book', key: 'vchType', type: 'text', width: 10 },
      { header: 'Vch No', key: 'vchNo', type: 'text', width: 10 },
      { header: 'Date', key: 'date', type: 'text', width: 12 },
      { header: 'Item Name', key: 'name', type: 'text', width: 30 },
      n('Isu Gross', 'isuGross'),
      n('Isu Net', 'isuNet'),
      n('Rec Gross', 'recGross'),
      n('Rec Net', 'recNet'),
      n('Balance Gross', 'balGross'),
      n('Balance Net', 'balNet'),
    ],
    rows,
  };
}
