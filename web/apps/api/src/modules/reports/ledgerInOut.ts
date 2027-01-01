import { round, toIsoDate } from '@datacare/core';
import { slotsOfMainBooksTx } from '../shared/postingAccounts.js';
import { upToYear } from '../shared/sessionYear.js';
import { withTxBudget } from '../shared/txBudget.js';
import { num, txt, type LedgerScope } from './accountLedgerShared.js';
import {
  balanceAt,
  crystalDate,
  dmy,
  fmt,
  loadAccountName,
  type FinePrintQuery,
} from './ledgerFinePrints.js';
import { IN_OUT_COLUMNS, IN_OUT_SOURCES } from './ledgerInOutSql.js';

/**
 * Ledger Report In Out / Ac Sale and Ac Purc prints (desktop RP_LEDR BtnJmaUdhar_Click :9068-9276 and
 * BtnPurcRpt_Click :10481-10613), read-only. The company Work Type picks the template (MsWorkType "W" = wholesale):
 *   In Out   retail: LedrInOut over staged FINE_DATA rows     wholesale: AcSaleWhRpt over MAIN_STOCK sign '-'
 *   Ac Purc  retail: AcPurcRpt over PR_DATA/PR_DETL           wholesale: AcPurcWhRpt over MAIN_STOCK sign '+'
 * LedrInOutWh and AcPurcSummRpt are never named by RP_LEDR, so no button prints them.
 */
export type InOutKind = 'in-out' | 'ac-purc';

export interface InOutRow {
  section: number;
  srNo: number;
  coBook: string | null;
  vchNo: string | null;
  vchType: string | null;
  bookName: string | null;
  date: string | null;
  acCode: string | null;
  partyName: string | null;
  ldCode: string | null;
  /** The counter account's name (AC_MAST_LD of the layout). */
  ldName: string | null;
  itCode: string | null;
  itDesc: string | null;
  tagNo: string | null;
  pcs: number;
  grossWt: number;
  netWt: number;
  touch: number;
  west: number;
  fine: number;
  rate: number;
  amount: number;
  lbrAmt: number;
  othAmt: number;
  netAmt: number;
  crAmt: number;
  drAmt: number;
  sign: string | null;
  entryType: string | null;
  /** Ac Purc retail: the book's In/Out flag, 'I' or 'O'. */
  inOut: string | null;
  /** Ac Purc retail: PR_DATA.TOT_AMT of the voucher (the bill total of the layout's voucher footer). */
  totAmt: number;
}

export interface InOutTotals {
  rows: number;
  pcs: number;
  grossWt: number;
  netWt: number;
  fine: number;
  other: number;
  amount: number;
}

export interface InOutResult {
  report: string;
  /** The page header of every layout: CO_MAST name and the {@Co_Add1} line. */
  company: { name: string; address: string };
  workType: 'R' | 'W';
  title: string;
  parameters: string[];
  period: { fromDate: string; toDate: string };
  account: { acCode: string; acName: string | null };
  /** In Out (retail) only: the balances the layout prints (gold at 0.00 as the desktop rounds it, :9206). */
  opening: { amount: number; fine: number } | null;
  closing: { amount: number; fine: number } | null;
  rows: InOutRow[];
  /** One total per party (the layout's Party Total) and the report total. */
  partyTotals: Array<{ acCode: string | null; partyName: string | null } & InOutTotals>;
  /** In Out (retail): the In (sign '+') and Out (sign '-') halves of the page. */
  halves: { in: InOutTotals; out: InOutTotals } | null;
  totals: InOutTotals;
}

const dp = (v: unknown, n: number): number => round(num(v), n);

function mapRow(r: Record<string, unknown>): InOutRow {
  return {
    section: num(r.sec),
    srNo: num(r.isr),
    coBook: txt(r.co_book),
    vchNo: txt(r.vch_no),
    vchType: txt(r.vch_type),
    bookName: txt(r.book_name),
    date: toIsoDate(r.vch_date) || null,
    acCode: txt(r.ac_code),
    partyName: null,
    ldCode: txt(r.ld_code),
    ldName: null,
    itCode: txt(r.it_code),
    itDesc: txt(r.it_desc),
    tagNo: txt(r.tag_no),
    pcs: dp(r.pcs, 0),
    grossWt: dp(r.gwt, 3),
    netWt: dp(r.nwt, 3),
    touch: dp(r.touch, 2),
    west: dp(r.west, 3),
    fine: dp(r.fine, 3),
    rate: dp(r.rate, 2),
    amount: dp(r.amt, 2),
    lbrAmt: dp(r.lbr_amt, 2),
    othAmt: dp(r.oth_amt, 2),
    netAmt: dp(r.net_amt, 2),
    crAmt: dp(r.cr, 2),
    drAmt: dp(r.dr, 2),
    sign: txt(r.sign),
    entryType: txt(r.entry_type),
    inOut: txt(r.inout),
    totAmt: dp(r.tot_amt, 2),
  };
}

const sum = (rows: InOutRow[], f: (r: InOutRow) => number): number =>
  rows.reduce((t, r) => t + f(r), 0);

/** Layout totals. A sign multiplier is applied per row by the caller (Ac Purc subtracts an Out book). */
export function totalsOf(rows: InOutRow[], k: (r: InOutRow) => number = () => 1): InOutTotals {
  return {
    rows: rows.length,
    pcs: round(
      sum(rows, (r) => k(r) * r.pcs),
      0,
    ),
    grossWt: round(
      sum(rows, (r) => k(r) * r.grossWt),
      3,
    ),
    netWt: round(
      sum(rows, (r) => k(r) * r.netWt),
      3,
    ),
    fine: round(
      sum(rows, (r) => k(r) * r.fine),
      3,
    ),
    // AcSaleWhRpt {@OtherTot} = LBR_AMT + OTH_AMT
    other: round(
      sum(rows, (r) => k(r) * (r.lbrAmt + r.othAmt)),
      2,
    ),
    amount: round(
      sum(rows, (r) => k(r) * r.netAmt),
      2,
    ),
  };
}

/** In Out half money: a ledger row counts its Cr/Dr leg, a stock row its NET_AMT (@CrAmt for 'L', @NetAmt for 'S'). */
function halfTotals(rows: InOutRow[], sign: '+' | '-'): InOutTotals {
  const side = rows.filter((r) => r.sign === sign);
  const t = totalsOf(side);
  const money = sum(side, (r) =>
    r.entryType === 'S' ? r.netAmt : sign === '+' ? r.crAmt : r.drAmt,
  );
  return { ...t, amount: round(money, 2) };
}

function groupedTotals(rows: InOutRow[], k: (r: InOutRow) => number): InOutResult['partyTotals'] {
  const by = new Map<string, InOutRow[]>();
  for (const r of rows) by.set(r.acCode ?? '', [...(by.get(r.acCode ?? '') ?? []), r]);
  return [...by.entries()].map(([code, list]) => ({
    acCode: code || null,
    partyName: list[0]?.partyName ?? null,
    ...totalsOf(list, k),
  }));
}

const cmp = (a: string | number | null, b: string | number | null): number =>
  a === b ? 0 : (a ?? '') < (b ?? '') ? -1 : 1;

async function workType(tx: any, s: LedgerScope): Promise<'R' | 'W'> {
  const raw: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
    `SELECT "WORK_TYPE" AS v FROM "CO_MAST" WHERE tenant_id=$1 AND "CO_CODE"::text=$2 LIMIT 1`,
    s.tenantId,
    String(s.coCode),
  );
  // MS_OPNCOMP.cs:476-479: a blank work type is "R".
  return String(raw[0]?.v ?? '')
    .trim()
    .toUpperCase() === 'W'
    ? 'W'
    : 'R';
}

/** The shared outer selection: dates, location and the data type A/B (RP_LEDR.cs:9187-9201). */
function outer(
  s: LedgerScope,
  q: FinePrintQuery,
  params: unknown[],
  a: { date: string; lc: string; dataType: string },
): string {
  params.push(q.fromDate, q.toDate);
  let w = `${a.date} >= $${params.length - 1}::date AND ${a.date} <= $${params.length}::date`;
  if (s.lcCode) {
    params.push(s.lcCode);
    w += ` AND ${a.lc}=$${params.length}`;
  }
  if (q.dataType === 'A' || q.dataType === 'B') {
    params.push(q.dataType);
    w += ` AND ${a.dataType}=$${params.length}`;
  }
  return w;
}

/**
 * The approval books the wholesale prints leave out: the installer's 018 Approval Issue and 019 Approval Return, which a
 * company made on the web has as TUR and TRR (seedCompany.ts, B330).
 */
const APPROVAL_ISSUE_BOOKS = ['018', 'TUR'];
const APPROVAL_RETURN_BOOKS = ['019', 'TRR'];

/** Wholesale: the account's MAIN_STOCK rows of one sign (RP_LEDR.cs:9087 {{CO_BOOK} <> '018'}}, :10497 {{'019'}}). */
async function stockRows(
  tx: any,
  s: LedgerScope,
  q: FinePrintQuery,
  sign: '+' | '-',
  skipBooks: readonly string[],
): Promise<InOutRow[]> {
  const params: unknown[] = [s.coCode, q.acCode, sign, skipBooks, s.coYear ?? ''];
  const where = outer(s, q, params, {
    date: 'a."VCH_DATE"',
    lc: 'a."LC_CODE"',
    dataType: 'c."DATA_TYPE"',
  });
  const raw: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
    `SELECT 0::int AS sec, coalesce(a."SR_NO",0) AS isr, a."CO_BOOK" AS co_book, a."VCH_NO" AS vch_no, a."VCH_TYPE" AS vch_type,
            coalesce(c."BOOK_NAME",a."BOOK_NAME") AS book_name, a."VCH_DATE" AS vch_date, a."AC_CODE" AS ac_code,
            a."IT_CODE" AS it_code, b."IT_NAME" AS it_desc, a."TAG_NO" AS tag_no, a."ITM_PCS" AS pcs, a."ITM_GWT" AS gwt,
            a."ITM_NWT" AS nwt, a."ITM_TOUCH" AS touch, a."ITM_WEST" AS west, a."ITM_FINE" AS fine, a."ITM_RATE" AS rate,
            a."ITM_AMT" AS amt, a."LBR_AMT" AS lbr_amt, a."OTH_AMT" AS oth_amt, a."NET_AMT" AS net_amt, a."ITM_SIGN" AS sign,
            a."LC_CODE" AS lc_code, a."CO_YEAR" AS co_year
       FROM "MAIN_STOCK" a
       LEFT JOIN "ITEM_MAST" b ON b."CO_CODE"=a."CO_CODE" AND b."IT_CODE"=a."IT_CODE"
       LEFT JOIN "BOOK_DATA" c ON c."CO_CODE"=a."CO_CODE" AND c."LC_CODE"=a."LC_CODE" AND c."CO_BOOK"=a."CO_BOOK"
      WHERE a."CO_CODE"=$1 AND a."AC_CODE"=$2 AND a."ITM_SIGN"=$3 AND a."CO_BOOK" <> ALL($4::text[])
        AND ${upToYear('a', '$5')} AND ${where}
      ORDER BY a."SR_NO", a."ISR_NO"`,
    ...params,
  );
  return raw
    .map((r) => ({
      row: mapRow(r),
      key: `${r.lc_code ?? ''}${r.co_year ?? ''}${r.co_book ?? ''}${r.vch_no ?? ''}`,
    }))
    .sort((x, y) => cmp(x.key, y.key) || cmp(x.row.srNo, y.row.srNo))
    .map((x) => x.row);
}

/** Retail Ac Purc: PR_DATA with its PR_DETL lines and the book's In/Out flag (AcPurcRpt). */
async function purchaseRows(tx: any, s: LedgerScope, q: FinePrintQuery): Promise<InOutRow[]> {
  // The account box is optional here: a blank one prints every party (RP_LEDR.cs:10527).
  const params: unknown[] = [s.coCode, q.acCode, s.coYear ?? ''];
  const where = outer(s, q, params, {
    date: 'h."VCH_DATE"',
    lc: 'h."LC_CODE"',
    dataType: 'c."DATA_TYPE"',
  });
  const raw: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
    `SELECT 0::int AS sec, coalesce(d."SR_NO",0) AS isr, h."CO_BOOK" AS co_book, h."VCH_NO" AS vch_no, d."VCH_TYPE" AS vch_type,
            c."BOOK_NAME" AS book_name, h."VCH_DATE" AS vch_date, h."AC_CODE" AS ac_code, d."IT_CODE" AS it_code,
            b."IT_NAME" AS it_desc, h."TOT_AMT" AS tot_amt, d."ITM_PCS" AS pcs, d."ITM_GWT" AS gwt, d."ITM_NWT" AS nwt, d."ITM_TOUCH" AS touch,
            d."ITM_WEST_PRC" AS west, d."ITM_FINE" AS fine, d."ITM_RATE" AS rate, d."LBR_AMT" AS lbr_amt,
            d."OTH_AMT" AS oth_amt, d."NET_AMT" AS net_amt, c."BOOK_INOUT" AS inout, h."CO_YEAR" AS co_year
       FROM "PR_DATA" h
       JOIN "PR_DETL" d ON d."CO_CODE"=h."CO_CODE" AND d."LC_CODE"=h."LC_CODE" AND d."CO_YEAR"=h."CO_YEAR"
                       AND d."CO_BOOK"=h."CO_BOOK" AND d."VCH_NO"=h."VCH_NO"
       LEFT JOIN "ITEM_MAST" b ON b."CO_CODE"=d."CO_CODE" AND b."IT_CODE"=d."IT_CODE"
       LEFT JOIN "BOOK_DATA" c ON c."CO_CODE"=h."CO_CODE" AND c."LC_CODE"=h."LC_CODE" AND c."CO_BOOK"=h."CO_BOOK"
      WHERE h."CO_CODE"=$1 AND ($2::text='' OR h."AC_CODE"=$2)
        AND ${upToYear('h', '$3')} AND ${where}
      ORDER BY h."LC_CODE", d."SR_NO"`,
    ...params,
  );
  return raw
    .map((r) => ({ row: mapRow(r), key: `${r.co_year ?? ''}${r.co_book ?? ''}${r.vch_no ?? ''}` }))
    .sort(
      (x, y) => cmp(x.row.inOut, y.row.inOut) || cmp(x.key, y.key) || cmp(x.row.srNo, y.row.srNo),
    )
    .map((x) => x.row);
}

/** The BOOK_DETL slots of a wholesale book that take labour and other charges (Ac_Ledr.cs:613-810). */
const CHARGE_SLOTS: Readonly<Record<string, { lbrAmt: number[]; othAmt: number[] }>> = {
  'WH SALES': { lbrAmt: [6, 7], othAmt: [11] },
  'RATE CUT': { lbrAmt: [6, 7], othAmt: [11] },
  'WH RTN': { lbrAmt: [4], othAmt: [6] },
};

/**
 * U476: a wholesale voucher posts its labour and its other charges to accounts of their own, outside the groups 25 and 30
 * the ledger lines leave out, and its stock row carries the same money in NET_AMT (Ac_Stock.cs:144). The desktop prints
 * both, so the total of the half is more than the ledger and than the closing balance below it. Here the charge stands
 * once in the amounts, on its ledger line; the Lbr and Oth cells of the item keep their figure, as on the desktop's page
 * (D2-inout-off-p1-desk.png; U479). `slots` has `book|account` -> the charge the account takes.
 */
export function chargesOnce(
  rows: InOutRow[],
  slots: ReadonlyMap<string, 'lbrAmt' | 'othAmt'>,
): InOutRow[] {
  const keyOf = (r: InOutRow) => [r.date, r.coBook, r.vchNo, r.sign].join('|');
  const posted = new Map<string, number>();
  for (const r of rows) {
    const charge = r.entryType === 'L' && slots.get(`${r.coBook}|${r.ldCode}`);
    if (!charge) continue;
    const key = `${keyOf(r)}|${charge}`;
    posted.set(key, round((posted.get(key) ?? 0) + (r.sign === '+' ? r.crAmt : r.drAmt), 2));
  }
  if (!posted.size) return rows;
  const charges = ['lbrAmt', 'othAmt'] as const;
  // Only a line whose net holds its charges: one priced by its MRP has them inside the price.
  const holds = (r: InOutRow) =>
    r.entryType === 'S' && r.netAmt + 0.005 >= r.amount + r.lbrAmt + r.othAmt;
  const carried = new Map<string, number>();
  for (const r of rows.filter(holds))
    for (const charge of charges) {
      const key = `${keyOf(r)}|${charge}`;
      carried.set(key, round((carried.get(key) ?? 0) + r[charge], 2));
    }
  return rows.map((r) => {
    if (!holds(r)) return r;
    const onLedger = charges.filter((charge) => {
      const key = `${keyOf(r)}|${charge}`;
      return r[charge] !== 0 && carried.get(key) === posted.get(key);
    });
    if (!onLedger.length) return r;
    const netAmt = round(
      onLedger.reduce((net, charge) => net - r[charge], r.netAmt),
      2,
    );
    return { ...r, netAmt, ...(r.sign === '+' ? { crAmt: netAmt } : { drAmt: netAmt }) };
  });
}

async function chargeSlots(tx: any, s: LedgerScope): Promise<Map<string, 'lbrAmt' | 'othAmt'>> {
  const raw = await slotsOfMainBooksTx(tx, s, Object.keys(CHARGE_SLOTS));
  const slots = new Map<string, 'lbrAmt' | 'othAmt'>();
  for (const r of raw) {
    const of = CHARGE_SLOTS[r.mainBook]!;
    const charge = of.lbrAmt.includes(r.srNo)
      ? 'lbrAmt'
      : of.othAmt.includes(r.srNo)
        ? 'othAmt'
        : undefined;
    if (charge && r.accountCode) slots.set(`${r.coBook}|${r.accountCode}`, charge);
  }
  return slots;
}

/**
 * Retail In Out: the FINE_DATA rows, sorted date, voucher, counter account, item/touch/west (LedrInOut groups). The desktop
 * leaves rows equal in all of these as the database gives them, so a restore changed the page; here the query's order (place,
 * book, number, line) decides between them (B421).
 */
async function ledgerRows(tx: any, s: LedgerScope, q: FinePrintQuery): Promise<InOutRow[]> {
  const params: unknown[] = [s.coCode, q.acCode, s.coYear ?? ''];
  const where = outer(s, q, params, {
    date: 'f.vch_date',
    lc: 'f.lc_code',
    dataType: 'f.data_type',
  });
  const raw: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
    `SELECT f.* FROM (SELECT ${IN_OUT_COLUMNS} FROM (${IN_OUT_SOURCES.join('\n UNION ALL \n')}) u) f WHERE ${where}
      ORDER BY f.lc_code, f.co_book, f.vch_no, length(f.line), f.line`,
    ...params,
  );
  const tch = (r: InOutRow) => `${r.itCode ?? ''}${r.touch}${r.west}`;
  return chargesOnce(raw.map(mapRow), await chargeSlots(tx, s)).sort(
    (a, b) =>
      cmp(a.date, b.date) ||
      cmp(a.vchNo, b.vchNo) ||
      cmp(a.ldCode, b.ldCode) ||
      cmp(tch(a), tch(b)) ||
      cmp(a.section, b.section) ||
      cmp(a.srNo, b.srNo),
  );
}

/**
 * CO_MAST name and address line: {@Co_Add1} of LedrInOut ends in the city, a space and the PIN; {@co_add1} / {@CoAdd} of
 * AcSaleWhRpt, AcPurcWhRpt and AcPurcRpt in city-PIN.
 */
async function companyHeader(
  tx: any,
  s: LedgerScope,
  inOut: boolean,
): Promise<InOutResult['company']> {
  const raw: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
    `SELECT "CO_NAME" AS n, "CO_ADD1" AS a1, "CO_ADD2" AS a2, "CO_ADD3" AS a3, "CO_CITY" AS city, "CO_PIN" AS pin
       FROM "CO_MAST" WHERE tenant_id=$1 AND "CO_CODE"::text=$2 LIMIT 1`,
    s.tenantId,
    String(s.coCode),
  );
  const r = raw[0] ?? {};
  const t = (v: unknown): string => String(v ?? '').trim();
  const address = [t(r.a1), t(r.a2), t(r.a3), ...(inOut ? [t(r.city), t(r.pin)] : [])]
    .filter(Boolean)
    .join(' ');
  return {
    name: t(r.n),
    address: inOut ? address : `${address} ${t(r.city)}-${t(r.pin)}`.trim(),
  };
}

async function nameMap(tx: any, s: LedgerScope, codes: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (codes.length === 0) return out;
  const raw: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
    `SELECT DISTINCT ON (m."AC_CODE") m."AC_CODE" AS c, m."AC_NAME" AS n, m."AC_CITY" AS city FROM "AC_MAST" m
      WHERE m."CO_CODE"=$1 AND m."AC_CODE" = ANY($2::text[]) ORDER BY m."AC_CODE", m."LC_CODE" NULLS LAST`,
    s.coCode,
    codes,
  );
  for (const r of raw) out.set(String(r.c), String(r.n ?? ''));
  return out;
}

/** Resolve one In Out / Ac Purc print into its rows and report parameters. */
export async function ledgerInOut(
  prisma: any,
  s: LedgerScope,
  kind: InOutKind,
  q: FinePrintQuery,
): Promise<InOutResult> {
  const scope: LedgerScope = { ...s, lcCode: s.lcCode || q.location || undefined };
  return withTxBudget(prisma, s.tenantId, 'read', async (tx: any) => {
    // A blank account is allowed for Ac Purc only (RP_LEDR.cs:10527 adds PR_DATA.AC_CODE when the box is not empty).
    const acName = q.acCode === '' ? null : await loadAccountName(tx, scope, q.acCode);
    const wt = await workType(tx, scope);
    const company = await companyHeader(tx, scope, kind === 'in-out' && wt !== 'W');
    const range = `${dmy(q.fromDate)} To ${dmy(q.toDate)}`;
    let rows: InOutRow[];
    let report: string;
    let title: string;
    let opening: InOutResult['opening'] = null;
    let closing: InOutResult['closing'] = null;
    const parameters: string[] = [];
    if (kind === 'in-out' && wt === 'W') {
      // RP_LEDR.cs:9082-9120 AcSaleWhRpt
      rows = await stockRows(tx, scope, q, '-', APPROVAL_ISSUE_BOOKS);
      report = 'AcSaleWhRpt';
      title = `Party Sales Report From ${range}`;
    } else if (kind === 'ac-purc' && wt === 'W') {
      rows = await stockRows(tx, scope, q, '+', APPROVAL_RETURN_BOOKS);
      report = 'AcPurcWhRpt';
      title = `Party Purchase Report From ${range}`;
    } else if (kind === 'ac-purc') {
      rows = await purchaseRows(tx, scope, q);
      report = 'AcPurcRpt';
      title = `Party Purchase Report From ${range}`;
    } else {
      rows = await ledgerRows(tx, scope, q);
      report = 'LedrInOut';
      title = `Party Wise Sales Purchase Report As On ${dmy(q.toDate)}`;
      const op = await balanceAt(tx, scope, q, '<', q.fromDate);
      const cl = await balanceAt(tx, scope, q, '<=', q.toDate);
      // RP_LEDR.cs:9205-9217: gold and money are formatted "0.00" before the layout reads them.
      opening = { amount: dp(op.amount, 2), fine: dp(op.gold, 2) };
      closing = { amount: dp(cl.amount, 2), fine: dp(cl.gold, 2) };
      parameters.push(
        `FromDate = ${crystalDate(q.fromDate)} `,
        `ToDate = ${crystalDate(q.toDate)} `,
        `OpBal = ${fmt(opening.fine, 3)}`,
        `ClBal = ${fmt(closing.fine, 3)}`,
        `OpAmtBal = ${fmt(opening.amount, 2)}`,
        `ClAmtBal = ${fmt(closing.amount, 2)}`,
        `DataType = '${q.dataType ?? ''}'`,
      );
    }
    parameters.unshift(`RptTitel = '${title}'`);
    const names = await nameMap(tx, scope, [
      ...new Set(rows.flatMap((r) => [r.acCode, r.ldCode]).filter((c): c is string => !!c)),
    ]);
    for (const r of rows) {
      r.partyName = names.get(r.acCode ?? '') ?? null;
      r.ldName = names.get(r.ldCode ?? '') ?? null;
      // LedrInOut {@ItDesc}: a row without net weight shows the counter account (:ItDesc formula)
      if (report === 'LedrInOut' && r.netWt === 0) r.itDesc = r.ldName ?? r.itDesc;
    }
    // AcPurcRpt signs: an Out book subtracts (@Pcs, @Grwt, @NetWt, @Finewt, @OtherTot, @NetAmt)
    const k = (r: InOutRow): number =>
      report !== 'AcPurcRpt' ? 1 : r.inOut === 'I' ? 1 : r.inOut === 'O' ? -1 : 0;
    return {
      report,
      company,
      workType: wt,
      title,
      parameters,
      period: { fromDate: q.fromDate, toDate: q.toDate },
      account: { acCode: q.acCode, acName },
      opening,
      closing,
      rows,
      partyTotals: report === 'LedrInOut' ? [] : groupedTotals(rows, k),
      halves:
        report === 'LedrInOut' ? { in: halfTotals(rows, '+'), out: halfTotals(rows, '-') } : null,
      totals: report === 'LedrInOut' ? totalsOf(rows) : totalsOf(rows, k),
    };
  });
}
