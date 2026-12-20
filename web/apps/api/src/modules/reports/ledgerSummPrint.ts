import { round } from '@datacare/core';
import { escapeHtml as esc } from './render.js';
import { dmy } from './ledgerFinePrints.js';
import type { SummResult, SummRow } from './ledgerSumm.js';

/**
 * The printed page of the Ledger Report voucher-wise Gold and Silver summaries, built from the Crystal layouts
 * (extraction_output/rpt_xml/JmUdFineHzSummVch.xml, JmUdFineHzSumm.xml, JmUdFineSlHz.xml, JmUdFineSlSum.xml). The Crystal
 * positions are not reproduced; the sections, groups, captions, suppress rules and totals are.
 *
 *   JmUdFineHzSummVch / JmUdFineHzSumm / JmUdFineSlHz   A4 landscape, two side-by-side subreports (1.rpt Jma = sign '+',
 *     2.rpt Udr = sign '-'). Groups VCH_DATE (hidden) > VCH_NO (the voucher number line, Jma half only) > [LD_CODE
 *     (hidden)] > @ItmTchGroup (Vch: LC+YEAR+BOOK+VCH; the others: IT_CODE+touch+west). The group header line
 *     (type, number, date, [item, touch, west], weights, Oth/Rate, fine, amount) is suppressed when its fine sum is 0; a
 *     detail line prints only for a money leg (amount <> 0 and, for gold, no fine). The page header has the opening
 *     balance (Jma half when OpBal >= 0, Udr half when <= 0), the footer the closing balance, the net fine balance, and
 *     the fine and amount totals with the opening added to the side it belongs to.
 *   JmUdFineSlSum  one table: grouped by voucher (CO_CODE+LC+YEAR+BOOK+VCH); every line prints its Cr and Dr weights,
 *     fine, amount and cut rate (the line of book 032 is suppressed), the voucher footer sums them. Opening and closing
 *     rows as above.
 */

const f = (v: number, dp: number): string => round(v, dp).toFixed(dp);
const blankZero = (v: number, dp: number): string => (v === 0 ? '' : f(v, dp));
const td = (v: string, cls = '', colspan = 0): string =>
  `<td${cls ? ` class="${cls}"` : ''}${colspan ? ` colspan="${colspan}"` : ''}>${esc(v)}</td>`;
const num = (v: string): string => td(v, 'num');
const tr = (kind: string, cells: string, cls = ''): string =>
  `<tr data-row="${kind}"${cls ? ` class="${cls}"` : ''}>${cells}</tr>`;
const sum = (rows: SummRow[], g: (r: SummRow) => number): number =>
  rows.reduce((t, r) => t + g(r), 0);

const cmp = (a: string | number | null, b: string | number | null): number =>
  a === b ? 0 : (a ?? '') < (b ?? '') ? -1 : 1;

function groupBy<T>(rows: readonly T[], key: (r: T) => string): Array<[string, T[]]> {
  const map = new Map<string, T[]>();
  for (const r of rows) map.set(key(r), [...(map.get(key(r)) ?? []), r]);
  return [...map.entries()];
}

export const STYLE = `body{font:11px Arial,Helvetica,sans-serif;color:#111;margin:10px}
h1{font-size:15px;margin:0;text-align:center}.sub{text-align:center;margin:1px 0}.ttl{text-align:center;font-weight:bold;margin:3px 0 6px}
table{border-collapse:collapse;width:100%}th,td{padding:2px 4px;white-space:nowrap;vertical-align:top}
thead th{border-top:1px solid #000;border-bottom:1px solid #000;text-align:left}
td.num,th.num{text-align:right}tr.grp td,tr.grp th{font-weight:bold;text-align:left}
tr.tot td{font-weight:bold;border-top:1px solid #999}tr.big td{font-weight:bold;border-top:1px solid #000;border-bottom:1px solid #000}
.halves{display:flex;gap:12px;align-items:flex-start}.halves>div{flex:1}.band{font-weight:bold;margin:4px 0}
.close{margin-top:8px;font-weight:bold}`;

export function shell(
  title: string,
  report: string,
  company: { name: string; address: string },
  body: string,
  landscape = true,
): string {
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>
${landscape ? '@page{size:A4 landscape;margin:8mm}' : '@page{size:A4;margin:10mm}'}
${STYLE}</style></head><body data-template="${esc(report)}">
<h1 data-section="company">${esc(company.name)}</h1>
<div class="sub" data-section="address">${esc(company.address)}</div>
<div class="ttl" data-section="title">${esc(title)}</div>
${body}</body></html>`;
}

/** @AcName of the page band: name & " ," & city when the city is not blank. */
const acLabel = (r: SummResult): string =>
  r.account.city ? `${r.account.acName ?? ''} ,${r.account.city}` : (r.account.acName ?? '');

/** The data-type condition of the sub-reports: A or B exactly, else both A and B (rpt_xml 1.rpt/2.rpt record selection). */
const dtOk = (r: SummResult, x: SummRow): boolean =>
  r.dataType === 'A' || r.dataType === 'B'
    ? x.dataType === r.dataType
    : x.dataType === 'A' || x.dataType === 'B';

/** The main report's rows: VCH_DATE >= from, and the data type when it is A or B (RP_LEDR.cs:8634-8644, :8858-8868). */
function mainRows(r: SummResult): SummRow[] {
  return r.rows.filter(
    (x) =>
      (x.date ?? '') >= r.period.fromDate &&
      (r.dataType !== 'A' && r.dataType !== 'B' ? true : x.dataType === r.dataType),
  );
}

const inRange = (r: SummResult, x: SummRow): boolean =>
  (x.date ?? '') >= r.period.fromDate && (x.date ?? '') <= r.period.toDate;

const flag = (v: number): string => (v > 0 ? 'Jama' : 'Udhar');

interface HalfCfg {
  byItem: boolean;
  /** Silver Hz: items of type G are not part of the print; a row without an item is kept (Crystal null default). */
  noGoldItems: boolean;
  /** Gold: a detail line needs no fine of the side; Silver Hz: the amount alone decides. */
  detailNeedsNoFine: boolean;
  /** The Jma header line carries the amount (Gold layouts); the Silver Hz header has no amount cell. */
  headerAmount: boolean;
  /** @ItDesc names the counter account (Silver Hz) or the FINE_DATA name (Gold) when there is no net weight. */
  ldDesc: boolean;
  /** The Gold layouts read the AC_MAST_LD name, 'RATE CUT' for a blank LD_CODE (@AcName). */
  rateCutLabel: boolean;
}

const CFG: Record<string, HalfCfg> = {
  JmUdFineHzSummVch: {
    byItem: false,
    noGoldItems: false,
    detailNeedsNoFine: true,
    headerAmount: true,
    ldDesc: false,
    rateCutLabel: true,
  },
  JmUdFineHzSumm: {
    byItem: true,
    noGoldItems: false,
    detailNeedsNoFine: true,
    headerAmount: true,
    ldDesc: false,
    rateCutLabel: true,
  },
  JmUdFineSlHz: {
    byItem: true,
    noGoldItems: true,
    detailNeedsNoFine: false,
    headerAmount: false,
    ldDesc: true,
    rateCutLabel: false,
  },
};

function halfHtml(r: SummResult, sign: '+' | '-', cfg: HalfCfg): string {
  const jma = sign === '+';
  const word = jma ? 'Jma' : 'Udr';
  const own = (x: SummRow): boolean =>
    jma ? x.crAmt !== 0 || x.sign === '+' : x.drAmt !== 0 || x.sign === '-';
  const rows = r.rows
    .filter((x) => {
      if (cfg.noGoldItems) {
        // Silver Hz: {ITEM_MAST.IT_TYPE} <> 'G', dates, data type; the side is not part of this selection
        return x.itemType !== 'G' && inRange(r, x) && dtOk(r, x);
      }
      // Gold: (account AND dates AND amount <> 0) OR (sign AND data type): AND binds before OR (Crystal)
      const money = jma ? x.crAmt !== 0 : x.drAmt !== 0;
      return (inRange(r, x) && money) || (x.sign === sign && dtOk(r, x));
    })
    .filter((x) => (cfg.noGoldItems ? true : own(x)))
    .sort(
      (a, b) =>
        cmp(a.date, b.date) ||
        cmp(a.vchNo, b.vchNo) ||
        (cfg.byItem
          ? cmp(a.ldCode, b.ldCode) ||
            cmp(`${a.itCode ?? ''}${a.touch}${a.west}`, `${b.itCode ?? ''}${b.touch}${b.west}`)
          : cmp(
              `${a.coBook ?? ''}${a.coYear ?? ''}${a.vchNo ?? ''}`,
              `${b.coBook ?? ''}${b.coYear ?? ''}${b.vchNo ?? ''}`,
            )) ||
        cmp(a.gi, b.gi) ||
        cmp(a.ord, b.ord),
    );
  const side = (x: SummRow): boolean => x.sign === sign;
  const fineOf = (x: SummRow): number => (side(x) ? x.fine : 0);
  const gw = (x: SummRow): number => (side(x) ? x.grossWt : 0);
  const nw = (x: SummRow): number => (side(x) ? x.netWt : 0);
  const amtOf = (x: SummRow): number => (jma ? x.crAmt : x.drAmt);
  const itKey = (x: SummRow): string =>
    cfg.byItem
      ? `${x.itCode ?? ''}${x.touch}${x.west}`
      : `${x.coBook ?? ''}|${x.coYear ?? ''}|${x.vchNo ?? ''}`;
  const acName = (x: SummRow): string =>
    cfg.rateCutLabel ? ((x.ldCode ?? '') === '' ? 'RATE CUT' : (x.ldName ?? '')) : (x.ldName ?? '');
  const itDesc = (x: SummRow): string =>
    x.netWt === 0 ? (cfg.ldDesc ? (x.ldName ?? '') : (x.acName ?? '')) : (x.itDesc ?? '');
  const othRate = (x: SummRow): number => x.rate; // @Rate_OthAmt: LBR_AMT + OTH_AMT is 0 in these rows, so ITM_RATE
  const opFine = r.opening.fine;
  const opAmt = r.opening.amount;
  const opFineHere = jma ? (opFine >= 0 ? opFine : 0) : opFine <= 0 ? -opFine : 0;
  const opAmtHere = jma ? (opAmt >= 0 ? opAmt : 0) : opAmt <= 0 ? -opAmt : 0;
  const head = ['Book', 'Vch No', 'Date']
    .concat(cfg.byItem ? ['Item Name'] : ['Party Name'])
    .concat(['Gr wt', 'Net wt'])
    .concat(cfg.byItem ? ['Touch', 'West'] : [])
    .concat(['Oth / Cut', `${word} Wt`, `${word} Amt`]);
  const span = head.length;
  const out: string[] = [];
  out.push(
    tr(
      'opening',
      td('Opening Balance', '', span - 2) +
        num(blankZero(opFineHere, 3)) +
        num(blankZero(opAmtHere, 2)),
      'grp',
    ),
  );
  for (const [, inDate] of groupBy(rows, (x) => x.date ?? '')) {
    for (const [vch, inVch] of groupBy(inDate, (x) => x.vchNo ?? '')) {
      // Section8: the voucher number line, in the Jma half only (hidden in 2.rpt)
      if (jma) out.push(tr('group-vch', td(vch, '', span), 'grp'));
      for (const [, inItem] of groupBy(inVch, itKey)) {
        const first = inItem[0]!;
        const fineSum = sum(inItem, fineOf);
        // Section3: suppressed when Sum(CrFine / DrFine) = 0
        if (round(fineSum, 3) !== 0) {
          out.push(
            tr(
              'item',
              td(first.vchType ?? '') +
                td(first.vchNo ?? '') +
                td(first.date ? dmy(first.date) : '') +
                (cfg.byItem ? td(itDesc(first)) : td('')) +
                num(f(sum(inItem, gw), 3)) +
                num(f(sum(inItem, nw), 3)) +
                (cfg.byItem ? num(f(first.touch, 2)) + num(f(first.west, 3)) : '') +
                num(blankZero(othRate(first), 2)) +
                num(f(fineSum, 3)) +
                num(cfg.headerAmount ? f(sum(inItem, amtOf), 2) : ''),
            ),
          );
        }
        for (const x of inItem) {
          // Section2: a money leg; Gold also needs no fine on this side
          if (amtOf(x) === 0) continue;
          if (cfg.detailNeedsNoFine && fineOf(x) !== 0) continue;
          out.push(
            tr(
              'ledger',
              td(x.vchType ?? '') +
                td(x.vchNo ?? '') +
                td(x.date ? dmy(x.date) : '') +
                td(acName(x)) +
                num(blankZero(gw(x), 3)) +
                num(blankZero(nw(x), 3)) +
                (cfg.byItem ? td('', '', 2) : '') +
                td('') +
                num(blankZero(fineOf(x), 3)) +
                num(f(amtOf(x), 2)),
            ),
          );
        }
      }
    }
  }
  const tot = (g: (x: SummRow) => number): number => sum(rows, g);
  out.push(
    tr(
      'half-total',
      td('', '', 3) +
        td('') +
        num(f(tot(gw), 3)) +
        num(f(tot(nw), 3)) +
        (cfg.byItem ? td('', '', 2) : '') +
        td('') +
        num(f(tot(fineOf), 3)) +
        num(f(tot(amtOf), 2)),
      'tot',
    ),
  );
  return `<div data-half="${word}"><table><thead><tr>${head
    .map((h, i) => `<th${i >= (cfg.byItem ? 4 : 4) ? ' class="num"' : ''}>${esc(h)}</th>`)
    .join('')}</tr></thead><tbody>${out.join('')}</tbody></table></div>`;
}

/** The footer balance block shared by the four layouts (Section13 of the main report). */
function closingHtml(
  r: SummResult,
  fineDr: number,
  fineCr: number,
  amtDr: number,
  amtCr: number,
): string {
  const op = r.opening;
  const cl = r.closing;
  // FilneCrTot / AmtCrTot add a positive opening; FineDrTot / AmtDrTot subtract a negative one
  const crFine = op.fine > 0 ? fineCr + op.fine : fineCr;
  const drFine = op.fine < 0 ? fineDr - op.fine : fineDr;
  const crAmt = op.amount > 0 ? amtCr + op.amount : amtCr;
  const drAmt = op.amount < 0 ? amtDr - op.amount : amtDr;
  return `<div class="close" data-section="closing">
<span data-field="fine-totals">Fine Jma ${f(crFine, 3)} Udr ${f(drFine, 3)}</span> &nbsp;
<span data-field="amount-totals">Amount Jma ${f(crAmt, 2)} Udr ${f(drAmt, 2)}</span><br>
<span data-field="closing-amount">Closing Balance ${f(Math.abs(cl.amount), 2)} ${flag(cl.amount)}</span> &nbsp;
<span data-field="net-fine-balance">Net Fine Balance ${f(Math.abs(cl.fine), 3)} ${flag(cl.fine)}</span></div>`;
}

function hzHtml(r: SummResult): string {
  const cfg = CFG[r.report]!;
  const main = mainRows(r);
  const fineCr = sum(main, (x) => (x.sign === '+' ? x.fine : 0));
  const fineDr = sum(main, (x) => (x.sign === '-' ? x.fine : 0));
  const band = `<div class="band" data-section="account">${esc(r.account.acCode)} ${esc(acLabel(r))}</div>`;
  return shell(
    r.title,
    r.report,
    r.company,
    `${band}<div class="halves">${halfHtml(r, '+', cfg)}${halfHtml(r, '-', cfg)}</div>${closingHtml(
      r,
      fineDr,
      fineCr,
      sum(main, (x) => x.drAmt),
      sum(main, (x) => x.crAmt),
    )}`,
  );
}

// ------------------------------------------------------------------------------------------ JmUdFineSlSum

function slSumHtml(r: SummResult): string {
  const main = mainRows(r).sort(
    (a, b) =>
      cmp(
        `${a.coYear ?? ''}${a.coBook ?? ''}${a.vchNo ?? ''}`,
        `${b.coYear ?? ''}${b.coBook ?? ''}${b.vchNo ?? ''}`,
      ) ||
      cmp(a.gi, b.gi) ||
      cmp(a.ord, b.ord),
  );
  const rec = (x: SummRow, v: number): number => (x.sign === '+' ? v : 0);
  const isu = (x: SummRow, v: number): number => (x.sign === '-' ? v : 0);
  const crFine = (x: SummRow): number => rec(x, x.fine);
  const drFine = (x: SummRow): number => (x.sign === '-' && x.coBook !== '032' ? x.fine : 0);
  const cut = (x: SummRow): number => (x.acName === 'RATE CUT' ? x.rate : 0);
  const head = [
    'Book',
    'Vch Date',
    'Vch No',
    'Cr Gwt',
    'Cr Nwt',
    'Lbr/Oth',
    'Cr Fine',
    'Cr Amt',
    'Dr gwt',
    'Dr nwt',
    'Lbr/Oth',
    'Dr Fine',
    'Dr Amt',
    'Cut Rate',
  ];
  const op = r.opening;
  const out: string[] = [
    tr(
      'opening',
      td('Opening Balance', '', 4) +
        td('') +
        num(f(op.fine, 3)) +
        num(f(op.amount, 2)) +
        td('', '', 3) +
        num(f(op.fine, 3)) +
        num(f(op.amount, 2)) +
        td(''),
      'grp',
    ),
  ];
  for (const [, v] of groupBy(
    main,
    (x) => `${x.coYear ?? ''}|${x.coBook ?? ''}|${x.vchNo ?? ''}`,
  )) {
    for (const x of v) {
      // Section9: the line of book 032 is suppressed
      if (x.coBook === '032') continue;
      out.push(
        tr(
          'line',
          td('', '', 3) +
            num(f(rec(x, x.grossWt), 3)) +
            num(f(rec(x, x.netWt), 3)) +
            num(f(rec(x, 0), 2)) +
            num(f(crFine(x), 3)) +
            num(f(x.crAmt, 2)) +
            num(f(isu(x, x.grossWt), 3)) +
            num(f(isu(x, x.netWt), 3)) +
            num(f(0, 2)) +
            num(f(drFine(x), 3)) +
            num(f(x.drAmt, 2)) +
            num(f(cut(x), 2)),
        ),
      );
    }
    const first = v[0]!;
    out.push(
      tr(
        'voucher-total',
        td(first.vchType ?? '') +
          td(first.date ? dmy(first.date) : '') +
          td(first.vchNo ?? '') +
          num(
            f(
              sum(v, (x) => rec(x, x.grossWt)),
              3,
            ),
          ) +
          num(
            f(
              sum(v, (x) => rec(x, x.netWt)),
              3,
            ),
          ) +
          num(f(0, 2)) +
          num(f(sum(v, crFine), 3)) +
          num(
            f(
              sum(v, (x) => x.crAmt),
              2,
            ),
          ) +
          num(
            f(
              sum(v, (x) => isu(x, x.grossWt)),
              3,
            ),
          ) +
          num(
            f(
              sum(v, (x) => isu(x, x.netWt)),
              3,
            ),
          ) +
          num(f(0, 2)) +
          num(f(sum(v, drFine), 3)) +
          num(
            f(
              sum(v, (x) => x.drAmt),
              2,
            ),
          ) +
          num(f(sum(v, cut), 2)),
        'tot',
      ),
    );
  }
  const band = `<div class="band" data-section="account">${esc(r.account.acCode)} ${esc(acLabel(r))}</div>`;
  const table = `<table data-table="${esc(r.report)}"><thead><tr>${head
    .map((h, i) => `<th${i >= 3 ? ' class="num"' : ''}>${esc(h)}</th>`)
    .join('')}</tr></thead><tbody>${out.join('')}</tbody></table>`;
  return shell(
    r.title,
    r.report,
    r.company,
    `${band}${table}${closingHtml(
      r,
      sum(main, drFine),
      sum(main, crFine),
      sum(main, (x) => x.drAmt),
      sum(main, (x) => x.crAmt),
    )}`,
  );
}

/** The printed HTML of a Gold or Silver voucher-wise summary, by its template. */
export function summPrintHtml(r: SummResult): string {
  return r.report === 'JmUdFineSlSum' ? slSumHtml(r) : hzHtml(r);
}
