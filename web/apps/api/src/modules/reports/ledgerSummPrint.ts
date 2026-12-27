import { round } from '@datacare/core';
import { escapeHtml as esc, everyPage } from './render.js';
import type { SummResult, SummRow } from './ledgerSumm.js';

/**
 * The printed page of the Ledger Report voucher-wise Gold and Silver summaries, built from the Crystal layouts
 * (extraction_output/rpt_xml/JmUdFineHzSummVch.xml, JmUdFineHzSumm.xml, JmUdFineSlHz.xml, JmUdFineSlSum.xml). The Crystal
 * positions are not reproduced; the sections, groups, captions, suppress rules and totals are.
 *
 *   JmUdFineHzSummVch / JmUdFineHzSumm / JmUdFineSlHz   A4 landscape, two side-by-side subreports (1.rpt Jma = sign '+',
 *     2.rpt Udr = sign '-'). Groups VCH_DATE (hidden) > VCH_NO > [LD_CODE (hidden)] > @ItmTchGroup (Vch:
 *     LC+YEAR+BOOK+VCH; the others: IT_CODE+touch+west). U251: the VCH_NO group header is "Hide (Drill-Down OK)" in
 *     1.rpt (Area7 EnableHideForDrillDown, JmUdFineSlHz.xml:488, JmUdFineHzSumm.xml:507, JmUdFineHzSummVch.xml:504) and
 *     suppressed in 2.rpt, so the printed page has no voucher-number line. The group header line (type, number, date,
 *     [item, touch, west], weights, Oth/Rate, fine, [amount: JmUdFineHzSumm only; suppressed in the Vch layout, absent in
 *     Silver Hz]) is suppressed when its fine sum is 0; a detail line prints only for a money leg (amount <> 0 and, for
 *     gold, no fine) and shows type, number, date, name, [Oth / Cut in the Vch layout] and the amount (its weights and
 *     fine are suppressed objects). The page header has "Opening Balance" on both halves with the opening fine / amount
 *     on the Jma half when >= 0 and on the Udr half when <= 0 (so 0 prints on both). Each half ends with its weight,
 *     fine and amount totals and its "Closing Balance" line (FilneCrTot / AmtCrTot, FineDrTot / AmtDrTot), then the
 *     Net Fine Balance and the Closing Balance of the account.
 *   JmUdFineSlSum  one table grouped by voucher; the detail section is "Hide (Drill-Down OK)" (JmUdFineSlSum.xml:881),
 *     so only the voucher footer line prints (sums of the Cr and Dr weights, fine, amount and cut rate; book 032 lines
 *     are left out of it). Opening, closing rows as above.
 *   Dates print dd/MM/yy as on the desktop prints (V-G111-silver-hz-desk.png, V9-G111-gold-hz-desk.png).
 */

const f = (v: number, dp: number): string => round(v, dp).toFixed(dp);
/** The desktop prints these layouts' dates as dd/MM/yy (`01/12/23`, V-G111-silver-hz-desk.png). */
const dmy = (iso: string): string => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(2, 4)}`;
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
${everyPage(
  `<h1 data-section="company">${esc(company.name)}</h1>
<div class="sub" data-section="address">${esc(company.address)}</div>
<div class="ttl" data-section="title">${esc(title)}</div>`,
  body,
)}</body></html>`;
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
  /** The header line prints the amount: JmUdFineHzSumm only (suppressed object in the Vch layout, none in Silver Hz). */
  headerAmount: boolean;
  /** The detail line prints {@Rate_OthAmt} under Oth / Cut: the Vch layout only (RateOthAmt1 in Section2). */
  detailRate: boolean;
  /** Decimals of the halves' Closing Balance amount: 0 on the Gold prints (`306527`), 2 on Silver Hz (`228827.00`). */
  closingAmountDp: number;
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
    headerAmount: false,
    detailRate: true,
    closingAmountDp: 0,
    ldDesc: false,
    rateCutLabel: true,
  },
  JmUdFineHzSumm: {
    byItem: true,
    noGoldItems: false,
    detailNeedsNoFine: true,
    headerAmount: true,
    detailRate: false,
    closingAmountDp: 0,
    ldDesc: false,
    rateCutLabel: true,
  },
  JmUdFineSlHz: {
    byItem: true,
    noGoldItems: true,
    detailNeedsNoFine: false,
    headerAmount: false,
    detailRate: false,
    closingAmountDp: 2,
    ldDesc: true,
    rateCutLabel: false,
  },
};

/** A half's "Closing Balance" line (main report Section13): FilneCrTot / AmtCrTot on Jma, FineDrTot / AmtDrTot on Udr. */
interface HalfClosing {
  fine: number;
  amount: number;
}

function halfHtml(r: SummResult, sign: '+' | '-', cfg: HalfCfg, closing: HalfClosing): string {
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
  // Page header: {@OpBal} / {@OpAmtBal} suppressed on Jma when < 0, on Udr when > 0; the value prints as it is.
  const opShown = (v: number): boolean => (jma ? v >= 0 : v <= 0);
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
        num(opShown(opFine) ? f(opFine, 3) : '') +
        num(opShown(opAmt) ? f(opAmt, 2) : ''),
      'grp',
    ),
  );
  for (const [, inDate] of groupBy(rows, (x) => x.date ?? '')) {
    for (const [, inVch] of groupBy(inDate, (x) => x.vchNo ?? '')) {
      // Section8 (the voucher number) is Hide (Drill-Down OK) in 1.rpt and suppressed in 2.rpt: nothing prints (U251).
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
                // {@GrWt}, {@NetWt} and the fine are suppressed objects of Section2
                td('', '', 2) +
                (cfg.byItem ? td('', '', 2) : '') +
                num(cfg.detailRate ? blankZero(othRate(x), 2) : '') +
                td('') +
                num(f(amtOf(x), 2)),
            ),
          );
        }
      }
    }
  }
  const tot = (g: (x: SummRow) => number): number => sum(rows, g);
  // Report footer (1.rpt Section5, 2.rpt Section14): zero weights and fine print blank, the amount without decimals
  // (`13.000 13.000 306527`, `228827`; V9-G111-gold-hz-desk.png, V-G111-silver-hz-desk.png).
  out.push(
    tr(
      'half-total',
      td('', '', 3) +
        td('') +
        num(blankZero(tot(gw), 3)) +
        num(blankZero(tot(nw), 3)) +
        (cfg.byItem ? td('', '', 2) : '') +
        td('') +
        num(blankZero(tot(fineOf), 3)) +
        num(blankZero(tot(amtOf), 0)),
      'tot',
    ),
  );
  out.push(
    tr(
      'half-closing',
      td('Closing Balance', '', span - 2) +
        num(f(closing.fine, 3)) +
        num(f(closing.amount, cfg.closingAmountDp)),
      'big',
    ),
  );
  return `<div data-half="${word}"><table><thead><tr>${head
    .map((h, i) => `<th${i >= (cfg.byItem ? 4 : 4) ? ' class="num"' : ''}>${esc(h)}</th>`)
    .join('')}</tr></thead><tbody>${out.join('')}</tbody></table></div>`;
}

/**
 * The halves' closing totals (main report Section13): FilneCrTot / AmtCrTot add a positive opening, FineDrTot /
 * AmtDrTot subtract a negative one.
 */
function halfClosings(
  r: SummResult,
  fineDr: number,
  fineCr: number,
  amtDr: number,
  amtCr: number,
): { jma: HalfClosing; udr: HalfClosing } {
  const op = r.opening;
  return {
    jma: {
      fine: op.fine > 0 ? fineCr + op.fine : fineCr,
      amount: op.amount > 0 ? amtCr + op.amount : amtCr,
    },
    udr: {
      fine: op.fine < 0 ? fineDr - op.fine : fineDr,
      amount: op.amount < 0 ? amtDr - op.amount : amtDr,
    },
  };
}

/** The account's balances under the halves (Section13): Net Fine Balance, then Closing Balance, each with Jama / Udhar. */
function closingHtml(r: SummResult): string {
  const cl = r.closing;
  return `<div class="close" data-section="closing">
<span data-field="net-fine-balance">Net Fine Balance ${f(Math.abs(cl.fine), 3)} ${flag(cl.fine)}</span><br>
<span data-field="closing-amount">Closing Balance ${f(Math.abs(cl.amount), 2)} ${flag(cl.amount)}</span></div>`;
}

function hzHtml(r: SummResult): string {
  const cfg = CFG[r.report]!;
  const main = mainRows(r);
  const fineCr = sum(main, (x) => (x.sign === '+' ? x.fine : 0));
  const fineDr = sum(main, (x) => (x.sign === '-' ? x.fine : 0));
  const band = `<div class="band" data-section="account">${esc(r.account.acCode)} ${esc(acLabel(r))}</div>`;
  const closing = halfClosings(
    r,
    fineDr,
    fineCr,
    sum(main, (x) => x.drAmt),
    sum(main, (x) => x.crAmt),
  );
  return shell(
    r.title,
    r.report,
    r.company,
    `${band}<div class="halves">${halfHtml(r, '+', cfg, closing.jma)}${halfHtml(r, '-', cfg, closing.udr)}</div>${closingHtml(r)}`,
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
      // Section6: {@OpBal} / {@OpAmtBal} on the Cr side unless < 0, on the Dr side unless > 0
      td('Opening Balance', '', 4) +
        td('', '', 2) +
        num(op.fine >= 0 ? f(op.fine, 3) : '') +
        num(op.amount >= 0 ? f(op.amount, 2) : '') +
        td('', '', 3) +
        num(op.fine <= 0 ? f(op.fine, 3) : '') +
        num(op.amount <= 0 ? f(op.amount, 2) : '') +
        td(''),
      'grp',
    ),
  ];
  for (const [, v] of groupBy(
    main,
    (x) => `${x.coYear ?? ''}|${x.coBook ?? ''}|${x.vchNo ?? ''}`,
  )) {
    // Section9 (the line) is Hide (Drill-Down OK), JmUdFineSlSum.xml:881: only the voucher footer prints (U251).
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
  // Section13: the "Closing Balance" row under the Cr / Dr fine and amount columns (FilneCrTot, AmtCrTot, FineDrTot,
  // AmtDrTot), then the account's Net Fine Balance and Closing Balance.
  const closing = halfClosings(
    r,
    sum(main, drFine),
    sum(main, crFine),
    sum(main, (x) => x.drAmt),
    sum(main, (x) => x.crAmt),
  );
  out.push(
    tr(
      'closing',
      td('Closing Balance', '', 4) +
        td('', '', 2) +
        num(f(closing.jma.fine, 3)) +
        num(f(closing.jma.amount, 2)) +
        td('', '', 3) +
        num(f(closing.udr.fine, 3)) +
        num(f(closing.udr.amount, 2)) +
        td(''),
      'big',
    ),
  );
  const band = `<div class="band" data-section="account">${esc(r.account.acCode)} ${esc(acLabel(r))}</div>`;
  const table = `<table data-table="${esc(r.report)}"><thead><tr>${head
    .map((h, i) => `<th${i >= 3 ? ' class="num"' : ''}>${esc(h)}</th>`)
    .join('')}</tr></thead><tbody>${out.join('')}</tbody></table>`;
  return shell(r.title, r.report, r.company, `${band}${table}${closingHtml(r)}`);
}

/** The printed HTML of a Gold or Silver voucher-wise summary, by its template. */
export function summPrintHtml(r: SummResult): string {
  return r.report === 'JmUdFineSlSum' ? slSumHtml(r) : hzHtml(r);
}
