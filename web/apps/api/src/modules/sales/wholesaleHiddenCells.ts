import type { RateCutLine } from './rateCut.js';

/**
 * B248: the Wh Sales issue grid's labour cells under the company's column setup.
 *
 * TR_WH_SALE (`MSG_CLEAR`, TR_WH_SALE.cs:8228-8245 of the NextDm Lite build) reads the COL_MAST rows of BOOK_NAME
 * 'WH_ISU' (:8234) and gives a column with `YES_NO = 'N'` width 0 (:8237-8240). The installer template company hides Lbr%, LType, LbrRate and
 * LbrAmt there (fixtures/desktop-template/COL_MAST.json, copied to every company by provisioning, #469), so the Lite
 * grid shows ItRate > ItAmt > OthAmt > NetAmt. A hidden cell does not keep its value: Enter moves the cursor one
 * column on (`MSG.Col += 1`, :11358-11360) and `MSG_EnterCell` blanks every zero-width cell it passes
 * (`mSG[Row, Col] = ""` for all but cols 5, 6 and 9, :8423-8449) before it reaches the next shown one. So the labour a
 * tag brought in (:10683-10685) is gone once the row is walked from ItAmt (col 32) to OthAmt (col 37), the labour
 * rate is blank, `CommPassTotal` computes no labour (:9741-9745 skip a zero rate) and NetAmt = LbrAmt + OthAmt + ItAmt (:9818-9819).
 * The final QA measured it: RATE_CUT_DATA `SL_LBR_AMT` 0, bill 30,360 (WIN2-QA-1 Q2-02).
 *
 * Rate Cut and Wh Quotation are the same form on their own books (MDI_FORM.cs:8112, :8242), so they read the same
 * rows. A company that shows the cells keeps the tag's labour, as before.
 */
export const WH_ISU_BOOK = 'WH_ISU';

/** The issue grid's labour cells by their COL_MAST name (TR_WH_SALE.cs:8112-8120): cols 34, 35 and 36. */
const LABOUR_CELLS = ['LTYPE', 'LBRRATE', 'LBRAMT'] as const;

/** The original names of the WH_ISU columns the company hides (`YES_NO = 'N'`), upper-cased. */
export async function readWhIsuHiddenColumnsTx(
  tx: any,
  tenantId: string,
  coCode: string,
): Promise<Set<string>> {
  const rows: Array<{ name: unknown }> = await tx.$queryRawUnsafe(
    `SELECT "COL_NAME" AS name FROM "COL_MAST"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND upper(btrim("BOOK_NAME"))=$3
        AND upper(btrim(coalesce("YES_NO",'')))='N'`,
    tenantId,
    coCode,
    WH_ISU_BOOK,
  );
  return new Set(
    rows.map((row) =>
      String(row.name ?? '')
        .trim()
        .toUpperCase(),
    ),
  );
}

/** Whether any labour cell of the issue grid is hidden. */
export function hidesIssueLabour(hidden: ReadonlySet<string>): boolean {
  return LABOUR_CELLS.some((name) => hidden.has(name));
}

/**
 * An issue line as the walked desktop row saves it: each hidden labour cell blank (LType '' → LBR_TYPE '', LbrRate
 * and LbrAmt 0), so the labour amount, its total `SL_LBR_AMT` and the labour legs are 0.
 */
export function withoutHiddenLabour(line: RateCutLine, hidden: ReadonlySet<string>): RateCutLine {
  if (!hidesIssueLabour(hidden)) return line;
  const out: RateCutLine = { ...line };
  if (hidden.has('LTYPE')) out.lbrType = '';
  if (hidden.has('LBRRATE')) out.lbrRate = 0;
  if (hidden.has('LBRAMT')) out.lbrAmt = 0;
  return out;
}
