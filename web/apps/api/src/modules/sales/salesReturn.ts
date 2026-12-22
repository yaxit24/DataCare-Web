import { withTxBudget } from '../shared/txBudget.js';
import { desktopLabourTypeFor } from '../shared/labourDesktop.js';
import { formatVoucherNo, nextVoucherNoTx, type VoucherScope } from '../vouchers/numbering.js';
import {
  postVoucherTx,
  reverseVoucherTx,
  assertPeriodOpen,
  insertRowTx,
} from '../posting/posting.js';
import {
  round,
  saleReturnIssuedAmountBasis,
  saleReturnSettlement,
  saleItemAmountWhole,
  salesReturnRoundingPolicy,
  toIsoDate,
  type BillTotals,
  type SaleReturnSettlement,
} from '@datacare/core';
import {
  assertSaleTaxRate,
  computeLine,
  lineFine,
  type SaleLineInput,
  SaleValidationError,
} from './sales.js';
import { resolveTaxPolicyTx } from '../shared/taxPolicy.js';
import {
  BookPolicyValidationError,
  resolveBookAccountTx,
  resolveBookDataTypeTx,
  resolveBookPolicyTx,
  type BookPolicy,
} from '../shared/bookPolicy.js';
import { resolveRoundingPolicyTx } from '../shared/roundingPolicyLoader.js';
import { resolveSettingsBehaviorTx } from '../shared/settingsBehavior.js';
import {
  deleteVoucherWriteSetTx,
  nextHiddenVoucherNoTx,
  persistedVoucherHeaderTx,
  voucherTimestamp,
} from '../vouchers/lifecycle.js';
import { recordFieldChangesTx } from '../vouchers/fieldAudit.js';
import { businessNow, voucherDate } from '../shared/businessClock.js';
import { assertVoucherVersionTx, versionKeyOf, voucherVersionTx } from '../vouchers/version.js';
import {
  assertSaleReturnEmployeeTx,
  assertSaleReturnSaveTx,
  assertSaleReturnValue,
  SALE_RETURN_MESSAGES,
} from './saleReturnSaveChecks.js';
import { savedIssuedLine, savedReturnHeader, savedReturnLine } from './saleReturnReopen.js';
import { saleReturnHeaderAmounts } from './saleReturnHeaderAmounts.js';
import {
  buildSaleReturnLedger,
  buildSaleReturnOutstanding,
  buildSaleReturnRojmel,
  buildSaleReturnStock,
  type SaleReturnPostingFacts,
} from './saleReturnPosting.js';
import { issuedDetailRow, issuedLineCounts, issuedTagsTx } from './saleReturnIssued.js';
import { withReturnLabour } from './saleReturnLabour.js';
import {
  priceReturnedLine,
  returnLabourCodeFor,
  type SaleReturnLineInput,
} from './saleReturnReceived.js';
import { assertSaleReturnReceivedTx } from './saleReturnReceivedChecks.js';
import { returnFineShownTx } from './saleReturnHelps.js';
import {
  returnDiamondRowsTx,
  returnStoneRows,
  soldStones,
  stonesOfLine,
  tagStonesTx,
  voucherStonesTx,
  type ReturnStoneHeader,
  type ReturnStoneLine,
} from './saleReturnStones.js';
import { voucherRemarkWritesTx } from '../shared/voucherRemark.js';
import type { TagItem } from '../stock/tagOpeningNumbers.js';
import { saleReturnBookTypeTx, saleReturnGstRows } from './saleReturnTax.js';
import {
  noSavedReturnTags,
  returnHasTagHeader,
  returnLineTagsTx,
  returnRowHasTag,
  returnTagDetail,
  returnTagHeader,
  savedReturnTagsTx,
  type SavedReturnTags,
} from './saleReturnTags.js';
import { deleteDetailTagSerialsTx } from '../stock/srnoMastTags.js';

export interface SaleReturnInput {
  scope: VoucherScope;
  acCode: string;
  acName?: string;
  billNo?: string;
  origVchNo?: string | number;
  origBook?: string;
  /** The bill's financial year (tIsuYrCd, ISU_YRCD); the voucher's own when absent. */
  origYear?: string;
  /** SL_DATA.VCH_DESC, the narration box (TR_SALE_RTN.cs:12784). */
  description?: string;
  /** The Sale Tax amount typed over the worked-out one (:15888-15894). */
  taxAmount?: number;
  /** SL_DATA.CHQ_NO (:12724). */
  chequeNo?: string;
  /** SL_DATA.CARD_AC, the card's own bank account; the bank account when absent. */
  cardAc?: string;
  vchDate?: Date | string;
  discountAmount?: number;
  taxRatePct: number;
  taxCode?: string;
  interState: boolean;
  salesAc?: string;
  taxAc?: string;
  roundAc?: string;
  cashAmt?: number;
  chequeAmt?: number;
  cardAmt?: number;
  upiAmt?: number;
  kasar?: number;
  cashAc?: string;
  bankAc?: string;
  kasarAc?: string;
  mainUser?: string;
  /** TR_SALE_RTN.cs:12877 `EMP_CODE = tEmpCode.Text`; required when CO_SET.EMP_CODE_MANDATORY = 'Y'. */
  empCode?: string;
  /**
   * G202: the items handed out on the same voucher, the form's top grid (MSG), saved to SL_DETL with ENTRY_TYPE 'C' and
   * netted against the items taken back (`lines`) in BILL_TOTAL, so an exchange is one voucher.
   */
  issuedLines?: SaleLineInput[];
}

type VoucherKey = {
  CO_CODE: string;
  LC_CODE: string;
  CO_YEAR: string;
  CO_BOOK: string;
  VCH_NO: string;
};
const num = (v: unknown): number => (v == null ? 0 : Number(v));
const str = (v: unknown): string => String(v ?? '').trim();
const round2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;

function keyOf(s: VoucherScope, vchNo: number): VoucherKey {
  return {
    CO_CODE: s.coCode,
    LC_CODE: s.lcCode,
    CO_YEAR: s.coYear ?? '',
    CO_BOOK: s.coBook ?? 'SRT',
    VCH_NO: formatVoucherNo(vchNo),
  };
}

/** The year of the bill the return is for: any year's bill can be picked (BtnIsuNo_Click, TR_SALE_RTN.cs:16585-16604). */
const billYearOf = (input: SaleReturnInput): string =>
  str(input.origYear) || (input.scope.coYear ?? '');

export interface SaleReturnResult {
  vchNo: number;
  /** The settlement (BILL_TOTAL): `net` and `total` are the Payment or the Received column, as `side` says. */
  totals: BillTotals & Pick<SaleReturnSettlement, 'side' | 'issuedNet' | 'returnedNet'>;
}

/**
 * A sold tag coming back must be one unambiguous line of the original sale, with its tag row, sold now (its instance's
 * stock is 0) and not on another return of that bill: the desktop's bill pickers leave a returned tag out
 * (TR_SALE_RTN.cs:3882, :16534-16540) and the web refuses one at save too. The line itself becomes a new instance
 * (returnLineTagsTx, :16644), so the sold instance stays sold. Answers the sold line's ITM_MRP by line index: the import
 * copies it into TagMrp (column 35, :16613), the MRP of the returned tag's BAR_DETL row (:14099).
 */
async function assertReturnedTagsTx(
  tx: any,
  input: SaleReturnInput,
  lines: SaleReturnLineInput[],
): Promise<Map<number, number>> {
  // 'N' is the desktop's loose-stock marker, not a tag: TR_SALE_RTN.cs:3917 copies a sold line's TAG_NO into
  // the return grid as it is, and every tag step skips 'N' (:4773, :8585, :13387, :13395). So an imported
  // untagged line has no tag provenance to check (G191).
  const tagged = lines
    .map((line, index) => ({ line, index }))
    .filter(({ line }) => {
      const tagNo = String(line.tagNo ?? '').trim();
      return tagNo !== '' && tagNo.toUpperCase() !== 'N';
    });
  const soldMrp = new Map<number, number>();
  if (!tagged.length) return soldMrp;
  if (input.origVchNo == null) {
    throw new SaleValidationError('original sale voucher is required for a tagged return');
  }
  const originalBook = String(input.origBook ?? 'SAL').trim();
  const originalNo = formatVoucherNo(input.origVchNo);
  const originalYear = billYearOf(input);
  const header: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
    `SELECT "AC_CODE" FROM "SL_DATA"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4
        AND "CO_BOOK"=$5 AND "VCH_NO"=$6 LIMIT 2`,
    input.scope.tenantId,
    input.scope.coCode,
    input.scope.lcCode,
    originalYear,
    originalBook,
    originalNo,
  );
  if (header.length !== 1 || String(header[0]?.AC_CODE ?? '').trim() !== input.acCode.trim()) {
    throw new SaleValidationError('original sale does not match the return customer/scope');
  }
  const seen = new Set<string>();
  for (const { line, index } of tagged) {
    const tagNo = String(line.tagNo);
    const identityRows: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
      `SELECT "VCH_SRNO","IT_CODE",coalesce("ITM_MRP",0)::float "ITM_MRP" FROM "SL_DETL"
        WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4
          AND "CO_BOOK"=$5 AND "VCH_NO"=$6 AND "TAG_NO"::text=$7
          AND "IT_CODE"::text=$8 ORDER BY row_id LIMIT 2`,
      input.scope.tenantId,
      input.scope.coCode,
      input.scope.lcCode,
      originalYear,
      originalBook,
      originalNo,
      tagNo,
      line.itCode,
    );
    if (identityRows.length !== 1) {
      throw new SaleValidationError(
        `tag is not an unambiguous line of the original sale: ${tagNo}`,
      );
    }
    const vchSrno = Number(identityRows[0]?.VCH_SRNO ?? 0);
    const identity = `${tagNo}|${vchSrno}|${line.itCode}`;
    // WP-27 D8: the desktop's own text for a repeated tag (TR_SALE_RTN.cs:9313).
    if (seen.has(identity)) throw new SaleValidationError(SALE_RETURN_MESSAGES.duplicateTag);
    seen.add(identity);
    await tx.$executeRawUnsafe(
      'SELECT pg_advisory_xact_lock(hashtext($1))',
      `tag-issue|${input.scope.coCode}|${input.scope.lcCode}|${tagNo}`,
    );
    const provenance: Array<{ n: unknown }> = await tx.$queryRawUnsafe(
      `SELECT count(*)::int n FROM "BAR_DETL"
        WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "TAG_NO"::text=$4
          AND coalesce("VCH_SRNO",0)=$5::numeric AND "IT_CODE"::text=$6`,
      input.scope.tenantId,
      input.scope.coCode,
      input.scope.lcCode,
      tagNo,
      vchSrno,
      line.itCode,
    );
    if (Number(provenance[0]?.n ?? 0) !== 1) {
      throw new SaleValidationError(`tag provenance is missing or ambiguous: ${tagNo}`);
    }
    const balance: Array<{ bal: unknown }> = await tx.$queryRawUnsafe(
      `SELECT coalesce(sum(CASE WHEN "ITM_SIGN"::text='+' THEN 1 ELSE -1 END),0)::int bal
         FROM "MAIN_STOCK"
        WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "TAG_NO"::text=$4
          AND coalesce("VCH_SRNO",0)=$5::numeric AND "IT_CODE"::text=$6`,
      input.scope.tenantId,
      input.scope.coCode,
      input.scope.lcCode,
      tagNo,
      vchSrno,
      line.itCode,
    );
    if (Number(balance[0]?.bal ?? 0) !== 0) {
      throw new SaleValidationError(`tag is not currently sold or was already returned: ${tagNo}`);
    }
    // B214: the sold instance stays sold once its piece is back under the return's own id, so an earlier return of the
    // tag from this bill is what "already returned" means (the desktop's picker filter, :3882).
    const earlier: unknown[] = await tx.$queryRawUnsafe(
      `SELECT 1 FROM "SL_DATA" a JOIN "SL_DETL_RTN" r
          ON r.tenant_id=a.tenant_id AND r."CO_CODE"=a."CO_CODE" AND r."LC_CODE"=a."LC_CODE"
         AND r."CO_YEAR"=a."CO_YEAR" AND r."CO_BOOK"=a."CO_BOOK" AND r."VCH_NO"=a."VCH_NO"
        WHERE a.tenant_id=$1 AND a."CO_CODE"=$2 AND a."LC_CODE"=$3 AND a."ISU_YRCD"=$4
          AND a."ISU_DBCD"=$5 AND a."ISU_NO"=$6 AND r."TAG_NO"::text=$7 LIMIT 1`,
      input.scope.tenantId,
      input.scope.coCode,
      input.scope.lcCode,
      originalYear,
      originalBook,
      originalNo,
      tagNo,
    );
    if (earlier.length) {
      throw new SaleValidationError(`tag is not currently sold or was already returned: ${tagNo}`);
    }
    soldMrp.set(index, Number(identityRows[0]?.ITM_MRP ?? 0) || 0);
  }
  return soldMrp;
}

type SaleReturnWriteContext = {
  tx: any;
  vchNo: number;
  hdVchNo: string;
  mainUser: string;
  persistedClock?: unknown;
  /** The stored header read before the rewrite, for the USER_DATA edit audit (TR_SALE_RTN.cs:13512-13541). */
  persistedHeader?: Record<string, unknown>;
  /** B214: the voucher's tag rows, read before the rewrite, so an edit keeps their numbers and ids. */
  savedTags?: SavedReturnTags;
  editingUser?: string;
};

export async function createSaleReturn(
  prisma: any,
  input: SaleReturnInput,
  lines: SaleReturnLineInput[],
  lifecycle?: SaleReturnWriteContext,
): Promise<SaleReturnResult> {
  assertSaleTaxRate(input.taxRatePct);
  if (input.issuedLines != null && !Array.isArray(input.issuedLines))
    throw new SaleValidationError('issuedLines must be a list of lines');
  // The top grid's save loop keeps a row with an item and an MRP, or with a weight or other amount (:14789).
  const issued = (input.issuedLines ?? []).filter(issuedLineCounts);
  const tenantId = input.scope.tenantId;

  const run = async (tx: any): Promise<SaleReturnResult> => {
    // WP-27 (N242): the desktop's save refusals, in its order: the employee first, then the two that need the bill total
    // (below), then the rest, all before anything is written.
    await assertSaleReturnEmployeeTx(tx, input.scope, input.empCode);
    // The desktop return has no bill discount: the save writes DISC_PRC and DISC_AMT 0 (TR_SALE_RTN.cs:12627-12631) and
    // the totals grid has no discount row (MSG2_TOTAL rows 1-8, :16381-16429).
    if (round2(num(input.discountAmount)) !== 0)
      throw new SaleValidationError(SALE_RETURN_MESSAGES.noDiscount);
    const vchNo = lifecycle?.vchNo ?? (await nextVoucherNoTx(tx, input.scope));
    const hdVchNo =
      lifecycle?.hdVchNo ??
      (await nextHiddenVoucherNoTx(tx, { ...input.scope, coBook: input.scope.coBook ?? 'SRT' }));
    const mainUser = lifecycle?.mainUser ?? String(input.mainUser ?? '').trim();
    const key = keyOf(input.scope, vchNo);
    const bookPolicy = await resolveBookPolicyTx(tx, input.scope, 'SALES RETURN');
    const bookType = await saleReturnBookTypeTx(tx, input.scope);
    const roundingPolicy = await resolveRoundingPolicyTx(tx, input.scope);
    const returnRoundingPolicy = salesReturnRoundingPolicy(roundingPolicy);
    const behavior = await resolveSettingsBehaviorTx(tx, input.scope);
    // TR_SALE_RTN.cs:4928-4952 has explicit F and G branches; every other company value, including
    // N, blank and the nominal P mode, prices on net + ghat. RATE_TYPE=P still prices by pieces.
    const amountType =
      behavior.saleAmountType === 'F' || behavior.saleAmountType === 'G'
        ? behavior.saleAmountType
        : 'N';
    // A line of the top grid: ItAmt on (G ? gross : net) + ghat (:6799-6825), item and labour in whole rupees, labour on
    // gross weight by default (:6922-6960). An MRP is the line's net and clears its rate, labour and other amount
    // (:7166-7191). A line taken back is priced by saleReturnReceived.ts.
    const price = (line: SaleLineInput) => {
      const rounded =
        line.rate == null ? line : { ...line, rate: roundingPolicy.roundItemRate(line.rate) };
      const fine = lineFine(rounded);
      if (round2(num(rounded.mrp)) !== 0) {
        const mrp = round2(num(rounded.mrp));
        return {
          in: {
            ...rounded,
            rate: 0,
            metalAmount: 0,
            labourType: undefined,
            labourRate: 0,
            labourPct: 0,
            labourFixed: 0,
            otherAmount: 0,
          },
          calc: { fine, metal: 0, labour: 0, net: mrp, labourRate: 0 } as ReturnType<
            typeof computeLine
          >,
        };
      }
      const basis = saleReturnIssuedAmountBasis(
        { ...rounded, fineWt: fine },
        amountType,
        rounded.rateType,
      );
      const metalAmount =
        rounded.metalAmount != null
          ? rounded.metalAmount
          : basis.quantity > 0 && rounded.rate != null
            ? saleItemAmountWhole(basis, rounded.rate)
            : 0;
      return {
        in: rounded,
        calc: computeLine(
          // B222, G202: a line may carry the desktop LType (G/N/K/P) with LbrRate and a typed or imported LbrAmt.
          { ...withReturnLabour(rounded, behavior.labourIncludesGhat), metalAmount },
          returnRoundingPolicy,
          amountType,
          behavior.labourIncludesGhat,
          // TR_SALE_RTN.cs:4963 derives a percentage line's rate from the item rate like the Sale, but its basis
          // switch falls back to GROSS weight (:4975-4993), not to net + ghat.
          {
            basis: desktopLabourTypeFor(rounded.labourType, behavior.labourType),
            rule: 'saleReturn',
          },
        ),
      };
    };
    // The item master fills what choosing the item fills in the grid: IT_TYPE, TAG_TYPE, RATE_TYPE and PR_CODE of a
    // received row (TR_SALE_RTN.cs:4172-4177), and of an item given (its columns 30, 32 and 39), a tag's own first.
    const items = await returnItemsTx(tx, input.scope, [
      ...lines.map((line) => str(line.itCode)),
      ...issued.map((line) => str(line.itCode)),
    ]);
    // G202: a tag handed out must be in stock now, and goes out with this voucher.
    const issuedTags = await issuedTagsTx(tx, input.scope, issued);
    const withMaster = <T extends SaleLineInput>(
      line: T,
      tag?: Record<string, unknown>,
      grid: 'received' | 'issued' = 'issued',
    ): T => {
      // A line taken from the bill keeps the sold line's types and product as they are, blank included: the import
      // copies them (tIsuNo_KeyDown, TR_SALE_RTN.cs:16626-16632) and only choosing an item reads the master (:4172-4177).
      if (grid === 'received' && num(line.oldSrNo) > 0) return line;
      const item = items.get(str(line.itCode));
      const pick = (given: unknown, ...others: unknown[]) =>
        [given, ...others].map(str).find((value) => value !== '') || undefined;
      return {
        ...line,
        itType: pick(line.itType, item?.itType),
        tagType: pick(line.tagType, item?.tagType),
        rateType: pick(line.rateType, tag?.RATE_TYPE, item?.rateType),
        prCode: pick(line.prCode, tag?.PR_CODE, item?.prCode),
      };
    };
    const itemNameOf = (itCode: unknown) => items.get(str(itCode))?.name ?? '';
    const receivedPricing = {
      policy: roundingPolicy,
      returnPolicy: returnRoundingPolicy,
      amountType,
      fineShown: amountType !== 'F' || (await returnFineShownTx(tx, input.scope)),
      labourWithGhat: behavior.labourIncludesGhat,
      companyLabourType: behavior.labourType,
    } as const;
    const computed = lines.map((line) =>
      priceReturnedLine(withMaster(line, undefined, 'received'), receivedPricing),
    );
    const given = issued.map((line, index) => price(withMaster(line, issuedTags.get(index))));
    // The customer pays: the defaulter and cash-limit refusals (TR_SALE_RTN.cs:12035-12080). The Received column has no
    // tax, so the total does not wait for the tax policy.
    const received = saleReturnSettlement(
      {
        issuedLineNet: given.reduce((sum, line) => sum + line.calc.net, 0),
        returnedLineNet: computed.reduce((sum, line) => sum + line.calc.net, 0),
        taxRatePct: input.taxRatePct,
        interState: input.interState,
      },
      returnRoundingPolicy,
    );
    const customerPays = received.side === 'received';
    const paid = [input.cashAmt, input.chequeAmt, input.cardAmt, input.upiAmt, input.kasar];
    await assertSaleReturnReceivedTx(tx, input.scope, {
      acCode: input.acCode,
      cash: customerPays ? round2(num(input.cashAmt)) : 0,
      outstanding: customerPays ? received.total - paid.reduce<number>((a, v) => a + num(v), 0) : 0,
      cashLimit: behavior.cashLimit,
      cashAc: () => optionalBookAccountTx(tx, input.scope, bookPolicy, 2),
    });
    await assertSaleReturnSaveTx(tx, input.scope, {
      vchDate: voucherDate(input.vchDate),
      chequeAmt: input.chequeAmt,
      cardAmt: input.cardAmt,
      bankAc: input.bankAc,
      cardAc: input.cardAc,
      isNew: !lifecycle,
      lines,
    });
    // TR_SALE_RTN.cs:12398-12405 (WP-27 D9): nAcCrAmt + nAcDrAmt = 0 is "Please Insert Item Value and try", on both
    // grids' line nets (G202).
    assertSaleReturnValue(
      computed.reduce((sum, line) => sum + line.calc.net, 0) +
        given.reduce((sum, line) => sum + line.calc.net, 0),
    );
    // U100: the desktop's save has no party refusal (TR_SALE_RTN.cs:12113-12405), its party box opens the help on a blank
    // code, so an empty form is told the item value first. A bill that has a value must not post to a blank account: it is
    // refused with the sibling forms' text for that (TR_SALE.cs:15076-15081), after the value check.
    if (!String(input.acCode ?? '').trim())
      throw new SaleValidationError(SALE_RETURN_MESSAGES.party);
    const taxPolicy = await resolveTaxPolicyTx(tx, input.scope, {
      acCode: input.acCode,
      taxPct: input.taxRatePct,
      taxCode: input.taxCode,
    });
    if (input.interState !== taxPolicy.interState)
      throw new SaleValidationError('interState does not match the persisted customer GST type');
    // The GST account comes from the resolved tax policy (desktop joins TAX_MAST.TAX_AC) or an
    // explicit override; a literal 'GST' remains only as a last-resort fallback (tracked by P0-04).
    const taxAc = taxPolicy.taxAc ?? input.taxAc ?? 'GST';
    // BILL_TOTAL (:16381-16429): the two grids netted into the Payment or the Received column.
    const settlement = saleReturnSettlement(
      {
        issuedLineNet: given.reduce((sum, line) => sum + line.calc.net, 0),
        returnedLineNet: computed.reduce((sum, line) => sum + line.calc.net, 0),
        taxRatePct: input.taxRatePct,
        interState: taxPolicy.interState,
        taxAmount: typedTax(input),
      },
      returnRoundingPolicy,
    );
    // TR_SALE_RTN.cs:12398-12405 (WP-27 D9): nAcCrAmt + nAcDrAmt = 0 is "Please Insert Item Value and try".
    assertSaleReturnValue(settlement.returnedNet + settlement.issuedNet);
    // B214: every line taken back is a tag row of its own with a new id (TR_SALE_RTN.cs:3801, :16644); a blank tag is
    // made by NewTagNo (:4596-4722); an edit keeps the voucher's tags and ids (:10419).
    const lineTags = await returnLineTagsTx(
      tx,
      input.scope,
      lines,
      lifecycle?.savedTags ?? noSavedReturnTags(),
    );
    const soldMrp = await assertReturnedTagsTx(
      tx,
      input,
      lines.map((line, index) =>
        lineTags[index]?.kind === 'returned' ? line : { ...line, tagNo: 'N' },
      ),
    );
    // P0-04: slot 1 is the book's control account, the day book's contra for the party rows (Ac_Rojmel.cs:586-592).
    const controlAc = await resolveBookAccountTx(tx, input.scope, bookPolicy, 1);
    const tender = {
      cash: round2(num(input.cashAmt)),
      cheque: round2(num(input.chequeAmt)),
      card: round2(num(input.cardAmt)),
      upi: round2(num(input.upiAmt)),
      kasar: round2(num(input.kasar)),
    };
    const accounts = await returnTenderAccountsTx(tx, input, bookPolicy, settlement.side, tender);

    const requestedDate = voucherDate(input.vchDate);
    const vchDate = voucherTimestamp(requestedDate, lifecycle?.persistedClock);
    const originalBook = input.origVchNo == null ? null : String(input.origBook ?? 'SAL').trim();
    const originalNo = input.origVchNo == null ? null : formatVoucherNo(input.origVchNo);
    const labourTypeOf = (line: SaleLineInput) =>
      desktopLabourTypeFor(line.labourType, behavior.labourType) || null;
    // TagMrp (column 34: SL_DETL_RTN.TAG_MRP :14337, the tag's own MRP :14099): the cell when the line sends one, else the
    // sold line's MRP for a tag from the bill (:16613) and the imported or reopened MRP of a loose line (:10413).
    const tagMrpOf = (index: number, line: SaleReturnLineInput): number => {
      if (line.tagMrp != null) return round2(num(line.tagMrp));
      const kind = lineTags[index]!.kind;
      if (kind === 'made') return 0;
      return kind === 'returned' ? (soldMrp.get(index) ?? 0) : round2(num(line.mrp));
    };
    const dataType = await resolveBookDataTypeTx(tx, tenantId, key);
    const detl = computed.map((line, index) => ({
      ...key,
      VCH_DATE: vchDate,
      VCH_TYPE: bookPolicy.vchType,
      // TR_SALE_RTN.cs:14295-14299: the book's direction and ENTRY_TYPE 'P' for a line taken back.
      INOUT_TYPE: bookPolicy.inout,
      ENTRY_TYPE: 'P',
      BOOK_NAME: bookPolicy.bookName,
      AC_CODE: input.acCode,
      SR_NO: index + 1,
      IT_CODE: line.in.itCode,
      TAG_NO: lineTags[index]!.tagNo,
      VCH_SRNO: lineTags[index]!.vchSrno,
      ITM_PCS: num(line.in.pcs),
      ITM_GWT: num(line.in.grossWt),
      ITM_NWT: num(line.in.netWt),
      ITM_TOUCH: num(line.in.touch),
      ITM_WEST_PRC: num(line.in.westPct),
      ITM_FINE: line.calc.fine,
      ITM_RATE: num(line.in.rate),
      ITM_AMT: line.calc.metal,
      LBR_AMT: line.calc.labour,
      OTH_AMT: num(line.in.otherAmount),
      NET_AMT: line.calc.net,
      // B222: the line's own Tax% cell (column 37), not the voucher's rate: a bill import fills it from the sold line
      // only when that line's TAX_PRC is 0, else leaves it blank (TR_SALE_RTN.cs:16614-16623); a typed tag takes the
      // tag row's (:3954), a reopened row its stored one (:10415); the save writes the cell (:14470). The desktop
      // never writes RTN_IT_TAX_AMT (MS_UPDATE fills NULL with 0, oldFieldStatements 28440); the tax is the header's.
      TAX_PRC: num(line.in.taxPct ?? 0),
      RTN_IT_TAX_AMT: 0,
      DESIGN_NO: line.in.designNo ?? null,
      ITM_SIZE: line.in.itmSize ?? null,
      // TR_SALE_RTN.cs carries the full item costing on the return line, mirroring SL_DETL: without
      // these the returned item loses its labour basis, tag cost and margin, so a re-issue of the same
      // tag would be priced from nothing. Widths verified against the live schema (KR_NAME 5, PR_CODE 2).
      OLD_SRNO: num(line.in.oldSrNo),
      ITM_OTH_WT: num(line.in.otherWt),
      ITM_GHT_WT: num(line.in.ghtWt),
      // The desktop basis code (G/N/K/P) as Sale stores it; the old first letter ('p') could not be read back.
      LBR_TYPE: returnLabourCodeFor(line.in, behavior.labourType),
      LBR_CODE: str(line.in.lbrCode).slice(0, 4),
      LBR_PRC: num(line.in.labourPct),
      LBR_RATE: line.calc.labourRate ?? num(line.in.labourRate),
      TAG_LBR_PRC: num(line.in.tagLabourPct),
      TAG_LBR_RATE: num(line.in.tagLabourRate),
      TAG_LBR_AMT: num(line.in.tagLabourAmount),
      TAG_OTH_AMT: num(line.in.tagOtherAmount),
      ITM_MRP: num(line.in.mrp),
      TAG_MRP: tagMrpOf(index, line.in),
      RATE_TYPE: str(lineTags[index]!.item?.rateType ?? line.in.rateType).slice(0, 1) || null,
      IT_TYPE: str(lineTags[index]!.item?.itType ?? line.in.itType).slice(0, 1) || null,
      DATA_TRFR: str(line.in.dataTransfer).slice(0, 1) || null,
      KR_NAME: str(line.in.karigarName).slice(0, 5) || null,
      TAG_COST: num(line.in.tagCost),
      ITM_MARGIN: num(line.in.margin),
      PR_CODE: str(lineTags[index]!.item?.prCode ?? line.in.prCode).slice(0, 2) || null,
      TAG_SRNO: lineTags[index]!.tagSrno,
      TAG_TYPE: str(lineTags[index]!.item?.tagType ?? line.in.tagType).slice(0, 1) || null,
      TBL_CODE: line.in.tblCode ?? null,
      // Desktop TR_SALE_RTN incoming-grid columns the web form offers (HmId, Ght%, "Receive Item",
      // LDisc%, the lot/employee/image companions and the extra hallmark IDs with their weights).
      // They were accepted and then silently discarded; the saved row now carries what the operator
      // typed. Absent input stays NULL so an unchanged form keeps its exact write set. Widths are
      // the live SL_DETL_RTN columns (HM_ID* 10, ITM_LOT 10, ITM_REMARK 50, EMP_CODE 5).
      HM_ID: str(line.in.huid).slice(0, 10) || null,
      HM_ID2: str(line.in.hallmarkId2).slice(0, 10) || null,
      HM_ID3: str(line.in.hallmarkId3).slice(0, 10) || null,
      HM_ID4: str(line.in.hallmarkId4).slice(0, 10) || null,
      HM_ID_WT: line.in.hallmarkIdWt == null ? null : num(line.in.hallmarkIdWt),
      HM_ID2_WT: line.in.hallmarkId2Wt == null ? null : num(line.in.hallmarkId2Wt),
      HM_ID3_WT: line.in.hallmarkId3Wt == null ? null : num(line.in.hallmarkId3Wt),
      HM_ID4_WT: line.in.hallmarkId4Wt == null ? null : num(line.in.hallmarkId4Wt),
      ITM_GHT_PRC: line.in.ghtPct == null ? null : num(line.in.ghtPct),
      ITM_LOT: str(line.in.itemLot).slice(0, 10) || null,
      // B222: column 3, the item's name, filled when the item is chosen or the bill imported (TR_SALE_RTN.cs:14319,
      // :16568); a typed remark replaces it.
      ITM_REMARK: (str(line.in.remark) || itemNameOf(line.in.itCode)).slice(0, 50) || null,
      ITM_STYLE: str(line.in.style).slice(0, 20) || null,
      // B222, G115: column 36, ItAmt + LbrAmt + OthAmt - LDiscAmt, which is the line's NET_AMT without a line tax
      // (CommPassTotal_Pr; TR_SALE_RTN.cs:14466, :14474); DISC_PRC / DISC_AMT are columns 25/26 (:14422-14423).
      TOT_AMT: line.total,
      DISC_PRC: line.in.discountPct == null ? null : num(line.in.discountPct),
      DISC_AMT: line.discount,
      // The voucher's employee (:14440); the issue marks 'N' and the book's data type (:14420-14459).
      EMP_CODE: str(input.empCode).slice(0, 5) || null,
      APR_ISU: 'N',
      EMP_ISU: 'N',
      DATA_TYPE: dataType,
      DESIGN_IMG_ID: str(line.in.designImageId).slice(0, 50) || null,
      VCH_TIME: vchDate,
      HD_VCH_NO: hdVchNo,
      MAIN_USER: mainUser,
    }));
    // G202: the items given, SL_DETL ENTRY_TYPE 'C' (TR_SALE_RTN.cs:14796-15027).
    const issuedRows = given.map((line, index) =>
      issuedDetailRow({
        key,
        vchDate,
        hdVchNo,
        acCode: input.acCode,
        vchType: bookPolicy.vchType,
        inout: bookPolicy.inout,
        bookName: bookPolicy.bookName,
        empCode: str(input.empCode),
        mainUser,
        srNo: index + 1,
        line: line.in,
        calc: line.calc,
        labourType: labourTypeOf(line.in),
        tag: issuedTags.get(index),
        item: items.get(str(line.in.itCode)),
      }),
    );
    const header: Record<string, unknown> = {
      ...key,
      BILL_NO: '', // TR_SALE_RTN.cs:12744; the bill returned is ISU_NO
      ISU_NO: originalNo,
      ISU_DBCD: originalBook,
      ISU_LC_CODE: originalNo ? input.scope.lcCode : null,
      ISU_YRCD: originalNo ? billYearOf(input) : null,
      AC_CODE: input.acCode,
      AC_NAME: input.acName ?? null,
      EMP_CODE: str(input.empCode) || null,
      BANK_AC: str(input.bankAc) || null,
      // Card settles to its own account when one is given, else to the bank account; the card legs read CARD_AC (Ac_Ledr.cs:1361-1367).
      CARD_AC: tender.card !== 0 ? str(input.cardAc) || str(input.bankAc) : '',
      CHQ_NO: str(input.chequeNo).slice(0, 10),
      VCH_DESC: str(input.description),
      VCH_DATE: vchDate,
      DISC_AMT: 0,
      TAX_CODE: taxPolicy.taxCode,
      AC_GST_TYPE: taxPolicy.accountGstType,
      TAX_PRC: input.taxRatePct,
      ...saleReturnHeaderAmounts(settlement, tender),
      // The top grid's labour and other totals, MSG_TOT[0,21] and [0,22] (TR_SALE_RTN.cs:12671-12675).
      LBR_AMT: round2(given.reduce((sum, line) => sum + line.calc.labour, 0)),
      OTH_AMT: round2(given.reduce((sum, line) => sum + num(line.in.otherAmount), 0)),
      ROF_AMT: 0, // TR_SALE_RTN.cs:12538
      VCH_TIME: vchDate,
      ENTRY_TIME: vchDate,
      HD_VCH_NO: hdVchNo,
      MAIN_USER: mainUser,
    };
    // TR_SALE_RTN.cs:13512-13541: an edit writes one USER_DATA row per changed header column (WP-27 D5).
    if (lifecycle?.persistedHeader)
      await recordFieldChangesTx(tx, tenantId, {
        key: {
          CO_CODE: key.CO_CODE,
          LC_CODE: key.LC_CODE,
          CO_YEAR: key.CO_YEAR,
          CO_BOOK: key.CO_BOOK,
          VCH_NO: key.VCH_NO,
        },
        acCode: input.acCode,
        vchDate,
        bookName: bookPolicy.bookName,
        originalUser: mainUser,
        editingUser: lifecycle.editingUser ?? null,
        before: lifecycle.persistedHeader,
        after: header,
      });

    // B43, G202: the postings of SaleReturn_Ledr, SaleReturn_RojMel and SaleReturn_Stk from the rows being saved.
    const saleAcOf = (itCode: unknown) => items.get(str(itCode))?.saleAc ?? '';
    const needsPartyName = num(header.TAX_AMT) !== 0 || tender.kasar !== 0;
    const facts: SaleReturnPostingFacts = {
      key,
      vchType: bookPolicy.vchType,
      bookName: bookPolicy.bookName,
      bookType,
      header,
      partyMasterName: needsPartyName ? await partyMasterNameTx(tx, input.scope, input.acCode) : '',
      returned: detl.map((row) => ({
        srNo: row.SR_NO,
        saleAc: saleAcOf(row.IT_CODE),
        itemName: itemNameOf(row.IT_CODE),
        row,
      })),
      issued: issuedRows.map((row) => ({
        srNo: num(row.SR_NO),
        saleAc: saleAcOf(row.IT_CODE),
        itemName: itemNameOf(row.IT_CODE),
        row,
      })),
      accounts: { control: controlAc, tax: taxAc, ...accounts },
    };
    const ledger = buildSaleReturnLedger(facts);
    const rojmelRows = buildSaleReturnRojmel(facts);
    const mainStock = buildSaleReturnStock(facts);
    const outstanding = buildSaleReturnOutstanding({ ...facts, inout: bookPolicy.inout });
    // B43: Sales_Rtn_GST writes the register only for a tax-invoice book, with the return's own amounts.
    const taxRows = saleReturnGstRows({
      bookType,
      key,
      bookName: bookPolicy.bookName,
      vchDate,
      acCode: input.acCode,
      acName: input.acName,
      taxCode: taxPolicy.taxCode,
      policy: taxPolicy,
      interState: taxPolicy.interState,
      ratePct: input.taxRatePct,
      rtnNet: num(header.RTN_NET_AMT),
      rtnTotal: num(header.RTN_TOT_AMT),
      tax: settlement,
    });

    // B214: BAR_DATA once when the grid has a value (TR_SALE_RTN.cs:13073), and a BAR_DETL row for every line with
    // pieces, weight or amount, the sold tag and 'N' included (:13895-14229).
    const tagHeader = returnHasTagHeader(detl)
      ? [returnTagHeader({ key, vchDate, empCode: input.empCode, mainUser })]
      : [];
    const tagDetails = computed.flatMap((line, index) => {
      const row = detl[index]!;
      return returnRowHasTag(row)
        ? [
            returnTagDetail({
              key,
              vchDate,
              hdVchNo,
              acCode: input.acCode,
              vchType: bookPolicy.vchType,
              inout: bookPolicy.inout,
              bookName: bookPolicy.bookName,
              srNo: index + 1,
              line: line.in,
              fine: line.calc.fine,
              labourType: returnLabourCodeFor(line.in, behavior.labourType),
              row,
              tagMrp: num(row.TAG_MRP),
              mainUser,
            }),
          ]
        : [];
    });
    // The stones of both grids (SL_IDTL, BAR_IDTL) and their diamond stock (saleReturnStones.ts). A tag handed out whose
    // stones the caller does not send goes out with its own (BAR_IDTL, :9058-9195).
    const stoneHeader: ReturnStoneHeader = {
      key,
      vchDate,
      hdVchNo,
      acCode: input.acCode,
      vchType: bookPolicy.vchType,
      inout: bookPolicy.inout,
      bookName: bookPolicy.bookName,
      mainUser,
    };
    const givenStones: ReturnStoneLine[] = [];
    for (const [index, row] of issuedRows.entries()) {
      const line = given[index]!.in;
      const own = line.stones != null || !issuedTags.has(index);
      givenStones.push({
        srNo: num(row.OLD_SRNO),
        tagNo: str(row.TAG_NO),
        vchSrno: num(row.VCH_SRNO),
        itCode: str(row.IT_CODE),
        tblCode: row.TBL_CODE ?? null,
        stones: own
          ? (line.stones ?? [])
          : await tagStonesTx(tx, input.scope, str(row.TAG_NO), num(row.VCH_SRNO)),
      });
    }
    const returnedStones: ReturnStoneLine[] = computed.map((line, index) => ({
      srNo: num(line.in.oldSrNo) || index + 1,
      tagNo: lineTags[index]!.tagNo,
      vchSrno: num(lineTags[index]!.vchSrno),
      itCode: str(line.in.itCode),
      tblCode: line.in.tblCode ?? null,
      stones: line.in.stones ?? [],
    }));
    const slIdtl = returnStoneRows('given', stoneHeader, givenStones);
    const barIdtl = returnStoneRows('returned', stoneHeader, returnedStones);
    const dmData = [
      ...(await returnDiamondRowsTx(tx, input.scope, 'given', stoneHeader, slIdtl, givenStones)),
      ...(await returnDiamondRowsTx(
        tx,
        input.scope,
        'returned',
        stoneHeader,
        barIdtl,
        returnedStones,
      )),
    ];
    const remarks = await voucherRemarkWritesTx(tx, input.scope, header, bookPolicy.bookName);
    await insertRowTx(tx, 'TEMP_BOOK_DATA', tenantId, {
      CO_CODE: input.scope.coCode,
      LC_CODE: input.scope.lcCode,
      CO_BOOK: input.scope.coBook ?? 'SRT',
      VCH_NO: hdVchNo,
      BOOK_NAME: bookPolicy.bookName,
    });

    // Every SaleReturn_Ledr leg is a balanced pair, so the voucher balances exactly; the bill total's whole-rupee
    // rounding stays in the party's account, as on the desktop (ROF_AMT 0, owner decision 1B).
    await postVoucherTx(tx, tenantId, {
      ledger: { table: 'AC_DATA', lines: ledger },
      bookName: bookPolicy.bookName,
      writes: [
        { table: 'SL_DATA', rows: [header] },
        ...(issuedRows.length ? [{ table: 'SL_DETL', rows: issuedRows }] : []),
        ...(detl.length ? [{ table: 'SL_DETL_RTN', rows: detl }] : []),
        ...(tagHeader.length ? [{ table: 'BAR_DATA', rows: tagHeader }] : []),
        ...(tagDetails.length ? [{ table: 'BAR_DETL', rows: tagDetails }] : []),
        ...(mainStock.length ? [{ table: 'MAIN_STOCK', rows: mainStock }] : []),
        ...(taxRows.length ? [{ table: 'TAX_DATA', rows: taxRows }] : []),
        ...(outstanding.length ? [{ table: 'BILL_OS_DATA', rows: outstanding }] : []),
        ...(rojmelRows.length ? [{ table: 'ROJ_MEL_DATA', rows: rojmelRows }] : []),
        ...(slIdtl.length ? [{ table: 'SL_IDTL', rows: slIdtl }] : []),
        ...(barIdtl.length ? [{ table: 'BAR_IDTL', rows: barIdtl }] : []),
        ...(dmData.length ? [{ table: 'DM_DATA', rows: dmData }] : []),
        ...remarks,
      ],
    });
    return {
      vchNo,
      totals: {
        net: settlement.net,
        discount: 0,
        taxable: settlement.net,
        tax: settlement.tax,
        cgst: settlement.cgst,
        sgst: settlement.sgst,
        igst: settlement.igst,
        roundOff: round(settlement.total - settlement.net - settlement.tax, 3),
        total: settlement.total,
        side: settlement.side,
        issuedNet: settlement.issuedNet,
        returnedNet: settlement.returnedNet,
      },
    };
  };
  return lifecycle ? run(lifecycle.tx) : withTxBudget(prisma, tenantId, 'voucher', run);
}

/** ITEM_MAST of the voucher's items with their group's SALE_AC; an item with no sale account is refused (P0-04). */
async function returnItemsTx(
  tx: any,
  scope: VoucherScope,
  codes: string[],
): Promise<Map<string, TagItem & { name: string; saleAc: string }>> {
  const itCodes = [...new Set(codes)];
  if (!itCodes.length) return new Map();
  const rows: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
    `SELECT i."IT_CODE",i."IT_NAME",i."IT_TYPE",i."PR_CODE",i."TAG_TYPE",i."RATE_TYPE",g."SALE_AC"
       FROM "ITEM_MAST" i
       LEFT JOIN "GROUP_MAST" g ON g.tenant_id=i.tenant_id
        AND g."CO_CODE"=i."CO_CODE" AND g."GR_CODE"=i."GR_CODE"
      WHERE i.tenant_id=$1 AND i."CO_CODE"=$2 AND i."IT_CODE"::text=ANY($3::text[])`,
    scope.tenantId,
    scope.coCode,
    itCodes,
  );
  const items = new Map<string, TagItem & { name: string; saleAc: string }>();
  for (const row of rows) {
    const code = str(row.IT_CODE);
    const saleAc = str(row.SALE_AC);
    if (!code || !saleAc) continue;
    items.set(code, {
      name: str(row.IT_NAME),
      itType: str(row.IT_TYPE),
      prCode: str(row.PR_CODE),
      tagType: str(row.TAG_TYPE),
      rateType: str(row.RATE_TYPE),
      saleAc,
    });
  }
  const missing = itCodes.filter((code) => !items.has(code));
  if (missing.length)
    throw new SaleValidationError(
      `item/group posting configuration missing: ${missing.join(', ')}`,
    );
  return items;
}

/**
 * The BOOK_DETL slots the tenders post to (SaleReturn_Ledr, Ac_Ledr.cs:1369-1384): slot 2 cash, slot 3 the refund kasar
 * (legs 28/29), slot 4 the received kasar (legs 26/27). A slot a leg needs is required (fail closed); the day book
 * names the kasar slots the other way round ('09' slot 3, '10' slot 4, Ac_Rojmel.cs:604-606) and writes no row for a
 * slot the book does not have, so that slot is read only when present.
 */
async function returnTenderAccountsTx(
  tx: any,
  input: SaleReturnInput,
  bookPolicy: BookPolicy,
  side: SaleReturnSettlement['side'],
  tender: { cash: number; cheque: number; card: number; upi: number; kasar: number },
): Promise<{ cash: string | null; slot3: string | null; slot4: string | null }> {
  const slot = (n: number) => resolveBookAccountTx(tx, input.scope, bookPolicy, n);
  const optional = (n: number) => optionalBookAccountTx(tx, input.scope, bookPolicy, n);
  let cash: string | null = null;
  if (tender.cash !== 0) {
    cash = await slot(2);
    if (input.cashAc && input.cashAc.trim() !== cash)
      throw new SaleValidationError('cash account does not match BOOK_DETL configuration');
  }
  if (tender.upi !== 0 && !str(input.bankAc))
    throw new SaleValidationError('the UPI amount needs its bank account');
  if (tender.kasar === 0) return { cash, slot3: null, slot4: null };
  const ledgerSlot = side === 'payment' ? 3 : 4;
  const configured = await slot(ledgerSlot);
  if (
    (input.roundAc && input.roundAc.trim() !== configured) ||
    (input.kasarAc && input.kasarAc.trim() !== configured)
  )
    throw new SaleValidationError('round/kasar account does not match BOOK_DETL configuration');
  const other = await optional(ledgerSlot === 3 ? 4 : 3);
  return ledgerSlot === 3
    ? { cash, slot3: configured, slot4: other }
    : { cash, slot3: other, slot4: configured };
}

/** A BOOK_DETL slot's account, or null when the book has no such slot. */
/** The typed Sale Tax cell (:15888-15894); it needs the voucher's tax, whose account its legs post to. */
function typedTax(input: SaleReturnInput): number | undefined {
  if (input.taxAmount == null) return undefined;
  const tax = Number(input.taxAmount);
  if (!Number.isFinite(tax) || tax < 0)
    throw new SaleValidationError('taxAmount must be a number, 0 or more');
  if (tax !== 0 && !num(input.taxRatePct))
    throw new SaleValidationError('choose the tax before typing its amount');
  return tax;
}

async function optionalBookAccountTx(
  tx: any,
  scope: VoucherScope,
  bookPolicy: BookPolicy,
  slot: number,
): Promise<string | null> {
  try {
    return await resolveBookAccountTx(tx, scope, bookPolicy, slot);
  } catch (error) {
    if (error instanceof BookPolicyValidationError && /is missing$/.test(error.message))
      return null;
    throw error;
  }
}

/** AC_MAST.AC_NAME of the party, which the day book's kasar and GST rows carry (Ac_Rojmel.cs:604-608). */
async function partyMasterNameTx(tx: any, scope: VoucherScope, acCode: string): Promise<string> {
  const rows: Array<{ AC_NAME: unknown }> = await tx.$queryRawUnsafe(
    `SELECT "AC_NAME" FROM "AC_MAST"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "AC_CODE"=$3
        AND ("LC_CODE" IS NULL OR btrim("LC_CODE"::text)='' OR "LC_CODE"::text=$4)
      ORDER BY CASE WHEN "LC_CODE"::text=$4 THEN 0 ELSE 1 END,row_id LIMIT 1`,
    scope.tenantId,
    scope.coCode,
    acCode,
    scope.lcCode,
  );
  return str(rows[0]?.AC_NAME);
}

export async function saleForReturn(
  prisma: any,
  input: {
    scope: VoucherScope;
    origVchNo: string | number;
    origBook?: string;
    /** The bill's year; the session year when absent. */
    origYear?: string;
    /**
     * false (the Import box, TR_SALE_RTN.cs:16528-16545): the whole bill, refused once any return of it exists
     * (:16534-16540). true (the single-item picker, :3882): only the lines whose tag is not on a return of it.
     */
    remaining?: boolean;
  },
): Promise<{
  acCode: string;
  acName: string | null;
  interState: boolean;
  billNo: string;
  lines: any[];
}> {
  const tenantId = input.scope.tenantId;
  const book = input.origBook ?? 'SAL';
  const year = str(input.origYear) || (input.scope.coYear ?? '');
  return withTxBudget(prisma, tenantId, 'read', async (tx: any) => {
    // A return reverses a SALE. A quotation, order or credit-note book shares SL_DATA but is not a source.
    await resolveBookPolicyTx(tx, { ...input.scope, coBook: book }, 'SALES');
    const hdr: any[] = await tx.$queryRawUnsafe(
      `SELECT "AC_CODE","AC_NAME","IGST_TAX","BILL_NO" FROM "SL_DATA"
        WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4
          AND "CO_BOOK"=$5 AND "VCH_NO"=$6 LIMIT 1`,
      tenantId,
      input.scope.coCode,
      input.scope.lcCode,
      year,
      book,
      formatVoucherNo(input.origVchNo),
    );
    if (!hdr.length) throw new SaleValidationError('original bill not found');
    // WP-27 D6/D7. The desktop keys a return to its bill by company, location and ISU_YRCD/ISU_DBCD/ISU_NO, with no
    // book or year of its own; the web keeps that key and takes the lowest voucher number (Rows[0] is unordered).
    // Parameters $1-$6 are the bill's own key; ISU_YRCD/ISU_DBCD/ISU_NO name the same year, book and number.
    const returnOfBill = `a.tenant_id=$1 AND a."CO_CODE"=$2 AND a."LC_CODE"=$3
        AND a."ISU_YRCD"=$4 AND a."ISU_DBCD"=$5 AND a."ISU_NO"=$6`;
    const returnKey = `FROM "SL_DATA" a WHERE ${returnOfBill}`;
    // TR_SALE_RTN.cs:3882 `TAG_NO NOT IN (returned tags of this bill)`, literally including the loose 'N' (D7).
    const returnedTagFilter = `AND NOT EXISTS (SELECT 1 FROM "SL_DATA" a JOIN "SL_DETL_RTN" r
          ON r.tenant_id=a.tenant_id AND r."CO_CODE"=a."CO_CODE" AND r."LC_CODE"=a."LC_CODE"
         AND r."CO_YEAR"=a."CO_YEAR" AND r."CO_BOOK"=a."CO_BOOK" AND r."VCH_NO"=a."VCH_NO"
       WHERE ${returnOfBill} AND r."TAG_NO"=d."TAG_NO")`;
    if (!input.remaining) {
      const earlier: Array<{ VCH_NO: unknown }> = await tx.$queryRawUnsafe(
        `SELECT a."VCH_NO" ${returnKey} ORDER BY a."VCH_NO" LIMIT 1`,
        tenantId,
        input.scope.coCode,
        input.scope.lcCode,
        year,
        book,
        formatVoucherNo(input.origVchNo),
      );
      if (earlier.length)
        throw new SaleValidationError(
          SALE_RETURN_MESSAGES.alreadyImported(String(earlier[0]?.VCH_NO ?? '').trim()),
        );
    }
    // B222: the sold line's columns tIsuNo_KeyDown copies into the Receive grid (TR_SALE_RTN.cs:16562-16641): item
    // name (column 3, saved as ITM_REMARK), counter, design, style, size, hallmark ids, weights, the karigar touch,
    // wastage and fine (the grid's touch and fine for every registration but VS014NSBU), labour type, rate and amount
    // (also the tag labour columns 31-33), item amount, MRP, tag cost, totals, rate type, item type (also the tag
    // type, column 54), product and karigar; G115: the labour discount LDisc% / LDiscAmt (columns 25/26, :16603-16604).
    // B261: the sold line's own touch, wastage and fine (ITM_TOUCH / ITM_WEST_PRC / ITM_FINE), which the Receive grid's F1
    // pick of one line puts in columns 16-18 (NextDm TR_SALE_RTN.cs:3901-3926), where the whole-bill import puts KR_*.
    const n = (column: string, alias: string) =>
      `coalesce(NULLIF(d."${column}"::text,'')::numeric,0)::float "${alias}"`;
    const detail: any[] = await tx.$queryRawUnsafe(
      `SELECT d."IT_CODE",d."TAG_NO",d."VCH_SRNO",d."SR_NO",d."OLD_SRNO",i."IT_NAME" "itemName",
              ${n('ITM_PCS', 'pcs')},${n('ITM_GWT', 'grossWt')},${n('ITM_NWT', 'netWt')},
              ${n('ITM_TOUCH', 'touch')},${n('ITM_RATE', 'rate')},${n('ITM_AMT', 'metalAmount')},
              ${n('LBR_AMT', 'labourAmount')},${n('NET_AMT', 'net')},
              ${n('ITM_OTH_WT', 'otherWt')},${n('ITM_GHT_PRC', 'ghtPct')},${n('ITM_GHT_WT', 'ghtWt')},
              ${n('KR_TOUCH', 'karigarTouch')},${n('KR_WEST_PRC', 'karigarWestPct')},${n('KR_FINE', 'karigarFine')},
              ${n('LBR_PRC', 'labourPct')},${n('LBR_RATE', 'labourRate')},${n('OTH_AMT', 'otherAmount')},
              ${n('TAG_COST', 'tagCost')},${n('ITM_MRP', 'mrp')},${n('TOT_AMT', 'totalAmount')},
              ${n('DISC_PRC', 'discountPct')},${n('DISC_AMT', 'discountAmount')},
              ${n('TAX_PRC', 'lineTaxPct')},
              ${n('ITM_WEST_PRC', 'westPct')},${n('ITM_FINE', 'fine')},
              d."LBR_TYPE" "labourCode",d."TBL_CODE" "tblCode",d."DESIGN_NO" "designNo",d."ITM_STYLE" "style",
              d."ITM_SIZE" "itmSize",d."HM_ID" "huid",d."RATE_TYPE" "rateType",d."IT_TYPE" "itType",
              d."PR_CODE" "prCode",d."KR_NAME" "karigarName",d."DESIGN_IMG_ID" "designImageId",
              d."HM_ID2" "hallmarkId2",d."HM_ID3" "hallmarkId3",d."HM_ID4" "hallmarkId4",
              ${n('HM_ID_WT', 'hallmarkIdWt')},${n('HM_ID2_WT', 'hallmarkId2Wt')},
              ${n('HM_ID3_WT', 'hallmarkId3Wt')},${n('HM_ID4_WT', 'hallmarkId4Wt')}
         FROM "SL_DETL" d
         LEFT JOIN "ITEM_MAST" i ON i.tenant_id=d.tenant_id AND i."CO_CODE"=d."CO_CODE" AND i."IT_CODE"=d."IT_CODE"
        WHERE d.tenant_id=$1 AND d."CO_CODE"=$2 AND d."LC_CODE"=$3 AND d."CO_YEAR"=$4
          AND d."CO_BOOK"=$5 AND d."VCH_NO"=$6
          ${input.remaining ? returnedTagFilter : ''}
        ORDER BY d."SR_NO"`,
      tenantId,
      input.scope.coCode,
      input.scope.lcCode,
      year,
      book,
      formatVoucherNo(input.origVchNo),
    );
    const billScope = { ...input.scope, coYear: year, coBook: book };
    const stones = soldStones(
      await voucherStonesTx(tx, 'SL_IDTL', billScope, formatVoucherNo(input.origVchNo)),
      detail,
    );
    return {
      acCode: hdr[0].AC_CODE,
      acName: hdr[0].AC_NAME ?? null,
      // B211: the import leaves the voucher's tax as it is (tIsuNo_KeyDown, TR_SALE_RTN.cs:16521-16709 never touches
      // MSG2_TOTAL row 2), so the bill's own rate is not returned.
      interState: Number(hdr[0].IGST_TAX ?? 0) > 0,
      billNo: hdr[0].BILL_NO ?? formatVoucherNo(input.origVchNo),
      lines: detail.map((line, index) => ({ ...line, stones: stones.get(index) ?? [] })),
    };
  });
}

type CompleteSaleReturnScope = VoucherScope & { coYear: string; coBook: string };
const SALE_RETURN_WRITE_TABLES = [
  'SL_DATA',
  'SL_DETL',
  'SL_DETL_RTN',
  'BAR_DATA',
  'BAR_DETL',
  'MAIN_STOCK',
  'AC_DATA',
  'TAX_DATA',
  'BILL_OS_DATA',
  'ROJ_MEL_DATA',
  'SL_IDTL',
  'BAR_IDTL',
  'DM_DATA',
  'REMARK_DATA',
] as const;
const text = (value: unknown): string => String(value ?? '').trim();
function completeReturnScope(scope: VoucherScope): asserts scope is CompleteSaleReturnScope {
  if (!scope.coYear || !scope.coBook)
    throw new SaleValidationError('complete voucher scope (coYear and coBook) is required');
}
const returnParams = (scope: CompleteSaleReturnScope, voucherNo: string): unknown[] => [
  scope.tenantId,
  scope.coCode,
  scope.lcCode,
  scope.coYear,
  scope.coBook,
  voucherNo,
];

export async function getSaleReturn(
  prisma: any,
  scope: VoucherScope,
  requestedVoucherNo: number | string,
): Promise<Record<string, unknown>> {
  completeReturnScope(scope);
  const voucherNo = formatVoucherNo(requestedVoucherNo);
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    const params = returnParams(scope, voucherNo);
    const headers: any[] = await tx.$queryRawUnsafe(
      `SELECT "VCH_NO","VCH_DATE"::text,"VCH_TIME",to_char("VCH_TIME",'HH24:MI:SS') AS "VCH_CLOCK","BILL_NO","HD_VCH_NO","MAIN_USER",
              "AC_CODE","AC_NAME","AC_GST_TYPE","ISU_NO","ISU_DBCD","ISU_YRCD","CHQ_NO","VCH_DESC","EMP_CODE","BANK_AC","CARD_AC","DISC_AMT","TAX_CODE","TAX_PRC",
              "IGST_TAX","CASH_AMT","CHQ_AMT","CARD_AMT","UPI_AMT","KASAR_AMT",
              "NET_AMT","TAX_AMT","TOT_AMT","RTN_NET_AMT","RTN_TOT_AMT","RTN_CASH_AMT","RTN_CHQ_AMT",
              "RTN_CARD_AMT","RTN_KASAR_AMT","RTN_BILL_OS","BILL_OS"
         FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3
          AND "CO_YEAR"=$4 AND "CO_BOOK"=$5 AND "VCH_NO"=$6`,
      ...params,
    );
    if (headers.length !== 1)
      throw new SaleValidationError(
        headers.length
          ? `sales return voucher is ambiguous: ${voucherNo}`
          : `sales return voucher not found: ${voucherNo}`,
      );
    // Every stored column, so the reopened voucher saves back to the same rows (WP-27 D12, saleReturnReopen.ts).
    const details: any[] = await tx.$queryRawUnsafe(
      `SELECT * FROM "SL_DETL_RTN"
        WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4
          AND "CO_BOOK"=$5 AND "VCH_NO"=$6 ORDER BY "SR_NO"`,
      ...params,
    );
    // G202: the items given on the voucher (SL_DETL, ENTRY_TYPE 'C'), loaded into the top grid (DISPLAY_DATA).
    const issued: any[] = await tx.$queryRawUnsafe(
      `SELECT * FROM "SL_DETL"
        WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4
          AND "CO_BOOK"=$5 AND "VCH_NO"=$6 ORDER BY "SR_NO"`,
      ...params,
    );
    const receivedStones = await voucherStonesTx(tx, 'BAR_IDTL', scope, voucherNo);
    const givenStones = await voucherStonesTx(tx, 'SL_IDTL', scope, voucherNo);
    const withStones =
      <T extends Record<string, unknown>>(stones: Record<string, unknown>[]) =>
      (line: T): T & { stones: Record<string, unknown>[] } => ({
        ...line,
        stones: stonesOfLine(stones, {
          srNo: num(line.srNo),
          oldSrNo: num(line.oldSrNo),
          vchSrno: num(line.vchSrno),
        }),
      });
    return {
      ...savedReturnHeader(headers[0]),
      lines: details.map(savedReturnLine).map(withStones(receivedStones)),
      issuedLines: issued.map(savedIssuedLine).map(withStones(givenStones)),
      // N51/D17: PUT sends this back as expectedVersion; a stale copy is 409 voucher-version-conflict.
      version: await voucherVersionTx(tx, SALE_RETURN_WRITE_TABLES, versionKeyOf(scope, voucherNo)),
    };
  });
}

export async function editSaleReturn(
  prisma: any,
  input: SaleReturnInput,
  lines: SaleReturnLineInput[],
  requestedVoucherNo: number | string,
  /** The `version` the editor read; the HTTP route always sends it. A stale one is refused before any write. */
  expectedVersion?: string,
): Promise<SaleReturnResult> {
  completeReturnScope(input.scope);
  const scope = input.scope;
  const voucherNo = formatVoucherNo(requestedVoucherNo);
  return withTxBudget(prisma, scope.tenantId, 'voucher', async (tx: any) => {
    const persisted = await persistedVoucherHeaderTx(tx, {
      table: 'SL_DATA',
      scope,
      voucherNo,
      extraColumns: ['ISU_NO', 'ISU_DBCD', 'ISU_YRCD'],
    });
    // The desktop reloads the stored date into mVchDate (TR_SALE_RTN.cs:10104) and writes it back (:12607): an edit
    // that sends no date keeps the voucher's own date, never today's (WP-27 review).
    const vchDate = input.vchDate ?? toIsoDate(persisted.VCH_DATE);
    const requestedDate = new Date(vchDate);
    if (expectedVersion !== undefined)
      await assertVoucherVersionTx(
        tx,
        SALE_RETURN_WRITE_TABLES,
        versionKeyOf(scope, voucherNo),
        expectedVersion,
      );
    // The whole stored header, read before the rewrite, for the USER_DATA edit audit (WP-27 D5).
    const priorHeader: Record<string, unknown> | undefined = (
      await tx.$queryRawUnsafe(
        `SELECT * FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4
            AND "CO_BOOK"=$5 AND "VCH_NO"=$6`,
        ...returnParams(scope, voucherNo),
      )
    )[0];
    for (const date of [persisted.VCH_DATE, requestedDate])
      await assertPeriodOpen(tx, scope.tenantId, {
        ledger: { table: 'AC_DATA', lines: [{ CO_CODE: scope.coCode, VCH_DATE: date }] },
      });
    // Deliberate fail-closed hardening: a tag re-admitted by this return may not be removed once sold again.
    const soldAgain = await returnedTagSoldAgainTx(tx, scope, voucherNo, { ...persisted });
    if (soldAgain)
      throw new SaleValidationError(
        `sales return cannot be edited — returned tag ${soldAgain} was sold again`,
      );
    const hiddenVoucherNo = formatVoucherNo(text(persisted.HD_VCH_NO));
    const savedTags = await savedReturnTagsTx(tx, scope, voucherNo);
    await deleteVoucherWriteSetTx(tx, {
      tables: SALE_RETURN_WRITE_TABLES,
      key: { scope, voucherNo },
      tempBook: { voucherNo: hiddenVoucherNo },
    });
    return createSaleReturn(prisma, { ...input, vchDate }, lines, {
      tx,
      vchNo: Number(voucherNo),
      hdVchNo: hiddenVoucherNo,
      mainUser: text(persisted.MAIN_USER),
      persistedClock: persisted.VCH_CLOCK,
      persistedHeader: priorHeader,
      editingUser: text(input.mainUser) || undefined,
      savedTags,
    });
  });
}

/**
 * A tag this return brought back into stock, or made (B214), that a later sale has taken out again: the first such tag
 * number, or null. The original sale and this voucher's own exchange lines are not "later". Rewriting or deleting the
 * return would remove the stock row that sale relies on, so the web refuses (deliberate fail-closed hardening; the
 * desktop deletes the rows, TR_SALE_RTN.cs:12496-13026, :15089-15102).
 */
async function returnedTagSoldAgainTx(
  tx: any,
  scope: CompleteSaleReturnScope,
  voucherNo: string,
  header: Record<string, unknown>,
): Promise<string | null> {
  const consumed: any[] = await tx.$queryRawUnsafe(
    `SELECT r."TAG_NO" FROM "SL_DETL_RTN" r JOIN "SL_DETL" s
       ON s.tenant_id=r.tenant_id AND s."CO_CODE"=r."CO_CODE" AND s."LC_CODE"=r."LC_CODE"
      AND s."TAG_NO"=r."TAG_NO" AND coalesce(s."VCH_SRNO",0)=coalesce(r."VCH_SRNO",0)
     WHERE r.tenant_id=$1 AND r."CO_CODE"=$2 AND r."LC_CODE"=$3 AND r."CO_YEAR"=$4
       AND r."CO_BOOK"=$5 AND r."VCH_NO"=$6 AND r."TAG_NO"::text<>'N'
       AND NOT (s."CO_BOOK"::text=coalesce($7::text,'') AND s."VCH_NO"::text=coalesce($8::text,'')
                AND s."CO_YEAR"::text=coalesce(nullif($9::text,''),r."CO_YEAR"::text))
       AND NOT (s."CO_YEAR"=r."CO_YEAR" AND s."CO_BOOK"=r."CO_BOOK" AND s."VCH_NO"=r."VCH_NO")
     LIMIT 1 FOR UPDATE OF r`,
    ...returnParams(scope, voucherNo),
    header.ISU_DBCD ?? '',
    header.ISU_NO ?? '',
    header.ISU_YRCD ?? '',
  );
  return consumed.length ? text(consumed[0].TAG_NO) : null;
}

export interface DeleteSaleReturnInput {
  scope: VoucherScope;
  vchNo: number | string;
  deleteUser?: string;
  /** N51/D17: the `version` the operator read; a stale one is `409 voucher-version-conflict`. */
  expectedVersion?: string;
}
export async function deleteSaleReturn(
  prisma: any,
  input: DeleteSaleReturnInput,
): Promise<{ reversed: true }> {
  completeReturnScope(input.scope);
  const scope = input.scope;
  const tenantId = scope.tenantId;
  const voucherNo = formatVoucherNo(input.vchNo);
  const key = keyOf(scope, Number(voucherNo));
  return withTxBudget(prisma, tenantId, 'voucher', async (tx: any) => {
    const header = await persistedVoucherHeaderTx(tx, {
      table: 'SL_DATA',
      scope,
      voucherNo,
      extraColumns: [
        'AC_CODE',
        'AC_NAME',
        'TOT_AMT',
        'RTN_TOT_AMT',
        'ISU_NO',
        'ISU_DBCD',
        'ISU_YRCD',
      ],
    });
    if (input.expectedVersion !== undefined)
      await assertVoucherVersionTx(
        tx,
        SALE_RETURN_WRITE_TABLES,
        versionKeyOf(scope, voucherNo),
        input.expectedVersion,
      );
    await assertPeriodOpen(tx, tenantId, {
      ledger: { table: 'AC_DATA', lines: [{ CO_CODE: scope.coCode, VCH_DATE: header.VCH_DATE }] },
    });
    const soldAgain = await returnedTagSoldAgainTx(tx, scope, voucherNo, { ...header });
    if (soldAgain)
      throw new SaleValidationError(
        `sales return cannot be deleted — returned tag ${soldAgain} was sold again`,
      );
    const books: any[] = await tx.$queryRawUnsafe(
      `SELECT "BOOK_SNAME","BOOK_NAME" FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_CODE"=$2
        AND "LC_CODE"=$3 AND "CO_BOOK"=$4 LIMIT 1`,
      tenantId,
      scope.coCode,
      scope.lcCode,
      scope.coBook,
    );
    if (books.length !== 1)
      throw new SaleValidationError('sales return book configuration not found');
    await deleteDetailTagSerialsTx(tx, scope, 'SL_DETL', voucherNo); // NextDm TR_SALE_RTN.cs:14959
    await reverseVoucherTx(tx, tenantId, { tables: [...SALE_RETURN_WRITE_TABLES], key });
    await tx.$executeRawUnsafe(
      `DELETE FROM "TEMP_BOOK_DATA" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_BOOK"=$4 AND "VCH_NO"=$5`,
      tenantId,
      scope.coCode,
      scope.lcCode,
      scope.coBook,
      text(header.HD_VCH_NO),
    );
    const now = businessNow();
    await insertRowTx(tx, 'DELETE_DATA', tenantId, {
      ...key,
      SR_NO: 0,
      VCH_DATE: header.VCH_DATE,
      DELETE_DATE: now,
      VCH_TYPE: books[0].BOOK_SNAME,
      VCH_TIME: header.VCH_TIME,
      DELETE_TIME: now,
      BOOK_NAME: books[0].BOOK_NAME,
      AC_CODE: header.AC_CODE,
      AC_NAME: header.AC_NAME,
      VCH_VAL_DR: num(header.TOT_AMT),
      VCH_VAL_CR: num(header.RTN_TOT_AMT),
      FINE_TYPE: 'A',
      VCH_FINE_DR: 0,
      VCH_FINE_CR: 0,
      HD_VCH_NO: header.HD_VCH_NO,
      MAIN_USER: header.MAIN_USER,
      DELETE_USER: input.deleteUser ?? 'system',
      VCH_DESC: `Sales RtnAmt-${num(header.RTN_TOT_AMT)} SalesAmt/${num(header.TOT_AMT)}`,
    });
    return { reversed: true };
  });
}
