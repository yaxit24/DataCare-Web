import { hiddenColumnSet, saleLiteMrpRow, saleLiteWalkedBlanks } from '@datacare/core';
import { fineWt } from '../shared/fine.js';
import type { SaleLineInput } from './sales.js';

/**
 * B157: the Sales grid's hidden cells (COL_MAST BOOK_NAME 'SALES', `YES_NO = 'N'`, TR_SALE.cs:8963-8979 of the NextDm
 * Lite build) and the save of a tag row whose MRP the company hides. The rule and its citations are in core
 * `saleLiteMrpRow` (packages/core/src/saleLiteMrp.ts); Wh Sales does the same for its own book in
 * wholesaleHiddenCells.ts (B147).
 */
export const SALES_COLUMN_BOOK = 'SALES';

/** The original names of the Sales grid columns the company hides, upper-cased. */
export async function readSalesHiddenColumnsTx(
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
    SALES_COLUMN_BOOK,
  );
  return hiddenColumnSet(rows.map((row) => String(row.name ?? '')));
}

const num = (v: unknown): number => (v == null ? 0 : Number(v) || 0);

/**
 * A Sales line as the walked desktop row saves it when the company hides Mrp: LBR_AMT the MRP as a fixed labour
 * (LBR_TYPE, col 25, stays the tag's), ITM_RATE / ITM_AMT / OTH_AMT / ITM_MRP 0, no labour rate (LBR_RATE_GEN still
 * derives one from the amount, as the next CommPassTotal does, TR_SALE.cs:11017-11062), and LBR_PRC / line discount 0
 * when those cells are hidden. TOT_AMT, NET_AMT, the bill tax and the ledger legs follow from the line amounts.
 *
 * Only a tag picked in the grid is walked: an approval import (Isu No, TR_SALE.cs:20030) and an order-tag import
 * (Ord No, :12012) fill the row in one go and are not, and a reopened row carries the ITM_MRP it saved (0).
 */
export function walkLiteMrpLine(line: SaleLineInput, hidden: ReadonlySet<string>): SaleLineInput {
  if (!line.tagNo || line.isuNo || line.ordNo) return line;
  const walked = saleLiteMrpRow(hidden, {
    mrp: num(line.mrp),
    taxPct: num(line.taxPct),
    discountPct: num(line.discountPct),
    discountAmount: num(line.discountAmount),
  });
  if (!walked) return line;
  return {
    ...line,
    mrp: 0,
    rate: 0,
    metalAmount: 0,
    otherAmount: 0,
    labourType: 'fixed',
    labourFixed: walked.labourAmount,
    labourRate: undefined,
    ...(walked.blankLabourPct ? { labourPct: 0 } : {}),
    ...(walked.blankDiscountPct ? { discountPct: 0 } : {}),
    ...(walked.blankDiscountAmount ? { discountAmount: 0 } : {}),
  };
}

/**
 * B157 (issue #480 D2): a Sales grid line as the Lite Enter walk leaves the hidden cells it crosses (core
 * `saleLiteWalkedBlanks`: on the installer setup Style '', BagWt / Ght% / GhtWt / Touch / West% 0; Counter (TBL_CODE)
 * and the shown RtWith kept). Fine is worked out again (`lineFine`: Touch + West% 0 gives NetWt + GhtWt,
 * TR_SALE.cs:10753-10760), and when that changed the fine a carried item amount is priced again from the rate (the ItAmt
 * tracker reset, :10727-10734). The web SL_DETL has no FIX_WEST_PRC column, so col 16 has nothing to blank.
 *
 * Lines filled in one go are not walked, as above: an approval import (Isu No) or an order-tag import (Ord No).
 */
export function walkLiteHiddenLine(
  line: SaleLineInput,
  hidden: ReadonlySet<string>,
  edition?: string,
): SaleLineInput {
  if (line.isuNo || line.ordNo) return line;
  const { blanks, fineAgain } = saleLiteWalkedBlanks(hidden, edition);
  if (!Object.keys(blanks).length && !fineAgain) return line;
  const walked: SaleLineInput = { ...line, ...blanks, ...(fineAgain ? { fineWt: undefined } : {}) };
  // The fine as the row held it (a sent Fine, else (NetWt + GhtWt) x (Touch + West%), sales.ts lineFine) against the
  // walked one (3 dp as the cell). Only a changed fine re-prices a carried ItAmt, and only from a rate.
  const fineOf = (l: SaleLineInput) =>
    l.fineWt != null ? num(l.fineWt) : fineWt(l.netWt, l.ghtWt, l.touch, l.westPct);
  const changesFine = Math.abs(fineOf(line) - fineOf(walked)) > 0.0005;
  if (changesFine && line.metalAmount != null && num(line.rate) !== 0)
    walked.metalAmount = undefined;
  return walked;
}

/**
 * Every line of a Sales save, walked as above against the company's Sales column setup: the other hidden cells first
 * (cols 7-20 come before Mrp, col 30), then the MRP. `edition` is the deployment's (APP_EDITION).
 */
export async function walkLiteMrpLinesTx(
  tx: any,
  scope: { tenantId: string; coCode: string },
  lines: SaleLineInput[],
  edition?: string,
): Promise<SaleLineInput[]> {
  if (!lines.length) return lines;
  const hidden = await readSalesHiddenColumnsTx(tx, scope.tenantId, scope.coCode);
  return lines.map((line) => walkLiteMrpLine(walkLiteHiddenLine(line, hidden, edition), hidden));
}
