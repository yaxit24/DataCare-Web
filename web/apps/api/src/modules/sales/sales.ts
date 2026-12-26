import { valueOldGoldLine } from './oldGoldValuation.js';
import { walkLiteMrpLinesTx } from './saleLiteMrp.js';
import { effectiveLabourRate, legacyLabourModeFor } from '../shared/labourDesktop.js';
import {
  averageTouchByItemTx,
  billProfit,
  billProfitEdition,
  billProfitEnabledTx,
  todaySaleRateTx,
} from './billProfit.js';
import { withTxBudget } from '../shared/txBudget.js';
import { DESKTOP_MESSAGES } from '../shared/desktopMessages.js';
import { recordFieldChangesTx } from '../vouchers/fieldAudit.js';
import { assertVoucherVersionTx, versionKeyOf, voucherVersionTx } from '../vouchers/version.js';
import { formatVoucherNo, nextVoucherNoTx, type VoucherScope } from '../vouchers/numbering.js';
import { assertCompanyTypeAndYearTx } from '../shared/saveGuards.js';
import { businessNow, voucherDate as voucherDay } from '../shared/businessClock.js';
import {
  deleteVoucherWriteSetTx,
  nextHiddenVoucherNoTx,
  persistedVoucherHeaderTx,
  voucherTimestamp,
} from '../vouchers/lifecycle.js';
import { issueTagTx, restoreTagTx, TagNotAvailableError } from '../stock/stock.js';
import {
  assertVoucherBalanced,
  assertPeriodOpen,
  insertRowTx,
  postVoucherTx,
  reverseVoucherTx,
  type LedgerLine,
} from '../posting/posting.js';
import {
  metalAmount,
  labourCharge,
  saleLineLabourAmount,
  lineNet as calcLineNet,
  billTotals,
  toIsoDate,
  type LabourType,
  type BillTotals,
  lineTotalDesktop,
  effectiveSaleRateWith,
  saleAmountBasis,
  saleItemAmount,
  saleItemAmountRounded,
  percentageLabourRate,
  roundSaleLineAmount,
  dotNetRoundDouble,
  saleDiscountFromPct,
  type LabourBasisRule,
} from '@datacare/core';
import { resolveTaxPolicyTx } from '../shared/taxPolicy.js';
import { voucherRemarkWritesTx } from '../shared/voucherRemark.js';
import { saleDiamondRowsTx } from './saleDiamondRows.js';
import { resolveSaleCreditNotesTx, savedCreditNoteRowsTx } from './saleCreditNotes.js';
import {
  assertSaleItemTypesTx,
  assertSalePanTx,
  assertSaleRowsKept,
  storedSaleLinesTx,
  type SaleEntryRights,
} from './saleEntryGuards.js';
import { resolveSaleItemMastersTx } from './saleItemMasters.js';
import { assertNoLinkedReturnTx, linkedReturnGuardTx } from '../shared/linkedReturns.js';
import {
  assertSaleItemCodes,
  assertSaleSaveChecksTx,
  assertSettlementAccountsTx,
} from './saleSaveChecks.js';
import {
  postedSaleLine,
  saleLineBasis,
  saleLineBasisQuantity,
  saleLineTotals,
  withSaleGhat,
} from './saleLinePosting.js';
import { oldMetalHeaderTotals } from '@datacare/core';
import {
  checkSaleOrdersTx,
  resolveSaleTenders,
  savedSaleOrderRowsTx,
  saleTenderWrites,
  settleEditedHeader,
  stoneRowsFor,
  type SaleResidualInput,
} from './saleResiduals.js';
import { getSale } from './saleRead.js';
import { saleKarigarNetWt } from './saleKarigarWeight.js';
import { isWalkInAccount } from '../masters/walkInParty.js';
import { saleStockFactsTx, saleStockSet } from './saleStockRows.js';
import { issueLoosePiecesTx, saleLineTag } from './saleLoosePieces.js';
export { getSale };
import { fineWt } from '../shared/fine.js';
import {
  optionalBookAccountTx,
  resolveBookAccountTx,
  resolveBookPolicyTx,
} from '../shared/bookPolicy.js';
import {
  assertCounterCodes,
  assertHallmarkWeights,
  resolveCounterStockPolicyTx,
} from '../shared/counterStockPolicy.js';
import { resolveRoundingPolicyTx } from '../shared/roundingPolicyLoader.js';
import type { RoundingPolicy } from '../shared/roundingPolicy.js';
import {
  generatedLabourRate,
  resolveSettingsBehaviorTx,
  saleAmountBase,
  stockMovementWeights,
  type LineAmountType,
} from '../shared/settingsBehavior.js';
import { partyCashReceivedTx } from '../finance/finance.js';
import { tenderThresholdDecision } from '../finance/tender.js';
import type { LineLeg } from '../posting/lineLegs.js';
import { clearedSaleLegsTx, restoreSaleClearingTx } from './saleBankClearing.js';
import { SALE_LEG, buildSaleLedger, saleRoundingBound, saleRoundingResidue } from './saleLedger.js';
import { saleTaxAccountTx, typedSaleTax } from './saleTaxAccounts.js';
import { saleHallmarkTx } from './saleHallmark.js';
import { buildSaleFineLedger, salePostingRows } from './salePosting.js';

export { SALE_LEG, buildSaleLedger, buildSaleFineLedger, saleRoundingResidue };
import { deleteLinkedPurchasesForSaleTx } from '../purchase/linkedPurchase.js';
import {
  linkedCashPartyRefusal,
  linkedSaleCashAmount,
  type LinkedOldMetal,
  type LinkedSaleHook,
} from './linkedOldMetal.js';
import {
  consumeSaleReferencesTx,
  lockApprovalSaleReferencesTx,
  type LockedApprovalSaleSource,
} from './approvalSaleReferences.js';

export class SaleValidationError extends Error {
  constructor(msg: string) {
    super(msg);
    this.name = 'SaleValidationError';
  }
}

/**
 * The bill's GST rate is multiplied into the totals (`billTotals`).
 *
 * A request without it used to reach decimal.js as `undefined`. The result was an HTTP 500
 * "[DecimalError] Invalid argument: undefined" rather than a validation error
 * (PARITY-EVALUATION-2026-09-28 §5c, `POST /sales-returns` with no `taxRatePct`).
 */
export function assertSaleTaxRate(taxRatePct: unknown): void {
  const value = typeof taxRatePct === 'string' ? Number(taxRatePct.trim()) : taxRatePct;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new SaleValidationError(
      `taxRatePct must be a non-negative number: ${String(taxRatePct)}`,
    );
  }
}

/** The labour types `labourCharge` implements (`@datacare/core` LabourType). */
const SALE_LABOUR_TYPES: ReadonlySet<string> = new Set<LabourType>([
  'per_gram',
  'per_piece',
  'percentage',
  'fixed',
]);

export interface SaleLineInput {
  /** WP-26: the line's stone rows (SL_IDTL) as `getSale` returned them; written back unchanged. */
  stones?: Record<string, unknown>[];
  /**
   * U209: `stones` is the line's stone grid as the operator left it (TR_SALE.cs:15546-15600 writes the grid), so an empty
   * list writes no SL_IDTL row instead of the tag's BAR_IDTL rows.
   */
  stonesTyped?: boolean;
  // ---- Return-line costing (SL_DETL_RTN) --------------------------------------------------------
  // TR_SALE_RTN.cs carries the item's full costing basis onto the return row so a re-issue of the same
  // tag can be priced from something. Declared on the shared line input because the return path reuses it.
  oldSrNo?: number; // OLD_SRNO — the sale line this return reverses
  otherWt?: number; // ITM_OTH_WT
  itType?: string; // IT_TYPE
  dataTransfer?: string; // DATA_TRFR
  margin?: number; // ITM_MARGIN
  tagSrNo?: number; // TAG_SRNO
  tagType?: string; // TAG_TYPE
  tagLabourPct?: number; // TAG_LBR_PRC
  tagLabourRate?: number; // TAG_LBR_RATE
  tagLabourAmount?: number; // TAG_LBR_AMT
  tagOtherAmount?: number; // TAG_OTH_AMT
  itCode: string;
  tagNo?: string; // tagged item -> issued from stock on save, restored on delete
  vchSrno?: number; // persisted BAR_DETL tag-instance identity
  ordNo?: string;
  ordYrcd?: string;
  ordDbcd?: string;
  ordSrno?: number;
  isuNo?: string;
  isuYrcd?: string;
  isuDbcd?: string;
  isuSrno?: number;
  pcs?: number;
  grossWt?: number;
  netWt?: number;
  touch?: number;
  ghtWt?: number;
  westPct?: number;
  fineWt?: number;
  metal?: 'G' | 'S'; // server validates against ITEM_MAST.IT_TYPE for unfixed metal posting
  rate?: number; // metal rate (per fine unit)
  metalAmount?: number; // precomputed metal amount (overrides fineWt*rate)
  labourType?: LabourType;
  labourBasis?: string; // LBR_TYPE, grid column 25: G / N / K / P (saleLinePosting.ts saleLineBasis)
  labourRate?: number;
  labourPct?: number;
  labourFixed?: number;
  otherAmount?: number;
  huid?: string; // hallmark unique id (TR_SALE_HM) -> SL_DETL.HM_ID
  designNo?: string; // SL_DETL.DESIGN_NO
  itmSize?: string; // SL_DETL.ITM_SIZE
  lessWt?: number; // SL_DETL.ITM_OTH_WT (loss/other weight)
  tblCode?: string; // SL_DETL.TBL_CODE (counter)
  mrp?: number; // SL_DETL.ITM_MRP
  mrpPriced?: boolean; // B265: set by saleLiteMrp.ts, never by the request
  bagWt?: number;
  tagGrossWt?: number;
  tagNetWt?: number;
  ghtPct?: number;
  style?: string;
  itemLot?: string;
  remark?: string;
  discountPct?: number;
  discountAmount?: number;
  ghatAmount?: number;
  /** SL_DETL.TAX_PRC, the line grid's own Tax% cell (TR_SALE.cs:15437); 0 when not typed. */
  taxPct?: number;
  /**
   * U209: grid cells 35 Tot Amt and 37 Net Amt (TR_SALE.cs:15436-15438), read only on a line with its own Tax%. Tot Amt
   * is then the tax-inclusive total the cell holds (it may be typed, :9487-9496), and Net Amt, when absent, the reversal
   * `saleLineTaxNet` (CommPassTotal :11614). The bill's NET_AMT sums column 37 (:19192).
   */
  totAmt?: number;
  netAmt?: number;
  rateWith?: string;
  rateType?: string;
  tagCost?: number;
  karigarNetWt?: number;
  karigarTouch?: number;
  karigarWestPct?: number;
  karigarFine?: number;
  karigarName?: string;
  employeeCode?: string;
  prCode?: string;
  orderTagStockAdd?: string;
  designImageId?: string;
  hallmarkId2?: string;
  hallmarkId3?: string;
  hallmarkId4?: string;
  hallmarkIdWt?: number;
  hallmarkId2Wt?: number;
  hallmarkId3Wt?: number;
  hallmarkId4Wt?: number;
  hallmarkCharge?: number; // SL_DETL.HM_AMT, the line's HmAmt cell (TR_SALE_HM.cs:11264)
}

export interface SaleInput extends SaleResidualInput {
  scope: VoucherScope; // tenantId, coCode, lcCode, coYear, coBook
  mainUser?: string; // authenticated user; persisted and preserved by edit
  entryRights?: SaleEntryRights; // the sale routes' own: the checks of a typed bill (saleEntryGuards.ts)
  acCode: string; // customer account (required)
  acName?: string;
  billNo?: string;
  vchDate?: Date | string;
  discountAmount?: number;
  discountPct?: number;
  taxRatePct: number;
  taxAmount?: number; // SAL-497: the tax rupees typed over (TR_SALE.cs:18962-18967)
  taxCode?: string;
  interState: boolean; // checked against server-derived AC_MAST.AC_GST_TYPE; never authoritative
  rateUnfix?: boolean; // SL_DATA.RATE_UNFIX; suppresses normal money legs and posts desktop fine leg 38
  salesAc?: string; // sales income ledger (default 'SALES')
  taxAc?: string; // GST output ledger (default 'GST')
  roundAc?: string; // round-off ledger (default 'ROUNDOFF')
  // Sales-Order advance consumed into this bill (P0-3): applies (part of) an order's advance as settlement.
  orderRef?: { ordNo: string | number; adjustAmt?: number; ordBook?: string };
  crDays?: number; // credit days (SL_DATA.CR_DAYS)
  empCode?: string; // salesperson (SL_DATA.EMP_CODE)
  // Hallmark charge (TR_SALE_HM): a separate hallmarking fee billed on the invoice + its own GST.
  hallmarkAmount?: number; // HM_AMT — total hallmark charge (0/absent for a normal sale)
  hmChargeAc?: string; // hallmark-income ledger (default 'HMCHRG')
  hmTaxPct?: number; // GST% on the hallmark charge (defaults to the bill taxRatePct)
  hmTaxCode?: string; // HM_TAX_CODE: the hallmark tax by its code (saleHallmark.ts)
  hallmarkForm?: boolean; // U25: the Hallmark Sale screen's save (TR_SALE_HM): no IT_DISC_AMT spread
  // Settlement adjustments (desktop totals panel): TCS collected on the bill + Kasar round-off/write-off.
  tcsAmount?: number;
  tcsPct?: number;
  tcsAc?: string; // TCS collected (Cr TCS-payable, billed to customer); default ac 'TCS'
  tcsCode?: string;
  tdsCode?: string;
  tdsPct?: number;
  tdsAmount?: number;
  /**
   * SL_DATA.ROF_AMT: the round-off the operator types in the totals grid's row 4 when SL_TDS_TAX is not 'Y'
   * (TR_SALE.cs:15044-15051). It enters the bill total before its rounding (:19047) and posts as leg 35. 0 / absent
   * is the usual case: the bill total's own rounding is then posted nowhere (owner decision 1B, 2026-11-27).
   */
  roundOffAmount?: number;
  kasarAmount?: number;
  kasarAc?: string; // Kasar write-off (Dr KASAR), reduces the customer's outstanding; default 'KASAR'
  // Point-of-sale settlement (desktop SL_DATA: CASH_AMT/CARD_AMT/UPI_AMT/CHQ_AMT/OLD_GL_AMT/BILL_OS).
  cashAmt?: number;
  cardAmt?: number;
  upiAmt?: number;
  chequeAmt?: number;
  cashAc?: string; // default 'CASH'
  bankAc?: string; // cheque bank account; default 'BANK' for ledger routing
  cardAc?: string;
  chequeNo?: string;
  bankName?: string;
  cardCommissionAmount?: number;
  cashPaid?: number;
  currentAdjustmentAmount?: number;
  schemeAc?: string;
  schemeAmount?: number;
  pointValue?: number;
  address1?: string;
  address2?: string;
  address3?: string;
  city?: string;
  mobile?: string;
  issueNo?: string;
  issueYear?: string;
  issueBook?: string;
  description?: string;
  ornamentIssued?: boolean;
  oldGoldAc?: string; // default 'OLDGOLD'
  oldGold?: {
    metal?: 'G' | 'S';
    itCode?: string;
    description?: string;
    pcs?: number;
    grossWt?: number;
    otherWt?: number;
    netWt?: number;
    touch?: number;
    conversionPct?: number;
    conversionWt?: number;
    rate?: number;
    rateType?: string;
    amount: number;
    /** SL_PR_DETL.IT_TYPE as stored (G, S, P, ...); defaults to `metal` (WP-26). */
    itType?: string;
    /** SL_PR_DETL.PR_COST, carried unchanged (TR_SALE.cs:15665). */
    prCost?: number;
  }[];
}

type VoucherKey = {
  CO_CODE: string;
  LC_CODE: string;
  CO_YEAR: string;
  CO_BOOK: string;
  VCH_NO: string;
};

const num = (v: unknown): number => (v == null ? 0 : Number(v));
/** A line's share of a header amount by NET_AMT (TR_SALE.cs:16151, :16181), or undefined when either is 0. */
const lineShare = (lineNet: number, amount: number, net: number): number | undefined =>
  amount && net ? dotNetRoundDouble((lineNet * amount) / net, 2) : undefined;
const round3s = (n: number): number => Math.round((n + 1e-9) * 1000) / 1000;
const round2s = (n: number): number => Math.round((n + 1e-9) * 100) / 100;

/** Resolve a line's fine weight: explicit fineWt, else desktop (Net+Ght)×(Touch+West%)/100. */
export function lineFine(line: SaleLineInput): number {
  if (line.fineWt != null) return Number(line.fineWt);
  return fineWt(line.netWt, line.ghtWt, line.touch, line.westPct);
}

/** Compute a line's fine/metal/labour/net amounts (pure). */
export function computeLine(
  line: SaleLineInput,
  policy?: RoundingPolicy,
  amountType: LineAmountType = '',
  /** CO_SET_NEW.LBR_WITH_GHT; defaults to the desktop's blank default of true. */
  labourWithGhat: boolean = true,
  /** A percentage line's LBR_TYPE basis (TR_SALE.cs:9135 a new row takes CO_SET.LBR_TYPE) and whose switch reads it. */
  labourBasis: { basis?: string; rule?: LabourBasisRule } = {},
): {
  fine: number;
  metal: number;
  labour: number;
  net: number;
  /** LBR_RATE derived from LBR_PRC on a percentage line (TR_SALE.cs:11021); undefined otherwise. */
  labourRate?: number;
} {
  if (labourBasis.rule === 'sale') line = withSaleGhat(line);
  const fine = lineFine(line);
  const rate =
    line.rate == null ? undefined : policy ? policy.roundItemRate(line.rate) : Number(line.rate);
  // Legacy and Sales Return pricing; `amountType === ''` (no CO_SET resolved) keeps the fine basis (saleAmountBase).
  const metal = (() => {
    if (line.metalAmount != null) return Number(line.metalAmount);
    if (amountType === '') {
      const legacyBase = saleAmountBase({ ...line, fineWt: fine }, '');
      return legacyBase > 0 && rate != null ? metalAmount(legacyBase, rate) : 0;
    }
    const basis = saleAmountBasis(
      { ...line, fineWt: fine },
      effectiveSaleRateWith(line.rateWith, amountType),
      line.rateType,
    );
    return basis.quantity > 0 && rate != null ? saleItemAmount(basis, rate) : 0;
  })();
  // An unknown type used to reach labourCharge's exhaustive switch and fail as a TypeError (HTTP 500,
  // PARITY-EVALUATION-2026-09-28 §5c). It is an input error, so it is refused as one.
  if (line.labourType && !SALE_LABOUR_TYPES.has(line.labourType)) {
    throw new SaleValidationError(
      `labourType must be one of ${[...SALE_LABOUR_TYPES].join(', ')}: ${String(line.labourType)}`,
    );
  }
  // The Sale posts the ONE shared Sale line, the function the page preview runs too (saleLinePosting.ts).
  if (policy && amountType !== '' && labourBasis.rule !== 'saleReturn') {
    const rw = effectiveSaleRateWith(line.rateWith, amountType);
    return postedSaleLine(line, fine, rate ?? 0, rw, labourBasis.basis, policy, labourWithGhat);
  }
  // Sales Return and legacy callers: LBR_AMT is ONE Math.Round at the line precision (TR_SALE.cs:11100-11127).
  const labourOf = (type: LabourType, input: Parameters<typeof labourCharge>[1]): number =>
    policy ? saleLineLabourAmount(type, input, policy) : labourCharge(type, input);
  const labour = line.labourType
    ? labourOf(line.labourType, {
        netWt: line.netWt,
        grossWt: line.grossWt,
        pcs: line.pcs,
        rate: line.labourRate,
        pct: line.labourPct,
        itemRate: rate, // a percentage is LBR_PRC of the ITEM RATE x LBR_TYPE basis (TR_SALE.cs:11021, :11084-11127)
        basis: labourBasis.basis,
        basisRule: labourBasis.rule,
        fixed: line.labourFixed,
        // P4: (net + ghat) x rate; ghat dropped only when LBR_WITH_GHT = 'N' (TR_SALE.cs:11112-11123).
        ghatWt: line.ghtWt,
        withGhat: labourWithGhat,
      })
    : 0;
  const pctLine = line.labourType === 'percentage';
  const labourRate = pctLine
    ? (line.labourRate ?? percentageLabourRate(rate, line.labourPct, policy))
    : undefined;
  // Line components round at the return policy's whole rupee (TR_SALE_RTN.cs); TOT_AMT_ROF is for bill totals only.
  const roundAmount = (v: number): number => (policy ? roundSaleLineAmount(v, policy) : v);
  const metalRounded = (() => {
    if (!policy || line.metalAmount != null || amountType === '' || rate == null)
      return roundAmount(metal);
    const basis = saleAmountBasis(
      { ...line, fineWt: fine },
      effectiveSaleRateWith(line.rateWith, amountType),
      line.rateType,
    );
    return basis.quantity > 0 ? saleItemAmountRounded(basis, rate, policy) : roundAmount(metal);
  })();
  const labourRounded = roundAmount(labour);
  // NET_AMT is the 2 dp sum, not re-rounded (TR_SALE.cs:11548/:11570; oracle total.stone 66863.50).
  const net = calcLineNet({ metal: metalRounded, labour: labourRounded, other: line.otherAmount });
  return { fine, metal: metalRounded, labour: labourRounded, net, labourRate };
}

/** Allocate the bill taxable across distinct per-group income accounts, proportional to each group's
 *  line-net share; the last account absorbs the rounding remainder so Σ legs == taxable exactly. */
export function buildIncomeLegs(
  items: { net: number; ac: string }[],
  taxable: number,
  lineNetTotal: number,
): { ac: string; amount: number }[] {
  const R2 = (x: number): number => Math.round((x + 1e-9) * 100) / 100;
  const byAc = new Map<string, number>();
  for (const it of items) byAc.set(it.ac, R2((byAc.get(it.ac) ?? 0) + it.net));
  const acs = [...byAc.keys()];
  // Every item carries a resolved income account (writer resolves salesAc fail-closed, per-group
  // SALE_AC falls back to it), so acs is never empty here; guard the invariant rather than a literal.
  if (acs.length <= 1) {
    const only = acs[0];
    if (!only) throw new SaleValidationError('sale income account could not be resolved');
    return [{ ac: only, amount: R2(taxable) }];
  }
  const legs: { ac: string; amount: number }[] = [];
  let allocated = 0;
  for (let i = 0; i < acs.length; i++) {
    const ac = acs[i] as string;
    const amount =
      i === acs.length - 1
        ? R2(taxable - allocated)
        : lineNetTotal > 0
          ? R2((taxable * (byAc.get(ac) as number)) / lineNetTotal)
          : 0;
    if (i < acs.length - 1) allocated = R2(allocated + amount);
    legs.push({ ac, amount });
  }
  return legs;
}

function keyOf(s: VoucherScope, vchNo: number | string): VoucherKey {
  return {
    CO_CODE: s.coCode,
    LC_CODE: s.lcCode,
    CO_YEAR: s.coYear ?? '',
    CO_BOOK: s.coBook ?? 'SAL',
    VCH_NO: formatVoucherNo(vchNo),
  };
}

export interface SaleResult {
  vchNo: number;
  totals: BillTotals;
  /**
   * Voucher margin, present only when `CO_SET_NEW.BILL_PROFIT` is on. Four desktop forms show this and the
   * web had none. Absent rather than zero when the setting is off, so a caller cannot mistake "hidden" for
   * "no margin".
   */
  billProfit?: { total: number; lines: { basis: string; cost: number; profit: number }[] };
  /** The linked URD purchases written with this save (linkedOldPurchaseSale.ts). */
  linkedOldPurchases?: LinkedOldMetal['purchases'];
}

/**
 * Create a sale end-to-end in ONE transaction (Req 10): allocate voucher no, issue each tag
 * (double-issue-guarded), compute GST split + bill totals, then post the balanced ledger plus
 * SL_DATA/SL_DETL/SL_IDTL. Any failure rolls the whole sale back.
 */
interface WriteSaleContext {
  vchNo: number;
  hdVchNo: string;
  mainUser: string;
  persistedClock?: unknown;
  isEdit: boolean;
  /** True only for desktop TR_SALE persisted quotation books (BOOK_DATA.MAIN_BOOK='SL QUOT'). */
  quoteMode?: boolean;
  /** Persisted header read back before the rewrite, for the USER_DATA per-field edit audit. */
  persistedHeader?: Record<string, unknown>;
  /** User performing the edit (desktop NEW_USER); the original stays in MAIN_USER/USER_NAME. */
  editingUser?: string | null;
  /** Old Gold / Old Silver of the linked URD purchases, read back from the stored purchases (linkedOldPurchaseSale.ts). */
  linkedOldMetal?: LinkedOldMetal;
  /** The edited sale's own order-advance rows, read before they are replaced (B264). */
  savedOrders?: Awaited<ReturnType<typeof savedSaleOrderRowsTx>>;
  savedCreditNotes?: Awaited<ReturnType<typeof savedCreditNoteRowsTx>>;
  savedLines?: Awaited<ReturnType<typeof storedSaleLinesTx>>;
}

export function completeSaleScope(
  scope: VoucherScope,
): asserts scope is VoucherScope & { coYear: string; coBook: string } {
  if (!scope.tenantId || !scope.coCode || !scope.lcCode || !scope.coYear || !scope.coBook) {
    throw new SaleValidationError(
      'sale requires tenant, company, location, fiscal year, and configured book',
    );
  }
}

async function configuredSaleBookNameTx(
  tx: any,
  scope: VoucherScope & { coBook: string },
): Promise<string> {
  const rows: Array<{ BOOK_NAME: unknown }> = await tx.$queryRawUnsafe(
    `SELECT "BOOK_NAME" FROM "BOOK_DATA"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_BOOK"=$4
        AND coalesce(nullif(btrim("CUR_USE"::text),''),'Y') <> 'N'
      ORDER BY row_id`,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
    scope.coBook,
  );
  if (rows.length !== 1) {
    throw new SaleValidationError(`sale book configuration is ambiguous: ${scope.coBook}`);
  }
  return String(rows[0]?.BOOK_NAME ?? '').trim();
}

/**
 * BOOK_DATA.BOOK_TYPE ('T' tax invoice, 'M' estimate; Sales_GST reads it, Ac_Tax.cs:92-98) and ITM_TYPE ('A' posts
 * the item side per line, Ac_Ledr.cs:90-92) of the sale book.
 */
async function saleBookTypesTx(
  tx: any,
  scope: CompleteSaleScope,
): Promise<{ bookType: string; itmType: string }> {
  const rows: Array<{ BOOK_TYPE: unknown; ITM_TYPE: unknown }> = await tx.$queryRawUnsafe(
    `SELECT "BOOK_TYPE","ITM_TYPE" FROM "BOOK_DATA"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_BOOK"=$4
        AND coalesce(nullif(btrim("CUR_USE"::text),''),'Y') <> 'N'
      ORDER BY row_id`,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
    scope.coBook,
  );
  return {
    bookType: text(rows[0]?.BOOK_TYPE).toUpperCase(),
    itmType: text(rows[0]?.ITM_TYPE).toUpperCase(),
  };
}

async function salesMainBookTx(tx: any, scope: CompleteSaleScope): Promise<string> {
  const rows: Array<{ MAIN_BOOK: unknown }> = await tx.$queryRawUnsafe(
    `SELECT "MAIN_BOOK" FROM "BOOK_DATA"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_BOOK"=$4
        AND coalesce(nullif(btrim("CUR_USE"::text),''),'Y') <> 'N'
      ORDER BY row_id`,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
    scope.coBook,
  );
  if (rows.length !== 1) {
    throw new SaleValidationError(`sale book configuration is ambiguous: ${scope.coBook}`);
  }
  return text(rows[0]?.MAIN_BOOK).toUpperCase();
}

async function assertSalesMainBookTx(
  tx: any,
  scope: CompleteSaleScope,
  expectedMainBook: string,
  label: string,
): Promise<void> {
  const mainBook = await salesMainBookTx(tx, scope);
  if (mainBook !== expectedMainBook.toUpperCase()) {
    throw new SaleValidationError(
      `${label} requires BOOK_DATA.MAIN_BOOK='${expectedMainBook}' for book ${scope.coBook}`,
    );
  }
}

/**
 * Desktop TR_SALE write core. Main numbering is MAX(SL_DATA.VCH_NO)+1 by company/location/year/book
 * (TR_SALE.cs:15139); hidden numbering is allocated separately from TEMP_BOOK_DATA without year
 * (TR_SALE.cs:14209,15151). Edits call this after removing the prior write set in the same tx.
 */
async function writeSaleTx(
  tx: any,
  input: SaleInput,
  lines: SaleLineInput[],
  ctx: WriteSaleContext,
): Promise<SaleResult> {
  assertSaleItemCodes(lines ?? []); // TR_SALE.cs:14848-14852 (NextDm), before the party check
  if (!input.acCode) throw new SaleValidationError('Please Insert Party and try'); // TR_SALE.cs:15076-15081
  if (!lines || lines.length === 0)
    throw new SaleValidationError('Please Insert Item Value Nat Amount  = 0 and try'); // TR_SALE.cs:15090-15094, U100
  assertSaleTaxRate(input.taxRatePct);
  input = resolveSaleTenders(input, (msg) => new SaleValidationError(msg)); // WP-26 D1, D2, G8a
  completeSaleScope(input.scope);

  // N59/G165: the income account is the book's slot-1 sale-income account (resolved below, once the
  // book policy is known). An explicit request account always wins; it fails closed when needed.
  let salesAc = input.salesAc ?? '';
  // Tax account authority is the tax policy (TAX_MAST.TAX_AC). It stays a literal fallback for now
  // because a web-only provisioning gap (TAX_MAST rows at SR_NO 1, code lookup pins SR_NO 0) can leave
  // the policy account null while tax is still charged by rate — removing it needs that gap closed
  // first, which is out of scope here. Tracked in the posting-account-literals REMAINING ledger.
  const fallbackTaxAc = input.taxAc ?? 'GST';
  const requestedRoundAc = input.roundAc;

  const tenantId = input.scope.tenantId;
  const vchNo = ctx.vchNo;
  const key = keyOf(input.scope, vchNo);
  const actualMainBook = await salesMainBookTx(tx, input.scope as CompleteSaleScope);
  const isSalesQuotation = actualMainBook === 'SL QUOT';
  if (ctx.quoteMode && !isSalesQuotation) {
    throw new SaleValidationError(
      `sales quotation requires BOOK_DATA.MAIN_BOOK='SL QUOT' for book ${input.scope.coBook}`,
    );
  }
  if (isSalesQuotation && !ctx.quoteMode) {
    throw new SaleValidationError(
      `book ${input.scope.coBook} is SL QUOT; use the sales quotation workflow`,
    );
  }
  // B157: a Sales row on a Lite company saves as the walked desktop row: its hidden cells blank and a hidden MRP in
  // the labour (saleLiteMrp.ts). Hallmark Sale (TR_SALE_HM) and Sales Quotation are not walked here.
  lines = lines.map(({ mrpPriced: _sent, ...line }) => saleLineTag(line)); // only the walk sets it (B265)
  if (!isSalesQuotation && !input.hallmarkForm)
    lines = await walkLiteMrpLinesTx(tx, input.scope, lines, input.edition);
  const approvalSources = isSalesQuotation
    ? []
    : await lockApprovalSaleReferencesTx(
        tx,
        input.scope as CompleteSaleScope,
        input.acCode,
        lines,
        SaleValidationError,
      );
  const bookPolicy = await resolveBookPolicyTx(
    tx,
    input.scope,
    isSalesQuotation ? 'SALES QUOTATION' : 'SALES',
  );
  const roundingPolicy = await resolveRoundingPolicyTx(tx, input.scope);

  // Resolve the sale-income account now the book is known: explicit request wins, else BOOK_DETL
  // slot 1. A posting sale fails closed when the slot is missing; a quotation never posts a ledger,
  // so it tolerates an unconfigured book and keeps a non-empty placeholder for its income preview.
  if (!salesAc) {
    if (isSalesQuotation) {
      salesAc = await resolveBookAccountTx(tx, input.scope, bookPolicy, 1).catch(() => 'SALES');
    } else {
      salesAc = await resolveBookAccountTx(tx, input.scope, bookPolicy, 1);
    }
  }

  // TR_PURC.cs:12868 — counter code is mandatory only when CO_SET_NEW.COUNTER_STK='Y'; the flag is read
  // server-side per transaction, never from the request.
  const counterPolicy = await resolveCounterStockPolicyTx(tx, {
    tenantId: input.scope.tenantId,
    coCode: input.scope.coCode,
  });
  assertCounterCodes(
    counterPolicy,
    lines.map((l) => ({ itCode: l.itCode, tblCode: l.tblCode })),
  );
  // A filled hallmark ID must carry a weight.
  for (const l of lines) assertHallmarkWeights(l);
  const behavior = await resolveSettingsBehaviorTx(tx, input.scope);
  const saleFlagRows: Array<{ SL_TDS_TAX: unknown; OS_BILL_ORNA_ISU: unknown }> =
    await tx.$queryRawUnsafe(
      `SELECT "SL_TDS_TAX","OS_BILL_ORNA_ISU" FROM "CO_SET_NEW"
        WHERE tenant_id=$1 AND "CO_CODE"::text=$2::text`,
      tenantId,
      input.scope.coCode,
    );
  if (saleFlagRows.length > 1) {
    throw new SaleValidationError(`sale settings are ambiguous for company ${input.scope.coCode}`);
  }
  const tdsEnabled = text(saleFlagRows[0]?.SL_TDS_TAX).toUpperCase() === 'Y';
  // MS_OPNCOMP.cs:1144-1147 defaults blank OS_BILL_ORNA_ISU to Y.
  const osBillOrnamentIssue =
    (text(saleFlagRows[0]?.OS_BILL_ORNA_ISU).toUpperCase() || 'Y') === 'Y';
  // G12 / TR_SALE.cs:15028: a sale bill refuses to save without a salesperson when the company sets
  // CO_SET.EMP_CODE_MANDATORY='Y'. The other writers already enforce this (eBillWriter.ts:745,
  // locationAmount.ts:227); the sale writer did not. A quotation is not a bill, so it is exempt — the
  // desktop runs this guard in the bill save path only.
  if (!isSalesQuotation) {
    const empRows: Array<{ EMP_CODE_MANDATORY: unknown }> = await tx.$queryRawUnsafe(
      `SELECT "EMP_CODE_MANDATORY" FROM "CO_SET" WHERE tenant_id=$1 AND "CO_CODE"::text=$2::text`,
      tenantId,
      input.scope.coCode,
    );
    const employeeMandatory = text(empRows[0]?.EMP_CODE_MANDATORY).toUpperCase() === 'Y';
    if (employeeMandatory && !String(input.empCode ?? '').trim()) {
      throw new SaleValidationError('Please Select Employee Code and Try......');
    }
  }
  const configuredBookName = await configuredSaleBookNameTx(tx, input.scope);
  const taxPolicy = await resolveTaxPolicyTx(tx, input.scope, {
    acCode: input.acCode,
    taxPct: input.taxRatePct,
    taxCode: input.taxCode,
  });
  if (input.interState !== taxPolicy.interState) {
    throw new SaleValidationError('interState does not match the persisted customer GST type');
  }
  // A rate typed without a code is the bill's; 0 is a blank Hm Tax row (TR_SALE_HM.cs:13510-13514).
  const hmPct = input.hmTaxPct == null ? null : Number(input.hmTaxPct);
  if (!input.hmTaxCode && hmPct != null && hmPct !== 0 && hmPct !== input.taxRatePct) {
    throw new SaleValidationError(
      'hallmark tax rate does not match the configured sale tax policy',
    );
  }
  const interState = taxPolicy.interState;
  const taxAc = taxPolicy.taxAc ?? fallbackTaxAc;

  // compute lines + totals
  const computed = lines.map((line) => {
    const ghat = withSaleGhat(line); // persisted as ITM_GHT_WT too
    const rounded =
      ghat.rate == null ? ghat : { ...ghat, rate: roundingPolicy.roundItemRate(ghat.rate) };
    const effective = input.rateUnfix ? { ...rounded, metalAmount: 0, rate: undefined } : rounded;
    const lbrType = saleLineBasis(rounded, behavior.labourType); // the LBR_TYPE written
    const parts = computeLine(
      effective,
      roundingPolicy,
      behavior.saleAmountType,
      behavior.labourIncludesGhat,
      { basis: lbrType, rule: 'sale' },
    );
    const { totAmt, calc } = saleLineTotals(rounded, parts, roundingPolicy);
    const basis = saleLineBasisQuantity(rounded, lbrType, behavior.labourIncludesGhat);
    // LBR_RATE_GEN = Y: LBR_RATE = LBR_AMT / basis (TR_SALE.cs:11139-11186). Not yet for a percentage line (G247).
    // An amount held beside its own rate keeps both: a loaded row is priced again only by an edit (:14394-14400).
    const held = rounded.labourType === 'fixed' && num(rounded.labourRate) !== 0;
    const generated =
      rounded.labourType === 'percentage' || held
        ? null
        : generatedLabourRate(calc.labour, basis, behavior.labourRateGeneration);
    return {
      in: generated == null ? rounded : { ...rounded, labourRate: generated },
      calc,
      totAmt,
    };
  });
  const lineNetTotal = computed.reduce((s, c) => s + c.calc.net, 0);
  // Disc% without an amount is worked out on the labour total (TR_SALE.cs:18958-18960); an amount sent is the grid's.
  const discountAmount =
    input.discountAmount ??
    saleDiscountFromPct(
      computed.reduce((s, c) => s + c.calc.labour, 0),
      num(input.discountPct),
    ) ??
    undefined;
  const { taxRatePct } = input;
  const taxAmount = typedSaleTax(input.taxAmount, taxRatePct);
  const totals = billTotals(
    { lineNetTotal, discountAmount, taxRatePct, taxAmount, interState, exactTaxable: true }, // TR_SALE.cs:18967
    roundingPolicy,
  );
  // TR_SALE.cs:14923-14927 (TR_SALE_HM.cs:10962). An unfixed bill is priced later here, so its Net is 0 by design.
  if (totals.net === 0 && !input.rateUnfix)
    throw new SaleValidationError('Please Insert Item Value Nat Amount  = 0 and try');

  const { saleAcByItem, metalByItem, nameByItem, masterByItem } = await resolveSaleItemMastersTx(
    tx,
    input.scope,
    lines,
    { isSalesQuotation, rateUnfix: input.rateUnfix },
  );
  const itemKey = (l: { itCode?: unknown }) => String(l.itCode ?? '').trim();
  const lineAccounts = computed.map((c) => ({
    net: c.calc.net,
    ac: saleAcByItem[String(c.in.itCode ?? '').trim()] ?? salesAc,
  }));
  /**
   * BOOK_DATA.ITM_TYPE picks the item side's path (Sales_Ledr): 'A' posts one leg PER LINE, the line's NET_AMT to its
   * group's SALE_AC, keyed STR(SR_NO)+'07' (Ac_Ledr.cs:90, `AND B.ITM_TYPE = 'A' ... AND A.NET_AMT <> 0`); any other
   * type posts ONE leg, the bill's NET_AMT to the book's slot-1 account, keyed '08' (:92). A bill discount is its own
   * 33/34 pair on both paths (:155-157), so the item legs are never shared out.
   */
  const saleBookTypes = await saleBookTypesTx(tx, input.scope as CompleteSaleScope);
  const linePathBook = saleBookTypes.itmType === 'A';
  if (input.entryRights)
    await assertSaleItemTypesTx(
      tx,
      input.scope,
      saleBookTypes.itmType,
      lines,
      ctx.savedLines ?? [],
    );
  const incomeLegs: LineLeg[] | undefined = linePathBook
    ? lineAccounts.map((l, i) => ({ ac: l.ac, amount: l.net, srNo: i + 1 }))
    : undefined;

  const hm = await saleHallmarkTx(tx, input.scope, {
    ...{ acCode: input.acCode, hallmarkAmount: input.hallmarkAmount, hmTaxCode: input.hmTaxCode },
    ...{ hmTaxPct: input.hmTaxPct, taxRatePct: input.taxRatePct, lines },
    ...{ taxApplies: behavior.salesWithHallmarkTax, roundAmount: round2s },
    ...{ interState, roundTax: (v: number) => roundingPolicy.roundTaxAmount(v) },
  });
  const { amount: hmAmt, taxPct: hmTaxPct, tax: hmTax } = hm;
  // TCS (collected on the bill, billed to the customer) + Kasar (round-off/write-off, reduces receivable).
  const tcsPct = num(input.tcsPct);
  const tcs =
    input.tcsAmount != null
      ? round2s(num(input.tcsAmount))
      : round2s((totals.total * tcsPct) / 100);
  const kasar = round2s(num(input.kasarAmount));
  const pointValue = round2s(num(input.pointValue));
  /**
   * SL_TDS_TAX = 'Y': the totals grid's row 4 is TDS, not round-off (TR_SALE.cs:19261-19275). TDS =
   * Math.Round((net - discount) x TDS% / 100, 0), blank when the % or the net is 0, and the bill total takes it OFF
   * before its TOT_AMT_ROF rounding: TOT = Round(net + tax + TCS - TDS - discount). ROF_AMT is stored 0 (:15218);
   * leg 01 adds TDS back and the 13/14 pair carries it (Ac_Ledr.cs:64, :112-114).
   */
  const tdsPct = tdsEnabled ? num(input.tdsPct) : 0;
  const tdsAmt =
    tdsPct !== 0 && totals.net !== 0
      ? dotNetRoundDouble(((totals.net - totals.discount) * tdsPct) / 100, 0)
      : 0;
  // Row 4 is otherwise the typed round-off, ROF_AMT (TR_SALE.cs:15051); under TDS ROF_AMT is 0 (:15044).
  const roundOffAmt = tdsEnabled || isSalesQuotation ? 0 : round2s(num(input.roundOffAmount));
  if (roundOffAmt !== 0 && input.rateUnfix)
    throw new SaleValidationError(
      'an unfixed sale posts no bill leg, so a round-off on it would leave its ledger unbalanced',
    );
  // TOT_AMT = Round(net + tax + TCS + row 4 - discount, TOT_AMT_ROF), row 4 adding the round-off or taking TDS off
  // (TR_SALE.cs:19039, :19047), with the hallmark charge and its tax.
  const billGross =
    totals.net + totals.tax + hmAmt + hmTax + tcs + roundOffAmt - tdsAmt - totals.discount;
  const grandWithTcs = roundingPolicy.roundBillTotal(billGross);
  const tdsAc =
    !isSalesQuotation && tdsAmt !== 0
      ? (await saleTaxAccountTx(tx, input.scope, input.tdsCode, 'TDS')).ac
      : 'TDS';

  // A 100% discount leaves TOT_AMT 0 with priced items: Sales_Ledr then skips the party leg (Ac_Ledr.cs:64
  // `A.TOT_AMT <> 0`) but still credits the lines (:90) and tax (:94), an unbalanced voucher the web refuses.
  if (
    !isSalesQuotation &&
    !input.rateUnfix &&
    grandWithTcs === 0 &&
    (totals.net !== 0 || totals.tax !== 0)
  )
    throw new SaleValidationError(
      'the bill total is zero but its items are priced (a discount of the whole bill): reduce the discount',
    );
  const tcsAccount =
    !isSalesQuotation && tcs !== 0
      ? await saleTaxAccountTx(tx, input.scope, input.tcsCode, 'TCS')
      : null;

  await assertSalePanTx(tx, input.scope, {
    ...{ acCode: input.acCode, net: totals.net, panCardVal: behavior.panCardVal },
    ...{ bookType: saleBookTypes.bookType, quotation: isSalesQuotation },
  });

  const validateConfiguredAccount = (
    label: string,
    requested: string | undefined,
    configured: string,
  ): string => {
    if (requested && requested.trim() !== configured)
      throw new SaleValidationError(`${label} does not match BOOK_DETL configuration`);
    return configured;
  };
  const controlAc =
    isSalesQuotation || input.rateUnfix || totals.total === 0
      ? salesAc
      : await resolveBookAccountTx(tx, input.scope, bookPolicy, 1);
  let cashAc = controlAc;
  if (!isSalesQuotation && round2s(num(input.cashAmt)) !== 0) {
    cashAc = validateConfiguredAccount(
      'cash account',
      input.cashAc,
      await resolveBookAccountTx(tx, input.scope, bookPolicy, 2),
    );
  }
  // DC_Main.cs:2137-2152 LedrCash + TR_SALE.cs:14811-14822: on every save, with or without cash on this bill, the party's
  // cumulative cash strictly above CASH_LIMIT refuses; the cash party is exempt and limit 0 disables the gate.
  if (!isSalesQuotation && behavior.cashLimit > 0 && !isWalkInAccount(input.acCode)) {
    const limitAc =
      round2s(num(input.cashAmt)) !== 0
        ? cashAc
        : await optionalBookAccountTx(tx, input.scope, bookPolicy, 2);
    const priorCash = limitAc
      ? await partyCashReceivedTx(tx, input.scope, input.acCode, limitAc)
      : 0;
    if (
      tenderThresholdDecision({
        cashAmount: num(input.cashAmt),
        priorCash,
        billValue: grandWithTcs,
        cashLimit: behavior.cashLimit,
        panCardVal: behavior.panCardVal,
      }).cashBlocked
    ) {
      throw new SaleValidationError(
        `Cash Recieved Limit Amount = ${behavior.cashLimit} \r\nOld Ledr Value Is ${priorCash} \r\nAnd Total Cash Amount Is ${round2s(num(input.cashAmt) + priorCash)} You Can Not Receive More Then Cash Limit ...`,
      );
    }
  }

  // TR_SALE.cs: the order-pick grid rejects the same order line twice
  // (`mSG_ORD[X,5] + mSG_ORD[X,1]` equal at a different row). Enforced here across the request's
  // lines so an order line cannot be consumed twice in one bill.
  const orderKeys = new Set<string>();
  for (const l of lines) {
    const ordNo = text(l.ordNo);
    if (!ordNo) continue;
    const key = `${text(l.ordDbcd)}|${text(l.ordYrcd)}|${ordNo}|${l.ordSrno ?? ''}`;
    if (orderKeys.has(key)) throw new SaleValidationError(DESKTOP_MESSAGES.DUPLICATE_ORDER);
    orderKeys.add(key);
  }

  // TR_SALE.cs settlement guards, desktop wording preserved verbatim:
  //   row 6: Val(MSG2_TOTAL[6,3]) != 0 AND MSG2_TOTAL[6,4] = ''  -> cheque amount without bank a/c
  //   row 7: Val(MSG2_TOTAL[7,3]) != 0 AND MSG2_TOTAL[7,4] = '' AND CardCommAdj = 'N'
  if (round2s(num(input.chequeAmt)) !== 0 && !text(input.bankAc)) {
    throw new SaleValidationError(DESKTOP_MESSAGES.CHEQUE_WITHOUT_BANK);
  }
  if (
    round2s(num(input.cardAmt)) !== 0 &&
    !text(input.cardAc) &&
    !behavior.cardCommissionAdjustment
  ) {
    throw new SaleValidationError(DESKTOP_MESSAGES.CARD_WITHOUT_BANK);
  }
  if (!isSalesQuotation)
    await assertSettlementAccountsTx(tx, input.scope, [
      {
        amount: input.chequeAmt,
        acCode: input.bankAc,
        message: DESKTOP_MESSAGES.CHEQUE_WITHOUT_BANK,
      },
      { amount: input.cardAmt, acCode: input.cardAc, message: DESKTOP_MESSAGES.CARD_WITHOUT_BANK },
      // The UPI grid takes only an AC_MAST code (TR_SALE.cs:6914-6963).
      ...(input.upiRows ?? []).map((row, i) => ({
        ...{ amount: row.amount, acCode: row.acCode },
        message: `UPI row ${i + 1}: ${row.acCode} is not an account`,
      })),
    ]);
  // X01 / G09: TR_SALE.cs:15046-15063, company type B on a new bill and the date inside the year.
  if (!isSalesQuotation)
    await assertCompanyTypeAndYearTx(tx, input.scope as VoucherScope & { coYear: string }, {
      isNew: !ctx.isEdit,
      date: voucherDay(input.vchDate),
    });
  let roundAc = requestedRoundAc ?? controlAc;
  // BOOK_DETL is a per-book account SLOT table: SR_NO 1 sale, 2 cash, 3 kasar, 4 advance, 5 discount,
  // 6 labour income, 7 cash purchase, 8 scheme bonus. The Rojmel's advance row names slot 4.
  let advanceAc = '';
  let kasarAc = input.kasarAc ?? controlAc;
  // The bill total's rounding the desktop posts nowhere (owner decision 1B; saleLedger.ts saleRoundingResidue): the
  // ledger is accepted off by exactly this, within the bound of the desktop's rounding steps.
  const roundingResidue = {
    amount:
      isSalesQuotation || input.rateUnfix || grandWithTcs === 0
        ? 0
        : saleRoundingResidue(
            round2s(grandWithTcs + totals.discount + tdsAmt),
            [
              ...(incomeLegs ?? [{ amount: totals.net }]),
              { amount: totals.tax },
              { amount: hmAmt },
              { amount: hmTax },
              { amount: tcs },
            ],
            roundOffAmt,
          ),
    bound: saleRoundingBound(roundingPolicy.billTotalDecimals, linePathBook),
  };
  if (!isSalesQuotation && (kasar !== 0 || pointValue !== 0)) {
    const configured = await resolveBookAccountTx(tx, input.scope, bookPolicy, 3);
    roundAc = validateConfiguredAccount('round account', requestedRoundAc, configured);
    kasarAc = validateConfiguredAccount('kasar account', input.kasarAc, configured);
  }

  // Approval tags are already out on the APR ISU stock movement. Their exact BAR identity was
  // locked and validated above, so a sale must reuse it rather than trying to issue live stock twice.
  const approvalSourceByLine = new Map<number, LockedApprovalSaleSource>(
    approvalSources.map((source) => [source.line - 1, source]),
  );
  const issuedTags = new Map<number, Awaited<ReturnType<typeof issueTagTx>>>();
  for (const [index, line] of lines.entries()) {
    if (isSalesQuotation) continue;
    if (!line.tagNo) continue;
    const approvalSource = approvalSourceByLine.get(index);
    if (approvalSource?.tagIdentity) {
      issuedTags.set(index, approvalSource.tagIdentity);
      continue;
    }
    issuedTags.set(
      index,
      await issueTagTx(tx, {
        CO_CODE: key.CO_CODE,
        LC_CODE: key.LC_CODE,
        TAG_NO: line.tagNo,
        VCH_SRNO: line.vchSrno,
        IT_CODE: line.itCode,
      }).catch((error: unknown) => {
        // SAL-528, TR_SALE.cs:14827-14834: a tag on the grid without its serial is refused with the desktop's words.
        if (error instanceof TagNotAvailableError && line.vchSrno == null)
          throw new TagNotAvailableError(
            line.tagNo!,
            ` ${line.tagNo}  This TagNo Has No Tag Id Please Re Enter This Tag and Try...`,
          );
        throw error;
      }),
    );
  }

  // SAL-060: a loose piece picked by N keeps its serial (:15231, :15283).
  const looseSerials = isSalesQuotation
    ? new Map<number, number>()
    : await issueLoosePiecesTx(tx, input.scope, lines, ctx.isEdit === true);

  /**
   * `NEGATIVE_STK_SALE` — refuse a sale that would drive loose stock below zero (P4).
   *
   * Tagged lines are already safe: `issueTagTx` reserves the exact instance and fails if it is not
   * available. LOOSE lines had no check at all — this module writes a signed `MAIN_STOCK` row and
   * moved on — so a shop could sell metal it did not hold, and the desktop's refusal
   * ("Negative Stock is Not Allow", TR_SALE.cs:10398 and TR_SALE_HM.cs:7381) had no web equivalent.
   *
   * Gated on the setting because both behaviours are legitimate: a wholesale desk that books the
   * purchase after the sale needs to go negative, which is exactly why the desktop made it a
   * company switch rather than a rule.
   *
   * Balance is measured from `MAIN_STOCK` alone, which is the same ledger the movement is written
   * to, so the check and the write cannot disagree about what stock is.
   */
  if (!isSalesQuotation && !behavior.negativeStockSale) {
    const looseByItem = new Map<string, number>();
    // A line billed from an Approval Isu is already out of stock on the approval's O/- row
    // (Ac_Stock.cs:60-71), and this sale puts it back first (Ac_Stock.cs:118-121) before its own OUT
    // row. The desktop never refuses such a line on import: its check runs only on a typed row
    // (TR_SALE.cs:10377, column 63 = 'A') against MAIN_STOCK (:13194), and the import fills the grid
    // without it (:20060-20520). So the approval weight is credited back to what is available.
    const approvalBackIn = new Map<string, number>();
    for (const line of lines) {
      if (line.tagNo) continue;
      const itCode = String(line.itCode ?? '').trim();
      if (!itCode) continue;
      const weight = num(line.netWt) || num(line.grossWt);
      looseByItem.set(itCode, (looseByItem.get(itCode) ?? 0) + weight);
      if (String(line.isuNo ?? '').trim())
        approvalBackIn.set(itCode, (approvalBackIn.get(itCode) ?? 0) + num(line.netWt));
    }
    for (const [itCode, required] of looseByItem) {
      if (!(required > 0)) continue;
      const rows: Array<{ bal: unknown }> = await tx.$queryRawUnsafe(
        `SELECT coalesce(sum(
                  CASE WHEN "ITM_SIGN"='-' THEN -coalesce("ITM_NWT",0) ELSE coalesce("ITM_NWT",0) END
                ),0)::float8 AS bal
           FROM "MAIN_STOCK"
          WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "IT_CODE"=$4
            AND coalesce(nullif(btrim("TAG_NO"::text),''),'N')='N'`,
        input.scope.tenantId,
        key.CO_CODE,
        key.LC_CODE,
        itCode,
      );
      const available = Number(rows[0]?.bal ?? 0) + (approvalBackIn.get(itCode) ?? 0);
      // 1e-6 absorbs the numeric(n,3) representation, not a real shortfall.
      if (required - available > 1e-6) {
        throw new SaleValidationError(
          `negative stock is not allowed: item ${itCode} needs ${required.toFixed(3)} but only ${available.toFixed(3)} is in loose stock (CO_SET_NEW.NEGATIVE_STK_SALE is 'N')`,
        );
      }
    }
  }

  const voucherDate = voucherDay(input.vchDate);
  // TR_SALE.cs:14242-14243,15331 preserves the opened voucher's time-of-day on edit.
  const sharedVoucherTime = voucherTimestamp(voucherDate, ctx.persistedClock);

  // Desktop SL_DETL assigns all production-schema columns below for every accepted item row.
  const buildSaleDetailRow = (c: (typeof computed)[number], idx: number) => {
    const lineTax = (c.calc.net * input.taxRatePct) / 100;
    // IT_TAX_AMT is the line's FULL tax, rounded once. Reconstructing it as `half * 2` rounds twice and loses
    // a paisa: 1087 x 3% = 32.61, halved to 16.305, rounded to 16.30, doubled back to 32.60.
    //
    // Measured on the real customer database: IT_TAX_AMT equals ROUND(NET_AMT x rate, 2) on all 132 taxed
    // rows, and the per-line values sum EXACTLY to the header TAX_AMT on all 91 taxed vouchers - which the
    // double-rounded version cannot do, because each line can lose a paisa independently.
    const roundedLineTax = roundingPolicy.roundTaxAmount(lineTax);
    const tagStock = issuedTags.get(idx)?.stock;
    // B231, TR_SALE.cs:15409-15417: TAG_GWT / TAG_NWT are the tag instance's weights (columns 97 / 98, the request's
    // tag weights or the tag's own), and on a line without a tag the line's Gr Wt and Net Wt (columns 12 / 14). The
    // 2024-25 data has 0 on 142 of 143 untagged lines, an older build; the source and the Lite desktop (026/00006)
    // copy the line weights.
    const tagGross = !c.in.tagNo
      ? num(c.in.grossWt)
      : num(c.in.tagGrossWt ?? tagStock?.ITM_GWT ?? c.in.grossWt);
    const tagNet = !c.in.tagNo
      ? num(c.in.netWt)
      : num(c.in.tagNetWt ?? tagStock?.ITM_NWT ?? c.in.netWt);
    return {
      ...key,
      VCH_DATE: voucherDate,
      VCH_TIME: sharedVoucherTime,
      HD_VCH_NO: ctx.hdVchNo,
      VCH_TYPE: bookPolicy.vchType,
      INOUT_TYPE: bookPolicy.inout,
      ENTRY_TYPE: 'S',
      BOOK_NAME: bookPolicy.bookName,
      AC_CODE: input.acCode,
      SR_NO: idx + 1,
      OLD_SRNO: idx + 1,
      IT_CODE: c.in.itCode,
      IT_TYPE: metalByItem[String(c.in.itCode ?? '').trim()] ?? c.in.metal ?? '',
      TAG_NO: c.in.tagNo ?? 'N',
      VCH_SRNO: issuedTags.get(idx)?.VCH_SRNO ?? looseSerials.get(idx) ?? 0,
      ITM_LOT: c.in.itemLot ?? '',
      DESIGN_NO: c.in.designNo ?? '',
      ITM_STYLE: c.in.style ?? '',
      ITM_SIZE: c.in.itmSize ?? '',
      HM_ID: c.in.huid ?? '',
      BAG_WT: num(c.in.bagWt),
      ITM_PCS: num(c.in.pcs),
      ITM_GWT: num(c.in.grossWt),
      TAG_GWT: tagGross,
      ITM_OTH_WT: num(c.in.lessWt),
      ITM_NWT: num(c.in.netWt),
      TAG_NWT: tagNet,
      ITM_GHT_PRC: num(c.in.ghtPct),
      ITM_GHT_WT: num(c.in.ghtWt),
      ITM_TOUCH: num(c.in.touch),
      ITM_WEST_PRC: num(c.in.westPct),
      ITM_FINE: c.calc.fine,
      LBR_PRC: num(c.in.labourPct),
      // The rate the amount used: typed, or derived from LBR_PRC (TR_SALE.cs:11021); reopening reads it back.
      LBR_RATE:
        (c.in.labourType === 'percentage' ? c.calc.labourRate : undefined) ??
        effectiveLabourRate(
          num(c.in.labourRate),
          num(c.in.rate),
          num(c.in.labourPct),
          roundingPolicy.labourDecimals,
        ),
      // LBR_TYPE is the weight BASIS (G/N/K/P, TR_SALE.cs:11104, :11119; shared/labourDesktop.ts), the company's on
      // a percentage line, which its amount multiplied (computeLine's labourBasis).
      LBR_TYPE: saleLineBasis(c.in, behavior.labourType),
      LBR_AMT: c.calc.labour,
      DISC_PRC: num(c.in.discountPct),
      DISC_AMT: num(c.in.discountAmount),
      // Grid cell 28, Math.Round(ghat weight x item rate, 0) whenever both are non-zero (TR_SALE.cs:10647; reset to
      // 0 when the ghat weight changes, :10600). A value the page sends is the cell as typed.
      GHT_AMT:
        c.in.ghatAmount != null
          ? num(c.in.ghatAmount)
          : num(c.in.ghtWt) !== 0 && !input.rateUnfix && num(c.in.rate) !== 0
            ? dotNetRoundDouble(num(c.in.ghtWt) * num(c.in.rate), 0)
            : 0,
      OTH_AMT: num(c.in.otherAmount),
      // The EFFECTIVE RtWith, as the desktop saves grid column 21 (TR_SALE.cs:15432), which a new
      // row copies from the company type (:9161). A new line therefore stores 'N', not ''.
      RATE_WITH: effectiveSaleRateWith(c.in.rateWith, behavior.saleAmountType),
      ITM_RATE: input.rateUnfix ? 0 : num(c.in.rate),
      ITM_AMT: c.calc.metal,
      ITM_MRP: num(c.in.mrp),
      // TR_SALE.cs CommPassTotal :11548: mSG[Row,35] = Format(lbr + oth + itm - disc, "0.00") and :11570
      // mSG[Row,37] = mSG[Row,35]: one tax-EXCLUSIVE 2 dp figure in both columns (`lineTotalDesktop`).
      // U209: cell 35 (TR_SALE.cs:15436): the parts, or the tax-inclusive total of a line with its own Tax%.
      TOT_AMT: c.totAmt,
      // U25: grid cell 36, the line's own Tax% (TR_SALE.cs:15437), 0 when not typed (CommPassAdd, :9128-9161); the
      // e-invoice, GSTR-1 HSN and HSN summary readers take the bill's rate for a 0 line.
      TAX_PRC: num(c.in.taxPct),
      // `c.calc.net` already sums the components and rounds them with the company's amount precision, so
      // `c.calc.net` is the same 2 dp sum of the components computeLine already rounded with the company's
      // line precision, so a customer configured to 2 keeps 428.21 and one configured to 0 keeps whole rupees.
      NET_AMT: c.calc.net,
      HM_AMT: round2s(num(c.in.hallmarkCharge)), // TR_SALE_HM.cs:11264 grid column 32
      // B253: KR_NET_WT is grid cell 43 KrNwt = Gr Wt (12) - KrOthWt (42), KrOthWt being the stone grid's KrConWt
      // total (TR_SALE.cs:10444, :8623-8636); a tag pick sends the tag's KR_NET_WT + KR_GHT_WT (:12594,
      // saleTagScan.ts), and an explicit input wins.
      KR_NET_WT: c.in.karigarNetWt != null ? num(c.in.karigarNetWt) : saleKarigarNetWt(c.in),
      // KR_TOUCH and KR_FINE are COPIED FROM THE TAG INSTANCE, not derived from the line.
      //
      // That is why no formula fitted. `KR_NET_WT x KR_TOUCH/100` matched only 7 of 92 rows and
      // `x (touch + wastage)` only 39, and the samples fitted nothing simple. The answer is that they are not
      // computed at all: on all 102 tagged sale lines, SL_DETL.KR_TOUCH equals BAR_DETL.KR_TOUCH and
      // SL_DETL.KR_FINE equals BAR_DETL.KR_FINE - 102 of 102 for both.
      //
      // KR_NET_WT is different and stays above: it matches the tag on only 89 of 102, because a partial sale
      // carries the LINE's weight while the touch and fine stay the tag's.
      KR_TOUCH: c.in.karigarTouch != null ? num(c.in.karigarTouch) : num(tagStock?.KR_TOUCH),
      KR_WEST_PRC: num(c.in.karigarWestPct),
      KR_FINE: c.in.karigarFine != null ? num(c.in.karigarFine) : num(tagStock?.KR_FINE),
      TAG_COST: num(c.in.tagCost),
      KR_NAME: c.in.karigarName ?? '',
      // B213: a line without its own values saves the item's (:15443-15449); the Print Name box (cell 75,
      // tItDesc) holds the item name unless typed (:13052, :19663).
      RATE_TYPE: c.in.rateType || masterByItem[itemKey(c.in)]?.rt || '',
      PR_CODE: c.in.prCode || masterByItem[itemKey(c.in)]?.pr || '',
      ITM_REMARK: c.in.remark || nameByItem[itemKey(c.in)] || '',
      ISU_NO: c.in.isuNo ?? '',
      ISU_LC_CODE: input.scope.lcCode,
      ISU_YRCD: c.in.isuYrcd ?? '',
      ISU_DBCD: c.in.isuDbcd ?? '',
      ISU_SRNO: c.in.isuSrno ?? 0,
      HM_ID2: c.in.hallmarkId2 ?? '',
      HM_ID3: c.in.hallmarkId3 ?? '',
      HM_ID4: c.in.hallmarkId4 ?? '',
      HM_ID_WT: num(c.in.hallmarkIdWt),
      HM_ID2_WT: num(c.in.hallmarkId2Wt),
      HM_ID3_WT: num(c.in.hallmarkId3Wt),
      HM_ID4_WT: num(c.in.hallmarkId4Wt),
      ORD_LC_CODE: input.scope.lcCode,
      ORD_NO: c.in.ordNo ?? '',
      ORD_YRCD: c.in.ordYrcd ?? '',
      ORD_DBCD: c.in.ordDbcd ?? '',
      ORD_SRNO: c.in.ordSrno ?? 0,
      // Cells 100 and 101 start as 'N' on every new row (CommPassAdd, TR_SALE.cs:9146, :9160).
      ORD_TAG_STK_ADD: c.in.orderTagStockAdd || 'N',
      DESIGN_IMG_ID: c.in.designImageId || 'N',
      EMP_CODE: c.in.employeeCode ?? input.empCode ?? '',
      MAIN_USER: ctx.mainUser,
      // U25: the Sale never writes the line GST columns (TR_SALE.cs:15365-15491; only the E INVOICE book does,
      // TR_SL_EBILL.cs:7679-7681): they keep the column default 0. Readers split IT_TAX_AMT (shared/saleLineGst.ts).
      ITM_CGST_AMT: 0,
      ITM_SGST_AMT: 0,
      ITM_IGST_AMT: 0,
      // B128, TR_SALE.cs:16138-16187: header tax and discount spread over the lines by NET_AMT, Math.Round(.., 2). No
      // discount, or a Hallmark Sale (U25: TR_SALE_HM.cs:11660-11683 spreads the tax only): IT_DISC_AMT as inserted.
      IT_TAX_AMT: lineShare(c.calc.net, totals.tax, totals.net) ?? roundedLineTax,
      IT_DISC_AMT:
        lineShare(c.calc.net, input.hallmarkForm ? 0 : totals.discount, totals.net) ?? null,
      TBL_CODE: c.in.tblCode || (c.in.tagNo ? '' : '001'), // TR_SALE.cs:15388-15399: '001' for a blank untagged cell
      ADD_USER: null,
      DATA_TRFR: null,
      FINE_RATE: null,
      GRAND_TOTAL: null,
      ITM_COLOR: null,
      LOT_NO: null,
      MCX_RATE: null,
      NEW_VCH_NO: null,
      OLD_VCH_NO: null,
      PRM_AMT: null,
      PRM_DISC: null,
      TAXABL_RATE: null,
      TAX_CODE: null,
      TAX_FREE_AMT: null,
      TAX_TYPE: null,
    };
  };
  /**
   * SL_IDTL of a tagged line is the TAG'S OWN stone / hallmark rows. Picking a tag loads its BAR_IDTL rows into the
   * line's stone grid (TR_SALE.cs:12683-12715: `SELECT A.* FROM BAR_IDTL WHERE CO_CODE, LC_CODE, TAG_NO, VCH_SRNO`),
   * and the save writes that grid (TR_SALE.cs:15546-15620): SR_NO = the line, ISR_NO 1..n, the tag and its instance,
   * and IT_CODE, DM_*, IT_PCS, IT_GWT, KR_WT, IT_CON_PRC, IT_RATE_TYPE, IT_RATE, IT_AMT, IT_LBR_RATE, IT_LBR_AMT,
   * IT_NET_AMT, IT_CON_WT and IT_TYPE copied from the tag row; a row with IT_PCS + IT_GWT + IT_NET_AMT = 0 is
   * skipped (:15563). A tag without BAR_IDTL rows writes none. A line that carries its stones back (an edit,
   * WP-26) keeps them, below.
   */
  const idtl: Record<string, unknown>[] = [];
  for (const [li, c] of computed.entries()) {
    if (!c.in.tagNo || c.in.stones?.length || c.in.stonesTyped) continue;
    const tagSrno = issuedTags.get(li)?.VCH_SRNO ?? c.in.vchSrno ?? 0;
    const tagStones: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
      `SELECT "IT_CODE","IT_TYPE","DM_CODE","DM_NAME","DM_COLOR","DM_SIZE","DM_ORIGIN","DM_REMARK","DM_SFNO",
              "IT_PCS","IT_GWT","KR_WT","IT_CON_PRC","IT_RATE_TYPE","IT_RATE","IT_AMT","IT_LBR_RATE","IT_LBR_AMT",
              "IT_NET_AMT","IT_CON_WT"
         FROM "BAR_IDTL"
        WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "TAG_NO"=$4 AND coalesce("VCH_SRNO",0)=$5
        ORDER BY "SR_NO","ISR_NO",row_id`,
      tenantId,
      key.CO_CODE,
      key.LC_CODE,
      c.in.tagNo,
      num(tagSrno),
    );
    let isr = 0;
    for (const t of tagStones) {
      if (num(t.IT_PCS) + num(t.IT_GWT) + num(t.IT_NET_AMT) === 0) continue;
      isr += 1;
      idtl.push({
        ...key,
        HD_VCH_NO: ctx.hdVchNo,
        VCH_DATE: voucherDate,
        AC_CODE: input.acCode,
        VCH_TYPE: bookPolicy.vchType,
        INOUT_TYPE: bookPolicy.inout,
        ENTRY_TYPE: 'S',
        BOOK_NAME: bookPolicy.bookName,
        SR_NO: li + 1,
        TAG_NO: c.in.tagNo,
        VCH_SRNO: num(tagSrno),
        ISR_NO: isr,
        IT_CODE: t.IT_CODE ?? '',
        DM_CODE: text(t.DM_CODE),
        DM_NAME: text(t.DM_NAME),
        DM_COLOR: text(t.DM_COLOR),
        DM_SIZE: text(t.DM_SIZE),
        DM_ORIGIN: text(t.DM_ORIGIN),
        DM_REMARK: text(t.DM_REMARK),
        DM_SFNO: text(t.DM_SFNO),
        IT_PCS: num(t.IT_PCS),
        IT_GWT: num(t.IT_GWT),
        KR_WT: num(t.KR_WT),
        IT_CON_PRC: num(t.IT_CON_PRC),
        IT_RATE_TYPE: t.IT_RATE_TYPE ?? '',
        IT_RATE: num(t.IT_RATE),
        IT_AMT: num(t.IT_AMT),
        IT_LBR_RATE: num(t.IT_LBR_RATE),
        IT_LBR_AMT: num(t.IT_LBR_AMT),
        IT_NET_AMT: num(t.IT_NET_AMT),
        IT_CON_WT: num(t.IT_CON_WT),
        IT_TYPE: t.IT_TYPE ?? '',
        MAIN_USER: ctx.mainUser,
      });
    }
  }
  // WP-26 (study gap 2): stone rows reopened from SL_IDTL go back as they were (TR_SALE.cs:15546-15620).
  computed.forEach((c, li) => {
    if (!c.in.stones?.length) return;
    const line = { ...key, VCH_DATE: voucherDate, HD_VCH_NO: ctx.hdVchNo, AC_CODE: input.acCode };
    const at = { VCH_TYPE: bookPolicy.vchType, INOUT_TYPE: bookPolicy.inout, ENTRY_TYPE: 'S' };
    const row = {
      ...line,
      ...at,
      BOOK_NAME: bookPolicy.bookName,
      SR_NO: li + 1,
      TAG_NO: c.in.tagNo ?? '',
      // :15589, MSG column 52; a carried row keeps its own.
      VCH_SRNO: num(issuedTags.get(li)?.VCH_SRNO ?? looseSerials.get(li) ?? c.in.vchSrno ?? 0),
      // :15598: every row the save writes carries the user; a carried row keeps its own.
      MAIN_USER: ctx.mainUser,
    };
    // TR_SALE.cs:15561: a row with Pcs + Weight + NetAmt = 0 is not written (a blank row typed in the stone grid).
    const kept = c.in.stones.filter((s) => num(s.IT_PCS) + num(s.IT_GWT) + num(s.IT_NET_AMT) !== 0);
    idtl.push(...(stoneRowsFor(kept, row) as any[]));
  });

  // TR_SALE.cs:15636: a row is written only with a non-zero net or amount.
  const oldMetalRows = (input.oldGold ?? []).filter(
    (g) => num(g.netWt) !== 0 || num(g.amount) !== 0,
  );
  // G83: value each old-metal (exchange) row ONCE, the way TR_SALE.cs's mSG_OLD grid does, and use that one
  // figure everywhere. The desktop stores the grid's recomputed amount (column 13) in BOTH SL_PR_DETL.NET_AMT
  // and SL_DATA.OLD_GL_AMT, so the detail, the header, the settlement, the ledger and BILL_OS must all carry
  // the SAME value. `valueOldGoldLine` (@datacare/core) is also what the sale, quotation and hallmark screens
  // preview, so the screen shows the figure the writer saves. It derives the fine the desktop way: three
  // decimals, half-up, and the net weight when there is no touch (TR_SALE.cs:7903-7910).
  const valuedOldMetal = oldMetalRows.map((g) => ({
    itType: String(g.itType ?? g.metal ?? 'G'),
    netWt: num(g.netWt),
    ...valueOldGoldLine({
      netWt: num(g.netWt),
      touch: num(g.touch),
      conversionPct: num(g.conversionPct),
      conversionWt: num(g.conversionWt),
      rate: num(g.rate),
      amount: num(g.amount),
      rateType: g.rateType,
    }),
  }));
  // TR_SALE.cs:19343-19351: type G is gold, every other type is silver; weights are net weights.
  const oldMetalTotals = oldMetalHeaderTotals(valuedOldMetal);
  // A linked URD purchase fills MSG2_TOTAL[9|10, 2..3] (TR_SALE.cs:16482-16497) and has no sale ledger leg: the
  // purchase's own Purc_Ledr credits the party. The writer refuses an in-bill row of the same metal beside it.
  const linked = ctx.linkedOldMetal;
  const oldGoldAmount = round2s(oldMetalTotals.goldAmt + num(linked?.goldAmt));
  const oldSilverAmount = round2s(oldMetalTotals.silverAmt + num(linked?.silverAmt));
  const oldGoldWeight = round3s(oldMetalTotals.goldWt + num(linked?.goldWt));
  const oldSilverWeight = round3s(oldMetalTotals.silverWt + num(linked?.silverWt));

  const header = {
    ...key,
    // The operator's Bill No box, blank unless typed (TR_SALE.cs:15196; only an edit fills it, :14244).
    BILL_NO: input.billNo ?? '',
    AC_CODE: input.acCode,
    AC_NAME: input.acName ?? '',
    VCH_DATE: voucherDate,
    VCH_TIME: sharedVoucherTime,
    HD_VCH_NO: ctx.hdVchNo,
    MAIN_USER: ctx.mainUser,
    NET_AMT: totals.net,
    DISC_PRC: num(input.discountPct),
    DISC_AMT: totals.discount,
    TAX_PRC: input.taxRatePct,
    TAX_CODE: taxPolicy.taxCode ?? '',
    AC_GST_TYPE: taxPolicy.accountGstType ?? '',
    TAX_AMT: totals.tax,
    CGST_TAX: totals.cgst,
    SGST_TAX: totals.sgst,
    IGST_TAX: totals.igst,
    ROF_AMT: roundOffAmt,
    TCS_CODE: input.tcsCode ?? '',
    TCS_PRC: tcsPct,
    TCS_AMT: tcs,
    TDS_CODE: tdsEnabled ? (input.tdsCode ?? '') : '',
    TDS_PRC: tdsPct,
    TDS_AMT: tdsAmt,
    // TR_SALE.cs:15056: MSG_TOT[0,27] is the sum of line labour.
    LBR_AMT: round2s(computed.reduce((sum, c) => sum + c.calc.labour, 0)),
    OTH_AMT: round2s(computed.reduce((sum, c) => sum + num(c.in.otherAmount), 0)),
    TOT_AMT: totals.total,
    CARD_COM_AMT: round2s(num(input.cardCommissionAmount)),
    CASH_PAID: round2s(num(input.cashPaid)),
    CRNT_ADJ_AMT: round2s(num(input.currentAdjustmentAmount)), // the credit-note row sum (D1)
    OLD_GL: oldGoldWeight,
    OLD_SL: oldSilverWeight,
    SCHM_AC: input.schemeAc ?? '',
    SCHM_AMT: round2s(num(input.schemeAmount)),
    POINT_VAL: num(input.pointValue),
    CARD_AC: input.cardAc ?? '',
    BANK_AC: input.bankAc ?? '',
    CHQ_NO: input.chequeNo ?? '',
    BANK_NAME: input.bankName ?? '',
    CARD_ADJ: behavior.cardCommissionAdjustment ? 'Y' : 'N',
    CR_DAYS: num(input.crDays),
    ADD1: input.address1 ?? '',
    ADD2: input.address2 ?? '',
    ADD3: input.address3 ?? '',
    CITY: input.city ?? '',
    MOBILE: input.mobile ?? '',
    HM_AMT: hmAmt,
    HM_TAX_CODE: hm.code,
    HM_TAX_PRC: hm.code ? hmTaxPct : 0,
    HM_TAX_AMT: hmTax,
    RTN_TOT_AMT: 0,
    RTN_CHQ_AMT: 0,
    RTN_CARD_AMT: 0,
    RTN_CASH_AMT: 0,
    RTN_KASAR_AMT: 0,
    RTN_BILL_OS: 0,
    ISU_NO: input.issueNo ?? '',
    ISU_LC_CODE: input.scope.lcCode,
    ISU_YRCD: input.issueYear ?? '',
    ISU_DBCD: input.issueBook ?? '',
    EMP_CODE: input.empCode ?? '',
    VCH_DESC: input.description ?? '',
    ORNA_ISU: osBillOrnamentIssue ? 'W' : input.ornamentIssued === false ? 'N' : 'Y',
    DATA_TRFR: 'N',
    USER_UPDATE: 'N',
    USER_DELETE: 'N',
    MOB_ENTRY_SAVE: 'Y',
    RATE_UNFIX: input.rateUnfix ? 'Y' : 'N',
    // TR_SALE.cs:15264-15267, :15333-15339 (RE_TRFR is settled on an edit by settleEditedHeader).
    MEMB_COM_AC_CODE: input.memberCommissionAc ?? '',
    AC_MEMB_COM_PRC: 0,
    AC_MEMB_COM_VAL: 0,
    WHOUT_COMM_BILL: input.withoutCommissionBill ? 'Y' : 'N',
    RE_TRFR: 'N',
    OZ_RATE: 0,
    OZ_CONV: 0,
    FX_RATE: 0,
    FX_CODE: '',
    MTL_RATE: 0,
    // Written by other desktop forms (the e-invoice), not TR_SALE: the columns' defaults, 'N' for IRN_NO and ACK_NO
    // (MS_UPDATE.cs:18686, :18701) and null for ACK_DATE (:18716).
    ACK_DATE: null,
    ACK_NO: 'N',
    IRN_NO: 'N',
    IT_TYPE: null,
    NEW_VCH_NO: null,
    OLD_VCH_NO: null,
    OS_ADJ_AMT: null,
    PARTY_FINE: null,
    RTN_NET_AMT: null,
    TOT_TAX_FREE_AMT: null,
  };
  Object.assign(header, { ACK_DATE: null });

  const cashAmt = round2s(num(input.cashAmt));
  const cardAmt = round2s(num(input.cardAmt));
  const upiAmt = round2s(num(input.upiAmt));
  const chequeAmt = round2s(num(input.chequeAmt));
  const oldGoldAmt = round2s(oldGoldAmount + oldSilverAmount);
  // Scheme settles like a tender (TR_SALE.cs:19390, TR_SALE_HM.cs:13966); legs 19/20 when it has an account.
  const schemeAmt = isSalesQuotation ? 0 : round2s(num(input.schemeAmount));
  const paidNow = round2s(cashAmt + cardAmt + upiAmt + chequeAmt + oldGoldAmt + schemeAmt);
  const cashPaidAmt = isSalesQuotation ? 0 : round2s(num(input.cashPaid));
  // Order advances (MSG_ORD) and credit notes (MSG_CRNT) settle the bill without a ledger leg here: the advance
  // and the note already credited the customer. TR_SALE.cs:19390 subtracts both from the bill outstanding.
  const creditNoteAdjust = round2s(num(input.currentAdjustmentAmount));
  const orderRows = isSalesQuotation
    ? []
    : await checkSaleOrdersTx(
        tx,
        input.scope,
        input.orders ?? [],
        round2s(grandWithTcs - paidNow - kasar - creditNoteAdjust + cashPaidAmt),
        (msg) => new SaleValidationError(msg),
        {
          acCode: input.acCode,
          acName: text(header.AC_NAME),
          ack: input.orderAdvanceAck,
          saved: ctx.savedOrders,
          audit: {
            tenantId: input.scope.tenantId,
            key,
            acCode: input.acCode,
            vchDate: voucherDate,
            bookName: bookPolicy.bookName,
            originalUser: ctx.mainUser,
            user: ctx.editingUser ?? input.mainUser ?? null,
          },
        },
      );
  const orderAdjust = round2s(orderRows.reduce((sum, r) => sum + r.amount, 0));
  // Cash paid back to the customer adds to what they owe (TR_SALE.cs:19385, `+ MSG2_TOTAL[13,3]`), as its ledger
  // pair 27/28 or 29/30 debits them (Ac_Ledr.cs:143-149). B254: on the cash party 00045 with old gold + silver above
  // the bill total the desktop sets Os Amt to 0 outright (:19359-19373), kasar and cash paid back included.
  const billOS =
    isWalkInAccount(input.acCode) && oldGoldAmt > grandWithTcs
      ? 0
      : round2s(grandWithTcs - paidNow - kasar - orderAdjust - creditNoteAdjust + cashPaidAmt);
  // TR_SALE.cs:19125-19150: with linked old metal the 00045 cash is the desktop's own figure, refused otherwise.
  const otherTenders = round2s(cardAmt + chequeAmt + schemeAmt + creditNoteAdjust);
  const cashRefusal =
    linked &&
    linkedCashPartyRefusal({
      ...{ bookType: saleBookTypes.bookType, acCode: input.acCode, cashAmt, cashPaid: cashPaidAmt },
      ...{ oldAmt: round2s(num(linked.goldAmt) + num(linked.silverAmt)), total: grandWithTcs },
      ...{ advance: orderAdjust, kasar, upi: upiAmt, digits: linked.cashDigits, otherTenders },
    });
  if (cashRefusal) throw new SaleValidationError(cashRefusal);
  // TR_SALE.cs:15071-15080: on a T book the cash party 00045 stores (and Sales_Ledr posts) CASH_AMT grossed up by the
  // linked old amounts; applied only with a linked purchase (linkedOldMetal.ts).
  const postedCash = linked
    ? linkedSaleCashAmount({
        bookType: saleBookTypes.bookType,
        acCode: input.acCode,
        cashAmt,
        oldAmt: round2s(num(linked.goldAmt) + num(linked.silverAmt)),
        total: grandWithTcs,
        advance: orderAdjust,
        kasar,
        otherTenders: round2s(otherTenders + upiAmt),
      })
    : cashAmt;
  if (!isSalesQuotation && postedCash !== 0 && cashAmt === 0)
    cashAc = await resolveBookAccountTx(tx, input.scope, bookPolicy, 2);
  // TR_SALE.cs:14920-14966, :7069-7078: defaulter, amount limit, UPI id (saleSaveChecks.ts).
  // The rows as stored: full key of this party's sales return (saleCreditNotes.ts).
  const creditNotes = isSalesQuotation
    ? (input.creditNotes ?? [])
    : await resolveSaleCreditNotesTx(tx, input.scope, input.creditNotes ?? [], {
        ...{ acCode: input.acCode, bookType: saleBookTypes.bookType, saved: ctx.savedCreditNotes },
        own: ctx.isEdit
          ? { coYear: key.CO_YEAR, coBook: key.CO_BOOK, vchNo: key.VCH_NO }
          : undefined,
      });
  if (!isSalesQuotation)
    await assertSaleSaveChecksTx(tx, input, {
      isEdit: ctx.isEdit,
      key,
      billOS,
      vchDate: header.VCH_DATE,
    });

  // The sale's ledger, keyed as Sales_Ledr keys it (SALE_LEG, Ac_Ledr.cs:61-172).
  //
  // Cheque posts to BANK_AC (:116-118), card to CARD_AC as stored unless the card commission is adjusted on a tax
  // book (:120-122 `CARD_ADJ <> 'Y' OR BOOK_TYPE = 'M'`), each UPI_DATA row to its own account keyed by its own SR_NO
  // (:161-163 INNER JOIN UPI_DATA; the rows are written SR_NO 1..n, saleResiduals.ts saleTenderWrites).
  const bankAc = text(input.bankAc);
  const cardLegs =
    !behavior.cardCommissionAdjustment || saleBookTypes.bookType === 'M' ? cardAmt : 0;
  const cardAc = text(input.cardAc);
  const upiLegs = (input.upiRows ?? []).map((row, i) => ({
    srNo: i + 1,
    ac: text(row.acCode),
    amount: round2s(num(row.amount)),
  }));
  if (!isSalesQuotation) {
    if (chequeAmt !== 0 && !bankAc)
      throw new SaleValidationError(DESKTOP_MESSAGES.CHEQUE_WITHOUT_BANK);
    if (cardLegs !== 0 && !cardAc)
      throw new SaleValidationError('a card amount needs the card account (CARD_AC)');
    // The desktop's UPI amount is the UPI grid's total (TR_SALE.cs:6858-6867) and posts only through UPI_DATA, so a
    // UPI amount without UPI rows would settle the bill without crediting the customer.
    if (upiAmt !== 0 && !upiLegs.length)
      throw new SaleValidationError(
        'a UPI amount needs its UPI rows (account and amount): enter them in the UPI grid',
      );
  }
  // Old metal: one pair per SL_PR_DETL line to its item group's PURC_AC (Ac_Ledr.cs:135-137); an item without one
  // keeps the request account or the historical 'OLDGOLD' default.
  const oldMetalItems = oldMetalRows.map(
    (g) => g.itCode ?? ((g.metal ?? 'G') === 'S' ? 'OS' : 'OG'),
  );
  const purcAcByItem = new Map<string, string>();
  if (!isSalesQuotation && oldMetalItems.length) {
    const rows: Array<{ ic: unknown; pac: unknown }> = await tx.$queryRawUnsafe(
      `SELECT i."IT_CODE" ic, g."PURC_AC" pac FROM "ITEM_MAST" i
         JOIN "GROUP_MAST" g ON g.tenant_id=i.tenant_id AND g."CO_CODE"=i."CO_CODE" AND g."GR_CODE"=i."GR_CODE"
        WHERE i.tenant_id=$1 AND i."CO_CODE"=$2 AND i."IT_CODE"::text = ANY($3::text[])`,
      tenantId,
      input.scope.coCode,
      oldMetalItems,
    );
    for (const row of rows) if (text(row.pac)) purcAcByItem.set(text(row.ic), text(row.pac));
  }
  // Cash paid back posts with the cash slot (Ac_Ledr.cs:143-149 `B.SR_NO = 2`): 27/28 on an estimate book, 29/30 on
  // a tax book for a named customer.
  let cashPaidAc = cashAc;
  if (!isSalesQuotation && cashPaidAmt !== 0 && cashAmt === 0)
    cashPaidAc = await resolveBookAccountTx(tx, input.scope, bookPolicy, 2);
  const cashPaidLegs =
    saleBookTypes.bookType === 'M' || (saleBookTypes.bookType === 'T' && input.acCode !== '00045')
      ? cashPaidAmt
      : 0;
  // The discount pair and the round-off leg 35 post to the book's slot 5 (Ac_Ledr.cs:155-159 `B.SR_NO = 5`).
  const discountAc =
    !isSalesQuotation && (totals.discount !== 0 || roundOffAmt !== 0)
      ? await resolveBookAccountTx(tx, input.scope, bookPolicy, 5)
      : '';

  Object.assign(header, {
    CASH_AMT: postedCash,
    CARD_AMT: cardAmt,
    UPI_AMT: upiAmt,
    CHQ_AMT: chequeAmt,
    ADV_AMT: orderAdjust,
    OLD_GL_AMT: oldGoldAmount,
    OLD_SL_AMT: oldSilverAmount,
    BILL_OS: billOS,
    HM_AMT: hmAmt,
    HM_TAX_AMT: hmTax,
    TCS_AMT: tcs,
    TCS_PRC: tcsPct,
    KASAR_AMT: kasar,
    TOT_AMT: grandWithTcs,
    CR_DAYS: input.crDays ?? null,
    EMP_CODE: input.empCode ?? null,
  });
  // WP-26 lossless reopen (D8): an unchanged edit writes the stored header back as it was.
  if (ctx.isEdit && ctx.persistedHeader)
    settleEditedHeader(header as Record<string, unknown>, ctx.persistedHeader);

  // Old-gold received from the customer: detail (SL_PR_DETL) + stock in-movement (MAIN_STOCK '+').
  const oldGoldDetl = oldMetalRows.map((g, i) => {
    const fine = valuedOldMetal[i]!.fine;
    return {
      ...key,
      SR_NO: i + 1,
      VCH_DATE: header.VCH_DATE,
      VCH_TIME: sharedVoucherTime,
      HD_VCH_NO: ctx.hdVchNo,
      VCH_TYPE: bookPolicy.vchType,
      INOUT_TYPE: bookPolicy.inout,
      ENTRY_TYPE: 'A',
      BOOK_NAME: bookPolicy.bookName,
      AC_CODE: input.acCode,
      IT_CODE: g.itCode ?? ((g.metal ?? 'G') === 'S' ? 'OS' : 'OG'),
      IT_TYPE: valuedOldMetal[i]!.itType,
      PR_COST: num(g.prCost),
      IT_DESC: g.description ?? 'OLD GOLD',
      ITM_PCS: num(g.pcs),
      ITM_GWT: num(g.grossWt),
      ITM_OTH_WT: num(g.otherWt),
      ITM_NWT: num(g.netWt),
      ITM_TOUCH: num(g.touch),
      ITM_FINE: fine,
      CON_PRC: num(g.conversionPct),
      // CON_WT is DERIVED from Con% and the fine weight server-side (G89), not trusted from the client.
      CON_WT: valuedOldMetal[i]!.conversionWt,
      // TR_SALE.cs values the exchange line server-side rather than trusting the posted amount:
      // rate type 'N' applies the rate to net weight, otherwise to fine (or to the conversion weight
      // when one is present), and `Math.Round(basis * rate, 0)` makes it whole rupees. When the
      // operator supplies an amount and no rate, the desktop back-calculates the rate instead. This is
      // the SAME per-row value the header, settlement, ledger and BILL_OS use (G83), computed once above.
      ITM_RATE: valuedOldMetal[i]!.rate,
      NET_AMT: valuedOldMetal[i]!.amount,
      ITM_RATE_TYPE: g.rateType ?? '',
      MAIN_USER: ctx.mainUser,
      HM_ID_WT: 0,
      HM_ID2_WT: 0,
      HM_ID3_WT: 0,
      HM_ID4_WT: 0,
      ITM_OTH: 0,
      HM_ID: null,
      HM_ID2: null,
      HM_ID3: null,
      HM_ID4: null,
      NEW_VCH_NO: null,
      OLD_VCH_NO: null,
    };
  });

  // Satellite tables the desktop TR_SALE also writes: tax register + bill outstanding.
  const vchDate = header.VCH_DATE;
  /**
   * TAX_DATA is the GST register of TAX-INVOICE books only. Every non-UAE Sales_GST insert (Ac_Tax.cs:92-98) filters
   * `B.BOOK_TYPE = 'T' AND A.CO_BOOK NOT IN ('099','199') AND A.NET_AMT <> 0`, so an estimate book ('M') writes no
   * register row even when its bill carries tax; its tax leg still posts (Ac_Ledr.cs:94). The 2024-25 desktop year
   * agrees: 89/89 tax-book sales have TAX_DATA, 0/100 estimate-book sales do.
   *
   * The book the web provisions (seedCompany SL) carries 'T' like the desktop's; migration
   * 20261126120000_web_sales_book_type gave it to the companies provisioned before.
   */
  const saleBookType = saleBookTypes.bookType;
  const writesTaxRegister =
    saleBookType === 'T' && key.CO_BOOK !== '099' && key.CO_BOOK !== '199' && totals.net !== 0;
  const osRow = {
    ...key,
    VCH_TYPE: bookPolicy.vchType,
    INOUT_TYPE: bookPolicy.inout,
    ENTRY_TYPE: 'O',
    BOOK_NAME: bookPolicy.bookName,
    SR_NO: 1,
    VCH_DATE: vchDate,
    VCH_TIME: sharedVoucherTime,
    HD_VCH_NO: ctx.hdVchNo,
    AC_CODE: input.acCode,
    BILL_AMT: grandWithTcs,
    OLD_ADJ_AMT: 0,
    REC_AMT: round2s(grandWithTcs - (billOS + kasar)),
    KASAR_AMT: kasar,
    BILL_GOLD: 0,
    OLD_ADJ_GOLD: 0,
    REC_GOLD: 0,
    KASAR_GOLD: 0,
    BILL_SILVER: 0,
    OLD_ADJ_SILVER: 0,
    REC_SILVER: 0,
    KASAR_SILVER: 0,
    BILL_LC: input.scope.lcCode,
    BILL_YRCD: input.scope.coYear,
    BILL_DBCD: input.scope.coBook,
    BILL_NO: key.VCH_NO,
    BILL_HD_VCH_NO: ctx.hdVchNo,
    BILL_SRNO: 1,
    MAIN_USER: ctx.mainUser,
    DATA_TRFR: 'N',
    DATA_TYPE: 'A',
    // Not set by the save, so the column defaults 'N' apply (MS_UPDATE.cs:25878).
    USER_UPDATE: 'N',
    USER_DELETE: 'N',
    // Written by other desktop forms, not TR_SALE.
    LD_CODE: null,
    NEW_VCH_NO: null,
    OLD_VCH_NO: null,
  };

  Object.assign(osRow, { LD_CODE: null });

  // Built once and shared: the SL_DETL write set and the Rojmel projection must agree, and computing
  // them twice is how they drift.
  const detailRows = computed.map((c, idx) => buildSaleDetailRow(c, idx));

  // B27, Ac_Stock.cs:104-121: Sale_Stk's company-type P branch or the 3 / 4 / 5 rows (saleStockRows.ts).
  const mainStock = saleStockSet({
    ...(await saleStockFactsTx(
      tx,
      input.scope,
      detailRows.map((d) => d.IT_CODE),
    )),
    details: detailRows,
    oldMetal: oldGoldDetl,
    weightOf: (idx) =>
      stockMovementWeights(
        computed[idx]!.in,
        issuedTags.get(idx)?.stock,
        behavior.stockWeightSource,
      ),
    tagWeightDiff: behavior.saleTagWeightDiffReconciled,
    ctx: { key, vchDate: voucherDate, bookPolicy, acCode: input.acCode, mainUser: ctx.mainUser },
  });

  // TR_SALE.cs:14209,15151: hidden book numbering is a separate TEMP_BOOK_DATA sequence.
  await insertRowTx(tx, 'TEMP_BOOK_DATA', tenantId, {
    CO_CODE: input.scope.coCode,
    LC_CODE: input.scope.lcCode,
    CO_BOOK: input.scope.coBook,
    VCH_NO: ctx.hdVchNo,
    BOOK_NAME: configuredBookName,
  });

  // TR_SALE_RTN.cs:13497-13545 (same block in TR_SALE): an edit records one USER_DATA row per
  // changed header column. Written before the rewrite posts so the trail exists even if a later
  // statement in this transaction fails and rolls the voucher back to its prior state.
  if (ctx.isEdit && ctx.persistedHeader) {
    await recordFieldChangesTx(tx, tenantId, {
      key: {
        CO_CODE: key.CO_CODE,
        LC_CODE: key.LC_CODE,
        CO_YEAR: key.CO_YEAR,
        CO_BOOK: key.CO_BOOK,
        VCH_NO: key.VCH_NO,
      },
      acCode: input.acCode,
      vchDate: vchDate,
      bookName: bookPolicy.bookName,
      originalUser: ctx.mainUser,
      editingUser: ctx.editingUser ?? input.mainUser ?? null,
      before: ctx.persistedHeader,
      after: header,
    });
  }

  if (isSalesQuotation) {
    await assertPeriodOpen(tx, tenantId, {
      ledger: { table: 'AC_DATA', lines: [] },
      writes: [{ table: 'SL_DATA', rows: [header] }],
    });
    await insertRowTx(tx, 'SL_DATA', tenantId, header);
    for (const row of detailRows) await insertRowTx(tx, 'SL_DETL', tenantId, row);
    for (const row of idtl) await insertRowTx(tx, 'SL_IDTL', tenantId, row);
    for (const row of oldGoldDetl) await insertRowTx(tx, 'SL_PR_DETL', tenantId, row);
    return { vchNo, totals };
  }

  // The Rojmel — the day book the desktop binds to F11. A second projection of this sale showing metal
  // movement beside money, which AC_DATA cannot carry. Verified against the real desktop database:
  // 3179 rows, and a sale's three ledger legs become one metal row per detail line (the revenue leg
  // split, each carrying that line's pieces and weight) plus a party row and a tax row.
  // See project-memory/parity/ROJMEL-MODEL-VERIFIED.md and modules/shared/rojmel.ts.
  // Slot 4 is the book's advance account; resolved only when an advance actually applies, so a plain
  // sale does not pay for a lookup it will not use.
  if (orderAdjust !== 0) {
    advanceAc = await resolveBookAccountTx(tx, input.scope, bookPolicy, 4);
  }
  // Ac_Rojmel.cs:100: 'OLD PURC - ' + the AC_MAST name of SL_PR_DETL.AC_CODE (the party).
  const oldMetalParty: Array<{ name: unknown }> = oldGoldDetl.length
    ? await tx.$queryRawUnsafe(
        `SELECT "AC_NAME" name FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "AC_CODE"::text=$3::text
          ORDER BY ("LC_CODE"::text=$4) DESC, row_id LIMIT 1`,
        tenantId,
        input.scope.coCode,
        input.acCode,
        input.scope.lcCode,
      )
    : [];
  const { ledger, rojmelRows, taxRows } = salePostingRows({
    key,
    acCode: input.acCode,
    acName: input.acName ?? '',
    taxPartyName: input.acName ?? null,
    billNo: header.BILL_NO,
    voucherDescription: text(header.VCH_DESC),
    voucherDate,
    taxDate: vchDate,
    entryTime: header.VCH_TIME,
    hdVchNo: header.HD_VCH_NO,
    mainUser: header.MAIN_USER,
    bookName: bookPolicy.bookName,
    vchType: bookPolicy.vchType,
    inout: bookPolicy.inout,
    bookType: saleBookTypes.bookType,
    rateUnfix: !!input.rateUnfix,
    totals,
    grand: grandWithTcs,
    incomeLegs,
    lines: computed.map((c, idx) => {
      const item = String(c.in.itCode ?? '').trim();
      return {
        itCode: item,
        revenueAc: saleAcByItem[item] ?? salesAc,
        metal: metalByItem[item],
        requestMetal: c.in.metal,
        itemName: nameByItem[item] ?? '',
        fine: c.calc.fine,
        net: c.calc.net,
        pcs: num(c.in.pcs),
        grossWt: num(c.in.grossWt),
        netWt: num(c.in.netWt),
        // Sales_Rojmel copies SL_DETL.ITM_RATE (Ac_Rojmel.cs:35 A.ITM_RATE), 0 on an unfixed line.
        rate: num((detailRows[idx] as any)?.ITM_RATE),
        detail: detailRows[idx] as Record<string, unknown>,
      };
    }),
    accounts: {
      salesAc,
      controlAc,
      taxAc,
      roundAc,
      tdsAc,
      tcsAc: tcsAccount?.ac ?? 'TCS',
      tcsName: tcsAccount?.name ?? '',
      hmChargeAc: input.hmChargeAc ?? 'HMCHRG',
      discountAc,
      cashAc,
      cashPaidAc,
      bankAc,
      cardAc,
      kasarAc,
      advanceAc,
    },
    tdsAmt,
    tcs,
    hm: { ...hm, byCode: hm },
    roundOffAmt,
    postedCash,
    chequeAmt,
    cardLegs,
    scheme: { ac: text(input.schemeAc), amount: schemeAmt },
    cardAdjusted:
      behavior.cardCommissionAdjustment && cardAmt !== 0
        ? round2s(cardAmt - num(header.CARD_COM_AMT))
        : 0,
    upiLegs,
    orders: orderRows,
    orderAdjust,
    oldMetal: oldGoldDetl.map((g, i) => ({
      row: g as Record<string, unknown>,
      ac: purcAcByItem.get(oldMetalItems[i] ?? '') ?? input.oldGoldAc ?? 'OLDGOLD',
      amount: valuedOldMetal[i]!.amount,
    })),
    partyMasterName: text(oldMetalParty[0]?.name),
    kasar,
    pointValue,
    cashPaidLegs,
    billOS,
    tax: {
      policy: taxPolicy,
      interState,
      ratePct: input.taxRatePct,
      writesRegister: writesTaxRegister,
    },
  });
  assertVoucherBalanced(ledger, roundingResidue);
  const diamondRows = await saleDiamondRowsTx(tx, input.scope, idtl, detailRows);

  await postVoucherTx(tx, tenantId, {
    ledger: { table: 'AC_DATA', lines: ledger },
    bookName: bookPolicy.bookName,
    // PARTY_AC_CODE = SL_DATA.AC_CODE only on the customer's own legs (Ac_Ledr.cs:64, :139 and every party-credit
    // leg); revenue, tax and the receiving account's debit write '' (Ac_Ledr.cs:76-94, :141).
    partyAc: input.acCode,
    desktopRoundingResidue: roundingResidue,
    writes: [
      { table: 'SL_DATA', rows: [header] },
      { table: 'SL_DETL', rows: detailRows },
      ...(idtl.length ? [{ table: 'SL_IDTL', rows: idtl }] : []),
      ...(mainStock.length ? [{ table: 'MAIN_STOCK', rows: mainStock }] : []),
      ...(oldGoldDetl.length ? [{ table: 'SL_PR_DETL', rows: oldGoldDetl }] : []),
      ...(writesTaxRegister && taxRows.length ? [{ table: 'TAX_DATA', rows: taxRows }] : []),
      // The receivable row is written for a named customer only: not for the cash party (00045 or WALKIN) and not for
      // a zero bill (TR_SALE.cs:15736 `tAcCode <> '00045'`, :15744 `MSG2_TOTAL[5,3] <> 0`).
      ...(!isWalkInAccount(input.acCode) && grandWithTcs !== 0
        ? [{ table: 'BILL_OS_DATA', rows: [osRow] }]
        : []),
      ...(rojmelRows.length ? [{ table: 'ROJ_MEL_DATA', rows: rojmelRows }] : []),
      ...saleTenderWrites(
        {
          key,
          vchDate: voucherDate,
          vchTime: sharedVoucherTime,
          hdVchNo: ctx.hdVchNo,
          acCode: input.acCode,
          acName: input.acName ?? '',
          vchType: bookPolicy.vchType,
          inout: bookPolicy.inout,
          bookName: bookPolicy.bookName,
          empCode: input.empCode ?? '',
          mainUser: ctx.mainUser,
        },
        input.upiRows ?? [],
        creditNotes,
        orderRows,
      ),
      ...(diamondRows.length ? [{ table: 'DM_DATA', rows: diamondRows }] : []),
      ...(await voucherRemarkWritesTx(tx, input.scope, header, actualMainBook)), // :15963 Vch_Remark
    ],
  });

  await consumeSaleReferencesTx(tx, input.scope, key.VCH_NO, approvalSources, SaleValidationError);

  if (behavior.touchAutoSave) {
    // TR_BUL_SALE.cs:7684-7735: save party/item touch and labour defaults atomically.
    for (const c of computed) {
      await tx.$executeRawUnsafe(
        `INSERT INTO "TOUCH_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_IT_CODE","AC_TOUCH","AC_WEST","AC_LBR_RATE","AC_LBR_TYPE","MAIN_USER")
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
         ON CONFLICT (tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_IT_CODE") DO UPDATE SET
          "AC_TOUCH"=excluded."AC_TOUCH","AC_WEST"=excluded."AC_WEST",
          "AC_LBR_RATE"=excluded."AC_LBR_RATE","AC_LBR_TYPE"=excluded."AC_LBR_TYPE","MAIN_USER"=excluded."MAIN_USER"`,
        tenantId,
        key.CO_CODE,
        key.LC_CODE,
        input.acCode,
        String(c.in.itCode).slice(0, 5),
        num(c.in.touch),
        num(c.in.westPct),
        num(c.in.labourRate),
        saleLineBasis(c.in, behavior.labourType) || null,
        ctx.mainUser || null,
      );
    }
  }

  // Bill profit (TR_SALE.cs:17009-17045 per line, :19396-19399 total). Costing needs today's ex-tax fine
  // rate and each item's average touch, both read server-side — a client-supplied cost would let the margin
  // be dictated by the request.
  let profit: SaleResult['billProfit'];
  if (billProfitEdition(input.edition) && (await billProfitEnabledTx(tx, input.scope))) {
    const saleRate = await todaySaleRateTx(tx, input.scope, vchDate);
    const touches = await averageTouchByItemTx(
      tx,
      input.scope,
      computed.map((c) => String(c.in.itCode ?? '')),
    );
    // TOT_AMT / NET_AMT must be the COMPUTED line totals, not fields on the request: the input carries
    // weights and rates, and the persisted total is derived by `lineTotalDesktop`. Reading them off the
    // input yielded 0 and made every profit equal to minus the cost.
    const profitLines = computed.map((c) => {
      const lineTotal = lineTotalDesktop({
        itemAmount: c.calc.metal,
        labourAmount: c.calc.labour,
        otherAmount: num(c.in.otherAmount),
      });
      return {
        tagNo: c.in.tagNo,
        itmMrp: num(c.in.mrp),
        tagCost: num(c.in.tagCost),
        krFine: num(c.in.karigarFine),
        netWt: num(c.in.netWt),
        // Both persisted columns hold the same tax-exclusive whole-rupee figure.
        totAmt: lineTotal,
        netAmt: lineTotal,
        avgTouch: touches[String(c.in.itCode ?? '')] ?? 0,
      };
    });
    const computedProfit = billProfit(profitLines, saleRate, { billProfitEnabled: true });
    profit = {
      total: computedProfit.total,
      lines: computedProfit.lines.map((x: { basis: string; cost: number; profit: number }) => ({
        basis: x.basis,
        cost: x.cost,
        profit: x.profit,
      })),
    };
  }

  return { vchNo, totals, ...(profit ? { billProfit: profit } : {}) };
}

/** Create a sale with independent main and hidden desktop voucher numbering. */
export async function createSale(
  prisma: any,
  input: SaleInput,
  lines: SaleLineInput[],
  linkedHook?: LinkedSaleHook,
): Promise<SaleResult> {
  completeSaleScope(input.scope);
  const scope = input.scope;
  return withTxBudget(prisma, scope.tenantId, 'voucher', async (tx: any) => {
    // TR_SALE.cs:15139 allocates the main number from SL_DATA with year in scope.
    const vchNo = await nextVoucherNoTx(tx, scope);
    // TR_SALE.cs:14209,15151 allocates a five-digit hidden number from TEMP_BOOK_DATA without year.
    const hdVchNo = await nextHiddenVoucherNoTx(tx, scope);
    const no = formatVoucherNo(vchNo); // N51: the screen keeps the version for its first edit or delete
    // The linked URD purchases are written under the allocated sale key before the sale (linkedOldPurchaseSale.ts).
    const linked = await linkedHook?.(tx, no, false);
    const saved = await writeSaleTx(tx, input, lines, {
      vchNo,
      hdVchNo,
      mainUser: String(input.mainUser ?? '').trim(),
      persistedClock: undefined,
      isEdit: false,
      linkedOldMetal: linked,
    });
    return {
      ...saved,
      ...(linked ? { linkedOldPurchases: linked.purchases } : {}),
      version: await voucherVersionTx(tx, SALE_WRITE_TABLES, versionKeyOf(scope, no)),
    };
  });
}

/** Create a persisted TR_SALE `SL QUOT` voucher without ledger, tax, stock, rojmel, bill-OS or order postings. */
export async function createSalesQuotation(
  prisma: any,
  input: SaleInput,
  lines: SaleLineInput[],
): Promise<SaleResult> {
  completeSaleScope(input.scope);
  const scope = input.scope;
  return withTxBudget(prisma, scope.tenantId, 'voucher', async (tx: any) => {
    await assertSalesMainBookTx(tx, scope, 'SL QUOT', 'sales quotation');
    const vchNo = await nextVoucherNoTx(tx, scope);
    const hdVchNo = await nextHiddenVoucherNoTx(tx, scope);
    return writeSaleTx(tx, input, lines, {
      vchNo,
      hdVchNo,
      mainUser: String(input.mainUser ?? '').trim(),
      persistedClock: undefined,
      isEdit: false,
      quoteMode: true,
    });
  });
}

export async function getSalesQuotation(
  prisma: any,
  scope: VoucherScope,
  requestedVoucherNo: number | string,
): Promise<Record<string, unknown>> {
  completeSaleScope(scope);
  await withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    await assertSalesMainBookTx(tx, scope, 'SL QUOT', 'sales quotation');
  });
  return getSale(prisma, scope, requestedVoucherNo);
}

export interface DeleteSaleInput {
  scope: VoucherScope;
  vchNo: number | string;
  deleteUser?: string;
  /** The `version` the operator's copy was read with (N51, D17). */
  expectedVersion?: string;
}

const SALES_QUOTATION_WRITE_TABLES = ['SL_DATA', 'SL_DETL', 'SL_IDTL', 'SL_PR_DETL'] as const;

export const SALE_WRITE_TABLES = [
  'SL_DATA',
  'SL_DETL',
  'SL_IDTL',
  'SL_PR_DETL',
  'MAIN_STOCK',
  'AC_DATA',
  'TAX_DATA',
  'BILL_OS_DATA',
  'POINT_DATA',
  'UPI_DATA',
  'CARD_DATA',
  'DM_DATA',
  'CRNT_DATA',
  'ROJ_MEL_DATA',
  'LOT_DETL',
  'REMARK_DATA',
  'AD_ADJ',
  'SL_ORD_ADJ',
] as const;
/** WP-26 (study gap 2): an edit deletes only what the writer rewrites; POINT_DATA, CARD_DATA, LOT_DETL, ... survive. */
const SALE_REWRITE_TABLES = SALE_WRITE_TABLES.filter(
  (t) => !['POINT_DATA', 'CARD_DATA', 'LOT_DETL', 'AD_ADJ'].includes(t),
);
/** N51 (D17): refuse a stale copy; call it after the header lock. A missing token never matches. */
const assertSaleVersionTx = (tx: any, scope: VoucherScope, vchNo: string, expected?: string) =>
  assertVoucherVersionTx(tx, SALE_WRITE_TABLES, versionKeyOf(scope, vchNo), expected ?? '');

type CompleteSaleScope = VoucherScope & { coYear: string; coBook: string };
type LegacyRestore = Record<string, unknown> & {
  CO_CODE: string;
  LC_CODE: string;
  TAG_NO: string;
};

const text = (value: unknown): string => String(value ?? '').trim();
export const saleParams = (scope: CompleteSaleScope, voucherNo: string): unknown[] => [
  scope.tenantId,
  scope.coCode,
  scope.lcCode,
  scope.coYear,
  scope.coBook,
  voucherNo,
];

async function persistedSaleHeaderTx(
  tx: any,
  scope: CompleteSaleScope,
  voucherNo: string,
  extraColumns: readonly string[] = [],
): Promise<Record<string, unknown>> {
  try {
    return await persistedVoucherHeaderTx(tx, {
      table: 'SL_DATA',
      scope,
      voucherNo,
      extraColumns,
    });
  } catch (error) {
    if (error instanceof Error && error.name === 'PersistedVoucherNotFoundError') {
      throw new SaleValidationError(`sale voucher not found: ${voucherNo}`);
    }
    if (error instanceof Error && error.name === 'PersistedVoucherAmbiguousError') {
      throw new SaleValidationError(`sale voucher is ambiguous: ${voucherNo}`);
    }
    throw error;
  }
}

/** Restore every desktop source flag before deleting a sale so an edit can consume it again. */
async function releaseSaleReferencesTx(
  tx: any,
  scope: CompleteSaleScope,
  voucherNo: string,
): Promise<LegacyRestore[]> {
  const params = saleParams(scope, voucherNo);
  const tags: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
    `SELECT "TAG_NO","VCH_SRNO","IT_CODE","ITM_PCS","ITM_GWT","ITM_NWT"
       FROM "SL_DETL"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4
        AND "CO_BOOK"=$5 AND "VCH_NO"=$6
        AND NULLIF(btrim(coalesce("TAG_NO"::text,'')),'') IS NOT NULL
        AND "TAG_NO"::text <> 'N' FOR UPDATE`,
    ...params,
  );
  const legacyRestores: LegacyRestore[] = [];
  for (const tag of tags) {
    const inBar: Array<{ n: unknown }> = await tx.$queryRawUnsafe(
      `SELECT count(*)::int AS n FROM "BAR_DETL"
        WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "TAG_NO"::text=$4
          AND coalesce("VCH_SRNO",0)=coalesce($5::numeric,0)
          AND coalesce("IT_CODE"::text,'')=coalesce($6::text,'')`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      text(tag.TAG_NO),
      tag.VCH_SRNO ?? 0,
      tag.IT_CODE ?? '',
    );
    if (Number(inBar[0]?.n ?? 0) === 0) {
      legacyRestores.push({
        CO_CODE: scope.coCode,
        LC_CODE: scope.lcCode,
        TAG_NO: text(tag.TAG_NO),
        VCH_SRNO: Number(tag.VCH_SRNO ?? 0),
        // NO IT_CODE: TAG_STOCK does not have that column (it carries IT_TYPE), and insertTagTx
        // deliberately THROWS on an undeclared column rather than ignoring it. Including it aborted the
        // entire reversal with `unknown TAG_STOCK column(s) IT_CODE` for any tag that lived only in
        // TAG_STOCK — i.e. imported/legacy stock, which is exactly the case this restore path exists for.
        ITM_PCS: tag.ITM_PCS,
        ITM_GWT: tag.ITM_GWT,
        ITM_NWT: tag.ITM_NWT,
        STK_TYPE: 'R',
      });
    }
  }

  await tx.$executeRawUnsafe(
    `DELETE FROM "SL_ORD_ADJ" a WHERE a.tenant_id=$1 AND a."CO_CODE"=$2 AND a."LC_CODE"=$3
      AND a."CO_YEAR"=$4 AND a."NEW_VCH_NO"::text=$5
      AND (a."OLD_VCH_NO"::text=$6 OR (
        nullif(btrim(coalesce(a."OLD_VCH_NO"::text,'')),'') IS NULL
        AND (SELECT count(*) FROM "SL_DATA" s
              WHERE s.tenant_id=$1 AND s."CO_CODE"=$2 AND s."LC_CODE"=$3
                AND s."CO_YEAR"=$4 AND s."VCH_NO"::text=$5)=1
      ))`,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
    scope.coYear,
    voucherNo,
    scope.coBook,
  );
  await tx.$executeRawUnsafe(
    `UPDATE "SL_ORD_DETL" o SET "TAG_SALE"='N' FROM "SL_DETL" s
      WHERE o.tenant_id=$1 AND s.tenant_id=$1 AND s."CO_CODE"=$2 AND s."LC_CODE"=$3
        AND s."CO_YEAR"=$4 AND s."CO_BOOK"=$5 AND s."VCH_NO"=$6
        AND o."CO_CODE"=s."CO_CODE" AND o."VCH_NO"=s."ORD_NO"
        AND o."CO_YEAR"=s."ORD_YRCD" AND o."CO_BOOK"=s."ORD_DBCD"
        AND coalesce(o."OLD_SRNO",0)=coalesce(s."ORD_SRNO",0)`,
    ...params,
  );
  await tx.$executeRawUnsafe(
    `UPDATE "APR_DETL" a SET "ISU_REC"='N' FROM "SL_DETL" s
      WHERE a.tenant_id=$1 AND s.tenant_id=$1 AND s."CO_CODE"=$2 AND s."LC_CODE"=$3
        AND s."CO_YEAR"=$4 AND s."CO_BOOK"=$5 AND s."VCH_NO"=$6
        AND a."CO_CODE"=s."CO_CODE" AND a."LC_CODE"=s."LC_CODE"
        AND a."CO_YEAR"=s."ISU_YRCD" AND a."CO_BOOK"=s."ISU_DBCD"
        AND a."VCH_NO"=s."ISU_NO" AND coalesce(a."OLD_SRNO",0)=coalesce(s."ISU_SRNO",0)`,
    ...params,
  );
  await tx.$executeRawUnsafe(
    `UPDATE "BAR_DETL" b SET "APR_ISU"='Y',"APP_TRFR"='N' FROM "SL_DETL" s
      WHERE b.tenant_id=$1 AND s.tenant_id=$1 AND s."CO_CODE"=$2 AND s."LC_CODE"=$3
        AND s."CO_YEAR"=$4 AND s."CO_BOOK"=$5 AND s."VCH_NO"=$6
        AND b."CO_CODE"=s."CO_CODE" AND b."LC_CODE"=s."LC_CODE"
        AND b."TAG_NO"=s."TAG_NO" AND coalesce(b."VCH_SRNO",0)=coalesce(s."VCH_SRNO",0)
        AND coalesce(b."IT_CODE"::text,'')=coalesce(s."IT_CODE"::text,'')`,
    ...params,
  );
  return legacyRestores;
}

/** Replace a sales quotation in-place, preserving the desktop hidden voucher identity. */
export async function editSalesQuotation(
  prisma: any,
  input: SaleInput,
  lines: SaleLineInput[],
  requestedVoucherNo: number | string,
): Promise<SaleResult> {
  completeSaleScope(input.scope);
  const scope = input.scope;
  const voucherNo = formatVoucherNo(requestedVoucherNo);
  const requestedDate = voucherDay(input.vchDate);
  return withTxBudget(prisma, scope.tenantId, 'voucher', async (tx: any) => {
    await assertSalesMainBookTx(tx, scope, 'SL QUOT', 'sales quotation');
    const persisted = await persistedSaleHeaderTx(tx, scope, voucherNo);
    const priorHeaderRow: Record<string, unknown> | undefined = (
      await tx.$queryRawUnsafe(
        `SELECT * FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3
           AND "CO_YEAR"=$4 AND "CO_BOOK"=$5 AND "VCH_NO"=$6 LIMIT 1`,
        ...saleParams(scope, voucherNo),
      )
    )[0];
    await assertPeriodOpen(tx, scope.tenantId, {
      ledger: {
        table: 'AC_DATA',
        lines: [{ CO_CODE: scope.coCode, VCH_DATE: persisted.VCH_DATE }],
      },
    });
    await assertPeriodOpen(tx, scope.tenantId, {
      ledger: { table: 'AC_DATA', lines: [{ CO_CODE: scope.coCode, VCH_DATE: requestedDate }] },
    });
    await deleteVoucherWriteSetTx(tx, {
      tables: SALES_QUOTATION_WRITE_TABLES,
      key: { scope, voucherNo },
      tempBook: { voucherNo: formatVoucherNo(text(persisted.HD_VCH_NO)) },
    });
    return writeSaleTx(tx, input, lines, {
      vchNo: Number(voucherNo),
      hdVchNo: formatVoucherNo(text(persisted.HD_VCH_NO)),
      mainUser: text(persisted.MAIN_USER),
      persistedClock: persisted.VCH_CLOCK,
      isEdit: true,
      persistedHeader: priorHeaderRow,
      editingUser: input.mainUser ?? null,
      quoteMode: true,
    });
  });
}

/** Replace a sale in-place, preserving the desktop header identity and audit-free edit semantics. */
export async function editSale(
  prisma: any,
  input: SaleInput,
  lines: SaleLineInput[],
  requestedVoucherNo: number | string,
  expectedVersion: string,
  linkedHook?: LinkedSaleHook,
): Promise<SaleResult> {
  completeSaleScope(input.scope);
  const scope = input.scope;
  const voucherNo = formatVoucherNo(requestedVoucherNo);
  const requestedDate = voucherDay(input.vchDate);
  return withTxBudget(prisma, scope.tenantId, 'voucher', async (tx: any) => {
    const persisted = await persistedSaleHeaderTx(tx, scope, voucherNo);
    await assertSaleVersionTx(tx, scope, voucherNo, expectedVersion); // G170: before any write
    // Full prior header for the USER_DATA edit audit, read BEFORE the write set is replaced.
    const priorHeaderRow: Record<string, unknown> | undefined = (
      await tx.$queryRawUnsafe(
        `SELECT * FROM "SL_DATA" WHERE "CO_CODE"=$1 AND "LC_CODE"=$2 AND "CO_YEAR"=$3
           AND "CO_BOOK"=$4 AND "VCH_NO"=$5 LIMIT 1`,
        scope.coCode,
        scope.lcCode,
        scope.coYear,
        scope.coBook,
        voucherNo,
      )
    )[0];
    // Fail closed before any source flags or voucher rows move: both old and requested dates matter.
    await assertPeriodOpen(tx, input.scope.tenantId, {
      ledger: {
        table: 'AC_DATA',
        lines: [{ CO_CODE: input.scope.coCode, VCH_DATE: persisted.VCH_DATE }],
      },
    });
    await assertPeriodOpen(tx, input.scope.tenantId, {
      ledger: {
        table: 'AC_DATA',
        lines: [{ CO_CODE: input.scope.coCode, VCH_DATE: requestedDate }],
      },
    });
    const linked = await linkedHook?.(tx, voucherNo, true); // after the header lock and the version check

    const hiddenVoucherNo = formatVoucherNo(text(persisted.HD_VCH_NO));
    // A cleared bank leg keeps its clearing across the rewrite (saleBankClearing.ts).
    const clearedLegs = await clearedSaleLegsTx(tx, scope.tenantId, keyOf(scope, voucherNo));
    const savedOrders = await savedSaleOrderRowsTx(tx, saleParams(scope, voucherNo));
    const savedCreditNotes = await savedCreditNoteRowsTx(tx, saleParams(scope, voucherNo));
    const savedLines = await storedSaleLinesTx(tx, saleParams(scope, voucherNo));
    assertSaleRowsKept(savedLines, lines.length, input.entryRights);
    const ref = { ...scope, voucherNo };
    (await linkedReturnGuardTx(tx, 'sale', ref, SaleValidationError))(lines);
    const legacyRestores = await releaseSaleReferencesTx(tx, scope, voucherNo);
    // TR_SALE.cs:15167-15172 replaces the write set and TEMP_BOOK_DATA without DELETE_DATA.
    await deleteVoucherWriteSetTx(tx, {
      tables: SALE_REWRITE_TABLES,
      key: { scope, voucherNo },
      tempBook: { voucherNo: hiddenVoucherNo },
    });
    for (const tag of legacyRestores) {
      await restoreTagTx(tx, scope.tenantId, tag);
    }
    // TR_SALE.cs:14242-14243,14386,21243,15331,15341 preserve hidden no/user/clock.
    const saved = await writeSaleTx(tx, input, lines, {
      vchNo: Number(voucherNo),
      hdVchNo: hiddenVoucherNo,
      mainUser: text(persisted.MAIN_USER),
      persistedClock: persisted.VCH_CLOCK,
      isEdit: true,
      // Desktop compares the FULL reloaded header (SELECT * FROM SL_DATA).
      persistedHeader: priorHeaderRow,
      editingUser: input.mainUser ?? null,
      linkedOldMetal: linked,
      savedOrders,
      savedCreditNotes,
      savedLines,
    });
    await restoreSaleClearingTx(tx, scope.tenantId, keyOf(scope, voucherNo), clearedLegs);
    // N51: the screen keeps the new version for its next save or delete.
    return {
      ...saved,
      ...(linked ? { linkedOldPurchases: linked.purchases } : {}),
      version: await voucherVersionTx(tx, SALE_WRITE_TABLES, versionKeyOf(scope, voucherNo)),
    };
  });
}

/** Reverse a sale and write the desktop TR_SALE 1-header + N-detail DELETE_DATA audit. */
export async function deleteSale(prisma: any, input: DeleteSaleInput): Promise<{ reversed: true }> {
  completeSaleScope(input.scope);
  const scope = input.scope;
  const tenantId = scope.tenantId;
  const voucherNo = formatVoucherNo(input.vchNo);
  const key = keyOf(scope, voucherNo);
  return withTxBudget(prisma, tenantId, 'voucher', async (tx: any) => {
    const bookPolicy = await resolveBookPolicyTx(tx, scope, 'SALES');
    const configuredBookName = await configuredSaleBookNameTx(tx, scope);
    const header = await persistedSaleHeaderTx(tx, scope, voucherNo, [
      'AC_CODE',
      'AC_NAME',
      'TOT_AMT',
      'OLD_GL_AMT',
      'OLD_SL_AMT',
      'CASH_AMT',
      'CARD_AMT',
      'CHQ_AMT',
      'CASH_PAID',
      'KASAR_AMT',
      'VCH_DESC',
    ]);
    await assertSaleVersionTx(tx, scope, voucherNo, input.expectedVersion); // G170
    await assertPeriodOpen(tx, tenantId, {
      ledger: {
        table: 'AC_DATA',
        lines: [{ CO_CODE: input.scope.coCode, VCH_DATE: header.VCH_DATE }],
      },
    });
    await assertNoLinkedReturnTx(tx, 'sale', { ...scope, voucherNo }, SaleValidationError);
    // TR_SALE.cs:16159-16175: the linked URD purchases go with the sale, by the exact SL_BILL_* key and the full
    // purchase delete path, in this transaction and after the sale header lock above.
    await deleteLinkedPurchasesForSaleTx(
      tx,
      {
        tenantId,
        coCode: scope.coCode,
        saleBillNo: voucherNo,
        saleBillLc: scope.lcCode,
        saleBillYear: scope.coYear,
        saleBillBook: scope.coBook,
      },
      input.deleteUser,
    );
    const details: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
      `SELECT "SR_NO","IT_CODE","TAG_NO","NET_AMT","IT_TYPE","ITM_NWT"
         FROM "SL_DETL"
        WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4
          AND "CO_BOOK"=$5 AND "VCH_NO"=$6 ORDER BY "SR_NO" FOR UPDATE`,
      ...saleParams(scope, voucherNo),
    );
    const legacyRestores = await releaseSaleReferencesTx(tx, scope, voucherNo);
    await reverseVoucherTx(tx, tenantId, { tables: [...SALE_WRITE_TABLES], key });
    await tx.$executeRawUnsafe(
      `DELETE FROM "TEMP_BOOK_DATA" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3
        AND "CO_BOOK"=$4 AND "VCH_NO"=$5`,
      tenantId,
      scope.coCode,
      scope.lcCode,
      scope.coBook,
      text(header.HD_VCH_NO),
    );
    const deletedAt = businessNow();
    const common = {
      ...key,
      VCH_DATE: header.VCH_DATE,
      VCH_TIME: header.VCH_TIME,
      DELETE_DATE: deletedAt,
      DELETE_TIME: deletedAt,
      VCH_TYPE: bookPolicy.vchType,
      BOOK_NAME: configuredBookName,
      AC_CODE: header.AC_CODE,
      AC_NAME: header.AC_NAME,
      HD_VCH_NO: header.HD_VCH_NO,
      MAIN_USER: header.MAIN_USER,
      DELETE_USER: input.deleteUser ?? 'system',
    };
    // TR_SALE.cs:16320: exactly one header audit row, SR_NO=0 and configured book identity.
    await insertRowTx(tx, 'DELETE_DATA', tenantId, {
      ...common,
      SR_NO: 0,
      VCH_VAL_DR: num(header.TOT_AMT),
      VCH_VAL_CR: round2s(
        num(header.OLD_GL_AMT) +
          num(header.OLD_SL_AMT) +
          num(header.CASH_AMT) +
          num(header.CARD_AMT) +
          num(header.CHQ_AMT) -
          num(header.CASH_PAID) +
          num(header.KASAR_AMT),
      ),
      FINE_TYPE: 'A',
      VCH_FINE_DR: 0,
      VCH_FINE_CR: 0,
      VCH_DESC: text(header.VCH_DESC).slice(0, 150),
    });
    // TR_SALE.cs:16322: one audit row per SL_DETL line with fine weight in VCH_FINE_CR.
    for (const detail of details) {
      await insertRowTx(tx, 'DELETE_DATA', tenantId, {
        ...common,
        SR_NO: num(detail.SR_NO),
        VCH_VAL_DR: num(detail.NET_AMT),
        VCH_VAL_CR: 0,
        FINE_TYPE: text(detail.IT_TYPE),
        VCH_FINE_DR: 0,
        VCH_FINE_CR: num(detail.ITM_NWT),
        VCH_DESC: `ItCode / ${text(detail.IT_CODE)}   TagNo / ${text(detail.TAG_NO)}`.slice(0, 150),
      });
    }
    for (const tag of legacyRestores) await restoreTagTx(tx, tenantId, tag);
    return { reversed: true };
  });
}

/** Delete a TR_SALE `SL QUOT` voucher and preserve the desktop delete audit trail. */
export async function deleteSalesQuotation(
  prisma: any,
  input: DeleteSaleInput,
): Promise<{ reversed: true }> {
  completeSaleScope(input.scope);
  const scope = input.scope;
  const tenantId = scope.tenantId;
  const voucherNo = formatVoucherNo(input.vchNo);
  const key = keyOf(scope, voucherNo);
  return withTxBudget(prisma, tenantId, 'voucher', async (tx: any) => {
    await assertSalesMainBookTx(tx, scope, 'SL QUOT', 'sales quotation');
    const bookPolicy = await resolveBookPolicyTx(tx, scope, 'SALES QUOTATION');
    const configuredBookName = await configuredSaleBookNameTx(tx, scope);
    const header = await persistedSaleHeaderTx(tx, scope, voucherNo, [
      'AC_CODE',
      'AC_NAME',
      'TOT_AMT',
      'OLD_GL_AMT',
      'OLD_SL_AMT',
      'CASH_AMT',
      'CARD_AMT',
      'CHQ_AMT',
      'CASH_PAID',
      'KASAR_AMT',
      'VCH_DESC',
    ]);
    const details: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
      `SELECT "SR_NO","IT_CODE","TAG_NO","NET_AMT","IT_TYPE","ITM_NWT"
         FROM "SL_DETL"
        WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4
          AND "CO_BOOK"=$5 AND "VCH_NO"=$6 ORDER BY "SR_NO" FOR UPDATE`,
      ...saleParams(scope, voucherNo),
    );
    await reverseVoucherTx(tx, tenantId, {
      tables: [...SALES_QUOTATION_WRITE_TABLES],
      key,
    });
    await tx.$executeRawUnsafe(
      `DELETE FROM "TEMP_BOOK_DATA" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3
        AND "CO_BOOK"=$4 AND "VCH_NO"=$5`,
      tenantId,
      scope.coCode,
      scope.lcCode,
      scope.coBook,
      text(header.HD_VCH_NO),
    );
    const deletedAt = businessNow();
    const common = {
      ...key,
      VCH_DATE: header.VCH_DATE,
      VCH_TIME: header.VCH_TIME,
      DELETE_DATE: deletedAt,
      DELETE_TIME: deletedAt,
      VCH_TYPE: bookPolicy.vchType,
      BOOK_NAME: configuredBookName,
      AC_CODE: header.AC_CODE,
      AC_NAME: header.AC_NAME,
      HD_VCH_NO: header.HD_VCH_NO,
      MAIN_USER: header.MAIN_USER,
      DELETE_USER: input.deleteUser ?? 'system',
    };
    await insertRowTx(tx, 'DELETE_DATA', tenantId, {
      ...common,
      SR_NO: 0,
      VCH_VAL_DR: num(header.TOT_AMT),
      VCH_VAL_CR: round2s(
        num(header.OLD_GL_AMT) +
          num(header.OLD_SL_AMT) +
          num(header.CASH_AMT) +
          num(header.CARD_AMT) +
          num(header.CHQ_AMT) -
          num(header.CASH_PAID) +
          num(header.KASAR_AMT),
      ),
      FINE_TYPE: 'A',
      VCH_FINE_DR: 0,
      VCH_FINE_CR: 0,
      VCH_DESC: text(header.VCH_DESC).slice(0, 150),
    });
    for (const detail of details) {
      await insertRowTx(tx, 'DELETE_DATA', tenantId, {
        ...common,
        SR_NO: num(detail.SR_NO),
        VCH_VAL_DR: num(detail.NET_AMT),
        VCH_VAL_CR: 0,
        FINE_TYPE: text(detail.IT_TYPE),
        VCH_FINE_DR: 0,
        VCH_FINE_CR: num(detail.ITM_NWT),
        VCH_DESC: `ItCode / ${text(detail.IT_CODE)}   TagNo / ${text(detail.TAG_NO)}`.slice(0, 150),
      });
    }
    return { reversed: true };
  });
}
