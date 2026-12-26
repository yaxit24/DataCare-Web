import {
  hiddenColumnSet,
  saleMrpPricesRow,
  saleLiteMrpRow,
  saleLiteWalkedBlanks,
} from '@datacare/core';
import { readRowChangeTx } from './saleRowChange.js';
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
  /** Or 'TAG_IDTL', the stone grid (TR_SALE.cs:8038-8053). */
  grid: string = SALES_COLUMN_BOOK,
): Promise<Set<string>> {
  const rows: Array<{ name: unknown }> = await tx.$queryRawUnsafe(
    `SELECT "COL_NAME" AS name FROM "COL_MAST"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND upper(btrim("BOOK_NAME"))=$3
        AND upper(btrim(coalesce("YES_NO",'')))='N'`,
    tenantId,
    coCode,
    grid,
  );
  return hiddenColumnSet(rows.map((row) => String(row.name ?? '')));
}

/** SAL-022: the names the company gave the Sales grid's columns, by their desktop caption (TR_SALE.cs:8963-8979). */
export async function readSalesColumnCaptionsTx(
  tx: any,
  tenantId: string,
  coCode: string,
): Promise<Record<string, string>> {
  const rows: Array<{ name: string; caption: string }> = await tx.$queryRawUnsafe(
    `SELECT upper(btrim("COL_NAME")) AS name, btrim("COL_NEW_NAME") AS caption FROM "COL_MAST"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND upper(btrim("BOOK_NAME"))=$3
        AND btrim(coalesce("COL_NEW_NAME",''))<>''`,
    tenantId,
    coCode,
    SALES_COLUMN_BOOK,
  );
  return Object.fromEntries(rows.map((row) => [row.name, row.caption]));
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
 * TR_SALE.cs:10753-10760), so an item amount the line does not send is priced from that fine. The web SL_DETL has no FIX_WEST_PRC column, so col 16 has nothing to blank.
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
  // A sent ItAmt stays: ItAmt (col 23) comes after the walked cells, so a typed or reopened one is the operator's, and
  // the screen's own tag pick already drops the figure the blanked cells priced (walkSaleLiteHiddenCells).
  const walked: SaleLineInput = { ...line, ...blanks, ...(fineAgain ? { fineWt: undefined } : {}) };
  return walked;
}

/**
 * A line whose Mrp cell still holds a figure is billed at that Mrp (`mrpPriced`, core `saleMrpRowTotals`) with ItRate,
 * ItAmt, LbrRate, LbrAmt and OthAmt blank (TR_SALE.cs:11109-11165): any grid line of a company that shows the Mrp cell,
 * and (B265) a tag line under SL_ROW_CHANGE 'Y' (saleRowChange.ts), which was never walked and keeps a hidden Mrp. The
 * screen walks a tag picked again on an earlier row itself, so that line comes with its hidden cells already blank.
 */
export function mrpPricedLine(
  line: SaleLineInput,
  hidden: ReadonlySet<string>,
  rowChange: boolean,
): SaleLineInput {
  if (!saleMrpPricesRow(hidden, rowChange, line)) return line;
  return {
    ...line,
    mrpPriced: true,
    rate: 0,
    metalAmount: 0,
    otherAmount: 0,
    labourType: 'fixed',
    labourFixed: 0,
    labourRate: undefined,
  };
}

/**
 * Every line of a Sales save, walked as above against the company's Sales column setup: the other hidden cells first
 * (cols 7-20 come before Mrp, col 30), then the MRP. `edition` is the deployment's (APP_EDITION). Under SL_ROW_CHANGE 'Y'
 * only the lines without a tag are walked (B265). A row of the reopened bill (`storedRow`) is not walked either: its cells are
 * the stored ones (TR_SALE.cs:14375-14430), so a hidden column keeps its value through an edit (C10).
 */
export async function walkLiteMrpLinesTx(
  tx: any,
  scope: { tenantId: string; coCode: string },
  lines: SaleLineInput[],
  edition?: string,
): Promise<SaleLineInput[]> {
  if (!lines.length) return lines;
  const hidden = await readSalesHiddenColumnsTx(tx, scope.tenantId, scope.coCode);
  const rowChange = await readRowChangeTx(tx, scope);
  return lines.map((line) =>
    line.storedRow || (rowChange && line.tagNo && line.tagNo.trim().toUpperCase() !== 'N')
      ? mrpPricedLine(line, hidden, rowChange)
      : mrpPricedLine(
          walkLiteMrpLine(walkLiteHiddenLine(line, hidden, edition), hidden),
          hidden,
          false,
        ),
  );
}
