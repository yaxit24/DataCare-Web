import { round, toIsoDate } from '@datacare/core';
import { withTxBudget } from '../shared/txBudget.js';
import { acDataScope, num, txt, type LedgerScope } from './accountLedgerShared.js';
import { balanceAt, dmy, fmt, loadAccountName, type FinePrintQuery } from './ledgerFinePrints.js';
import { coAdd1Header } from './ledgerAcPrints.js';
import { crystalPage, fieldsOf, headingOf } from './crystalPage.js';
import { LIST_FORMS } from './listForms.js';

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
    const company = await coAdd1Header(tx, scope);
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

const sum = (rows: readonly WithWtRow[], g: (r: WithWtRow) => number, dp: number): number =>
  round(
    rows.reduce((a, r) => a + g(r), 0),
    dp,
  );

const movementOf = (rows: readonly WithWtRow[]) => ({
  dr: sum(rows, (x) => x.drAmt, 2),
  cr: sum(rows, (x) => x.crAmt, 2),
  drGold: sum(rows, (x) => x.drGold, 3),
  crGold: sum(rows, (x) => x.crGold, 3),
  drSilver: sum(rows, (x) => x.drSilver, 3),
  crSilver: sum(rows, (x) => x.crSilver, 3),
});

/** The vouchers of AcWithWtSumm: VCH_DATE > VCH_TYPE > @VchGroup (company, year, book, number). */
function vouchersOf(rows: readonly WithWtRow[]): WithWtRow[][] {
  const map = new Map<string, WithWtRow[]>();
  for (const r of rows) {
    const key = [r.date, r.vchType, r.coYear, r.coBook, r.vchNo].map((v) => v ?? '').join('|');
    const list = map.get(key);
    if (list) list.push(r);
    else map.set(key, [r]);
  }
  return [...map.values()];
}

/**
 * The page of AcWithWtSumm (one line a voucher) or AcWithWtGold (one a record), drawn from its file (U431). The voucher
 * line of AcWithWtGold (Section19) is "Hide (Drill-Down OK)": it is on the desktop's screen after a double click, never on
 * its paper. A figure prints with its sign where the file says LeadingMinus and without it where it says NotNegative (the
 * opening money and gold, and the running money and gold balances).
 */
export function withWtHtml(r: WithWtResult): string {
  const summ = r.report === 'AcWithWtSumm';
  const page = crystalPage(LIST_FORMS[r.report]!, undefined, true);
  const line = (band: string, values: Record<string, unknown>) =>
    page.line(band, fieldsOf(values), { kind: band });
  const op = r.opening;
  const out = [line('account', { name: r.account.acName ?? '' })];
  if (r.account.address) out.push(line('address', { add: r.account.address }));
  if (r.account.contact) out.push(line('contact', { contact: r.account.contact }));
  // Each side is suppressed when the opening is on the other one; a zero stands on both, as a dash.
  const dr = (v: number) => (v > 0 ? undefined : v);
  const cr = (v: number) => (v < 0 ? undefined : v);
  out.push(
    line('opening', {
      dr: op.amount > 0 ? undefined : Math.abs(op.amount),
      cr: cr(op.amount),
      drGold: op.gold > 0 ? undefined : Math.abs(op.gold),
      crGold: cr(op.gold),
      drSilver: dr(op.silver),
      crSilver: cr(op.silver),
    }),
  );
  let amount = op.amount;
  let gold = op.gold;
  let silver = op.silver;
  for (const g of summ ? vouchersOf(r.rows) : r.rows.map((x) => [x])) {
    const first = g[0]!;
    const m = movementOf(g);
    amount = round(amount + m.cr - m.dr, 2);
    gold = round(gold + m.crGold - m.drGold, 3);
    silver = round(silver + m.crSilver - m.drSilver, 3);
    out.push(
      line(summ ? 'voucher' : 'line', {
        type: first.vchType,
        vchNo: first.vchNo,
        billNo: first.billNo,
        date: first.date ? dmy(first.date) : '',
        name: first.ldName,
        ...m,
        balance: Math.abs(amount),
        side: amount >= 0 ? 'Cr' : 'Dr',
        balGold: Math.abs(gold),
        sideGold: gold > 0 ? 'Cr' : 'Dr',
        balSilver: silver,
      }),
    );
  }
  // Section7: the opening joins the side it belongs to in money only (@LdrAmtDr, @LdrAmtCr).
  const t = movementOf(r.rows);
  const clAmt = round(t.cr - t.dr + op.amount, 2);
  const clGold = round(t.crGold - t.drGold + op.gold, 3);
  const clSilver = round(t.crSilver - t.drSilver + op.silver, 3);
  const side = (v: number) => (v > 0 ? 'Cr' : 'Dr');
  out.push(
    line('closing', {
      ...t,
      dr: op.amount < 0 ? round(t.dr - op.amount, 2) : t.dr,
      cr: op.amount > 0 ? round(t.cr + op.amount, 2) : t.cr,
      balance: clAmt,
      side: side(clAmt),
      balGold: clGold,
      sideGold: side(clGold),
      balSilver: clSilver,
      sideSilver: side(clSilver),
    }),
  );
  return page.html({
    title: r.title,
    heading: headingOf(r.company, r.title),
    body: out.join(''),
    template: r.report,
  });
}
