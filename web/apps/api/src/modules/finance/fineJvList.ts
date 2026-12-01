import { decimalCellText, formatDesktopDate } from '@datacare/core';
import { withTxBudget, type TxBudgetPrisma } from '../shared/txBudget.js';
import type { VoucherScope } from '../vouchers/numbering.js';
import { completeFinanceScope } from './lifecycle.js';
import { fineJvFamilyBookTx } from './fineJvBook.js';

/**
 * One line of the Fine Jv F1 list (TR_CONTRA.BtnF1_Click in FINE JV mode, TR_CONTRA.cs:3140) with the full identity of
 * its voucher (company, location, year, book, number). The fines are exact decimal text at three places: CR_FINE and
 * DR_FINE are NUMERIC(14,3), summed and rounded in the database, never passed through a float.
 */
export interface FineJvListRow {
  coCode: string;
  lcCode: string;
  coYear: string;
  coBook: string;
  vchNo: string;
  /** dd/mm/yyyy (SQL style 103). */
  vchDate: string;
  partyName: string;
  vchDesc: string;
  user: string;
  crFine: string;
  drFine: string;
}

/** One page: whole vouchers in voucher-number order, and the cursor of the next page when there is one. */
export interface FineJvListPage {
  rows: FineJvListRow[];
  hasMore: boolean;
  /** The last voucher number of this page when `hasMore`; send it back as `after`. */
  nextAfter: string | null;
}

export const FINE_JV_LIST_DEFAULT_LIMIT = 200;
export const FINE_JV_LIST_MAX_LIMIT = 500;

interface PageRow {
  vch: string;
}
interface LineRow {
  vch: string;
  vd: string | null;
  party: string;
  d: string;
  u: string;
  cr: string;
  dr: string;
}

/**
 * B109: the desktop F1 list of Fine Jv Entry. Fine Jv keeps its weight in CR_FINE and DR_FINE and its money columns at 0
 * (TR_CONTRA.cs:2786-2795), so the list sums the fines, as the form's own query does:
 *
 *   SELECT A.VCH_NO, A.VCH_DATE (style 103), B.AC_NAME, A.IT_DESC, A.MAIN_USER, SUM(CR_FINE) CrFineW, SUM(A.DR_FINE) DrFineW
 *   FROM CONTRA_DATA AS A LEFT JOIN AC_MAST AS B ON A.CO_CODE = B.CO_CODE AND A.AC_CODE = B.AC_CODE
 *   WHERE the session's company, location, year and book
 *   GROUP BY A.VCH_NO, A.VCH_DATE, B.AC_NAME, A.IT_DESC, A.MAIN_USER ORDER BY A.VCH_NO   (TR_CONTRA.cs:3140)
 *
 * The help window shows the seven columns Vch No, Vch Date, Party Name, Vch Desc, User, CrFine and DrFine
 * (:3147-3154) for every voucher of the book. The web returns them a page of vouchers at a time (the lines of a voucher
 * are never split), so one request stays bounded; the screen reads pages until `hasMore` is false.
 *
 * Two differences from the desktop's query, recorded in desktop-adaptations.md:
 * - The account name is looked up once per row, the voucher's location first. The desktop joins AC_MAST on company
 *   and code alone and numbers account codes per location (MS_ACCT.cs:6016-6026, :6247-6260), so a code held at two
 *   locations would be joined twice and double its sums.
 * - Lines of one voucher are ordered by account name and description. The desktop orders by voucher number only, which
 *   leaves the order of a voucher's lines to the server; a fixed order keeps the list reproducible.
 *
 * A FINE JV book of either direction is listed: the desktop branch tests only `FormMainBook == "FINE JV"` (:3135-3137).
 * MDI_FORM.cs:8360-8365 opens no other family.
 */
export async function fineJvF1List(
  prisma: TxBudgetPrisma,
  scope: VoucherScope,
  page: { limit?: number; after?: string } = {},
): Promise<FineJvListPage> {
  const s = completeFinanceScope(scope);
  const limit = Math.min(
    Math.max(Math.trunc(page.limit ?? FINE_JV_LIST_DEFAULT_LIMIT), 1),
    FINE_JV_LIST_MAX_LIMIT,
  );
  const after = page.after ?? '';
  return withTxBudget(prisma, s.tenantId, 'read', async (tx) => {
    await fineJvFamilyBookTx(tx, s);
    // The voucher numbers of the page, one more than asked for to learn whether another page follows.
    const numbers = await tx.$queryRaw<PageRow[]>`
      SELECT DISTINCT "VCH_NO" AS vch FROM "CONTRA_DATA"
       WHERE tenant_id = ${s.tenantId} AND "CO_CODE" = ${s.coCode} AND "LC_CODE" = ${s.lcCode}
         AND "CO_YEAR" = ${s.coYear} AND "CO_BOOK" = ${s.coBook} AND "VCH_NO" > ${after}
       ORDER BY "VCH_NO" LIMIT ${limit + 1}`;
    const hasMore = numbers.length > limit;
    const vouchers = numbers.slice(0, limit).map((n) => n.vch);
    if (!vouchers.length) return { rows: [], hasMore: false, nextAfter: null };
    const lines = await tx.$queryRaw<LineRow[]>`
      SELECT x."VCH_NO" AS vch, x."VCH_DATE"::text AS vd, coalesce(x.party, '') AS party,
             coalesce(x."IT_DESC", '') AS d, coalesce(x."MAIN_USER", '') AS u,
             round(sum(coalesce(NULLIF(x."CR_FINE"::text, '')::numeric, 0)), 3)::text AS cr,
             round(sum(coalesce(NULLIF(x."DR_FINE"::text, '')::numeric, 0)), 3)::text AS dr
        FROM (
          SELECT a.*, (SELECT m."AC_NAME" FROM "AC_MAST" m
                        WHERE m.tenant_id = a.tenant_id AND m."CO_CODE" = a."CO_CODE" AND m."AC_CODE" = a."AC_CODE"
                        ORDER BY CASE WHEN m."LC_CODE" = a."LC_CODE" THEN 0 ELSE 1 END, m.row_id LIMIT 1) AS party
            FROM "CONTRA_DATA" a
           WHERE a.tenant_id = ${s.tenantId} AND a."CO_CODE" = ${s.coCode} AND a."LC_CODE" = ${s.lcCode}
             AND a."CO_YEAR" = ${s.coYear} AND a."CO_BOOK" = ${s.coBook} AND a."VCH_NO" = ANY(${vouchers}::text[])
        ) x
       GROUP BY x."VCH_NO", x."VCH_DATE", x.party, x."IT_DESC", x."MAIN_USER"
       ORDER BY x."VCH_NO", x.party, x."IT_DESC"`;
    return {
      rows: lines.map((r) => ({
        coCode: s.coCode,
        lcCode: s.lcCode,
        coYear: s.coYear,
        coBook: s.coBook,
        vchNo: r.vch,
        vchDate: formatDesktopDate(r.vd),
        partyName: r.party,
        vchDesc: r.d,
        user: r.u,
        // FINE JV fines are 0.000 (TR_CONTRA.cs:1509-1512).
        crFine: decimalCellText(r.cr, 3),
        drFine: decimalCellText(r.dr, 3),
      })),
      hasMore,
      nextAfter: hasMore ? (vouchers[vouchers.length - 1] ?? null) : null,
    };
  });
}
