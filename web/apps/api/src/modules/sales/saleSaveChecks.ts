import { round, toIsoDate } from '@datacare/core';
import type { EditionCode } from '@datacare/core';
import { SaleValidationError } from './sales.js';
import { withTxBudget } from '../shared/txBudget.js';
import { DESKTOP_MESSAGES } from '../shared/desktopMessages.js';

/**
 * Sales Invoice save refusals the writer did not carry (WP-T3: B13, B14). Kept out of sales.ts (size budget);
 * `writeSaleTx` calls `assertSaleSaveChecksTx` beside the defaulter check (TR_SALE.cs:14920-14927).
 */

type Scope = { tenantId: string; coCode: string; lcCode: string; coYear?: string; coBook?: string };
type Row = Record<string, unknown>;
const text = (v: unknown): string => String(v ?? '').trim();
const num = (v: unknown): number => Number(v ?? 0) || 0;
const r2 = (v: number): number => round(v, 2);

/** .NET Conversions.ToString(double): no trailing zeros ("50000", "1234.5"). */
const dotNetNumber = (v: number): string => String(r2(v));

/** TR_SALE.cs:14957 / :14964, with the desktop's leading space. */
export const partyAmountLimitMessage = (limit: number): string =>
  ` You Cant Save Entry Because This Party Amount Os Limit Is ${dotNetNumber(limit)}...Please Change It`;

/** TR_SALE.cs:6663. */
export const creditNoteValueMessage = (available: number): string =>
  `Cant Insert Mor Then CreditNot Value CreditNot Value Is ${dotNetNumber(available)} Please Insert Less Value...`;

/** TR_SALE.cs:7075, two spaces after the first '='. */
export const upiIdUsedMessage = (book: string, vchNo: string): string =>
  `This UpiId already Exist In Book No =  ${book} AND VchNo = ${vchNo} Please Change Upi Id ...`;

/** TR_SALE.cs:13123, two spaces after "then". */
export const minLabourMessage = (min: number): string =>
  `You Cant Insert Lbr% Less then  ${dotNetNumber(min)}....`;

/**
 * B14, TR_SALE.cs:13113-13130: leaving the Lbr% cell, a percentage below the item's weight band
 * (ITM_WT_MAST.MIN_LBR_PRC for FROM_WT <= gross <= TO_WT) shows the message. It is a warning: after OK the cell takes
 * the typed value (only VS055NEVS and VS182NEBU keep the cell open). Answers the message, or null.
 */
export async function saleMinLabourWarning(
  prisma: any,
  scope: Scope,
  query: { itCode: string; grossWt: string; labourPct: string },
): Promise<{ message: string | null; minLabourPct: number | null }> {
  const itCode = text(query.itCode);
  const gross = Number(query.grossWt || 0);
  const pct = Number(query.labourPct || 0);
  if (!itCode || !Number.isFinite(gross) || !Number.isFinite(pct))
    throw new SaleValidationError('itCode, grossWt and labourPct are required numbers');
  const [band]: Row[] = await withTxBudget(prisma, scope.tenantId, 'read', (tx: any) =>
    tx.$queryRawUnsafe(
      `SELECT "MIN_LBR_PRC"::float8 min FROM "ITM_WT_MAST"
        WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "IT_CODE"=$3 AND "FROM_WT" <= $4::numeric
          AND "TO_WT" >= $4::numeric AND coalesce("MIN_LBR_PRC",0) <> 0
        ORDER BY "SR_NO" LIMIT 1`,
      scope.tenantId,
      scope.coCode,
      itCode,
      gross,
    ),
  );
  if (!band) return { message: null, minLabourPct: null };
  const min = num(band.min);
  return { message: pct < min ? minLabourMessage(min) : null, minLabourPct: min };
}

/**
 * B13, TR_SALE.cs:14920-14966: a party with AC_MAST.AMT_LIMIT > 0 may not owe more than the limit after this bill.
 * The ledger balance is Σ(CR_AMT − DR_AMT) of AC_DATA up to the voucher date; a credit balance is netted off the bill's
 * outstanding (MSG2_TOTAL[15,3]), a debit balance added to it, and a party with no ledger rows is measured by the bill
 * alone. Not for the cash party 00045 and not when editing (`EntryMode <> "E"`). The desktop runs the check only in
 * the A and E editions (`MsSoftType`, MDI_FORM.cs:11157-11193); Lite ('L', MS_OPNCOMP.cs:612-652) skips it.
 *
 * The balance is every year's AC_DATA of the company up to the voucher date, as the desktop's query reads it (no CO_YEAR
 * or LC_CODE filter, :14937).
 */
export function partyAmountLimitRefusal(
  limit: number,
  ledgerBalance: number | null,
  billOS: number,
): string | null {
  if (!(limit > 0)) return null;
  const exposure =
    ledgerBalance == null || ledgerBalance === 0
      ? billOS
      : ledgerBalance > 0
        ? billOS - ledgerBalance
        : Math.abs(ledgerBalance) + billOS;
  return r2(exposure) > limit ? partyAmountLimitMessage(limit) : null;
}

/**
 * B228: the totals grid's cheque and card account (MSG2_TOTAL[6,4], [7,4]) is only ever an AC_MAST code of the company:
 * the cell takes the code of the AC_NAME typed, else of the help's pick (TR_SALE.cs:18618-18650), and the save stores
 * it (:15259). A code that is no account is a row with no account picked, which the save refuses with the desktop's own
 * texts (:15034-15045), before anything is written.
 */
export async function assertSettlementAccountsTx(
  tx: any,
  scope: Pick<Scope, 'tenantId' | 'coCode'>,
  rows: ReadonlyArray<{ amount: unknown; acCode: unknown; message: string }>,
): Promise<void> {
  for (const row of rows) {
    const acCode = text(row.acCode);
    if (r2(num(row.amount)) === 0 || !acCode) continue;
    const found: Row[] = await tx.$queryRawUnsafe(
      `SELECT 1 AS hit FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND btrim("AC_CODE"::text)=$3 LIMIT 1`,
      scope.tenantId,
      scope.coCode,
      acCode,
    );
    if (!found.length) throw new SaleValidationError(row.message);
  }
}

/** The desktop editions that run the defaulter and limit checks (TR_SALE.cs:14920 `MsSoftType` A or E). */
export const amountLimitEdition = (edition: EditionCode | undefined): boolean =>
  edition === 'A' || edition === 'E';

export interface SaleSaveCheckInput {
  scope: Scope;
  acCode: string;
  edition?: EditionCode;
  creditNotes?: ReadonlyArray<{
    crntNo: string;
    amount: number;
    crntYear?: string;
    crntBook?: string;
  }>;
  upiRows?: ReadonlyArray<{ upiId?: string }>;
}

/** The writer's facts: edit or new, the voucher key (an edit's own rows do not count), the bill outstanding. */
export interface SaleSaveCheckContext {
  isEdit: boolean;
  key: { CO_YEAR: string; CO_BOOK: string; VCH_NO: string };
  billOS: number;
  vchDate: unknown;
}

/**
 * The Sales Invoice save checks, in the desktop's order: the defaulter list and the amount limit (TR_SALE.cs:14920-14966),
 * then the credit-note value (:6602-6664) and a used UPI id (:7069-7078), which the desktop runs as their cells are left.
 */
export async function assertSaleSaveChecksTx(
  tx: any,
  input: SaleSaveCheckInput,
  ctx: SaleSaveCheckContext,
): Promise<void> {
  const { scope } = input;
  // MsDefaulterAc = 'Y' AND outstanding > 0: credit to a flagged party is blocked. The flag is read from the
  // persisted account (AC_MAST.DEFAULTER_AC), never from the request.
  // Both run inside the A / E MsSoftType block (TR_SALE.cs:14920-14921), like the amount limit below.
  if (r2(ctx.billOS) > 0 && amountLimitEdition(input.edition)) {
    const flagged: Array<{ d: string | null }> = await tx.$queryRawUnsafe(
      `SELECT "DEFAULTER_AC" AS d FROM "AC_MAST"
        WHERE tenant_id=$4 AND "CO_CODE"=$1 AND "LC_CODE"=$2 AND "AC_CODE"::text=$3::text LIMIT 1`,
      scope.coCode,
      scope.lcCode,
      input.acCode,
      scope.tenantId,
    );
    if (text(flagged[0]?.d).toUpperCase() === 'Y')
      throw new SaleValidationError(DESKTOP_MESSAGES.PARTY_IN_DEFAULTER_LIST);
  }
  if (input.acCode !== '00045' && !ctx.isEdit && amountLimitEdition(input.edition)) {
    const [party]: Row[] = await tx.$queryRawUnsafe(
      `SELECT "AMT_LIMIT"::float8 lim FROM "AC_MAST"
        WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "AC_CODE"=$3 AND coalesce("AMT_LIMIT",0) > 0
        ORDER BY CASE WHEN "LC_CODE"=$4 THEN 0 ELSE 1 END,row_id LIMIT 1`,
      scope.tenantId,
      scope.coCode,
      input.acCode,
      scope.lcCode,
    );
    if (party) {
      const [balance]: Row[] = await tx.$queryRawUnsafe(
        `SELECT sum(coalesce("CR_AMT",0)-coalesce("DR_AMT",0))::float8 amount FROM "AC_DATA"
          WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "AC_CODE"=$3 AND "VCH_DATE"::date <= $4::date`,
        scope.tenantId,
        scope.coCode,
        input.acCode,
        toIsoDate(ctx.vchDate),
      );
      const refusal = partyAmountLimitRefusal(
        num(party.lim),
        balance?.amount == null ? null : num(balance.amount),
        ctx.billOS,
      );
      if (refusal) throw new SaleValidationError(refusal);
    }
  }
  const own = ctx.isEdit
    ? { coYear: ctx.key.CO_YEAR, coBook: ctx.key.CO_BOOK, vchNo: ctx.key.VCH_NO }
    : undefined;
  // B14, TR_SALE.cs:6602-6664: a credit-note row may adjust at most the note's RTN_BILL_OS less what other bills have
  // already adjusted (the help's CrntAmtR − AdjAmtR). A note whose value is not recorded is left as the desktop leaves
  // a zero column 8 (:6661, no cap).
  for (const row of input.creditNotes ?? []) {
    const [note]: Row[] = await tx.$queryRawUnsafe(
      `SELECT coalesce(a."RTN_BILL_OS",0)::float8 os,
              (SELECT coalesce(sum(b."CRNT_AMT"),0)::float8 FROM "CRNT_DATA" b
                WHERE b.tenant_id=a.tenant_id AND b."CO_CODE"=a."CO_CODE" AND b."LC_CODE"=a."LC_CODE"
                  AND b."CRNT_YRCD"=a."CO_YEAR" AND b."CRNT_DBCD"=a."CO_BOOK" AND b."CRNT_NO"=a."VCH_NO"
                  AND NOT ($6::text<>'' AND b."CO_YEAR"=$6 AND b."CO_BOOK"=$7 AND b."VCH_NO"=$8)) adjusted
         FROM "SL_DATA" a
        WHERE a.tenant_id=$1 AND a."CO_CODE"=$2 AND a."LC_CODE"=$3 AND a."VCH_NO"=$4
          AND ($5::text='' OR a."CO_YEAR"=$5) AND ($9::text='' OR a."CO_BOOK"=$9)
        ORDER BY a."CO_YEAR" DESC LIMIT 1`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      text(row.crntNo),
      text(row.crntYear),
      text(own?.coYear),
      text(own?.coBook),
      text(own?.vchNo),
      text(row.crntBook),
    );
    if (!note || !(num(note.os) > 0)) continue;
    const available = r2(num(note.os) - num(note.adjusted));
    if (r2(num(row.amount)) > available)
      throw new SaleValidationError(creditNoteValueMessage(available));
  }
  // B14, TR_SALE.cs:7069-7078: a UPI id already in UPI_DATA of this company and location is refused.
  for (const row of input.upiRows ?? []) {
    const upiId = text(row.upiId);
    if (!upiId) continue;
    const [used]: Row[] = await tx.$queryRawUnsafe(
      `SELECT btrim("CO_BOOK"::text) book,btrim("VCH_NO"::text) vch FROM "UPI_DATA"
        WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND btrim("UPI_ID"::text)=$4
          AND NOT ($5::text<>'' AND "CO_YEAR"=$5 AND "CO_BOOK"=$6 AND "VCH_NO"=$7)
        ORDER BY "CO_YEAR","CO_BOOK","VCH_NO" LIMIT 1`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      upiId,
      text(own?.coYear),
      text(own?.coBook),
      text(own?.vchNo),
    );
    if (used) throw new SaleValidationError(upiIdUsedMessage(text(used.book), text(used.vch)));
  }
}

/** TR_SALE.cs:14850 (NextDm), with the desktop's trailing dots. */
export const saleItemCodeMessage = (row: number): string =>
  `Please Select Item Code In Row ${row} and Try......`;

/**
 * TR_SALE.cs:14848-14852 (NextDm): a grid row with no item code and a Gr Wt, Lbr Amt, MRP or Net Amt is refused with the
 * row number before anything else is saved. The request carries no Lbr Amt or Net Amt (the server derives them), so an
 * item-less row is checked on the weight, MRP and every labour, other-charge or metal amount that feeds them. A tagged
 * row takes its item from the tag (as the wholesale check does).
 */
export function assertSaleItemCodes(
  lines: ReadonlyArray<{
    itCode?: unknown;
    tagNo?: unknown;
    grossWt?: unknown;
    mrp?: unknown;
    labourFixed?: unknown;
    labourRate?: unknown;
    labourPct?: unknown;
    otherAmount?: unknown;
    metalAmount?: unknown;
  }>,
): void {
  lines.forEach((l, index) => {
    if (text(l.itCode) || text(l.tagNo)) return;
    const sum = [
      l.grossWt,
      l.mrp,
      l.labourFixed,
      l.labourRate,
      l.labourPct,
      l.otherAmount,
      l.metalAmount,
    ]
      .map(num)
      .reduce((a, b) => a + b, 0);
    if (sum !== 0) throw new SaleValidationError(saleItemCodeMessage(index + 1));
  });
}
