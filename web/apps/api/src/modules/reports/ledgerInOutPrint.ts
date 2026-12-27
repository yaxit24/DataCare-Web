import { round } from '@datacare/core';
import { escapeHtml as esc, everyPage } from './render.js';
import { dmy } from './ledgerFinePrints.js';
import type { InOutResult, InOutRow } from './ledgerInOut.js';

/**
 * The printed page of the Ledger Report In Out / Ac Sale / Ac Purc prints, built from the Crystal layouts
 * (extraction_output/rpt_xml/LedrInOut.xml, AcSaleWhRpt.xml, AcPurcWhRpt.xml, AcPurcRpt.xml). The Crystal positions are
 * not reproduced; the sections, groups, captions, suppress rules and totals are:
 *   LedrInOut    A4 landscape. Page header @RptTitel, company name, @Co_Add1, page number; a band with the account code
 *                and name; two side-by-side subreports (1.rpt Jma = sign '+', 2.rpt Udr = sign '-'), each with the columns
 *                Book, Vch No, Date, Item Name, Gr wt, Net wt, Lbr, Oth, Rate, Jma/Udr Wt, Jma/Udr Amt, an "Opening
 *                Balance" row (Jma when @OpBal / @OpAmtBal > 0, Udr when < 0), groups VCH_DATE (daily) > VCH_NO > LD_CODE >
 *                @ItmTchGroup. The item-group header prints only for ENTRY_TYPE 'S' (EnableSuppress ENTRY_TYPE <> 'S'), the
 *                ledger detail line only when @CrAmt / @DrAmt <> 0. The report footer has "Closing Balance" (amount) and
 *                "Net Fine Balance", each with the Jama / Udhar flag (@BalAmtCrDr, @BalCrDr).
 *   AcSaleWhRpt / AcPurcWhRpt  groups MAIN_STOCK.AC_CODE (party name) > @Group (voucher: number, date, book name);
 *                columns Vch No, Date, Party_Name, Pcs, Gr Wt, Net Wt, Touch, West%, Fine, Rate, Lbr / Oth, BillAmt;
 *                voucher footer sums, "Party Total :" and the report "Total :".
 *   AcPurcRpt    groups PR_DATA.AC_CODE > @InOutType (captions "Purchase / Recept" for I, "Purchase Return / Issue" for O)
 *                > @Group (voucher); voucher footer with PR_DATA.TOT_AMT, "Total :" per In/Out group, "Party Total :" and
 *                the report total, all signed (+ for an In book, - for an Out book, nothing for any other flag).
 */

const f = (v: number, dp: number): string => round(v, dp).toFixed(dp);
const wt = (v: number): string => f(v, 3);
const amt = (v: number): string => f(v, 2);
const blankZero = (v: number, dp: number): string => (v === 0 ? '' : f(v, dp));
const td = (v: string, cls = '', colspan = 0): string =>
  `<td${cls ? ` class="${cls}"` : ''}${colspan ? ` colspan="${colspan}"` : ''}>${esc(v)}</td>`;
const num = (v: string): string => td(v, 'num');
const tr = (kind: string, cells: string, cls = ''): string =>
  `<tr data-row="${kind}"${cls ? ` class="${cls}"` : ''}>${cells}</tr>`;
const sum = (rows: InOutRow[], g: (r: InOutRow) => number): number =>
  rows.reduce((t, r) => t + g(r), 0);

function groupBy<T>(rows: readonly T[], key: (r: T) => string): Array<[string, T[]]> {
  const map = new Map<string, T[]>();
  for (const r of rows) map.set(key(r), [...(map.get(key(r)) ?? []), r]);
  return [...map.entries()];
}

/** The signed multiplier of an Ac Purc row: + In, - Out, 0 for any other flag (rpt_xml/AcPurcRpt.xml @NetAmt). */
const sgn = (r: InOutRow): number => (r.inOut === 'I' ? 1 : r.inOut === 'O' ? -1 : 0);

const STYLE = `body{font:11px Arial,Helvetica,sans-serif;color:#111;margin:10px}
h1{font-size:15px;margin:0;text-align:center}.sub{text-align:center;margin:1px 0}.ttl{text-align:center;font-weight:bold;margin:3px 0 6px}
table{border-collapse:collapse;width:100%}th,td{padding:2px 4px;white-space:nowrap;vertical-align:top}
thead th{border-top:1px solid #000;border-bottom:1px solid #000;text-align:left}
td.num,th.num{text-align:right}tr.grp td,tr.grp th{font-weight:bold;text-align:left}
tr.tot td{font-weight:bold;border-top:1px solid #999}tr.big td{font-weight:bold;border-top:1px solid #000;border-bottom:1px solid #000}
.halves{display:flex;gap:12px;align-items:flex-start}.halves>div{flex:1}.band{font-weight:bold;margin:4px 0}
.close{margin-top:8px;font-weight:bold}`;

function shell(r: InOutResult, body: string, landscape: boolean): string {
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(r.title)}</title><style>
${landscape ? '@page{size:A4 landscape;margin:8mm}' : '@page{size:A4;margin:10mm}'}
${STYLE}</style></head><body data-template="${esc(r.report)}">
${everyPage(
  `<h1 data-section="company">${esc(r.company.name)}</h1>
<div class="sub" data-section="address">${esc(r.company.address)}</div>
<div class="ttl" data-section="title">${esc(r.title)}</div>`,
  body,
)}</body></html>`;
}

// ---------------------------------------------------------------------------------------------- LedrInOut

/** One half of LedrInOut: sign '+' is 1.rpt (Jma / In), sign '-' is 2.rpt (Udr / Out). */
function halfHtml(r: InOutResult, sign: '+' | '-'): string {
  const jma = sign === '+';
  const word = jma ? 'Jma' : 'Udr';
  const rows = r.rows.filter((x) => x.sign === sign);
  const opFine = r.opening?.fine ?? 0;
  const opAmt = r.opening?.amount ?? 0;
  // @OpBal > 0 prints in the Jma half, < 0 in the Udr half (as a positive figure)
  const opFineHere = jma ? (opFine > 0 ? opFine : 0) : opFine < 0 ? -opFine : 0;
  const opAmtHere = jma ? (opAmt > 0 ? opAmt : 0) : opAmt < 0 ? -opAmt : 0;
  const money = (x: InOutRow): number => (x.entryType === 'S' ? x.netAmt : jma ? x.crAmt : x.drAmt);
  const head = [
    'Book',
    'Vch No',
    'Date',
    'Item Name',
    'Gr wt',
    'Net wt',
    'Lbr',
    'Oth',
    'Rate',
    `${word} Wt`,
    `${word} Amt`,
  ];
  const out: string[] = [];
  out.push(
    tr(
      'opening',
      td('', '', 3) +
        td('Opening Balance') +
        td('', '', 5) +
        num(blankZero(opFineHere, 3)) +
        num(blankZero(opAmtHere, 2)),
      'grp',
    ),
  );
  for (const [date, inDate] of groupBy(rows, (x) => x.date ?? '')) {
    out.push(tr('group-date', td(date ? dmy(date) : '', '', 11), 'grp'));
    for (const [vch, inVch] of groupBy(inDate, (x) => x.vchNo ?? '')) {
      out.push(tr('group-vch', td(vch, '', 11), 'grp'));
      for (const [ld, inLd] of groupBy(inVch, (x) => x.ldCode ?? '')) {
        out.push(tr('group-ld', td(ld, '', 11), 'grp'));
        for (const [, inItem] of groupBy(inLd, (x) => `${x.itCode ?? ''}${x.touch}${x.west}`)) {
          const stock = inItem.filter((x) => x.entryType === 'S');
          if (stock.length) {
            // Section3: the item-group header, only for ENTRY_TYPE 'S'
            out.push(
              tr(
                'item',
                td(stock[0]!.vchType ?? '') +
                  td(stock[0]!.vchNo ?? '') +
                  td(stock[0]!.date ? dmy(stock[0]!.date) : '') +
                  td(stock[0]!.itDesc ?? '') +
                  num(wt(sum(stock, (x) => x.grossWt))) +
                  num(wt(sum(stock, (x) => x.netWt))) +
                  num(
                    blankZero(
                      sum(stock, (x) => x.lbrAmt),
                      2,
                    ),
                  ) +
                  num(
                    blankZero(
                      sum(stock, (x) => x.othAmt),
                      2,
                    ),
                  ) +
                  num(blankZero(stock[0]!.rate, 2)) +
                  num(wt(sum(stock, (x) => x.fine))) +
                  num(amt(sum(stock, money))),
              ),
            );
          }
          // Section2: the ledger line, only when the Cr / Dr leg is not 0
          for (const x of inItem.filter((y) => y.entryType === 'L' && money(y) !== 0)) {
            out.push(
              tr(
                'ledger',
                td(x.vchType ?? '') +
                  td(x.vchNo ?? '') +
                  td(x.date ? dmy(x.date) : '') +
                  td(x.ldName ?? x.ldCode ?? '') +
                  td('', '', 6) +
                  num(amt(money(x))),
              ),
            );
          }
        }
      }
    }
  }
  const stockRows = rows.filter((x) => x.entryType === 'S');
  const fineTot = round(sum(rows, (x) => x.fine) + opFineHere, 3);
  const amtTot = round(sum(rows, money) + opAmtHere, 2);
  out.push(
    tr(
      'half-total',
      td('', '', 4) +
        num(wt(sum(stockRows, (x) => x.grossWt))) +
        num(wt(sum(stockRows, (x) => x.netWt))) +
        td('', '', 3) +
        num(wt(fineTot)) +
        num(amt(amtTot)),
      'tot',
    ),
  );
  return `<div data-half="${word}"><table><thead><tr>${head
    .map((h, i) => `<th${i >= 4 ? ' class="num"' : ''}>${esc(h)}</th>`)
    .join('')}</tr></thead><tbody>${out.join('')}</tbody></table></div>`;
}

export function ledrInOutHtml(r: InOutResult): string {
  const cl = r.closing ?? { amount: 0, fine: 0 };
  // @BalCrDr: 'Jama' when @ClBal > 0 else 'Udhar'; @BalAmtCrDr the same on @ClAmtBal
  const flag = (v: number): string => (v > 0 ? 'Jama' : 'Udhar');
  const band = `<div class="band" data-section="account">${esc(r.account.acCode)} ${esc(r.account.acName ?? '')}</div>`;
  const closing = `<div class="close" data-section="closing"><span data-field="closing-amount">Closing Balance ${amt(Math.abs(cl.amount))} ${flag(cl.amount)}</span>
 &nbsp; <span data-field="net-fine-balance">Net Fine Balance ${wt(Math.abs(cl.fine))} ${flag(cl.fine)}</span></div>`;
  return shell(
    r,
    `${band}<div class="halves">${halfHtml(r, '+')}${halfHtml(r, '-')}</div>${closing}`,
    true,
  );
}

// ------------------------------------------------------------------------------------ Ac Sale / Ac Purc

const WH_HEAD = [
  'Vch No',
  'Date',
  'Party_Name',
  'Pcs',
  'Gr Wt',
  'Net Wt',
  'Touch',
  'West%',
  'Fine',
  'Rate',
  'Lbr / Oth',
  'BillAmt',
];
const theadHtml = (): string =>
  `<thead><tr>${WH_HEAD.map((h, i) => `<th${i >= 3 ? ' class="num"' : ''}>${esc(h)}</th>`).join('')}</tr></thead>`;

const lineCells = (x: InOutRow, k: number): string =>
  td('') +
  td('') +
  td(`${x.itCode ?? ''} ${x.itDesc ?? ''}`.trim()) +
  num(f(k * x.pcs, 0)) +
  num(wt(k * x.grossWt)) +
  num(wt(k * x.netWt)) +
  num(f(x.touch, 2)) +
  num(f(x.west, 3)) +
  num(wt(k * x.fine)) +
  num(f(x.rate, 2)) +
  num(amt(k * (x.lbrAmt + x.othAmt))) +
  num(amt(k * x.netAmt));

const sumCells = (
  rows: InOutRow[],
  k: (r: InOutRow) => number,
  label: string,
  bill: string,
): string => {
  const s = (g: (r: InOutRow) => number) => sum(rows, (x) => k(x) * g(x));
  return (
    td(label, '', 3) +
    num(
      f(
        s((x) => x.pcs),
        0,
      ),
    ) +
    num(wt(s((x) => x.grossWt))) +
    num(wt(s((x) => x.netWt))) +
    td('', '', 2) +
    num(wt(s((x) => x.fine))) +
    td('') +
    num(amt(s((x) => x.lbrAmt + x.othAmt))) +
    num(bill)
  );
};

/** Voucher group: header (number, date, book name), lines, footer. Sums are signed by `k`. */
function voucherHtml(rows: InOutRow[], k: (r: InOutRow) => number, withBill: boolean): string {
  const first = rows[0]!;
  const out = [
    tr(
      'voucher',
      td(first.vchNo ?? '') +
        td(first.date ? dmy(first.date) : '') +
        td(first.bookName ?? '', '', 10),
      'grp',
    ),
  ];
  for (const x of rows) out.push(tr('line', lineCells(x, k(x))));
  out.push(
    tr('voucher-total', sumCells(rows, k, '', withBill ? amt(k(first) * first.totAmt) : ''), 'tot'),
  );
  return out.join('');
}

export function wholesaleHtml(r: InOutResult): string {
  const k = (): number => 1;
  const body: string[] = [];
  for (const [, party] of groupBy(r.rows, (x) => x.acCode ?? '')) {
    body.push(tr('party', td(party[0]!.partyName ?? party[0]!.acCode ?? '', '', 12), 'grp'));
    for (const [, v] of groupBy(party, (x) => `${x.coBook}|${x.vchNo}`))
      body.push(voucherHtml(v, k, false));
    body.push(
      tr(
        'party-total',
        sumCells(party, k, 'Party Total :', amt(sum(party, (x) => x.netAmt))),
        'big',
      ),
    );
  }
  body.push(
    tr('report-total', sumCells(r.rows, k, 'Total :', amt(sum(r.rows, (x) => x.netAmt))), 'big'),
  );
  return shell(
    r,
    `<table data-table="${esc(r.report)}">${theadHtml()}<tbody>${body.join('')}</tbody></table>`,
    false,
  );
}

const IN_OUT_CAPTION: Record<string, string> = {
  I: 'Purchase / Recept',
  O: 'Purchase Return / Issue',
};

export function purchaseHtml(r: InOutResult): string {
  const body: string[] = [];
  for (const [, party] of groupBy(r.rows, (x) => x.acCode ?? '')) {
    body.push(tr('party', td(party[0]!.partyName ?? party[0]!.acCode ?? '', '', 12), 'grp'));
    for (const [flag, inOut] of groupBy(party, (x) => x.inOut ?? '')) {
      const caption = IN_OUT_CAPTION[flag] ?? '';
      body.push(tr('in-out', td(caption, '', 12), 'grp'));
      for (const [, v] of groupBy(inOut, (x) => `${x.coBook}|${x.vchNo}`))
        body.push(voucherHtml(v, sgn, true));
      body.push(
        tr(
          'in-out-total',
          sumCells(inOut, sgn, `${caption} Total :`, amt(sum(inOut, (x) => sgn(x) * x.netAmt))),
          'tot',
        ),
      );
    }
    body.push(
      tr(
        'party-total',
        sumCells(party, sgn, 'Party Total :', amt(sum(party, (x) => sgn(x) * x.netAmt))),
        'big',
      ),
    );
  }
  body.push(
    tr(
      'report-total',
      sumCells(r.rows, sgn, 'Total :', amt(sum(r.rows, (x) => sgn(x) * x.netAmt))),
      'big',
    ),
  );
  return shell(
    r,
    `<table data-table="${esc(r.report)}">${theadHtml()}<tbody>${body.join('')}</tbody></table>`,
    false,
  );
}

/** The printed HTML of any In Out / Ac Purc result, by its template. */
export function inOutPrintHtml(r: InOutResult): string {
  if (r.report === 'LedrInOut') return ledrInOutHtml(r);
  return r.report === 'AcPurcRpt' ? purchaseHtml(r) : wholesaleHtml(r);
}
