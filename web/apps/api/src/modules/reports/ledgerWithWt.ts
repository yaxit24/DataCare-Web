import { round, toIsoDate } from '@datacare/core';
import { withTxBudget } from '../shared/txBudget.js';
import { acDataScope, num, txt, type LedgerScope } from './accountLedgerShared.js';
import { balanceAt, dmy, fmt, loadAccountName, type FinePrintQuery } from './ledgerFinePrints.js';
import { companyHeader } from './ledgerSumm.js';
import { escapeHtml as esc } from './render.js';
import { shell } from './ledgerSummPrint.js';

/**
 * The Ledger Report Print question "Hz Repor With Gold and Silver...." (RP_LEDR.cs:6226): Yes prints the account's
 * AC_DATA rows with the gold and silver columns, AcWithWtSumm when "Vch Summ" is ticked (voucher lines) and AcWithWtGold
 * otherwise (every line with running balances) (:6256-6260, :6283-6287); No prints the plain AcLedger (existing print).
 * Layouts: extraction_output/rpt_xml/AcWithWtSumm.xml and AcWithWtGold.xml. Read-only.
 */
export interface WithWtRow {
  vchType: string | null;
  vchNo: string | null;
  billNo: string | null;
  date: string | null;
  coYear: string | null;
  coBook: string | null;
  /** AC_MAST_LEDR.AC_NAME: the counter account of the line (AC_DATA.LD_CODE). */
  ldName: string | null;
  crAmt: number;
  drAmt: number;
  crGold: number;
  drGold: number;
  crSilver: number;
  drSilver: number;
}

export interface WithWtResult {
  report: 'AcWithWtSumm' | 'AcWithWtGold';
  company: { name: string; address: string };
  title: string;
  parameters: string[];
  period: { fromDate: string; toDate: string };
  account: {
    acCode: string;
    acName: string | null;
    address: string;
    contact: string;
  };
  /** AcOpAmt, AcOpGold, AcOpSilver: the balances before the from date (RP_LEDR.cs:6231-6246). */
  opening: { amount: number; gold: number; silver: number };
  rows: WithWtRow[];
}

export const WITH_WT_QUESTION = 'Hz Repor With Gold and Silver....';

export async function ledgerWithWt(
  prisma: any,
  s: LedgerScope,
  q: FinePrintQuery,
  vchSumm: boolean,
): Promise<WithWtResult> {
  const scope: LedgerScope = { ...s, lcCode: s.lcCode || q.location || undefined };
  return withTxBudget(prisma, s.tenantId, 'read', async (tx: any) => {
    const acName = await loadAccountName(tx, scope, q.acCode);
    const company = await companyHeader(tx, scope);
    const mast: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
      `SELECT m."AC_ADD1" AS a1, m."AC_ADD2" AS a2, m."AC_MOBILE" AS mo, m."AC_PHONE" AS ph
         FROM "AC_MAST" m WHERE m."CO_CODE"=$1 AND m."AC_CODE"=$2 ORDER BY m."LC_CODE" NULLS LAST LIMIT 1`,
      scope.coCode,
      q.acCode,
    );
    const t = (v: unknown): string => String(v ?? '').trim();
    const m = mast[0] ?? {};
    const op = await balanceAt(tx, scope, q, '<', q.fromDate);
    const params: unknown[] = [];
    const where = acDataScope(scope, { view: 'detail', dataType: undefined }, params);
    params.push(q.acCode, q.fromDate, q.toDate);
    const n = params.length;
    // The Crystal selection: account, dates, location, data type only when A or B (RP_LEDR.cs:6234-6250)
    let dt = '';
    if (q.dataType === 'A' || q.dataType === 'B') {
      params.push(q.dataType);
      dt = ` AND d."DATA_TYPE"=$${params.length}`;
    }
    const raw: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
      `SELECT d."VCH_TYPE" AS vch_type, d."VCH_NO" AS vch_no, d."VCH_DATE" AS vch_date, d."CO_YEAR" AS co_year,
              d."CO_BOOK" AS co_book, ld."AC_NAME" AS ld_name,
              (SELECT rc."BILL_NO" FROM "RATE_CUT_DATA" rc WHERE rc."CO_CODE"=d."CO_CODE" AND rc."LC_CODE"=d."LC_CODE"
                  AND rc."CO_YEAR"=d."CO_YEAR" AND rc."CO_BOOK"=d."CO_BOOK" AND rc."VCH_NO"=d."VCH_NO" LIMIT 1) AS bill_no,
              coalesce(d."CR_AMT",0) AS cr, coalesce(d."DR_AMT",0) AS dr,
              CASE WHEN d."IT_TYPE"='G' AND d."SIGN"='+' THEN coalesce(d."FINE_WT",0) ELSE 0 END AS cr_gold,
              CASE WHEN d."IT_TYPE"='G' AND d."SIGN"='-' THEN coalesce(d."FINE_WT",0) ELSE 0 END AS dr_gold,
              CASE WHEN d."IT_TYPE"='S' AND d."SIGN"='+' THEN coalesce(d."FINE_WT",0) ELSE 0 END AS cr_silver,
              CASE WHEN d."IT_TYPE"='S' AND d."SIGN"='-' THEN coalesce(d."FINE_WT",0) ELSE 0 END AS dr_silver
         FROM "AC_DATA" d
         LEFT JOIN LATERAL (SELECT l."AC_NAME" FROM "AC_MAST" l WHERE l."CO_CODE"=d."CO_CODE" AND l."AC_CODE"=d."LD_CODE"
                             ORDER BY l."LC_CODE" NULLS LAST LIMIT 1) ld ON true
        WHERE ${where} AND d."AC_CODE"=$${n - 2} AND d."VCH_DATE">=$${n - 1}::date AND d."VCH_DATE"<=$${n}::date${dt}
        ORDER BY d."VCH_DATE", d."VCH_TYPE", d."CO_BOOK", d."VCH_NO", d."LEDR_KEY"`,
      ...params,
    );
    const rows: WithWtRow[] = raw.map((r) => ({
      vchType: txt(r.vch_type),
      vchNo: txt(r.vch_no),
      billNo: txt(r.bill_no),
      date: toIsoDate(r.vch_date) || null,
      coYear: txt(r.co_year),
      coBook: txt(r.co_book),
      ldName: txt(r.ld_name),
      crAmt: round(num(r.cr), 2),
      drAmt: round(num(r.dr), 2),
      crGold: round(num(r.cr_gold), 3),
      drGold: round(num(r.dr_gold), 3),
      crSilver: round(num(r.cr_silver), 3),
      drSilver: round(num(r.dr_silver), 3),
    }));
    const opening = {
      amount: round(op.amount, 2),
      gold: round(op.gold, 3),
      silver: round(op.silver, 3),
    };
    // MsLcBoxShow is true only for the Enterprise edition's head location (MS_OPNCOMP.cs:1417-1426), so Lite always
    // prints the "From .. To .." title (RP_LEDR.cs:6270-6274).
    const title = `Ledger With Gold and Silver From ${dmy(q.fromDate)} To ${dmy(q.toDate)}`;
    return {
      report: vchSumm ? 'AcWithWtSumm' : 'AcWithWtGold',
      company: { name: company.name, address: company.address },
      title,
      parameters: [
        `RptTitel = '${title}'`,
        `AcOpGold = ${fmt(opening.gold, 3)}`,
        `AcOPAmt = ${fmt(opening.amount, 2)}`,
        `AcOpSilver = ${fmt(opening.silver, 3)}`,
      ],
      period: { fromDate: q.fromDate, toDate: q.toDate },
      account: {
        acCode: q.acCode,
        acName,
        address: [t(m.a1), t(m.a2)].every((x) => x === '') ? '' : `${t(m.a1)} ${t(m.a2)}`,
        contact: t(m.mo) === '' && t(m.ph) === '' ? '' : `Mo :${t(m.mo)} Ph :${t(m.ph)}`,
      },
      opening,
      rows,
    };
  });
}

// ----------------------------------------------------------------------------------------------- print

const f = (v: number, dp: number): string => round(v, dp).toFixed(dp);
const td = (v: string, cls = '', colspan = 0): string =>
  `<td${cls ? ` class="${cls}"` : ''}${colspan ? ` colspan="${colspan}"` : ''}>${esc(v)}</td>`;
const num2 = (v: string): string => td(v, 'num');
const sum = (rows: WithWtRow[], g: (r: WithWtRow) => number): number =>
  rows.reduce((a, r) => a + g(r), 0);

const HEAD = [
  'Ac Name',
  'Debit Rs',
  'Credit Rs',
  'Bal.Amt',
  'G Dr Wt',
  'G Cr Wt',
  'Gold Bal',
  'Sl. Dr Wt',
  'Sl. Cr Wt',
  'Siler Bal',
];

/** One line of the table: label cell, then Dr, Cr and balance of money, gold and silver. */
function line(
  kind: string,
  label: string,
  v: {
    dr: number;
    cr: number;
    bal: number | null;
    gdr: number;
    gcr: number;
    gbal: number | null;
    sdr: number;
    scr: number;
    sbal: number | null;
  },
  cls = '',
): string {
  const bal = (b: number | null, dp: number): string =>
    b === null ? '' : `${f(Math.abs(b), dp)} ${b >= 0 ? 'Cr' : 'Dr'}`;
  return `<tr data-row="${kind}"${cls ? ` class="${cls}"` : ''}>${td(label)}${num2(f(v.dr, 2))}${num2(f(v.cr, 2))}${num2(bal(v.bal, 2))}${num2(f(v.gdr, 3))}${num2(f(v.gcr, 3))}${num2(bal(v.gbal, 3))}${num2(f(v.sdr, 3))}${num2(f(v.scr, 3))}${num2(bal(v.sbal, 3))}</tr>`;
}

function groupBy<T>(rows: readonly T[], key: (r: T) => string): Array<[string, T[]]> {
  const map = new Map<string, T[]>();
  for (const r of rows) map.set(key(r), [...(map.get(key(r)) ?? []), r]);
  return [...map.entries()];
}

/** The printed page of AcWithWtSumm (voucher lines) or AcWithWtGold (every line, running balances). */
export function withWtHtml(r: WithWtResult): string {
  const summ = r.report === 'AcWithWtSumm';
  const op = r.opening;
  // Running balances: AcBal / GoldBal / SilverBal start at the opening (@AcOpBal, @GoldOpBal, @SilverOpBal)
  let bal = op.amount;
  let gbal = op.gold;
  let sbal = op.silver;
  // AcWithWtGold's group-line balances are separate variables that are never seeded with the opening (@BalAmt,
  // @BalGold, @BalSilver), so they start at 0; AcWithWtSumm's use the seeded ones.
  let hBal = 0;
  let hG = 0;
  let hS = 0;
  const out: string[] = [];
  out.push(`<tr data-row="account" class="grp">${td(`${r.account.acName ?? ''}`, '', 10)}</tr>`);
  if (r.account.address) out.push(`<tr data-row="address">${td(r.account.address, '', 10)}</tr>`);
  if (r.account.contact) out.push(`<tr data-row="contact">${td(r.account.contact, '', 10)}</tr>`);
  const drCr = (v: number): [number, number] => (v < 0 ? [-v, 0] : [0, v]);
  const [odr, ocr] = drCr(op.amount);
  const [ogd, ogc] = drCr(op.gold);
  const [osd, osc] = drCr(op.silver);
  out.push(
    line(
      'opening',
      'Opening Balance :',
      {
        dr: odr,
        cr: ocr,
        bal: op.amount,
        gdr: ogd,
        gcr: ogc,
        gbal: op.gold,
        sdr: osd,
        scr: osc,
        sbal: op.silver,
      },
      'grp',
    ),
  );
  // Groups: VCH_DATE (hidden) > VCH_TYPE (hidden) > @VchGroup (Summ: book + number; Gold: book only)
  const key = (x: WithWtRow): string =>
    `${x.date ?? ''}|${x.vchType ?? ''}|${x.coYear ?? ''}|${x.coBook ?? ''}${summ ? `|${x.vchNo ?? ''}` : ''}`;
  for (const [, g] of groupBy(r.rows, key)) {
    const first = g[0]!;
    // Section19 is suppressed for a line whose amount is the .001 marker
    const marker = first.crAmt === 0.001 || first.drAmt === 0.001;
    const dr = sum(g, (x) => x.drAmt);
    const cr = sum(g, (x) => x.crAmt);
    const gd = sum(g, (x) => x.drGold);
    const gc = sum(g, (x) => x.crGold);
    const sd = sum(g, (x) => x.drSilver);
    const sc = sum(g, (x) => x.crSilver);
    if (summ) {
      bal += cr - dr;
      gbal += gc - gd;
      sbal += sc - sd;
      hBal = bal;
      hG = gbal;
      hS = sbal;
    } else {
      hBal += cr - dr;
      hG += gc - gd;
      hS += sc - sd;
    }
    if (!marker) {
      out.push(
        line(
          'voucher',
          `${first.vchType ?? ''} ${first.vchNo ?? ''} ${first.billNo ?? ''} ${first.date ? dmy(first.date) : ''} ${first.ldName ?? ''}`
            .replace(/\s+/g, ' ')
            .trim(),
          { dr, cr, bal: hBal, gdr: gd, gcr: gc, gbal: hG, sdr: sd, scr: sc, sbal: hS },
          'tot',
        ),
      );
    }
    if (!summ) {
      // Section6 (detail): suppressed in AcWithWtSumm
      for (const x of g) {
        bal += x.crAmt - x.drAmt;
        gbal += x.crGold - x.drGold;
        sbal += x.crSilver - x.drSilver;
        out.push(
          line(
            'line',
            `${x.vchType ?? ''} ${x.vchNo ?? ''} ${x.billNo ?? ''} ${x.date ? dmy(x.date) : ''} ${x.ldName ?? ''}`
              .replace(/\s+/g, ' ')
              .trim(),
            {
              dr: x.drAmt,
              cr: x.crAmt,
              bal,
              gdr: x.drGold,
              gcr: x.crGold,
              gbal,
              sdr: x.drSilver,
              scr: x.crSilver,
              sbal,
            },
          ),
        );
      }
    }
  }
  // Section7: closing. The opening joins the side it belongs to (@LdrAmtDr, @LdrAmtCr); the balance is sum(Cr)-sum(Dr)+opening
  const tDr = sum(r.rows, (x) => x.drAmt);
  const tCr = sum(r.rows, (x) => x.crAmt);
  const gD = sum(r.rows, (x) => x.drGold);
  const gC = sum(r.rows, (x) => x.crGold);
  const sD = sum(r.rows, (x) => x.drSilver);
  const sC = sum(r.rows, (x) => x.crSilver);
  const clAmt = tCr - tDr + op.amount;
  const clGold = gC - gD + op.gold;
  const clSilver = sC - sD + op.silver;
  out.push(
    line(
      'closing',
      'Closing Balance',
      {
        dr: op.amount < 0 ? Math.abs(op.amount) + tDr : tDr,
        cr: op.amount > 0 ? op.amount + tCr : tCr,
        bal: clAmt,
        gdr: gD,
        gcr: gC,
        gbal: clGold,
        sdr: sD,
        scr: sC,
        sbal: clSilver,
      },
      'big',
    ),
  );
  const body = `<table data-table="${esc(r.report)}"><thead><tr>${HEAD.map(
    (h, i) => `<th${i > 0 ? ' class="num"' : ''}>${esc(h)}</th>`,
  ).join('')}</tr></thead><tbody>${out.join('')}</tbody></table>`;
  return shell(r.title, r.report, r.company, body);
}
