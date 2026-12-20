import { round, toIsoDate } from '@datacare/core';
import { withTxBudget } from '../shared/txBudget.js';
import { acDataScope, num, txt, type LedgerScope } from './accountLedgerShared.js';
import {
  balanceAt,
  crystalDate,
  dmy,
  fmt,
  loadAccountName,
  NO_LC_CODE_TEXT,
  silverThreeDigit,
  type FinePrintQuery,
} from './ledgerFinePrints.js';
import { AccountLedgerValidationError } from './accountLedgerShared.js';
import { goldSummArms, silverSummArms, summSql } from './ledgerSummSql.js';

/**
 * Ledger Report voucher-wise Gold and Silver summaries (desktop RP_LEDR Gold_Summ :8437-8658 and Silver_Summ
 * :8659-8870, reached when "Vch Summ" is ticked). Read-only: the desktop's shared FINE_DATA table is built in memory
 * (D-20-2). The Yes/No question picks the template:
 *   Gold   "Hz Jama Udhar Gold Voucher Wise Summ Report"  Yes JmUdFineHzSummVch, No JmUdFineHzSumm   (:8626-8632)
 *   Silver "Silver Report Summery"                         Yes JmUdFineSlSum,     No JmUdFineSlHz     (:8851-8857)
 */
export type SummKind = 'gold' | 'silver';

export interface SummRow {
  ord: number;
  gi: number;
  coYear: string | null;
  coBook: string | null;
  vchNo: string | null;
  vchType: string | null;
  bookName: string | null;
  date: string | null;
  acName: string | null;
  ldCode: string | null;
  ldName: string | null;
  itCode: string | null;
  itDesc: string | null;
  itemType: string | null;
  pcs: number;
  grossWt: number;
  netWt: number;
  touch: number;
  west: number;
  fine: number;
  rate: number;
  amount: number;
  crAmt: number;
  drAmt: number;
  sign: string | null;
  dataType: string | null;
}

export interface SummResult {
  kind: SummKind;
  report: string;
  question: string;
  company: { name: string; address: string };
  title: string;
  parameters: string[];
  period: { fromDate: string; toDate: string };
  dataType: string;
  account: { acCode: string; acName: string | null; city: string | null };
  opening: { amount: number; fine: number };
  closing: { amount: number; fine: number };
  rows: SummRow[];
}

export const SUMM_QUESTIONS: Record<SummKind, string> = {
  // RP_LEDR.cs:8626 {{Hz Jama Udhar Gold Voucher Wise Summ Report}}
  gold: 'Hz Jama Udhar Gold Voucher Wise Summ Report',
  // RP_LEDR.cs:8851 {{Silver Report Summery}}
  silver: 'Silver Report Summery',
};

function templateOf(kind: SummKind, yes: boolean): string {
  if (kind === 'gold') return yes ? 'JmUdFineHzSummVch' : 'JmUdFineHzSumm';
  return yes ? 'JmUdFineSlSum' : 'JmUdFineSlHz';
}

/** The account's city, for the layouts' @AcName (name & " ," & city, JmUdFineHzSummVch.xml). */
export async function accountCity(tx: any, s: LedgerScope, acCode: string): Promise<string | null> {
  const raw: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
    `SELECT m."AC_CITY" AS c FROM "AC_MAST" m WHERE m."CO_CODE"=$1 AND m."AC_CODE"=$2 ORDER BY m."LC_CODE" NULLS LAST LIMIT 1`,
    s.coCode,
    acCode,
  );
  return txt(raw[0]?.c);
}

export async function companyHeader(
  tx: any,
  s: LedgerScope,
): Promise<{ name: string; address: string }> {
  const raw: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
    `SELECT "CO_NAME" AS n, "CO_ADD1" AS a1, "CO_ADD2" AS a2, "CO_ADD3" AS a3, "CO_CITY" AS city, "CO_PIN" AS pin
       FROM "CO_MAST" WHERE tenant_id=$1 AND "CO_CODE"::text=$2 LIMIT 1`,
    s.tenantId,
    String(s.coCode),
  );
  const r = raw[0] ?? {};
  const t = (v: unknown): string => String(v ?? '').trim();
  // Co_Add1 = ADD1 + ' ' + ADD2 + ' ' + ADD3 + CITY + ' ' + PIN (rpt_xml/JmUdFineHzSummVch.xml @Co_Add1)
  return {
    name: t(r.n),
    address: [t(r.a1), t(r.a2), t(r.a3), t(r.city), t(r.pin)].filter(Boolean).join(' '),
  };
}

/** One FINE_DATA row set: the voucher grid of the account in the dates, every source of the desktop per voucher. */
async function summRows(
  tx: any,
  s: LedgerScope,
  q: FinePrintQuery,
  kind: SummKind,
): Promise<SummRow[]> {
  const params: unknown[] = [];
  const scope = acDataScope(s, { view: 'voucher-summary', dataType: q.dataType }, params);
  params.push(q.acCode, q.fromDate, q.toDate);
  const n = params.length;
  let lc: string | null = null;
  if (s.lcCode) {
    params.push(s.lcCode);
    lc = `$${params.length}`;
  }
  const arms = kind === 'gold' ? goldSummArms() : silverSummArms();
  const raw: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
    summSql(arms, { ac: `$${n - 2}`, lc }, scope, { ac: n - 2, from: n - 1, to: n }),
    ...params,
  );
  return raw.map((r) => ({
    ord: num(r.ord),
    gi: num(r.gi),
    coYear: txt(r.co_year),
    coBook: txt(r.co_book),
    vchNo: txt(r.vch_no),
    vchType: txt(r.vch_type),
    bookName: txt(r.book_name),
    date: toIsoDate(r.vch_date) || null,
    acName: txt(r.ac_name),
    ldCode: txt(r.ld_code),
    ldName: txt(r.ld_name),
    itCode: txt(r.it_code),
    itDesc: txt(r.it_desc),
    itemType: txt(r.itm_type),
    pcs: round(num(r.pcs), 0),
    grossWt: round(num(r.gwt), 3),
    netWt: round(num(r.nwt), 3),
    touch: round(num(r.touch), 2),
    west: round(num(r.west), 3),
    fine: round(num(r.fine), 3),
    rate: round(num(r.rate), 2),
    amount: round(num(r.amt), 2),
    crAmt: round(num(r.cr), 2),
    drAmt: round(num(r.dr), 2),
    sign: txt(r.sign),
    dataType: txt(r.data_type),
  }));
}

export async function ledgerSumm(
  prisma: any,
  s: LedgerScope,
  kind: SummKind,
  q: FinePrintQuery,
  yes: boolean,
): Promise<SummResult> {
  const scope: LedgerScope = { ...s, lcCode: s.lcCode || q.location || undefined };
  // The Silver summary stops on an empty location. RP_LEDR.cs:8667 {{Please Select Lc Code and Try...}}
  if (kind === 'silver' && !scope.lcCode) throw new AccountLedgerValidationError(NO_LC_CODE_TEXT);
  return withTxBudget(prisma, s.tenantId, 'read', async (tx: any) => {
    const acInfo = await loadAccountName(tx, scope, q.acCode);
    const company = await companyHeader(tx, scope);
    const rows = await summRows(tx, scope, q, kind);
    // Balances: Gold reads every location (RP_LEDR.cs:8601, no LC_CODE term), Silver the chosen one (:8820).
    const balScope: LedgerScope = kind === 'gold' ? { ...scope, lcCode: undefined } : scope;
    const op = await balanceAt(tx, balScope, q, '<', q.fromDate);
    const cl = await balanceAt(tx, balScope, q, '<=', q.toDate);
    // Gold: both weights format at 0.00 (:8607). Silver: 0.000 when SILVER_THREE_DIGIT is Y, else 0.00 (:8826), then
    // the layout parameter is written at 0.000 (:8856).
    const dpWt = kind === 'silver' && (await silverThreeDigit(tx, scope)) ? 3 : 2;
    const pick = (b: { gold: number; silver: number }): number =>
      round(kind === 'gold' ? b.gold : b.silver, dpWt);
    const opening = { amount: round(op.amount, 2), fine: pick(op) };
    const closing = { amount: round(cl.amount, 2), fine: pick(cl) };
    const title = `${kind === 'gold' ? 'Ledr With Gold Fine Report As On ' : 'Ledr With Silver Fine Report As On '}${dmy(q.toDate)}`;
    const wtDp = kind === 'gold' ? 2 : 3;
    return {
      kind,
      report: templateOf(kind, yes),
      question: SUMM_QUESTIONS[kind],
      company,
      title,
      parameters: [
        `RptTitel = '${title}'`,
        `FromDate = ${crystalDate(q.fromDate)} `,
        `ToDate = ${crystalDate(q.toDate)} `,
        `OpBal = ${fmt(opening.fine, wtDp)}`,
        `ClBal = ${fmt(closing.fine, wtDp)}`,
        `OpAmtBal = ${fmt(opening.amount, 2)}`,
        `ClAmtBal = ${fmt(closing.amount, 2)}`,
        `DataType = '${q.dataType ?? ''}'`,
      ],
      period: { fromDate: q.fromDate, toDate: q.toDate },
      dataType: q.dataType ?? 'C',
      account: { acCode: q.acCode, acName: acInfo, city: await accountCity(tx, scope, q.acCode) },
      opening,
      closing,
      rows,
    };
  });
}
