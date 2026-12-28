import { round } from '@datacare/core';
import { crystalPage, fieldsOf, headingOf } from './crystalPage.js';
import { dmy } from './ledgerFinePrints.js';
import { halvesHeading, halvesHtml, type SideLine } from './ledgerHalvesPage.js';
import { LIST_FORMS } from './listForms.js';
import { PRINT_FORMS } from './rpAll/printForms.js';
import type { InOutResult, InOutRow } from './ledgerInOut.js';

/**
 * The printed page of the Ledger Report In Out / Ac Sale / Ac Purc prints, drawn from the Crystal layouts
 * (extraction_output/rpt_xml/LedrInOut.xml, AcSaleWhRpt.xml, AcPurcWhRpt.xml, AcPurcRpt.xml):
 *   LedrInOut    A4 landscape, a Jma (sign '+') and an Udr half (sign '-'), ledgerHalvesPage.ts.
 *   AcSaleWhRpt / AcPurcWhRpt  groups MAIN_STOCK.AC_CODE (party name) > @Group (voucher: number, date, book name);
 *                voucher footer sums, "Party Total :" and the report "Total :".
 *   AcPurcRpt    groups PR_DATA.AC_CODE > @InOutType (captions "Purchase / Recept" for I, "Purchase Return / Issue" for O)
 *                > @Group (voucher); voucher footer with PR_DATA.TOT_AMT, "Total :" per In/Out group, "Party Total :" and
 *                the report total.
 */

/** The halves and Ac Purc print dates as `01/12/23`, as their sister layouts do (V-G111-silver-hz-desk.png). */
const shortDate = (iso: string): string =>
  `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(2, 4)}`;
const sum = (rows: InOutRow[], g: (r: InOutRow) => number): number =>
  rows.reduce((t, r) => t + g(r), 0);

function groupBy<T>(rows: readonly T[], key: (r: T) => string): Array<[string, T[]]> {
  const map = new Map<string, T[]>();
  for (const r of rows) map.set(key(r), [...(map.get(key(r)) ?? []), r]);
  return [...map.entries()];
}

/** The signed multiplier of an Ac Purc row: + In, - Out, 0 for any other flag (rpt_xml/AcPurcRpt.xml @NetAmt). */
const sgn = (r: InOutRow): number => (r.inOut === 'I' ? 1 : r.inOut === 'O' ? -1 : 0);

// ---------------------------------------------------------------------------------------------- LedrInOut

/** One half of LedrInOut: sign '+' is 1.rpt (Jma / In), sign '-' is 2.rpt (Udr / Out). */
function halfLines(r: InOutResult, sign: '+' | '-'): SideLine[] {
  const rows = r.rows.filter((x) => x.sign === sign);
  const money = (x: InOutRow): number =>
    x.entryType === 'S' ? x.netAmt : sign === '+' ? x.crAmt : x.drAmt;
  const weights = (of: InOutRow[]) => ({
    gross: round(
      sum(of, (x) => x.grossWt),
      3,
    ),
    net: round(
      sum(of, (x) => x.netWt),
      3,
    ),
  });
  const head = (x: InOutRow) => ({
    type: x.vchType,
    vchNo: x.vchNo,
    date: x.date ? shortDate(x.date) : '',
  });
  const amount = (of: InOutRow[], g: (x: InOutRow) => number) => round(sum(of, g), 2);
  const out: SideLine[] = [];
  // Groups VCH_DATE > VCH_NO > LD_CODE > @ItmTchGroup; the headers of the first three are suppressed or drill-down only.
  const key = (x: InOutRow): string =>
    [x.date, x.vchNo, x.ldCode, `${x.itCode ?? ''}${x.touch}${x.west}`]
      .map((v) => v ?? '')
      .join('|');
  for (const [, inItem] of groupBy(rows, key)) {
    const stock = inItem.filter((x) => x.entryType === 'S');
    // Section3: only for ENTRY_TYPE 'S'. The file prints Lbr, Oth and the amount of the group's first record beside the
    // weights of them all; the web adds them up, as the total under the half does.
    if (stock.length)
      out.push({
        band: 'Item',
        kind: 'item',
        values: {
          ...head(stock[0]!),
          name: stock[0]!.itDesc,
          ...weights(stock),
          lbr: amount(stock, (x) => x.lbrAmt),
          oth: amount(stock, (x) => x.othAmt),
          fine: 0, // {@CrFine} / {@DrFine} are 0: a dash (U479)
          rate: stock[0]!.rate,
          amount: amount(stock, money),
        },
      });
    // Section2: the ledger line, only when the Cr / Dr leg is not 0
    for (const x of inItem)
      if (x.entryType === 'L' && money(x) !== 0)
        out.push({
          band: 'Line',
          kind: 'ledger',
          values: { ...head(x), name: x.ldName ?? x.ldCode, amount: money(x) },
        });
  }
  out.push({
    band: 'Total',
    kind: 'half-total',
    values: { ...weights(rows), amount: amount(rows, money) },
  });
  return out;
}

/**
 * LedrInOut. Its Jma Wt and Udr Wt columns stay empty: the file sets the fine of a line to 0 ({@CrFine} of 1.rpt, {@DrFine}
 * of 2.rpt) and suppresses the fine of the closing line; the account's fine stands in the opening and in "Net Fine
 * Balance". The closing line of a half is the opening and every row's CR_AMT / DR_AMT
 * ({@AmtCrTot}, {@AmtDrTot}; a stock row carries its NET_AMT there, RP_LEDR.cs:9157).
 */
export function ledrInOutHtml(r: InOutResult): string {
  const opening = r.opening ?? { amount: 0, fine: 0 };
  const side = (g: (x: InOutRow) => number, op: number) => ({
    fine: 0,
    amount: round(sum(r.rows, g) + Math.max(op, 0), 2),
  });
  return halvesHtml({
    report: r.report,
    title: r.title,
    heading: halvesHeading(r, r.account.acName ?? ''),
    balances: {
      opening,
      jma: side((x) => x.crAmt, opening.amount),
      udr: side((x) => x.drAmt, -opening.amount),
      closing: r.closing ?? { amount: 0, fine: 0 },
    },
    jma: halfLines(r, '+'),
    udr: halfLines(r, '-'),
  });
}

// ------------------------------------------------------------------------------------ Ac Sale / Ac Purc

/** The sums of a group, each signed by `k`. */
const sumsOf = (rows: InOutRow[], k: (r: InOutRow) => number) => {
  const s = (g: (r: InOutRow) => number, dp: number) =>
    round(
      sum(rows, (x) => k(x) * g(x)),
      dp,
    );
  return {
    pcs: s((x) => x.pcs, 3),
    gross: s((x) => x.grossWt, 3),
    net: s((x) => x.netWt, 3),
    fine: s((x) => x.fine, 3),
    other: s((x) => x.lbrAmt + x.othAmt, 2),
    total: s((x) => x.netAmt, 2),
  };
};
const voucherKey = (x: InOutRow): string => `${x.coBook}|${x.vchNo}`;
const nameOf = (party: InOutRow[]): string => party[0]!.partyName ?? party[0]!.acCode ?? '';

/** AcSaleWhRpt / AcPurcWhRpt, drawn from their files (U432): every party begins a new page. */
export function wholesaleHtml(r: InOutResult): string {
  const page = crystalPage(LIST_FORMS[r.report]!, undefined, true);
  const line = (band: string, kind: string, values: Record<string, unknown>, newPage = false) =>
    page.line(band, fieldsOf(values), { kind, newPage });
  const one = (): number => 1;
  const body: string[] = [];
  for (const [, party] of groupBy(r.rows, (x) => x.acCode ?? '')) {
    body.push(line('party', 'party', { name: nameOf(party) }, true));
    for (const [, v] of groupBy(party, voucherKey)) {
      const { vchNo, date, bookName } = v[0]!;
      body.push(line('voucher', 'voucher', { vchNo, date: date ? dmy(date) : '', bookName }));
      for (const x of v)
        body.push(
          line('line', 'line', {
            code: x.itCode,
            name: x.itDesc,
            ...sumsOf([x], one),
            touch: x.touch,
            west: x.west,
            rate: x.rate,
          }),
        );
      body.push(line('voucherTotal', 'voucher-total', sumsOf(v, one)));
    }
    body.push(line('partyTotal', 'party-total', sumsOf(party, one)));
  }
  body.push(line('grand', 'report-total', sumsOf(r.rows, one)));
  return page.html({
    title: r.title,
    heading: headingOf(r.company, r.title),
    body: body.join(''),
    template: r.report,
  });
}

const IN_OUT_CAPTION: Record<string, string> = {
  I: 'Purchase / Recept',
  O: 'Purchase Return / Issue',
};

/**
 * AcPurcRpt, drawn from its file (U432). The lines, the voucher totals and the total of an In / Out group are the bill's
 * own figures; only "Party Total :" and "Total :" take a return off (@Pcs, @Grwt, @NetWt, @Finewt, @OtherTot, @NetAmt).
 */
export function purchaseHtml(r: InOutResult): string {
  const page = crystalPage(PRINT_FORMS.AcPurcRpt!, undefined, true);
  /** The form is shared with Purchase Report -> Party Purc, whose fields may have more than one name. */
  const line = (band: string, kind: string, values: Record<string, unknown>, newPage = false) =>
    page.line(
      band,
      (item) =>
        fieldsOf(values)({
          ...item,
          content: item.content.split(',').find((n) => n in values) ?? item.content,
        }),
      { kind, newPage },
    );
  const one = (): number => 1;
  const figures = (rows: InOutRow[], k: (r: InOutRow) => number) => {
    const { pcs, gross, net, fine, other, total } = sumsOf(rows, k);
    return { pcs, gwt: gross, nwt: net, fine, lbrOth: other, netAmt: total };
  };
  const body: string[] = [];
  for (const [, party] of groupBy(r.rows, (x) => x.acCode ?? '')) {
    body.push(line('g0', 'party', { '@name': nameOf(party) }, true));
    for (const [flag, inOut] of groupBy(party, (x) => x.inOut ?? '')) {
      const caption = IN_OUT_CAPTION[flag] ?? '';
      body.push(line('g1', 'in-out', { '@name': caption }));
      for (const [, v] of groupBy(inOut, voucherKey)) {
        const { vchNo, date, bookName, totAmt } = v[0]!;
        body.push(
          line('vhead', 'voucher', {
            vchNo,
            vchDate: date ? shortDate(date) : '', // `01/12/23`: Q-purch2-party-purc-viewer-desk.png (U412)
            bookParty: bookName,
          }),
        );
        for (const x of v)
          body.push(
            line('line', 'line', {
              itCode: x.itCode,
              itName: x.itDesc,
              ...figures([x], one),
              touch: x.touch,
              westPrc: x.west,
              rate: x.rate,
            }),
          );
        const t = figures(v, one);
        body.push(
          line('voucher', 'voucher-total', {
            vPcs: t.pcs,
            vGwt: t.gwt,
            vNwt: t.nwt,
            vFine: t.fine,
            vLbrOth: t.lbrOth,
            totAmt,
          }),
        );
      }
      body.push(line('f1', 'in-out-total', { '@name': caption, ...figures(inOut, one) }));
    }
    body.push(line('f0', 'party-total', figures(party, sgn)));
  }
  body.push(line('grand', 'report-total', figures(r.rows, sgn)));
  return page.html({
    title: r.title,
    heading: headingOf(r.company, r.title),
    body: body.join(''),
    template: r.report,
  });
}

/** The printed HTML of any In Out / Ac Purc result, by its template. */
export function inOutPrintHtml(r: InOutResult): string {
  if (r.report === 'LedrInOut') return ledrInOutHtml(r);
  return r.report === 'AcPurcRpt' ? purchaseHtml(r) : wholesaleHtml(r);
}
