import { round, roundHalfEvenDecimal } from '@datacare/core';
import { Prisma } from '@datacare/db';
import { withTxBudget } from '../shared/txBudget.js';
import { formatVoucherNo, type VoucherScope } from '../vouchers/numbering.js';
import { SaleValidationError } from './sales.js';

/** The line cells this module defaults (a subset of the writer's SalesOrderLine). */
export interface OrderLineCells {
  itCode: string;
  tagNo?: string;
  grossWt?: number;
  rateFix?: string;
  labourType?: string;
  rateType?: string;
  itType?: string;
  prCode?: string;
  karigarNetWt?: number;
  karigarTouch?: number;
  karigarWestPct?: number;
  karigarFine?: number;
  components?: Array<{ karigarConWt?: unknown }>;
}

const blank = (value: unknown) => value == null || String(value).trim() === '';
const num = (value: unknown) => {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
};

/**
 * B221 (TR_SALE_ORD): the SL_ORD_DETL cells the desktop grid fills itself, so the operator never types them.
 *
 * - A new row (CommPassAdd, :5537-5558) has RtFix 'N'; with the RtFix column shown the save stores the cell
 *   (:9237-9239). Its LType is MsLbrType (CO_SET.LBR_TYPE, blank read as 'G'); the labour is computed from it, so the
 *   screen fills it (configuration `labourType`, salesOrderDefaults.ts) and a request's LType is never changed here.
 * - The ItCode cell copies PR_CODE, IT_TYPE and RATE_TYPE from ITEM_MAST (:7796-7799). A tag pick copies the tag's
 *   own (:7683-7687), so a tagged line is left to the tag.
 * - KrNwt (col 32) = GrWt - KrOthWt (col 31, the stone grid's KrConWt total, :5160-5162, :6332), and KrFine (col 37)
 *   = (KrNwt + KrGht) x (KrTouch + KrWst%) / 100 when a karigar touch or wastage is typed, else KrNwt (:6500-6504).
 *   KrGht (col 34) is not a column the order saves or the web shows, so it is 0 here.
 *
 * Only blank cells are filled, and the item-master and new-row defaults only on a line the order did not have before
 * (or whose item changed), so a saved desktop line reloads and saves unchanged. A saved line whose GrWt changes has its
 * KrNwt (and KrFine) recomputed, as the GrWt cell's leave does (:6332, :6500-6504), unless the request changes them
 * itself. The Tour Order keeps its own rules.
 */
export async function fillSalesOrderLineDefaultsTx(
  tx: any,
  scope: VoucherScope,
  lines: OrderLineCells[],
  previousLine: (index: number) => Record<string, any> | undefined,
): Promise<void> {
  if (!lines.length) return;
  const items = new Map<string, { IT_TYPE: unknown; RATE_TYPE: unknown; PR_CODE: unknown }>();
  for (const [index, line] of lines.entries()) {
    const code = String(line.itCode ?? '').trim();
    const previous = previousLine(index);
    const before = previous ? String(previous.IT_CODE ?? '').trim() : undefined;
    const fresh = before === undefined;
    if (fresh && blank(line.rateFix)) line.rateFix = 'N';
    const tagged = !blank(line.tagNo) && String(line.tagNo).trim() !== 'N';
    if (code && !tagged && (fresh || before !== code)) {
      if (!items.has(code)) {
        const [row] = await tx.$queryRawUnsafe(
          `SELECT "IT_TYPE","RATE_TYPE","PR_CODE" FROM "ITEM_MAST"
            WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "IT_CODE"=$3 LIMIT 1`,
          scope.tenantId,
          scope.coCode,
          code,
        );
        items.set(code, row ?? { IT_TYPE: null, RATE_TYPE: null, PR_CODE: null });
      }
      const item = items.get(code)!;
      if (blank(line.itType) && !blank(item.IT_TYPE)) line.itType = String(item.IT_TYPE).trim();
      if (blank(line.rateType) && !blank(item.RATE_TYPE))
        line.rateType = String(item.RATE_TYPE).trim();
      if (blank(line.prCode) && !blank(item.PR_CODE)) line.prCode = String(item.PR_CODE).trim();
    }
    let netAsSaved = false;
    let fineAsSaved = false;
    if (previous && before === code) {
      // A saved line: only a changed GrWt recomputes, and only cells the request left as saved (or blank).
      if (num(line.grossWt) === num(previous.ITM_GWT)) continue;
      netAsSaved = blank(line.karigarNetWt) || num(line.karigarNetWt) === num(previous.KR_NET_WT);
      fineAsSaved = blank(line.karigarFine) || num(line.karigarFine) === num(previous.KR_FINE);
      if (!netAsSaved) continue;
    }
    if (blank(line.karigarNetWt) || netAsSaved) {
      const karigarLess = (line.components ?? []).reduce((sum, c) => sum + num(c.karigarConWt), 0);
      line.karigarNetWt = round(num(line.grossWt) - karigarLess, 3);
    }
    if (blank(line.karigarFine) || fineAsSaved) {
      const krNet = num(line.karigarNetWt);
      const purity = num(line.karigarTouch) + num(line.karigarWestPct);
      line.karigarFine = purity !== 0 && krNet !== 0 ? round((krNet * purity) / 100, 3) : krNet;
    }
  }
}

/**
 * B220 (TR_SALE_ORD.cs:9568-9593, TR_TOUR_ORD.cs:7618-7645): after the save the advance is spread over the lines,
 * ORD_REC_AMT = ROUND(line NET_AMT x header ADV_AMT / header NET_AMT, 2) for each line whose NET_AMT is not 0, when the
 * header's NET_AMT and ADV_AMT are both not 0 (half-to-even, as Math.Round on the decimal columns); an advance on a zero net sets every line to 0; no advance leaves the
 * insert's literal 0 (:9306). A value equal to the saved one keeps the saved decimal.
 */
export function spreadOrderAdvance(
  header: { NET_AMT?: unknown; ADV_AMT?: unknown },
  lines: Array<Record<string, any>>,
  previous: (index: number) => Record<string, any> | undefined,
): void {
  const net = num(header.NET_AMT);
  const advance = num(header.ADV_AMT);
  for (const [index, line] of lines.entries()) {
    let value = 0;
    // Decimal columns and Math.Round(decimal, 2): banker's rounding on the exact quotient (0.625 -> 0.62).
    if (advance !== 0 && net !== 0 && num(line.NET_AMT) !== 0)
      value = roundHalfEvenDecimal(
        new Prisma.Decimal(String(line.NET_AMT))
          .times(String(header.ADV_AMT))
          .div(String(header.NET_AMT)),
        2,
      ).toNumber();
    const saved = previous(index)?.ORD_REC_AMT;
    line.ORD_REC_AMT = saved != null && num(saved) === value ? saved : value;
  }
}

/**
 * OLD_SRNO (grid col 47), the serial a sale, a purchase tag or an issue names the line by. A saved line keeps its own.
 * A new line takes its row number on a new order and one more than the row above it on a saved one (CommPassAdd,
 * TR_SALE_ORD.cs:5543-5550), so a line added after another was removed never takes a serial already in use.
 */
export function orderOldSerials(
  lines: ReadonlyArray<{ oldSrNo?: number }>,
  previous: (index: number) => Record<string, any> | undefined,
  saved: boolean,
): number[] {
  const out: number[] = [];
  for (const [index, line] of lines.entries())
    out.push(
      line.oldSrNo ??
        previous(index)?.OLD_SRNO ??
        (saved && index ? num(out[index - 1]) + 1 : index + 1),
    );
  return out;
}

/**
 * B220: the order's Mobile. A changed party code fills tMobile from AC_MAST.AC_MOBILE (tAcCode_KeyDown,
 * TR_SALE_ORD.cs:10508-10510) and the save stores `MOBILE = tMobile.Text` (:9161). A new order whose Mobile is blank
 * takes the account's, as the screen does; so does an edit that changes the party (the screen refills the box when
 * the code changes). A typed Mobile is kept.
 */
export async function orderMobileTx(
  tx: any,
  scope: VoucherScope,
  acCode: string,
  typed: string | undefined | null,
  partyChanged: boolean,
): Promise<string | undefined | null> {
  if (!partyChanged || !blank(typed)) return typed;
  const [row]: Array<{ mobile: unknown }> = await tx.$queryRawUnsafe(
    `SELECT "AC_MOBILE" AS mobile FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "AC_CODE"=$3 LIMIT 1`,
    scope.tenantId,
    scope.coCode,
    acCode,
  );
  const mobile = String(row?.mobile ?? '').trim();
  return mobile || typed;
}

/**
 * SOR-073: F1 in the DelDate cell sets DESIGN_ISU of the order's saved row back to 'N', by its OLD_SRNO, so Karigar Design
 * Issue offers it again (TR_SALE_ORD.cs:7297-7303). `srNo` is the row's SR_NO, which the screen holds.
 */
export async function reopenOrderDesignIssue(
  prisma: any,
  scope: VoucherScope,
  vchNo: string,
  srNo: number,
): Promise<{ rows: number }> {
  if (!Number.isSafeInteger(srNo) || srNo <= 0) throw new SaleValidationError('srNo is required');
  return withTxBudget(prisma, scope.tenantId, 'voucher', async (tx: any) => ({
    rows: await tx.$executeRawUnsafe(
      `UPDATE "SL_ORD_DETL" SET "DESIGN_ISU"='N' WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4
          AND "CO_BOOK"=$5 AND "VCH_NO"=$6 AND "SR_NO"=$7`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      scope.coYear,
      scope.coBook,
      formatVoucherNo(Number(vchNo)),
      srNo,
    ),
  }));
}
