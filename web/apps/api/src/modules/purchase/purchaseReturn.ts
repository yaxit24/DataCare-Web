import { withTxBudget } from '../shared/txBudget.js';
import { DESKTOP_MESSAGES } from '../shared/desktopMessages.js';
import { assertCommonSaveGuardsTx } from '../shared/saveGuards.js';
import { voucherDate } from '../shared/businessClock.js';
import { formatVoucherNo, nextVoucherNoTx, type VoucherScope } from '../vouchers/numbering.js';
import { nextHiddenVoucherNoTx, voucherTimestamp } from '../vouchers/lifecycle.js';
import { issueTagTx } from '../stock/stock.js';
import { postVoucherTx, insertRowTx } from '../posting/posting.js';
import {
  billTotals,
  purchaseReturnAmountBasis,
  purchaseReturnRoundingPolicy,
  saleItemAmountWhole,
  type BillTotals,
} from '@datacare/core';
import {
  computeLine,
  lineFine,
  type PurchaseLineInput,
  PurchaseValidationError,
} from './purchase.js';
import { resolveTaxPolicyTx } from '../shared/taxPolicy.js';
import { gstTaxRows } from '../shared/taxDataRows.js';
import {
  BookPolicyValidationError,
  resolveBookAccountTx,
  resolveBookPolicyTx,
  type BookPolicy,
} from '../shared/bookPolicy.js';
import { resolveRoundingPolicyTx } from '../shared/roundingPolicyLoader.js';
import { desktopLabourTypeFor } from '../shared/labourDesktop.js';
import { resolveSettingsBehaviorTx } from '../shared/settingsBehavior.js';
import { toIsoDate } from '@datacare/core';
import {
  assertReturnLooseStockTx,
  bookWritesGstRegisterTx,
  PURC_RTN_GST_MAIN_BOOKS,
} from './purchaseBookRules.js';
import {
  buildPurchaseReturnDayBook,
  buildPurchaseReturnLedger,
  purchaseReturnLedgerResidue,
  type PurchaseReturnPostingFacts,
} from './purchaseReturnPosting.js';
import { purchaseBookItemTypeTx } from './purchaseTcs.js';
import { readWholesaleSettingsTx } from '../sales/rateCutMasters.js';

export interface PurchaseReturnInput {
  scope: VoucherScope;
  acCode: string;
  acName?: string;
  billNo?: string;
  origVchNo?: string | number;
  origBook?: string;
  /** Desktop source picker carries YearL + BookL + VchNo and permits a prior-year purchase. */
  origYear?: string;
  vchDate?: Date | string;
  discountAmount?: number;
  taxRatePct: number;
  taxCode?: string;
  interState: boolean;
  /** Not read: Purc_Rtn_Ledr posts each line's GROUP_MAST.PURC_AC or the book's slot 1 (Ac_Ledr.cs:518-528, B42). */
  purchaseAc?: string;
  taxAc?: string;
  roundAc?: string;
  cashAmt?: number;
  chequeAmt?: number;
  cardAmt?: number;
  upiAmt?: number;
  kasar?: number;
  cashAc?: string;
  bankAc?: string;
  /** PR_DATA.CARD_AC (TR_KR_ISU.cs:5082, MSG2_TOTAL row 6); the bank account stands in when blank. */
  cardAc?: string;
  kasarAc?: string;
  /**
   * The operator saving the voucher.
   *
   * A purchase return previously recorded NO acting user at all, unlike a purchase — so a reversal of
   * stock and money had no attribution. Optional to keep existing callers compiling, but the column is
   * written whenever it is supplied.
   */
  mainUser?: string;
  /** Employee box tEmpCode → PR_DATA.EMP_CODE (TR_KR_ISU.cs:5112); mandatory with EMP_CODE_MANDATORY (:4959). */
  empCode?: string;
  /** Narration tVchDesc → PR_DATA.VCH_DESC (TR_KR_ISU.cs:5113). */
  vchDesc?: string;
  /** tMobile → PR_DATA.MOBILE (TR_KR_ISU.cs:5089); blank takes the supplier's AC_MAST.AC_MOBILE (B230). */
  mobile?: string;
}

type VoucherKey = {
  CO_CODE: string;
  LC_CODE: string;
  CO_YEAR: string;
  CO_BOOK: string;
  VCH_NO: string;
};
const num = (v: unknown): number => (v == null ? 0 : Number(v));
/** Trimmed text for a persisted column; callers turn '' into null so a blank cell stays absent. */
const text = (v: unknown): string => String(v ?? '').trim();
const round2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;

function keyOf(s: VoucherScope, vchNo: number): VoucherKey {
  return {
    CO_CODE: s.coCode,
    LC_CODE: s.lcCode,
    CO_YEAR: s.coYear ?? '',
    CO_BOOK: s.coBook ?? 'PRT',
    VCH_NO: formatVoucherNo(vchNo),
  };
}

/** The supplier's AC_MAST.AC_MOBILE, as the party pick fills tMobile (TR_KR_ISU.cs:5089). */
async function supplierMobileTx(tx: any, scope: VoucherScope, acCode: string): Promise<string> {
  const rows: Array<{ m: unknown }> = await tx.$queryRawUnsafe(
    `SELECT "AC_MOBILE" m FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "AC_CODE"=$3
      ORDER BY ("LC_CODE"::text=$4) DESC, row_id LIMIT 1`,
    scope.tenantId,
    scope.coCode,
    acCode,
    scope.lcCode,
  );
  return text(rows[0]?.m).slice(0, 21);
}

/** The supplier's AC_MAST.AC_NAME: the day book's unpriced-fine row joins it (E.AC_NAME, Ac_Rojmel.cs:793). */
async function supplierNameTx(tx: any, scope: VoucherScope, acCode: string): Promise<string> {
  const rows: Array<{ n: unknown }> = await tx.$queryRawUnsafe(
    `SELECT "AC_NAME" n FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "AC_CODE"=$3
      ORDER BY ("LC_CODE"::text=$4) DESC, row_id LIMIT 1`,
    scope.tenantId,
    scope.coCode,
    acCode,
    scope.lcCode,
  );
  return text(rows[0]?.n);
}

export interface PurchaseReturnResult {
  vchNo: number;
  totals: BillTotals;
  /** Set by an edit: the voucher's new version token (N245). */
  version?: string;
}

async function resolvePurchaseReturnTags(
  tx: any,
  input: PurchaseReturnInput,
  lines: PurchaseLineInput[],
): Promise<Map<number, Awaited<ReturnType<typeof issueTagTx>>>> {
  const tagged = lines.map((line, index) => ({ line, index })).filter(({ line }) => line.tagNo);
  const resolved = new Map<number, Awaited<ReturnType<typeof issueTagTx>>>();
  if (!tagged.length) return resolved;
  if (input.origVchNo == null) {
    // B218: TR_KR_ISU takes a tag from stock with no original purchase (Purc Bill is an optional help); the tag pick
    // reads the live BAR_DETL row (TR_KR_ISU.cs:3318-3400) and the save moves it out (Purc_Rtn_Stk).
    const seenLive = new Set<string>();
    for (const { line, index } of tagged) {
      const tagNo = String(line.tagNo);
      const identity = await issueTagTx(tx, {
        CO_CODE: input.scope.coCode,
        LC_CODE: input.scope.lcCode,
        TAG_NO: tagNo,
        VCH_SRNO: line.vchSrno != null && Number(line.vchSrno) ? Number(line.vchSrno) : undefined,
        IT_CODE: line.itCode,
      });
      const key = `${tagNo}|${identity.VCH_SRNO}`;
      if (seenLive.has(key)) throw new PurchaseValidationError(DESKTOP_MESSAGES.DUPLICATE_TAG);
      seenLive.add(key);
      resolved.set(index, identity);
    }
    return resolved;
  }
  const originalBook = String(input.origBook ?? 'PUR').trim();
  const originalYear = String(input.origYear ?? input.scope.coYear ?? '').trim();
  const originalNo = formatVoucherNo(input.origVchNo);
  const header: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
    `SELECT "AC_CODE" FROM "PR_DATA"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4
        AND "CO_BOOK"=$5 AND "VCH_NO"=$6 LIMIT 2`,
    input.scope.tenantId,
    input.scope.coCode,
    input.scope.lcCode,
    originalYear,
    originalBook,
    originalNo,
  );
  if (header.length !== 1 || String(header[0]?.AC_CODE ?? '').trim() !== input.acCode.trim())
    throw new PurchaseValidationError('original purchase does not match the return supplier/scope');
  const seen = new Set<string>();
  for (const { line, index } of tagged) {
    const tagNo = String(line.tagNo);
    const original: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
      `SELECT "VCH_SRNO","IT_CODE" FROM "PR_DETL"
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
    if (original.length !== 1)
      throw new PurchaseValidationError(
        `tag is not an unambiguous line of the original purchase: ${tagNo}`,
      );
    const vchSrno = Number(original[0]?.VCH_SRNO ?? 0);
    const identity = `${tagNo}|${vchSrno}|${line.itCode}`;
    if (seen.has(identity)) throw new PurchaseValidationError(DESKTOP_MESSAGES.DUPLICATE_TAG);
    seen.add(identity);
    if (line.vchSrno != null && Number(line.vchSrno) !== vchSrno)
      throw new PurchaseValidationError(`tag serial does not match original purchase: ${tagNo}`);
    resolved.set(
      index,
      await issueTagTx(tx, {
        CO_CODE: input.scope.coCode,
        LC_CODE: input.scope.lcCode,
        TAG_NO: tagNo,
        VCH_SRNO: vchSrno,
        IT_CODE: line.itCode,
      }),
    );
  }
  return resolved;
}

/** Every table a purchase-return save writes or reverses, all keyed by the complete voucher key. */
export const PURCHASE_RETURN_WRITE_TABLES = [
  'PR_DATA',
  'PR_DETL',
  'PR_IDTL',
  'DM_DATA',
  'AC_DATA',
  'TAX_DATA',
  'MAIN_STOCK',
  'ROJ_MEL_DATA',
] as const;

/** What one save carries besides the request: the voucher identity and, on edit, what the desktop keeps. */
export interface PurchaseReturnWriteContext {
  vchNo: number;
  /** Hidden number joining TEMP_BOOK_DATA and the day book; an edit keeps it (TR_KR_ISU.cs:4623). */
  hdVchNo: string;
  bookPolicy: BookPolicy;
  /** The voucher's creator; an edit keeps it (loaded at TR_KR_ISU.cs:4689, written at :5126). */
  mainUser: string | null;
  /** Persisted VCH_TIME clock; an edit keeps the time of day (TR_KR_ISU.cs:4622, written at :5123). */
  persistedClock?: unknown;
  /** A new voucher (EntryMode 'A'): the loose negative-stock refusal applies only then (TR_KR_ISU.cs:3917). */
  isNew?: boolean;
}

function assertReturnRequest(input: PurchaseReturnInput, lines: PurchaseLineInput[]): void {
  if (!input.acCode) throw new PurchaseValidationError('Please Insert Party and try'); // TR_KR_ISU.cs:4992, U100
  if (!lines?.length) throw new PurchaseValidationError('at least one return line is required');
  // TR_KR_ISU settles a return by cheque, card, cash and kasar only (header :5066-5072), and PR_DATA has no
  // UPI column. A UPI amount was posted to the ledger but could not be stored, so a reopened return showed
  // none and its next save silently dropped the bank leg.
  if (round2(num(input.upiAmt)) !== 0)
    throw new PurchaseValidationError(
      'a purchase return has no UPI tender; record the refund as cheque or card',
    );
}

export async function createPurchaseReturn(
  prisma: any,
  input: PurchaseReturnInput,
  lines: PurchaseLineInput[],
): Promise<PurchaseReturnResult> {
  assertReturnRequest(input, lines);
  return withTxBudget(prisma, input.scope.tenantId, 'voucher', async (tx: any) => {
    // X01: TR_KR_ISU.cs:4959-4977, employee, company type B on a new voucher and the voucher date inside the year.
    await assertCommonSaveGuardsTx(tx, input.scope as VoucherScope & { coYear: string }, {
      isNew: true,
      date: voucherDate(input.vchDate),
      empCode: input.empCode,
    });
    const vchNo = await nextVoucherNoTx(tx, input.scope);
    const bookPolicy = await resolveBookPolicyTx(tx, input.scope, 'PURCHASE RETURN');
    // HD_VCH_NO is the hidden voucher identity that TEMP_BOOK_DATA and the day book join on; Purchase
    // allocates one too (purchase.ts:1648). Allocated after the book is resolved: the series is per book.
    const hdVchNo = await nextHiddenVoucherNoTx(tx, {
      ...input.scope,
      coBook: keyOf(input.scope, vchNo).CO_BOOK,
    } as never);
    return writePurchaseReturnTx(tx, input, lines, {
      vchNo,
      hdVchNo,
      bookPolicy,
      mainUser: input.mainUser ?? null,
      isNew: true,
    });
  });
}

/**
 * One TR_KR_ISU save. The desktop has a single save path for a new and a reopened voucher (BtnSave_Click,
 * TR_KR_ISU.cs:4928-5355), so create and edit share this writer; the caller supplies the identity.
 */
export async function writePurchaseReturnTx(
  tx: any,
  input: PurchaseReturnInput,
  lines: PurchaseLineInput[],
  ctx: PurchaseReturnWriteContext,
): Promise<PurchaseReturnResult> {
  assertReturnRequest(input, lines);
  const fallbackTaxAc = input.taxAc ?? 'GSTINPUT';
  const tenantId = input.scope.tenantId;
  const { vchNo, hdVchNo, bookPolicy } = ctx;
  const key = keyOf(input.scope, vchNo);
  // B15: TR_KR_ISU.cs:3917-3920, a new voucher's loose row above its stock when NEGATIVE_STK_SALE is 'N'.
  if (ctx.isNew && !(await resolveSettingsBehaviorTx(tx, input.scope)).negativeStockSale)
    await assertReturnLooseStockTx(
      tx,
      { ...input.scope, coYear: key.CO_YEAR },
      toIsoDate(voucherDate(input.vchDate)),
      lines,
    );
  // B101: TAX_DATA only on a tax-invoice PURC RETURN book (Purc_Rtn_GST, Ac_Tax.cs:229-246).
  const gstRegister = await bookWritesGstRegisterTx(tx, input.scope, PURC_RTN_GST_MAIN_BOOKS);
  const roundingPolicy = await resolveRoundingPolicyTx(tx, input.scope);
  const returnRoundingPolicy = purchaseReturnRoundingPolicy(roundingPolicy);
  const taxPolicy = await resolveTaxPolicyTx(tx, input.scope, {
    acCode: input.acCode,
    taxPct: input.taxRatePct,
    taxCode: input.taxCode,
  });
  if (input.interState !== taxPolicy.interState)
    throw new PurchaseValidationError('interState does not match the persisted supplier GST type');
  const taxAc = taxPolicy.taxAc ?? fallbackTaxAc;
  const computed = lines.map((line) => {
    const rounded =
      line.rate == null ? line : { ...line, rate: roundingPolicy.roundPurchaseRate(line.rate) };
    const fine = lineFine(rounded);
    const basis = purchaseReturnAmountBasis(
      { pieces: rounded.pcs, fineWt: fine },
      rounded.rateType,
    );
    const metalAmount =
      rounded.metalAmount != null
        ? returnRoundingPolicy.roundBillTotal(rounded.metalAmount)
        : basis.quantity > 0 && rounded.rate != null
          ? saleItemAmountWhole(basis, rounded.rate)
          : 0;
    const labourAmount =
      rounded.labourAmount == null
        ? undefined
        : returnRoundingPolicy.roundLabourAmount(rounded.labourAmount);
    return {
      in: rounded,
      calc: computeLine({ ...rounded, metalAmount, labourAmount }, returnRoundingPolicy, '', true),
    };
  });
  const lineNetTotal = computed.reduce((sum, line) => sum + line.calc.net, 0);
  const totals = billTotals(
    {
      lineNetTotal,
      discountAmount: input.discountAmount,
      taxRatePct: input.taxRatePct,
      interState: taxPolicy.interState,
    },
    returnRoundingPolicy,
  );
  const issued = await resolvePurchaseReturnTags(tx, input, lines);

  const itCodes = [...new Set(lines.map((line) => String(line.itCode).trim()))];
  const rows: any[] = await tx.$queryRawUnsafe(
    `SELECT i."IT_CODE" ic,i."IT_NAME" iname,i."IT_TYPE" itype,i."RATE_TYPE" rtype,
              i."OTH_DETL_POSTING" oth,g."PURC_AC" pac FROM "ITEM_MAST" i
       LEFT JOIN "GROUP_MAST" g ON g.tenant_id=i.tenant_id
        AND g."CO_CODE"=i."CO_CODE" AND g."GR_CODE"=i."GR_CODE"
       WHERE i.tenant_id=$1 AND i."CO_CODE"=$2 AND i."IT_CODE"::text=ANY($3::text[])`,
    tenantId,
    input.scope.coCode,
    itCodes,
  );
  const purcAcByItem: Record<string, string> = {};
  const itemNameByItem: Record<string, string> = {};
  const itemTypeByItem: Record<string, string> = {};
  const rateTypeByItem: Record<string, string> = {};
  const otherDetailItems = new Set<string>();
  for (const row of rows) {
    const item = String(row.ic ?? '').trim();
    const account = String(row.pac ?? '').trim();
    if (item && account) purcAcByItem[item] = account;
    if (item) {
      itemNameByItem[item] = String(row.iname ?? '').trim();
      itemTypeByItem[item] = String(row.itype ?? '').trim();
      rateTypeByItem[item] = String(row.rtype ?? '').trim();
      if (
        String(row.oth ?? '')
          .trim()
          .toUpperCase() === 'Y'
      )
        otherDetailItems.add(item);
    }
  }
  const missing = itCodes.filter((item) => !purcAcByItem[item]);
  if (missing.length)
    throw new PurchaseValidationError(
      `item/group posting configuration missing: ${missing.join(', ')}`,
    );
  // P0-04: the control account is the book's BOOK_DETL slot 1 (desktop LD_CODE = B.AC_CODE of leg 01).
  const controlAc = await resolveBookAccountTx(tx, input.scope, bookPolicy, 1);
  const slotOrNull = async (n: number): Promise<string | null> => {
    try {
      return await resolveBookAccountTx(tx, input.scope, bookPolicy, n);
    } catch (error) {
      if (error instanceof BookPolicyValidationError && /is missing$/.test(error.message))
        return null;
      throw error;
    }
  };
  // Purc_Rtn_Ledr posts cash to slot 2 (legs 20/21) and kasar to slot 3 (22/23); a leg that needs a slot requires
  // it (fail closed), and the caller may not name another account.
  let cashAc: string | null = null;
  if (round2(num(input.cashAmt)) !== 0) {
    cashAc = await resolveBookAccountTx(tx, input.scope, bookPolicy, 2);
    if (input.cashAc && input.cashAc.trim() !== cashAc)
      throw new PurchaseValidationError('cash account does not match BOOK_DETL configuration');
  }
  let kasarAc: string | null = null;
  if (round2(num(input.kasar)) !== 0) {
    kasarAc = await resolveBookAccountTx(tx, input.scope, bookPolicy, 3);
    if (
      (input.roundAc && input.roundAc.trim() !== kasarAc) ||
      (input.kasarAc && input.kasarAc.trim() !== kasarAc)
    )
      throw new PurchaseValidationError(
        'round/kasar account does not match BOOK_DETL configuration',
      );
  } else kasarAc = await slotOrNull(3); // the day book's kasar row needs none; no row without an amount
  // B42: Purc_Rtn_Ledr's item side depends on BOOK_DATA.ITM_TYPE (Ac_Ledr.cs:518-528), CO_SET.PURC_WITH_LBR and
  // CO_SET.TRAD_FINE (:520, :558).
  const itmType = await purchaseBookItemTypeTx(tx, tenantId, input.scope);
  const behavior = await resolveSettingsBehaviorTx(tx, input.scope);
  const { tradeFine } = await readWholesaleSettingsTx(tx, tenantId, input.scope.coCode);
  const labourCharges = round2(
    computed.reduce((sum, line) => sum + line.calc.labour + num(line.in.otherAmount), 0),
  );
  const slot4Ac =
    itmType !== 'A' && !behavior.purchaseWithLabour && labourCharges !== 0
      ? await resolveBookAccountTx(tx, input.scope, bookPolicy, 4)
      : !behavior.purchaseWithLabour
        ? await slotOrNull(4)
        : null;
  const slot5Ac = await slotOrNull(5);
  const chequeAmt = round2(num(input.chequeAmt));
  const cardAmt = round2(num(input.cardAmt));
  // TR_KR_ISU keeps the card's own account (CARD_AC, :5082); the web screen has one bank field, which stands in.
  const cardAc = cardAmt !== 0 ? text(input.cardAc) || text(input.bankAc) : '';
  if (chequeAmt !== 0 && !text(input.bankAc))
    throw new PurchaseValidationError('the cheque amount needs its bank account');
  if (cardAmt !== 0 && !cardAc)
    throw new PurchaseValidationError('the card amount needs its account');

  const vchDate = voucherDate(input.vchDate);
  // TR_KR_ISU stamps `mVchDate + " " + mTime` (:5123, :5205): the voucher date with the current clock on a
  // new voucher, and with the loaded clock (:4622) on an edit.
  const voucherTime = voucherTimestamp(vchDate, ctx.persistedClock);
  const originalBook = input.origVchNo == null ? null : String(input.origBook ?? 'PUR').trim();
  const originalYear =
    input.origVchNo == null ? null : String(input.origYear ?? input.scope.coYear ?? '').trim();
  const originalNo = input.origVchNo == null ? null : formatVoucherNo(input.origVchNo);
  const detl = computed.map((line, index) => ({
    ...key,
    VCH_DATE: vchDate,
    VCH_TYPE: bookPolicy.vchType,
    INOUT_TYPE: 'O',
    // B230: TR_KR_ISU writes ENTRY_TYPE 'P' on every return line (:5160).
    ENTRY_TYPE: 'P',
    BOOK_NAME: bookPolicy.bookName,
    AC_CODE: input.acCode,
    SR_NO: index + 1,
    IT_CODE: line.in.itCode,
    // A blank tag cell is an untagged line: TR_KR_ISU writes "N" for it (:5165-5172), never ''. A
    // reopened untagged line arrives with tagNo '' and must save back as 'N'.
    TAG_NO: line.in.tagNo || 'N',
    VCH_SRNO: issued.get(index)?.VCH_SRNO ?? 0,
    ITM_PCS: num(line.in.pcs),
    ITM_GWT: num(line.in.grossWt),
    ITM_NWT: num(line.in.netWt),
    ITM_TOUCH: num(line.in.touch),
    ITM_WEST_PRC: num(line.in.westPct),
    ITM_FINE: line.calc.fine,
    ITM_OTH_FINE: num(line.in.otherFineWt),
    SILVER_FINE: num(line.in.silverFineWt),
    ITM_RATE: num(line.in.rate),
    ITM_AMT: line.calc.metal,
    LBR_AMT: line.calc.labour,
    OTH_AMT: num(line.in.otherAmount),
    NET_AMT: line.calc.net,
    // The desktop writes 0 on every return line (TR_KR_ISU.cs:5206); the rate lives on PR_DATA (N245, G257).
    TAX_PRC: 0,
    HM_ID: text(line.in.huid) || null,
    MAIN_USER: ctx.mainUser,
    HD_VCH_NO: hdVchNo,
    VCH_TIME: voucherTime,
    // P8: the rest of the desktop purchase-return line. `purchase.ts` writes 80 columns of PR_DETL
    // and this writer wrote 25, so a return recorded far less than the purchase it reverses even
    // though both accept the same `PurchaseLineInput`. Every field below was already on the contract
    // and already on the screen — it simply had nowhere to go, which made those grid cells silently
    // discard what the operator typed.
    OLD_SRNO: index + 1,
    // B230: the item pick fills ItName (col 3), IT_TYPE (col 33) and RATE_TYPE (col 34) from ITEM_MAST
    // (TR_KR_ISU.cs:3539, :3625-3626); the save copies them (:5187, :5209-5210).
    // A reopened line sends its stored cells back (even blank), which the desktop keeps (DISPLAY_DATA); only a new
    // line without them takes the item's.
    IT_DESC:
      (line.in.itDesc != null
        ? text(line.in.itDesc)
        : itemNameByItem[text(line.in.itCode)] || ''
      ).slice(0, 50) || null,
    IT_TYPE:
      (line.in.metal != null
        ? text(line.in.metal)
        : itemTypeByItem[text(line.in.itCode)] || ''
      ).slice(0, 1) || null,
    // B218: the tag pick fills the counter from BAR_DETL.TBL_CODE (TR_KR_ISU.cs:3408); the save copies it (:5174).
    TBL_CODE:
      (text(line.in.tblCode) || text((issued.get(index) as any)?.stock?.TBL_CODE)).slice(0, 3) ||
      null,
    DESIGN_NO: text(line.in.designNo) || null,
    LOT_NO: text(line.in.lotNo) || null,
    ITM_LOT: text(line.in.itmLot) || null,
    // TR_KR_ISU writes the literal 'Y' on every return line (:5212).
    WITH_STOCK: 'Y',
    BAG_WT: num(line.in.bagWt),
    ITM_OTH_WT: num(line.in.lessWt),
    ITM_LOSS_WT: num(line.in.lossWt),
    ITM_GHT_PRC: num(line.in.ghtPct),
    ITM_GHT_WT: num(line.in.ghtWt),
    ITM_LESS_TCH: num(line.in.lessTouch ?? line.in.lesTouch),
    ITM_MRP: num(line.in.mrp),
    ITM_OTH_RATE: num(line.in.otherRate),
    LBR_PRC: num(line.in.labourPct),
    // The desktop basis code (TR_KR_ISU.cs:5197 copies grid column 26: N net, G gross, P pieces, K kg).
    // This wrote the first letter of the web mode, so `per_gram` became 'p' and reopened as per-piece.
    LBR_TYPE: desktopLabourTypeFor(line.in.labourType, undefined) || null,
    LBR_RATE: num(line.in.labourRate),
    CONV_RATE: num(line.in.convRate),
    CONV_PRC: num(line.in.convPct),
    COMM_PRC: num(line.in.commissionPct),
    COMM_AMT: num(line.in.commissionAmount),
    FINE_CUT_PCS: num(line.in.fineCutPcs),
    FINE_CUT_GWT: num(line.in.fineCutGrossWt),
    FINE_CUT_NWT: num(line.in.fineCutNetWt),
    FINE_CUT_FINE: num(line.in.fineCutFine),
    RATE_TYPE:
      (line.in.rateType != null
        ? text(line.in.rateType)
        : rateTypeByItem[text(line.in.itCode)] || ''
      ).slice(0, 1) || null,
    URD_RATE_TYPE: text(line.in.urdRateType).slice(0, 1) || null,
    PR_CODE: text(line.in.prCode).slice(0, 2) || null,
    TOT_AMT: line.calc.net,
  }));
  const header = {
    ...key,
    BILL_NO: input.billNo ?? formatVoucherNo(vchNo),
    SL_BILL_NO: originalNo,
    SL_BILL_DBCD: originalBook,
    SL_BILL_LC: originalNo ? input.scope.lcCode : null,
    SL_BILL_YRCD: originalNo ? originalYear : null,
    AC_CODE: input.acCode,
    AC_NAME: input.acName ?? null,
    VCH_DATE: vchDate,
    NET_AMT: totals.net,
    DISC_AMT: totals.discount,
    TAX_CODE: taxPolicy.taxCode,
    AC_GST_TYPE: taxPolicy.accountGstType,
    TAX_PRC: input.taxRatePct,
    TAX_AMT: totals.tax,
    CGST_TAX: totals.cgst,
    SGST_TAX: totals.sgst,
    IGST_TAX: totals.igst,
    ROF_AMT: 0, // only a typed row 3 (TR_KR_ISU.cs:5014); the web return has none
    TOT_AMT: totals.total,
    MAIN_USER: ctx.mainUser,
    HD_VCH_NO: hdVchNo,
    VCH_TIME: voucherTime,
    EMP_CODE: text(input.empCode).slice(0, 3) || null, // tEmpCode :5112
    // B230: tMobile (TR_KR_ISU.cs:5089), filled from the supplier when it is picked.
    MOBILE: text(input.mobile) || (await supplierMobileTx(tx, input.scope, input.acCode)) || null,
    VCH_DESC: text(input.vchDesc) || null, // tVchDesc :5113
  };
  // TR_KR_ISU's header money (BILL_TOTAL rows 5-9, :5076-5083) and the line totals it copies (LBR_AMT = grid column 28,
  // OTH_AMT = column 16 of MSG_TOT, :5074-5075): Purc_Rtn_Ledr reads both (legs 12/13, Ac_Ledr.cs:527-529).
  const cashAmt = round2(num(input.cashAmt));
  const kasarAmt = round2(num(input.kasar));
  Object.assign(header, {
    LBR_AMT: round2(computed.reduce((sum, line) => sum + line.calc.labour, 0)),
    OTH_AMT: round2(computed.reduce((sum, line) => sum + num(line.in.otherAmount), 0)),
    CASH_AMT: cashAmt,
    CHQ_AMT: chequeAmt,
    CARD_AMT: cardAmt,
    KASAR_AMT: kasarAmt,
    BILL_OS: round2(totals.total - cashAmt - chequeAmt - cardAmt - kasarAmt),
    BANK_AC: input.bankAc ?? null,
    CARD_AC: cardAc || null,
  });
  // B42: the ledger and day book are Purc_Rtn_Ledr / Purc_Rtn_Rojmel over the rows this save writes.
  const facts: PurchaseReturnPostingFacts = {
    key,
    vchType: bookPolicy.vchType,
    bookName: bookPolicy.bookName,
    itmType,
    header,
    lines: detl.map((row) => ({
      srNo: row.SR_NO,
      purcAc: purcAcByItem[text(row.IT_CODE)] ?? '',
      itemName: itemNameByItem[text(row.IT_CODE)] ?? '',
      row,
    })),
    partyMasterName: detl.some((d) => num(d.ITM_AMT) === 0 && num(d.ITM_FINE) !== 0)
      ? await supplierNameTx(tx, input.scope, input.acCode)
      : '',
    purchaseWithLabour: behavior.purchaseWithLabour,
    tradeFine,
    accounts: {
      slot1: controlAc,
      slot2: cashAc,
      slot3: kasarAc,
      slot4: slot4Ac,
      slot5: slot5Ac,
      tax: taxAc,
      tcs: null,
    },
  };
  const ledger = buildPurchaseReturnLedger(facts);
  const roundingResidue = purchaseReturnLedgerResidue({
    total: totals.total,
    tax: totals.tax,
    itemCredit: itmType === 'A' ? lineNetTotal : totals.net,
    discount: totals.discount,
  });

  const taxBase = {
    ...key,
    TRAN_TYPE: 'P',
    BOOK_NAME: bookPolicy.bookName,
    VCH_DATE: vchDate,
    AC_CODE: input.acCode,
    PARTY_NAME: input.acName ?? null,
    // B206: Purc_Rtn_GST copies the pre-discount PR_DATA.NET_AMT beside DISC_AMT (Ac_Tax.cs:242).
    NET_AMT: totals.net,
    DISC_AMT: totals.discount,
    TOT_AMT: totals.total,
    TAX_SIGN: '+',
    TAX_CODE: taxPolicy.taxCode,
  };
  const taxRows: Record<string, unknown>[] =
    totals.tax !== 0 && gstRegister
      ? gstTaxRows(taxBase, taxPolicy, {
          interState: taxPolicy.interState,
          ratePct: input.taxRatePct,
          igst: totals.igst,
          sgst: totals.sgst,
          cgst: totals.cgst,
        })
      : [];
  const mainStock = computed.map((line, index) => ({
    ...key,
    // B230, Purc_Rtn_Stk (Ac_Stock.cs:331): SR_NO 1, ISR_NO the line's SR_NO, KR_NWT/KR_TOUCH/KR_FINE = the line's.
    SR_NO: 1,
    ISR_NO: index + 1,
    KR_NWT: num(line.in.netWt),
    KR_TOUCH: num(line.in.touch),
    KR_FINE: line.calc.fine,
    VCH_DATE: vchDate,
    VCH_TYPE: bookPolicy.vchType,
    BOOK_NAME: bookPolicy.bookName,
    AC_CODE: input.acCode,
    IT_CODE: line.in.itCode,
    TAG_NO: line.in.tagNo || 'N',
    VCH_SRNO: issued.get(index)?.VCH_SRNO ?? 0,
    // Purc_Rtn_Stk copies the line's MAIN_USER (Ac_Stock.cs:331 `A.VCH_TIME,A.MAIN_USER`), the PR_DETL value above.
    MAIN_USER: ctx.mainUser,
    TR_TYPE: 'O',
    ITM_SIGN: '-',
    ITM_QTY: 1,
    ITM_PCS: num(line.in.pcs),
    ITM_GWT: num(line.in.grossWt),
    ITM_NWT: num(line.in.netWt),
    ITM_TOUCH: num(line.in.touch),
    ITM_WEST: num(line.in.westPct),
    ITM_FINE: line.calc.fine,
    ITM_RATE: num(line.in.rate),
    ITM_AMT: line.calc.metal,
    LBR_AMT: line.calc.labour,
    OTH_AMT: num(line.in.otherAmount),
    NET_AMT: line.calc.net,
    // The rest of Purc_Rtn_Stk's row, copied from the PR_DETL line (Ac_Stock.cs:331): the counter, the stock date,
    // labour rate, wastage, design, size and ghat %, with the desktop's literal blanks and zeros.
    STK_DATE: vchDate.toISOString().slice(0, 10),
    TBL_CODE: detl[index]?.TBL_CODE ?? null,
    LBR_RATE: num(detl[index]?.LBR_RATE),
    KR_WEST: num(line.in.westPct),
    ITM_MRP: 0,
    KR_LBR_AMT: 0,
    KR_OTH_AMT: 0,
    KR_COST: 0,
    EMP_CODE: '',
    DESIGN_NO: detl[index]?.DESIGN_NO ?? null,
    ITM_SIZE: text((line.in as any).itmSize).slice(0, 20),
    ITM_DESC: '',
    GHT_PRC: num(line.in.ghtPct),
    ITM_LOT: '',
    ITM_DISC: '0',
  }));

  const dmRows = computed.flatMap((line, index) => {
    const item = String(line.in.itCode ?? '').trim();
    if (!otherDetailItems.has(item)) return [];
    // Ac_Stock.Dm_PrRtn_Detl (Ac_Stock.cs:774-776): one loose-detail diamond movement per
    // eligible PR_DETL line. This is not the PR_IDTL stone grid; the item itself is DM_CODE.
    return [
      {
        ...key,
        MAIN_SRNO: 1,
        SR_NO: index + 1,
        ISR_NO: 1,
        VCH_DATE: vchDate,
        ENTRY_TYPE: 'L',
        BOOK_NAME: bookPolicy.vchType,
        AC_CODE: input.acCode,
        IT_CODE: item,
        DM_CODE: item,
        DM_ORIGIN: '',
        DM_REMARK: '',
        DM_SIZE: '',
        DM_COLOR: '',
        DM_LOT_NO: '',
        DM_PCS: num(line.in.pcs),
        DM_WT: num(line.in.grossWt),
        DM_SIGN: '-',
        DM_RATE: num(line.in.rate),
        DM_AMT: line.calc.metal,
        EMP_CODE: '',
        TAG_NO: 'N',
        VCH_SRNO: 0,
        MAIN_IT_CODE: item,
        INOUT_TYPE: 'O',
        // The desktop copies A.TBL_CODE from PR_DETL, so mirror that stored value exactly.
        TBL_CODE: text(line.in.tblCode).slice(0, 3) || null,
      },
    ];
  });

  const rojmelRows = buildPurchaseReturnDayBook(facts);

  // TR_KR_ISU uses a hidden voucher series and TEMP_BOOK_DATA exactly like Purchase. The return writer
  // allocated HD_VCH_NO but never persisted its identity, so document/day-book joins could not resolve it.
  await insertRowTx(tx, 'TEMP_BOOK_DATA', tenantId, {
    CO_CODE: input.scope.coCode,
    LC_CODE: input.scope.lcCode,
    CO_BOOK: key.CO_BOOK,
    VCH_NO: hdVchNo,
    BOOK_NAME: bookPolicy.bookName,
  });

  await postVoucherTx(tx, tenantId, {
    ledger: { table: 'AC_DATA', lines: ledger },
    bookName: bookPolicy.bookName,
    desktopRoundingResidue: roundingResidue,
    writes: [
      { table: 'PR_DATA', rows: [header] },
      { table: 'PR_DETL', rows: detl },
      { table: 'MAIN_STOCK', rows: mainStock },
      ...(dmRows.length ? [{ table: 'DM_DATA', rows: dmRows }] : []),
      ...(taxRows.length ? [{ table: 'TAX_DATA', rows: taxRows }] : []),
      ...(rojmelRows.length ? [{ table: 'ROJ_MEL_DATA', rows: rojmelRows }] : []),
    ],
  });
  return { vchNo, totals };
}

/** The complete voucher key of a purchase return in its session scope. */
export function purchaseReturnKey(scope: VoucherScope, vchNo: number): VoucherKey {
  return keyOf(scope, vchNo);
}

/**
 * The body of POST and PUT /purchase-returns as writer input. Company, location, year, book and the acting
 * user come from the session, never from the body.
 */
export function purchaseReturnInputFromBody(
  scope: VoucherScope,
  mainUser: string,
  body: unknown,
): PurchaseReturnInput {
  const b = (body ?? {}) as Record<string, unknown>;
  const amount = (value: unknown): number | undefined =>
    value != null ? Number(value) : undefined;
  const textOf = (value: unknown): string | undefined =>
    value == null ? undefined : String(value);
  return {
    scope,
    acCode: String(b.acCode ?? ''),
    acName: textOf(b.acName),
    billNo: textOf(b.billNo),
    origVchNo: b.origVchNo as string | number | undefined,
    origBook: textOf(b.origBook),
    origYear: textOf(b.origYear),
    vchDate: textOf(b.vchDate),
    mainUser,
    discountAmount: amount(b.discountAmount),
    taxRatePct: b.taxRatePct as number,
    taxCode: textOf(b.taxCode),
    interState: !!b.interState,
    cashAmt: amount(b.cashAmt),
    chequeAmt: amount(b.chequeAmt),
    cardAmt: amount(b.cardAmt),
    upiAmt: amount(b.upiAmt),
    kasar: amount(b.kasar),
    cashAc: textOf(b.cashAc),
    bankAc: textOf(b.bankAc),
    cardAc: textOf(b.cardAc),
    kasarAc: textOf(b.kasarAc),
    empCode: textOf(b.empCode),
    vchDesc: textOf(b.vchDesc),
    mobile: textOf(b.mobile),
  };
}
