import { withTxBudget } from '../shared/txBudget.js';
import {
  acDataScope,
  AccountLedgerValidationError,
  num,
  r2,
  r3,
  SIGNED_GOLD,
  SIGNED_MONEY,
  SIGNED_SILVER,
  splitSigned,
  txt,
  type AccountLedgerQuery,
  type LedgerScope,
} from './accountLedgerShared.js';
import {
  coAdd1Header,
  ldrFields,
  sumsOf,
  type AcSummLdrSums,
  type PrintCompany,
} from './ledgerAcPrints.js';
import { dmy } from './ledgerFinePrints.js';
import { crystalPage, fieldsOf, headingOf } from './crystalPage.js';
import { LIST_FORMS } from './listForms.js';

/**
 * The Main button of a Ledger Report drill-down (BtnCancel_Click with the caption "&Main", NextDm RP_LEDR.cs:11648-11718):
 * the balance up to To of every account whose Main Account code is that of the drilled account, one line per account by
 * name, under the title "MAIN ACCOUNT WISE SUMMERY AS ON  <To>". Ref by, City, Area and State narrow it (:11670,
 * :11690-11705). An account with movements stays listed at balance zero (the query has no HAVING).
 *
 * The desktop hands these rows to MainAcSumm.RPT, which is on none of its installations (WIN2-VERIFY-5), so the page has
 * the columns of its sister AcSummLdr, which reads the same LEDR_AC_DATA rows (desktop-adaptations.md "Ledger Report: Main").
 */
export const NO_MAIN_ACCOUNT_TEXT = 'Thair is no Main Account code Set...';
export const MAIN_AC_TITLE = 'MAIN ACCOUNT WISE SUMMERY AS ON  ';

export interface MainAcSummResult {
  report: 'MainAcSumm';
  company: PrintCompany;
  title: string;
  lines: Array<AcSummLdrSums & { acCode: string; acName: string }>;
  total: AcSummLdrSums;
}

export async function mainAcSummPrint(
  prisma: any,
  s: LedgerScope,
  q: AccountLedgerQuery,
): Promise<MainAcSummResult> {
  const toDate = q.toDate;
  if (!toDate) throw new AccountLedgerValidationError('toDate is required');
  return withTxBudget(prisma, s.tenantId, 'read', async (tx: any) => {
    const own: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
      `SELECT "MAIN_AC_CODE" AS main FROM "AC_MAST" WHERE "CO_CODE"=$1 AND "AC_CODE"=$2
        ORDER BY ("LC_CODE"=$3) DESC NULLS LAST LIMIT 1`,
      s.coCode,
      q.acCode,
      s.lcCode ?? '',
    );
    const main = txt(own[0]?.main);
    if (!main) throw new AccountLedgerValidationError(NO_MAIN_ACCOUNT_TEXT);
    const params: unknown[] = [];
    const where = [acDataScope(s, q, params)];
    const bind = (value: unknown) => `$${params.push(value)}`;
    where.push(`m."MAIN_AC_CODE"=${bind(main)}`, `d."VCH_DATE"<=${bind(toDate)}::date`);
    for (const [column, value] of [
      ['AC_REF_CODE', q.refAccount],
      ['AC_CITY', q.city],
      ['AC_AREA', q.area],
      ['AC_STATE', q.state],
    ] as const)
      if (value) where.push(`m."${column}"=${bind(value)}`);
    const raw: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
      `SELECT d."AC_CODE" AS ac, m."AC_NAME" AS name,
              ${SIGNED_MONEY} AS money, ${SIGNED_GOLD} AS gold, ${SIGNED_SILVER} AS silver
         FROM "AC_DATA" d
         JOIN LATERAL (SELECT m0.* FROM "AC_MAST" m0 WHERE m0."CO_CODE"=d."CO_CODE" AND m0."AC_CODE"=d."AC_CODE"
                        ORDER BY m0.row_id LIMIT 1) m ON true
        WHERE ${where.join(' AND ')}
        GROUP BY d."AC_CODE", m."AC_NAME"
        ORDER BY m."AC_NAME", d."AC_CODE"`,
      ...params,
    );
    const lines = raw.map((r) => {
      const amount = splitSigned(r2(num(r.money)), 2);
      const gold = splitSigned(r3(num(r.gold)), 3);
      const silver = splitSigned(r3(num(r.silver)), 3);
      return {
        acCode: String(r.ac),
        acName: txt(r.name) ?? '',
        ...{ drAmt: amount.dr, crAmt: amount.cr, drGold: gold.dr, crGold: gold.cr },
        ...{ drSilver: silver.dr, crSilver: silver.cr },
      };
    });
    return {
      report: 'MainAcSumm' as const,
      company: await coAdd1Header(tx, s),
      title: `${MAIN_AC_TITLE}${dmy(toDate)}`,
      lines,
      total: sumsOf(lines),
    };
  });
}

export function mainAcSummHtml(r: MainAcSummResult): string {
  const page = crystalPage(LIST_FORMS.AcSummLdr!, undefined, true);
  const body = r.lines.map((l) =>
    page.line('line', fieldsOf({ name: l.acName, ...ldrFields(l) }), { kind: 'account' }),
  );
  body.push(page.line('grand', fieldsOf(ldrFields(r.total)), { kind: 'grand-total' }));
  return page.html({
    title: r.title,
    heading: headingOf(r.company, r.title),
    body: body.join(''),
    template: r.report,
  });
}
