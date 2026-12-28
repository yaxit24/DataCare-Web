import { round } from '@datacare/core';
import { crystalPage, fieldsOf } from './crystalPage.js';
import {
  closingFields,
  halvesHeading,
  halvesHtml,
  openingFields,
  type HalvesBalances,
  type SideLine,
} from './ledgerHalvesPage.js';
import { LIST_FORMS } from './listForms.js';
import type { SummResult, SummRow } from './ledgerSumm.js';

/**
 * The printed page of the Ledger Report voucher-wise Gold and Silver summaries, built from the Crystal layouts
 * (extraction_output/rpt_xml/JmUdFineHzSummVch.xml, JmUdFineHzSumm.xml, JmUdFineSlHz.xml, JmUdFineSlSum.xml). Drawn from
 * the files (U433).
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

/** The desktop prints these layouts' dates as dd/MM/yy (`01/12/23`, V-G111-silver-hz-desk.png). */
export const dmy = (iso: string): string =>
  `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(2, 4)}`;
const sum = (rows: SummRow[], g: (r: SummRow) => number): number =>
  rows.reduce((t, r) => t + g(r), 0);

export const cmp = (a: string | number | null, b: string | number | null): number =>
  a === b ? 0 : (a ?? '') < (b ?? '') ? -1 : 1;

export function groupBy<T>(rows: readonly T[], key: (r: T) => string): Array<[string, T[]]> {
  const map = new Map<string, T[]>();
  for (const r of rows) map.set(key(r), [...(map.get(key(r)) ?? []), r]);
  return [...map.entries()];
}

/** @AcName of the page band: name & " ," & city when the city is not blank. */
export const acLabel = (r: Pick<SummResult, 'account'>): string =>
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

interface HalfCfg {
  byItem: boolean;
  /** Silver Hz: items of type G are not part of the print; a row without an item is kept (Crystal null default). */
  noGoldItems: boolean;
  /** Gold: a detail line needs no fine of the side; Silver Hz: the amount alone decides. */
  detailNeedsNoFine: boolean;
  /** @ItDesc names the counter account (Silver Hz) or the FINE_DATA name (Gold) when there is no net weight. */
  ldDesc: boolean;
  /** The Gold layouts read the AC_MAST_LD name, 'RATE CUT' for a blank LD_CODE (@AcName). */
  rateCutLabel: boolean;
  /** JmUdFineHz: @ItmTchGroup begins with the book and the voucher number. */
  byBook?: boolean;
}

const CFG: Record<string, HalfCfg> = {
  // Gold with Vch Summ off (G342): its rows are gold only (ledgerFineSources.ts) and carry the account's own text or name.
  JmUdFineHz: {
    byItem: true,
    byBook: true,
    noGoldItems: false,
    detailNeedsNoFine: false,
    ldDesc: true,
    rateCutLabel: false,
  },
  JmUdFineHzSummVch: {
    byItem: false,
    noGoldItems: false,
    detailNeedsNoFine: true,
    ldDesc: false,
    rateCutLabel: true,
  },
  JmUdFineHzSumm: {
    byItem: true,
    noGoldItems: false,
    detailNeedsNoFine: true,
    ldDesc: false,
    rateCutLabel: true,
  },
  JmUdFineSlHz: {
    byItem: true,
    noGoldItems: true,
    detailNeedsNoFine: false,
    ldDesc: true,
    rateCutLabel: false,
  },
};

function halfLines(r: SummResult, sign: '+' | '-', cfg: HalfCfg): SideLine[] {
  const jma = sign === '+';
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
      ? // LD_CODE is a group of its own above @ItmTchGroup (JmUdFineHz.xml:314-317), so a cut and a bank leg stay apart (U414).
        `${x.ldCode ?? ''}|${cfg.byBook ? `${x.coBook ?? ''}|` : ''}${x.itCode ?? ''}${x.touch}${x.west}`
      : `${x.coBook ?? ''}|${x.coYear ?? ''}|${x.vchNo ?? ''}`;
  const acName = (x: SummRow): string =>
    cfg.rateCutLabel ? ((x.ldCode ?? '') === '' ? 'RATE CUT' : (x.ldName ?? '')) : (x.ldName ?? '');
  const itDesc = (x: SummRow): string =>
    x.netWt === 0 ? (cfg.ldDesc ? (x.ldName ?? '') : (x.acName ?? '')) : (x.itDesc ?? '');
  const othRate = (x: SummRow): number => x.rate; // @Rate_OthAmt: LBR_AMT + OTH_AMT is 0 in these rows, so ITM_RATE
  const head = (x: SummRow) => ({
    type: x.vchType,
    vchNo: x.vchNo,
    date: x.date ? dmy(x.date) : '',
  });
  const sums = (of: SummRow[]) => ({
    gross: sum(of, gw),
    net: sum(of, nw),
    fine: sum(of, fineOf),
    amount: sum(of, amtOf),
  });
  const out: SideLine[] = [];
  // VCH_DATE and VCH_NO have no line of their own: Section8 is Hide (Drill-Down OK) in 1.rpt, suppressed in 2.rpt (U251).
  for (const [, inItem] of groupBy(rows, (x) => `${x.date ?? ''}|${x.vchNo ?? ''}|${itKey(x)}`)) {
    const first = inItem[0]!;
    const t = sums(inItem);
    // Section3: suppressed when Sum(CrFine / DrFine) = 0. The layouts without an item have no field for its name.
    if (round(t.fine, 3) !== 0)
      out.push({
        band: 'Item',
        kind: 'item',
        values: {
          ...head(first),
          name: itDesc(first),
          touch: first.touch,
          west: first.west,
          rate: othRate(first),
          ...t,
        },
      });
    for (const x of inItem) {
      // Section2: a money leg; Gold also needs no fine on this side
      if (amtOf(x) === 0) continue;
      if (cfg.detailNeedsNoFine && fineOf(x) !== 0) continue;
      out.push({
        band: 'Line',
        kind: 'ledger',
        values: { ...head(x), name: acName(x), rate: othRate(x), amount: amtOf(x) },
      });
    }
  }
  // Report footer (1.rpt Section5, 2.rpt Section14): zero weights and fine print blank, the amount without decimals.
  out.push({ band: 'Total', kind: 'half-total', values: sums(rows) });
  return out;
}

/**
 * The halves' closing totals (main report Section13): FilneCrTot / AmtCrTot add a positive opening, FineDrTot /
 * AmtDrTot subtract a negative one.
 */
export function halfClosings(
  r: Pick<SummResult, 'opening'>,
  fineDr: number,
  fineCr: number,
  amtDr: number,
  amtCr: number,
): Pick<HalvesBalances, 'jma' | 'udr'> {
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

/** A page of two halves; the Gold and Silver prints without Vch Summ take it too (ledgerFinePrintPage.ts). */
export function hzHtml(r: SummResult): string {
  const cfg = CFG[r.report]!;
  const main = mainRows(r);
  return halvesHtml({
    report: r.report,
    title: r.title,
    heading: halvesHeading(r, acLabel(r)),
    balances: {
      opening: r.opening,
      closing: r.closing,
      ...halfClosings(
        r,
        sum(main, (x) => (x.sign === '-' ? x.fine : 0)),
        sum(main, (x) => (x.sign === '+' ? x.fine : 0)),
        sum(main, (x) => x.drAmt),
        sum(main, (x) => x.crAmt),
      ),
    },
    signedOpening: true,
    jma: halfLines(r, '+', cfg),
    udr: halfLines(r, '-', cfg),
  });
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
  const page = crystalPage(LIST_FORMS.JmUdFineSlSum!, undefined, true);
  const line = (band: string, kind: string, values: Record<string, unknown>) =>
    page.line(band, fieldsOf(values), { kind });
  // Section6: {@OpBal} / {@OpAmtBal} on the Cr side unless < 0, on the Dr side unless > 0
  const out = [line('opening', 'opening', openingFields(r.opening, true))];
  for (const [, v] of groupBy(
    main,
    (x) => `${x.coYear ?? ''}|${x.coBook ?? ''}|${x.vchNo ?? ''}`,
  )) {
    // Section9 (the line) is Hide (Drill-Down OK), JmUdFineSlSum.xml:881: only the voucher footer prints (U251).
    const first = v[0]!;
    out.push(
      line('voucher', 'voucher-total', {
        type: first.vchType,
        date: first.date ? dmy(first.date) : '',
        vchNo: first.vchNo,
        cut: sum(v, cut),
        recGross: sum(v, (x) => rec(x, x.grossWt)),
        recNet: sum(v, (x) => rec(x, x.netWt)),
        recOth: 0,
        crFine: sum(v, crFine),
        crAmt: sum(v, (x) => x.crAmt),
        isuGross: sum(v, (x) => isu(x, x.grossWt)),
        isuNet: sum(v, (x) => isu(x, x.netWt)),
        isuOth: 0,
        drFine: sum(v, drFine),
        drAmt: sum(v, (x) => x.drAmt),
      }),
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
    line(
      'closing',
      'closing',
      closingFields({ opening: r.opening, closing: r.closing, ...closing }),
    ),
    page.line('foot', () => undefined),
  );
  return page.html({
    title: r.title,
    heading: halvesHeading(r, acLabel(r)),
    body: out.join(''),
    template: r.report,
  });
}

/** The printed HTML of a Gold or Silver voucher-wise summary, by its template. */
export function summPrintHtml(r: SummResult): string {
  return r.report === 'JmUdFineSlSum' ? slSumHtml(r) : hzHtml(r);
}
