import { round, toIsoDate } from '@datacare/core';
import { withTxBudget } from '../shared/txBudget.js';
import { acDataScope, num, txt, type LedgerScope, type SummaryRow } from './accountLedgerShared.js';
import { assembleCashBankPrint, type CashBankPrintFigures } from './cashBankOutput.js';
import type { CashBankPrintRecord } from './cashBankPrintData.js';
import { balanceAt, dmy, loadAccountName, type FinePrintQuery } from './ledgerFinePrints.js';
import { shell } from './ledgerSummPrint.js';
import { escapeHtml as esc } from './render.js';
import type { XlsxSheet } from './xlsx.js';

/**
 * The Ledger Report Print button (RP_LEDR BtnPrint_Click, NextDm RP_LEDR.cs:6097-6380) outside the Hz question's Yes:
 *
 *   AcSummLdr  the summary grid on screen (BtnExit "E&xit"): every grid row with a Code is copied into LEDR_AC_DATA
 *              (:6128-6164: CR_AMT = CrAmt cell 6, DR_AMT = DrAmt cell 5, CR/DR_FINE_WT = CrGold 8 / DrGold 7, CR/DR_SL_FINE
 *              = CrSilver 10 / DrSilver 9; captions :5104-5264) and printed with the title "Ledr Report As On <To>"
 *              (:6167-6190). Layout extraction_output/rpt_xml/AcSummLdr.xml: groups AC_GROUP.AC_GR > AC_MAST.AC_NAME, both
 *              ascending; the group header prints AC_GR and AC_GR_NAME; one line per account (Ac Name, Debit Rs, Credit Rs,
 *              G Dr Wt, G Cr Wt, Sl Dr Wt, Sl Cr Wt); "Group Total :" and "Grand Total :" sum the six columns.
 *   AcLedger   inside a drill-down, the question answered No (:6301-6362): opening `Sum(CR_AMT - DR_AMT)` before From
 *              with the location and the data type unless C (:6302), the account's AC_DATA rows From..To with the data
 *              type only when A or B (:6353-6365). The Crystal-control path's title "Ledr Report As On <To>" (:6337-6343) is
 *              the one the Lite desktop printed (orchestration/compare/evidence/C7/C7-ledger-print-after-no-desk.png).
 *              Layout AcLedger.xml: the account name band, "Opening Balance :" (the signed opening in Debit Rs when it is
 *              not above 0 and in Credit Rs when it is not below 0), one line per record sorted VCH_DATE, VCH_NO (Section6
 *              suppressed when CR_AMT + DR_AMT = 0) with IT_DESC under it, "Transaction Total :" and "Closing Balance :".
 *              The figures are the ones the Cash Bank AcLedger print already computes (cashBankOutput.ts).
 *
 * MsLcBoxShow is false in Lite (MS_OPNCOMP.cs:1417-1426), so neither title takes the "Branch - " prefix. The Crystal
 * positions are not reproduced, except AcLedger's column widths (U289); sections, groups, captions, suppress rules,
 * totals and number formats are.
 */

export const LEDR_TITLE = 'Ledr Report As On ';

export interface PrintCompany {
  name: string;
  /** @CoAdd1 = CO_ADD1 + ' ' + CO_ADD2 + ' ' + CO_CITY (AcSummLdr.xml, AcLedger.xml). */
  address: string;
}

/** CO_MAST name and @CoAdd1 of the session company. */
export async function coAdd1Header(tx: any, s: LedgerScope): Promise<PrintCompany> {
  const raw: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
    `SELECT "CO_NAME" AS n, "CO_ADD1" AS a1, "CO_ADD2" AS a2, "CO_CITY" AS city
       FROM "CO_MAST" WHERE tenant_id=$1 AND "CO_CODE"::text=$2 LIMIT 1`,
    s.tenantId,
    String(s.coCode),
  );
  const r = raw[0] ?? {};
  const t = (v: unknown): string => String(v ?? '').trim();
  return { name: t(r.n), address: [t(r.a1), t(r.a2), t(r.city)].join(' ').trim() };
}

// ------------------------------------------------------------------------------------------------ AcLedger

export interface AcLedgerResult {
  report: 'AcLedger';
  company: PrintCompany;
  title: string;
  period: { fromDate: string; toDate: string };
  account: { acCode: string; acName: string | null };
  /** @AcOpAmt: Σ(Cr - Dr) before From (RP_LEDR.cs:6302). */
  openingNet: number;
  records: CashBankPrintRecord[];
}

export async function acLedgerPrint(
  prisma: any,
  s: LedgerScope,
  q: FinePrintQuery,
): Promise<AcLedgerResult> {
  const scope: LedgerScope = { ...s, lcCode: s.lcCode || q.location || undefined };
  return withTxBudget(prisma, s.tenantId, 'read', async (tx: any) => {
    const acName = await loadAccountName(tx, scope, q.acCode);
    const company = await coAdd1Header(tx, scope);
    const op = await balanceAt(tx, scope, q, '<', q.fromDate);
    const params: unknown[] = [];
    const where = acDataScope(scope, { view: 'detail', dataType: undefined }, params);
    params.push(q.acCode, q.fromDate, q.toDate);
    const n = params.length;
    // The Crystal selection: account, dates, location, the data type only when A or B (RP_LEDR.cs:6353-6365)
    let dt = '';
    if (q.dataType === 'A' || q.dataType === 'B') {
      params.push(q.dataType);
      dt = ` AND d."DATA_TYPE"=$${params.length}`;
    }
    const raw: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
      `SELECT d."VCH_TYPE" AS vch_type, d."VCH_NO" AS vch_no, d."VCH_DATE" AS vch_date, d."IT_DESC" AS it_desc,
              ld."AC_NAME" AS ld_name, coalesce(d."CR_AMT",0) AS cr, coalesce(d."DR_AMT",0) AS dr
         FROM "AC_DATA" d
         LEFT JOIN LATERAL (SELECT l."AC_NAME" FROM "AC_MAST" l WHERE l."CO_CODE"=d."CO_CODE" AND l."AC_CODE"=d."LD_CODE"
                             ORDER BY l."LC_CODE" NULLS LAST LIMIT 1) ld ON true
        WHERE ${where} AND d."AC_CODE"=$${n - 2} AND d."VCH_DATE">=$${n - 1}::date AND d."VCH_DATE"<=$${n}::date${dt}
        ORDER BY d."VCH_DATE", d."VCH_NO", d.row_id`,
      ...params,
    );
    return {
      report: 'AcLedger',
      company,
      title: `${LEDR_TITLE}${dmy(q.toDate)}`,
      period: { fromDate: q.fromDate, toDate: q.toDate },
      account: { acCode: q.acCode, acName },
      openingNet: round(op.amount, 2),
      records: raw.map((r) => ({
        vchType: txt(r.vch_type) ?? '',
        vchNo: txt(r.vch_no) ?? '',
        date: toIsoDate(r.vch_date) || null,
        counterName: txt(r.ld_name) ?? '',
        desc: txt(r.it_desc) ?? '',
        drAmt: round(num(r.dr), 2),
        crAmt: round(num(r.cr), 2),
      })),
    };
  });
}

/** AcLedger's figures: Section6 is suppressed when CR_AMT + DR_AMT = 0, which changes no balance or total. */
export function acLedgerFigures(r: AcLedgerResult): CashBankPrintFigures {
  return assembleCashBankPrint(
    r.openingNet,
    r.records.filter((x) => x.crAmt + x.drAmt !== 0),
  );
}

const f2 = (v: number): string => round(v, 2).toFixed(2);
const f3 = (v: number): string => round(v, 3).toFixed(3);
export const td = (v: string, cls = '', colspan = 0): string =>
  `<td${cls ? ` class="${cls}"` : ''}${colspan ? ` colspan="${colspan}"` : ''}>${esc(v)}</td>`;
const num2 = (v: string): string => td(v, 'num');
export const tr = (kind: string, cells: string, cls = ''): string =>
  `<tr data-row="${kind}"${cls ? ` class="${cls}"` : ''}>${cells}</tr>`;
export const PAGE_NO = '<style>@page{@top-right{content:counter(page);font:10px Arial}}</style>';

/**
 * U289: AcLedger.rpt places every column at a fixed x (extraction_output/rpt_xml/AcLedger.xml, twips from the left margin):
 * VCH_TYPE 165, VCH_NO 1110, VCH_DATE 1920, the counter AC_NAME 3000, Debit Rs 6616, Credit Rs 8101, Balance 9420 (@AcBalance,
 * Field22) and @RsCrDr 10695, to the page band's right edge 11190 (165 + 11025). The widths below are those spans, so a page
 * with only the opening and closing rows keeps Debit / Credit / Balance where a page with movement rows has them
 * (WIN2-VERIFY-7 V13-03); a cell clips its text as the Crystal fields (CanGrow False) do.
 */
export const ACLEDGER_COLUMN_TWIPS = [945, 810, 1080, 3616, 1485, 1319, 1275, 495] as const;
const ACLEDGER_TOTAL_TWIPS = ACLEDGER_COLUMN_TWIPS.reduce((a, b) => a + b, 0);
const ACLEDGER_COLGROUP = `<colgroup>${ACLEDGER_COLUMN_TWIPS.map(
  (w) => `<col style="width:${round((w * 100) / ACLEDGER_TOTAL_TWIPS, 2)}%">`,
).join('')}</colgroup>`;
const ACLEDGER_COLUMNS =
  '<style>table.acledger{table-layout:fixed}table.acledger td,table.acledger th{overflow:hidden;text-overflow:clip}</style>';

export function acLedgerHtml(r: AcLedgerResult): string {
  const fig = acLedgerFigures(r);
  const op = fig.openingNet;
  const head = ['Ac Name', '', '', '', 'Debit Rs', 'Credit Rs', 'Balance', '']
    .map((h, i) => `<th${i >= 4 && i <= 6 ? ' class="num"' : ''}>${esc(h)}</th>`)
    .join('');
  const out: string[] = [];
  // Section5: the account name; Section4: "Opening Balance :" with @AcOpAmt in Debit (not > 0) and Credit (not < 0)
  out.push(tr('account', td(r.account.acName ?? r.account.acCode, '', 8), 'grp'));
  out.push(
    tr(
      'opening',
      td('Opening Balance :', 'num', 4) +
        num2(op > 0 ? '' : f2(Math.abs(op))) +
        num2(op < 0 ? '' : f2(op)) +
        td('', '', 2),
      'tot',
    ),
  );
  for (const l of fig.lines) {
    out.push(
      tr(
        'line',
        td(l.vchType) +
          td(l.vchNo) +
          td(l.date ? dmy(l.date) : '') +
          td(l.party) +
          num2(l.drAmt ? f2(l.drAmt) : '') +
          num2(l.crAmt ? f2(l.crAmt) : '') +
          num2(f2(l.balAmt)) +
          td(l.side),
      ),
    );
    // Section8: IT_DESC under the counter account, suppressed when blank
    if (l.desc) out.push(tr('desc', td('', '', 3) + td(l.desc, '', 5)));
  }
  const bal = fig.balDiff;
  out.push(
    tr(
      'transaction-total',
      td('Transaction Total :', 'num', 4) +
        num2(f2(fig.drTotal)) +
        num2(f2(fig.crTotal)) +
        td('', '', 2),
      'tot',
    ),
  );
  // Section10: @BalDiff in Debit when not < 0, in Credit when not > 0, and in Balance with @RsCrDr
  out.push(
    tr(
      'closing',
      td('Closing Balance :', 'num', 4) +
        num2(bal < 0 ? '' : f2(bal)) +
        num2(bal > 0 ? '' : f2(Math.abs(bal))) +
        num2(f2(Math.abs(bal))) +
        td(bal < 0 ? 'Dr' : 'Cr'),
      'big',
    ),
  );
  return shell(
    r.title,
    r.report,
    r.company,
    `${PAGE_NO}${ACLEDGER_COLUMNS}<table data-table="AcLedger" class="acledger">${ACLEDGER_COLGROUP}<thead><tr>${head}</tr></thead><tbody>${out.join('')}</tbody></table>`,
    false,
  );
}

export function acLedgerSheet(r: AcLedgerResult): XlsxSheet {
  const fig = acLedgerFigures(r);
  const op = fig.openingNet;
  const rows: Record<string, unknown>[] = [
    { name: 'Opening Balance :', dr: op > 0 ? null : Math.abs(op), cr: op < 0 ? null : op },
    ...fig.lines.map((l) => ({
      vchType: l.vchType,
      vchNo: l.vchNo,
      date: l.date ? dmy(l.date) : '',
      name: l.party,
      dr: l.drAmt || null,
      cr: l.crAmt || null,
      bal: l.balAmt,
      side: l.side,
      desc: l.desc,
    })),
    { name: 'Transaction Total :', dr: fig.drTotal, cr: fig.crTotal },
    {
      name: 'Closing Balance :',
      dr: fig.balDiff < 0 ? null : fig.balDiff,
      cr: fig.balDiff > 0 ? null : Math.abs(fig.balDiff),
      bal: Math.abs(fig.balDiff),
      side: fig.balDiff < 0 ? 'Dr' : 'Cr',
    },
  ];
  return {
    name: 'AcLedger',
    columns: [
      { header: 'Type', key: 'vchType', type: 'text', width: 8 },
      { header: 'Vch No', key: 'vchNo', type: 'text', width: 10 },
      { header: 'Date', key: 'date', type: 'text', width: 12 },
      { header: 'Ac Name', key: 'name', type: 'text', width: 30 },
      { header: 'Debit Rs', key: 'dr', type: 'number', format: '0.00', width: 14 },
      { header: 'Credit Rs', key: 'cr', type: 'number', format: '0.00', width: 14 },
      { header: 'Balance', key: 'bal', type: 'number', format: '0.00', width: 14 },
      { header: 'Cr/Dr', key: 'side', type: 'text', width: 6 },
      { header: 'Remark', key: 'desc', type: 'text', width: 30 },
    ],
    rows,
  };
}

// ----------------------------------------------------------------------------------------------- AcSummLdr

export interface AcSummLdrRow {
  acCode: string;
  acName: string;
  acGr: string;
  acGrName: string;
  drAmt: number;
  crAmt: number;
  drGold: number;
  crGold: number;
  drSilver: number;
  crSilver: number;
}

export interface AcSummLdrSums {
  drAmt: number;
  crAmt: number;
  drGold: number;
  crGold: number;
  drSilver: number;
  crSilver: number;
}

export interface AcSummLdrResult {
  report: 'AcSummLdr';
  company: PrintCompany;
  title: string;
  groups: Array<{ acGr: string; acGrName: string; lines: AcSummLdrRow[]; total: AcSummLdrSums }>;
  total: AcSummLdrSums;
}

const byText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
export const sumsOf = (lines: readonly AcSummLdrSums[]): AcSummLdrSums => {
  const s = (g: (l: AcSummLdrSums) => number, dp: number) =>
    round(
      lines.reduce((t, l) => t + g(l), 0),
      dp,
    );
  return {
    drAmt: s((l) => l.drAmt, 2),
    crAmt: s((l) => l.crAmt, 2),
    drGold: s((l) => l.drGold, 3),
    crGold: s((l) => l.crGold, 3),
    drSilver: s((l) => l.drSilver, 3),
    crSilver: s((l) => l.crSilver, 3),
  };
};

/** Pure: the AcSummLdr groups from the grid rows and each account's AC_GR / AC_GR_NAME. */
export function buildAcSummLdr(
  rows: readonly SummaryRow[],
  groupOf: ReadonlyMap<string, { acGr: string; acGrName: string; acName: string }>,
): Pick<AcSummLdrResult, 'groups' | 'total'> {
  const lines: AcSummLdrRow[] = rows
    .filter((r) => String(r.acCode ?? '').trim() !== '')
    .map((r) => {
      const g = groupOf.get(r.acCode);
      return {
        acCode: r.acCode,
        // AC_MAST.AC_NAME through LEDR_AC_DATA.AC_CODE
        acName: g?.acName || r.acName || '',
        acGr: g?.acGr ?? '',
        acGrName: g?.acGrName ?? '',
        drAmt: r.drAmt,
        crAmt: r.crAmt,
        drGold: r.drGold,
        crGold: r.crGold,
        drSilver: r.drSilver,
        crSilver: r.crSilver,
      };
    });
  const map = new Map<string, AcSummLdrRow[]>();
  for (const l of lines) map.set(l.acGr, [...(map.get(l.acGr) ?? []), l]);
  const groups = [...map.entries()]
    .sort((a, b) => byText(a[0], b[0]))
    .map(([acGr, inGroup]) => {
      // the AC_MAST.AC_NAME group sorts the lines by name; equal names keep the grid's order
      const sorted = inGroup
        .map((l, i) => ({ l, i }))
        .sort((a, b) => byText(a.l.acName, b.l.acName) || a.i - b.i)
        .map((x) => x.l);
      return { acGr, acGrName: sorted[0]!.acGrName, lines: sorted, total: sumsOf(sorted) };
    });
  return { groups, total: sumsOf(lines) };
}

/** AC_MAST name and group of each account, with AC_GROUP.AC_GR_NAME (LEFT OUTER links of AcSummLdr.xml). */
export async function acSummLdrPrint(
  prisma: any,
  s: LedgerScope,
  rows: readonly SummaryRow[],
  toDate: string,
): Promise<AcSummLdrResult> {
  return withTxBudget(prisma, s.tenantId, 'read', async (tx: any) => {
    const company = await coAdd1Header(tx, s);
    const codes = [...new Set(rows.map((r) => r.acCode).filter(Boolean))];
    const raw: Array<Record<string, unknown>> = codes.length
      ? await tx.$queryRawUnsafe(
          `SELECT DISTINCT ON (m."AC_CODE") m."AC_CODE" AS ac, m."AC_NAME" AS name, m."AC_GR" AS gr,
                  (SELECT g."AC_GR_NAME" FROM "AC_GROUP" g WHERE g."CO_CODE"=m."CO_CODE" AND g."AC_GR"=m."AC_GR" LIMIT 1) AS gr_name
             FROM "AC_MAST" m
            WHERE m."CO_CODE"=$1 AND m."AC_CODE" = ANY($2::text[])
            ORDER BY m."AC_CODE", (m."LC_CODE" = $3) DESC NULLS LAST`,
          s.coCode,
          codes,
          s.lcCode ?? '',
        )
      : [];
    const groupOf = new Map(
      raw.map((r) => [
        String(r.ac),
        { acGr: txt(r.gr) ?? '', acGrName: txt(r.gr_name) ?? '', acName: txt(r.name) ?? '' },
      ]),
    );
    return {
      report: 'AcSummLdr',
      company,
      title: `${LEDR_TITLE}${dmy(toDate)}`,
      ...buildAcSummLdr(rows, groupOf),
    };
  });
}

export const sixCells = (s: AcSummLdrSums): string =>
  num2(f2(s.drAmt)) +
  num2(f2(s.crAmt)) +
  num2(f3(s.drGold)) +
  num2(f3(s.crGold)) +
  num2(f3(s.drSilver)) +
  num2(f3(s.crSilver));

/** A zero prints `-`, on an account's line and in the totals (U389, W1-led-last-desk.png). */
const dashCells = (s: AcSummLdrSums): string =>
  [f2(s.drAmt), f2(s.crAmt), f3(s.drGold), f3(s.crGold), f3(s.drSilver), f3(s.crSilver)]
    .map((v) => num2(Number(v) === 0 ? '-' : v))
    .join('');

// prettier-ignore
export const SUMM_HEAD = ['Ac Name', 'Debit Rs', 'Credit Rs', 'G Dr Wt', 'G Cr Wt', 'Sl Dr Wt', 'Sl Cr Wt']
  .map((h, i) => `<th${i >= 1 ? ' class="num"' : ''}>${esc(h)}</th>`)
  .join('');

export function acSummLdrHtml(r: AcSummLdrResult): string {
  const out: string[] = [];
  for (const g of r.groups) {
    // Section4: AC_GR and AC_GR_NAME
    out.push(tr('group', td(`${g.acGr} ${g.acGrName}`.trim(), '', 7), 'grp'));
    for (const l of g.lines) out.push(tr('account', td(l.acName) + dashCells(l)));
    out.push(tr('group-total', td('Group Total :', 'num') + dashCells(g.total), 'tot'));
  }
  out.push(tr('grand-total', td('Grand Total :', 'num') + dashCells(r.total), 'big'));
  return shell(
    r.title,
    r.report,
    r.company,
    `${PAGE_NO}<table data-table="AcSummLdr"><thead><tr>${SUMM_HEAD}</tr></thead><tbody>${out.join('')}</tbody></table>`,
    false,
  );
}

export function acSummLdrSheet(r: AcSummLdrResult): XlsxSheet {
  const rows: Record<string, unknown>[] = [];
  for (const g of r.groups) {
    rows.push({ name: `${g.acGr} ${g.acGrName}`.trim() });
    for (const l of g.lines) rows.push({ name: l.acName, ...l });
    rows.push({ name: 'Group Total :', ...g.total });
  }
  rows.push({ name: 'Grand Total :', ...r.total });
  const n = (header: string, key: string, format: string) => ({
    header,
    key,
    type: 'number' as const,
    format,
    width: 14,
  });
  return {
    name: 'AcSummLdr',
    columns: [
      { header: 'Ac Name', key: 'name', type: 'text', width: 32 },
      n('Debit Rs', 'drAmt', '0.00'),
      n('Credit Rs', 'crAmt', '0.00'),
      n('G Dr Wt', 'drGold', '0.000'),
      n('G Cr Wt', 'crGold', '0.000'),
      n('Sl Dr Wt', 'drSilver', '0.000'),
      n('Sl Cr Wt', 'crSilver', '0.000'),
    ],
    rows,
  };
}
