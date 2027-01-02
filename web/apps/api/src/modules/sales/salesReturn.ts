import { withTxBudget } from '../shared/txBudget.js';
import { desktopLabourTypeFor } from '../shared/labourDesktop.js';
import { formatVoucherNo, nextVoucherNoTx, type VoucherScope } from '../vouchers/numbering.js';
import {
  postVoucherTx,
  reverseVoucherTx,
  assertVoucherBalanced,
  assertPeriodOpen,
  insertRowTx,
  returnRoundingResidue,
  type LedgerLine,
} from '../posting/posting.js';
import {
  billTotals,
  saleReturnAmountBasis,
  saleItemAmountWhole,
  salesReturnRoundingPolicy,
  toIsoDate,
  type BillTotals,
} from '@datacare/core';
import {
  assertSaleTaxRate,
  buildIncomeLegs,
  computeLine,
  lineFine,
  type SaleLineInput,
  SaleValidationError,
} from './sales.js';
import { payoutLegs, receiptLegs } from '../finance/tender.js';
import { resolveTaxPolicyTx } from '../shared/taxPolicy.js';
import { gstTaxRows } from '../shared/taxDataRows.js';
import { resolveBookAccountTx, resolveBookPolicyTx } from '../shared/bookPolicy.js';
import { resolveRoundingPolicyTx } from '../shared/roundingPolicyLoader.js';
import { resolveSettingsBehaviorTx } from '../shared/settingsBehavior.js';
import { buildSaleRojmel, rojmelMetalFor } from '../shared/rojmel.js';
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
  assertSaleReturnSaveTx,
  assertSaleReturnValue,
  SALE_RETURN_MESSAGES,
} from './saleReturnSaveChecks.js';
import { savedIssuedLine, savedReturnHeader, savedReturnLine } from './saleReturnReopen.js';
import { returnSideAmounts } from './saleReturnHeaderAmounts.js';
import {
  generateReturnTagsTx,
  persistedReturnTagsTx,
  type PersistedReturnTag,
} from './saleReturnTags.js';
import {
  buildExchangeLedger,
  exchangeHeaderAmounts,
  exchangeTotals,
  issuedDetailRows,
  issuedRojmelRows,
  issuedStockRows,
  issuedTagIdsTx,
  type PricedLine,
} from './saleReturnExchange.js';
import { returnTagRows } from './saleReturnTagRows.js';
import { isWalkInAccount } from '../masters/walkInParty.js';

export interface SaleReturnInput {
  scope: VoucherScope;
  acCode: string;
  acName?: string;
  billNo?: string;
  origVchNo?: string | number;
  origBook?: string;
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
   * G202: the items handed out in the same voucher (the top grid MSG, saved to SL_DETL with ENTRY_TYPE 'C',
   * TR_SALE_RTN.cs:14783-14860). Absent or empty is a plain return, written as before.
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
const roundTo = (n: number, scale: number): number => {
  const f = 10 ** scale;
  return Math.round((n + Number.EPSILON) * f) / f;
};

function keyOf(s: VoucherScope, vchNo: number): VoucherKey {
  return {
    CO_CODE: s.coCode,
    LC_CODE: s.lcCode,
    CO_YEAR: s.coYear ?? '',
    CO_BOOK: s.coBook ?? 'SRT',
    VCH_NO: formatVoucherNo(vchNo),
  };
}

/**
 * Reverse-of-sale ledger with desktop per-group income legs and actual contra accounts. No round-off leg: the desktop
 * return stores ROF_AMT 0 (TR_SALE_RTN.cs:12538) and SaleReturn_Ledr posts none (Ac_Ledr.cs:1321), so the bill total's
 * rounding is posted nowhere (owner decision 1B, 2026-11-27; returnRoundingResidue).
 */
export function buildReturnLedger(p: {
  key: VoucherKey;
  acCode: string;
  salesAc: string;
  taxAc: string;
  roundAc: string;
  controlAc?: string;
  vchType?: string;
  totals: Pick<BillTotals, 'total' | 'taxable' | 'tax'> & Partial<Pick<BillTotals, 'roundOff'>>;
  incomeLegs?: { ac: string; amount: number }[];
}): LedgerLine[] {
  const base = { ...p.key, VCH_TYPE: p.vchType ?? 'SRTN' };
  const lines: LedgerLine[] = [];
  const income = p.incomeLegs?.length
    ? p.incomeLegs
    : [{ ac: p.salesAc, amount: p.totals.taxable }];
  for (const leg of income)
    if (leg.amount !== 0)
      lines.push({
        ...base,
        AC_CODE: leg.ac,
        LD_CODE: p.acCode,
        DR_AMT: leg.amount,
        CR_AMT: 0,
        SIGN: 'D',
      });
  if (p.totals.total !== 0)
    lines.push({
      ...base,
      AC_CODE: p.acCode,
      LD_CODE: p.controlAc ?? p.salesAc,
      DR_AMT: 0,
      CR_AMT: p.totals.total,
      SIGN: 'C',
    });
  if (p.totals.tax !== 0)
    lines.push({
      ...base,
      AC_CODE: p.taxAc,
      LD_CODE: p.acCode,
      DR_AMT: p.totals.tax,
      CR_AMT: 0,
      SIGN: 'D',
    });
  return lines;
}

export interface SaleReturnResult {
  vchNo: number;
  totals: BillTotals;
}

async function resolveReturnedTagIdentities(
  tx: any,
  input: SaleReturnInput,
  lines: SaleLineInput[],
  persistedTags: Map<string, PersistedReturnTag> = new Map(),
): Promise<Map<number, { VCH_SRNO: number; IT_CODE: string; TAG_SRNO?: number }>> {
  const resolved = new Map<number, { VCH_SRNO: number; IT_CODE: string; TAG_SRNO?: number }>();
  // 'N' is the desktop's loose-stock marker, not a tag: TR_SALE_RTN.cs:3917 copies a sold line's TAG_NO into
  // the return grid as it is, and every tag step skips 'N' (:4773, :8585, :13387, :13395). So an imported
  // untagged line has no tag provenance to check (G191). A tag this voucher generated (B214) is its own: an edit
  // reloads it with its tag id and serial (:10420-10425) and it has no sale to check.
  const tagged = lines
    .map((line, index) => ({ line, index }))
    .filter(({ line, index }) => {
      const tagNo = String(line.tagNo ?? '').trim();
      const own = persistedTags.get(tagNo);
      if (own && own.itCode === String(line.itCode ?? '').trim()) {
        resolved.set(index, { VCH_SRNO: own.vchSrno, IT_CODE: own.itCode, TAG_SRNO: own.tagSrno });
        return false;
      }
      return tagNo !== '' && tagNo.toUpperCase() !== 'N';
    });
  if (!tagged.length) return resolved;
  if (input.origVchNo == null) {
    throw new SaleValidationError('original sale voucher is required for a tagged return');
  }
  const originalBook = String(input.origBook ?? 'SAL').trim();
  const originalNo = formatVoucherNo(input.origVchNo);
  const header: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
    `SELECT "AC_CODE" FROM "SL_DATA"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4
        AND "CO_BOOK"=$5 AND "VCH_NO"=$6 LIMIT 2`,
    input.scope.tenantId,
    input.scope.coCode,
    input.scope.lcCode,
    input.scope.coYear ?? '',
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
      `SELECT "VCH_SRNO","IT_CODE" FROM "SL_DETL"
        WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4
          AND "CO_BOOK"=$5 AND "VCH_NO"=$6 AND "TAG_NO"::text=$7
          AND "IT_CODE"::text=$8 ORDER BY row_id LIMIT 2`,
      input.scope.tenantId,
      input.scope.coCode,
      input.scope.lcCode,
      input.scope.coYear ?? '',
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
    resolved.set(index, { VCH_SRNO: vchSrno, IT_CODE: line.itCode });
  }
  return resolved;
}

type SaleReturnWriteContext = {
  tx: any;
  vchNo: number;
  hdVchNo: string;
  mainUser: string;
  persistedClock?: unknown;
  /** The stored header read before the rewrite, for the USER_DATA edit audit (TR_SALE_RTN.cs:13512-13541). */
  persistedHeader?: Record<string, unknown>;
  editingUser?: string;
  /** B214: the tags the saved voucher generated, read before its rows are deleted; the edit keeps them. */
  persistedTags?: Map<string, PersistedReturnTag>;
};

export async function createSaleReturn(
  prisma: any,
  input: SaleReturnInput,
  lines: SaleLineInput[],
  lifecycle?: SaleReturnWriteContext,
): Promise<SaleReturnResult> {
  if (!input.acCode) throw new SaleValidationError('customer account (acCode) is required');
  assertSaleTaxRate(input.taxRatePct);
  const tenantId = input.scope.tenantId;

  const run = async (tx: any): Promise<SaleReturnResult> => {
    // WP-27 (N242): the desktop's save refusals, in its order, before anything is numbered or written.
    await assertSaleReturnSaveTx(tx, input.scope, {
      vchDate: voucherDate(input.vchDate),
      empCode: input.empCode,
      chequeAmt: input.chequeAmt,
      cardAmt: input.cardAmt,
      bankAc: input.bankAc,
      isNew: !lifecycle,
      lines,
    });
    const vchNo = lifecycle?.vchNo ?? (await nextVoucherNoTx(tx, input.scope));
    const hdVchNo =
      lifecycle?.hdVchNo ??
      (await nextHiddenVoucherNoTx(tx, { ...input.scope, coBook: input.scope.coBook ?? 'SRT' }));
    const mainUser = lifecycle?.mainUser ?? String(input.mainUser ?? '').trim();
    const key = keyOf(input.scope, vchNo);
    const bookPolicy = await resolveBookPolicyTx(tx, input.scope, 'SALES RETURN');
    const roundingPolicy = await resolveRoundingPolicyTx(tx, input.scope);
    const returnRoundingPolicy = salesReturnRoundingPolicy(roundingPolicy);
    const behavior = await resolveSettingsBehaviorTx(tx, input.scope);
    // TR_SALE_RTN.cs:4928-4952 has explicit F and G branches; every other company value, including
    // N, blank and the nominal P mode, prices on net + ghat. RATE_TYPE=P still prices by pieces.
    const amountType =
      behavior.saleAmountType === 'F' || behavior.saleAmountType === 'G'
        ? behavior.saleAmountType
        : 'N';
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
    const price = (line: SaleLineInput): PricedLine => {
      const rounded =
        line.rate == null ? line : { ...line, rate: roundingPolicy.roundItemRate(line.rate) };
      const fine = lineFine(rounded);
      const basis = saleReturnAmountBasis(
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
          { ...rounded, metalAmount },
          returnRoundingPolicy,
          amountType,
          behavior.labourIncludesGhat,
          // TR_SALE_RTN.cs:4963 derives a percentage line's rate from the item rate like the Sale, but its basis
          // switch falls back to GROSS weight (:4975-4993), not to net + ghat. The issued grid's CommPassTotal
          // has the same default-gross labour switch (:6920-6959), so both grids are priced alike (G202).
          {
            basis: desktopLabourTypeFor(rounded.labourType, behavior.labourType),
            rule: 'saleReturn',
          },
        ),
      };
    };
    const computed = lines.map(price);
    const issuedInput = input.issuedLines ?? [];
    const issued = issuedInput.map(price);
    const lineNetTotal = computed.reduce((sum, line) => sum + line.calc.net, 0);
    const issuedNetTotal = issued.reduce((sum, line) => sum + line.calc.net, 0);
    // TR_SALE_RTN.cs:12398-12405 (WP-27 D9): both grids' nets (G202).
    assertSaleReturnValue(lineNetTotal, issuedNetTotal);
    // G202: an exchange nets the two grids (BILL_TOTAL, TR_SALE_RTN.cs:16381-16429); a plain return keeps its totals.
    const exchange = issued.length
      ? exchangeTotals(
          lineNetTotal,
          issuedNetTotal,
          {
            discountAmount: input.discountAmount,
            taxRatePct: input.taxRatePct,
            interState: taxPolicy.interState,
          },
          returnRoundingPolicy,
        )
      : null;
    const totals = exchange
      ? exchange.totals
      : billTotals(
          {
            lineNetTotal,
            discountAmount: input.discountAmount,
            taxRatePct: input.taxRatePct,
            interState: taxPolicy.interState,
          },
          returnRoundingPolicy,
        );
    const received = exchange?.side === 'received';
    const identities = await resolveReturnedTagIdentities(
      tx,
      input,
      lines,
      lifecycle?.persistedTags,
    );
    // B214: a typed line with a blank TagNo becomes a new tag (TR_SALE_RTN.cs:4596-4604, :4666-4725).
    const generated = await generateReturnTagsTx(tx, input.scope, lines);
    const issuedTagIds = await issuedTagIdsTx(tx, input.scope, issuedInput);

    const itCodes = [
      ...new Set([...lines, ...issuedInput].map((line) => String(line.itCode).trim())),
    ];
    const rows: any[] = await tx.$queryRawUnsafe(
      `SELECT i."IT_CODE" ic,i."IT_NAME" iname,i."IT_TYPE" itype,i."PR_CODE" pcode,g."SALE_AC" sac
         FROM "ITEM_MAST" i
       LEFT JOIN "GROUP_MAST" g ON g.tenant_id=i.tenant_id
        AND g."CO_CODE"=i."CO_CODE" AND g."GR_CODE"=i."GR_CODE"
       WHERE i.tenant_id=$1 AND i."CO_CODE"=$2 AND i."IT_CODE"::text=ANY($3::text[])`,
      tenantId,
      input.scope.coCode,
      itCodes,
    );
    const saleAcByItem: Record<string, string> = {};
    const itemNames = new Map<string, string>();
    const itemIdentity = new Map<string, { itType: string; prCode: string }>();
    for (const row of rows) {
      const item = String(row.ic ?? '').trim();
      const account = String(row.sac ?? '').trim();
      if (item && account) saleAcByItem[item] = account;
      if (item) {
        itemNames.set(item, String(row.iname ?? '').trim());
        itemIdentity.set(item, { itType: str(row.itype), prCode: str(row.pcode) });
      }
    }
    const missing = itCodes.filter((item) => !saleAcByItem[item]);
    if (missing.length)
      throw new SaleValidationError(
        `item/group posting configuration missing: ${missing.join(', ')}`,
      );
    // P0-04: the control account is the book's BOOK_DETL slot 1 (desktop LD_CODE = B.AC_CODE).
    // It also stands in for a per-item revenue account when the item's group has no SALE_AC,
    // and as the caller's explicit override — never a literal 'SALES'.
    const controlAc = await resolveBookAccountTx(tx, input.scope, bookPolicy, 1);
    const salesAc = input.salesAc ?? controlAc;
    const groupNets = (priced: PricedLine[]) =>
      priced.map((line) => ({
        net: line.calc.net,
        ac: saleAcByItem[String(line.in.itCode).trim()] ?? salesAc,
      }));
    const allocate = (priced: PricedLine[], amount: number, lineNet: number) =>
      priced.length ? buildIncomeLegs(groupNets(priced), amount, lineNet) : [];
    const incomeLegs = exchange ? [] : allocate(computed, totals.taxable, lineNetTotal);

    let cashAc = controlAc;
    if (round2(num(input.cashAmt)) !== 0) {
      const configured = await resolveBookAccountTx(tx, input.scope, bookPolicy, 2);
      if (input.cashAc && input.cashAc.trim() !== configured)
        throw new SaleValidationError('cash account does not match BOOK_DETL configuration');
      cashAc = configured;
    }
    let roundAc = controlAc;
    let kasarAc = controlAc;
    if (round2(num(input.kasar)) !== 0) {
      // The paid side's kasar is BOOK_DETL slot 3 (legs 28/29), the received side's slot 4 (legs 26/27,
      // Ac_Ledr.cs SaleReturn_Ledr).
      const configured = await resolveBookAccountTx(tx, input.scope, bookPolicy, received ? 4 : 3);
      if (
        (input.roundAc && input.roundAc.trim() !== configured) ||
        (input.kasarAc && input.kasarAc.trim() !== configured)
      )
        throw new SaleValidationError('round/kasar account does not match BOOK_DETL configuration');
      roundAc = configured;
      kasarAc = configured;
    }

    const requestedDate = voucherDate(input.vchDate);
    const vchDate = voucherTimestamp(requestedDate, lifecycle?.persistedClock);
    const originalBook = input.origVchNo == null ? null : String(input.origBook ?? 'SAL').trim();
    const originalNo = input.origVchNo == null ? null : formatVoucherNo(input.origVchNo);
    const tagOf = (index: number, line: PricedLine): string =>
      generated.get(index)?.tagNo ?? (str(line.in.tagNo) || 'N');
    const tagIdOf = (index: number): number =>
      identities.get(index)?.VCH_SRNO ?? generated.get(index)?.vchSrno ?? 0;
    const detl = computed.map((line, index) => ({
      ...key,
      VCH_DATE: vchDate,
      VCH_TYPE: bookPolicy.vchType,
      INOUT_TYPE: 'I',
      ENTRY_TYPE: 'R',
      BOOK_NAME: bookPolicy.bookName,
      AC_CODE: input.acCode,
      SR_NO: index + 1,
      IT_CODE: line.in.itCode,
      TAG_NO: tagOf(index, line),
      VCH_SRNO: tagIdOf(index),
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
      TAX_PRC: input.taxRatePct,
      RTN_IT_TAX_AMT: round2((line.calc.net * input.taxRatePct) / 100),
      DESIGN_NO: line.in.designNo ?? null,
      ITM_SIZE: line.in.itmSize ?? null,
      // TR_SALE_RTN.cs carries the full item costing on the return line, mirroring SL_DETL: without
      // these the returned item loses its labour basis, tag cost and margin, so a re-issue of the same
      // tag would be priced from nothing. Widths verified against the live schema (KR_NAME 5, PR_CODE 2).
      OLD_SRNO: num(line.in.oldSrNo),
      ITM_OTH_WT: num(line.in.otherWt),
      ITM_GHT_WT: num(line.in.ghtWt),
      // The desktop basis code (G/N/K/P) as Sale stores it; the old first letter ('p') could not be read back.
      LBR_TYPE: desktopLabourTypeFor(line.in.labourType, behavior.labourType) || null,
      LBR_PRC: num(line.in.labourPct),
      LBR_RATE: line.calc.labourRate ?? num(line.in.labourRate),
      TAG_LBR_PRC: num(line.in.tagLabourPct),
      TAG_LBR_RATE: num(line.in.tagLabourRate),
      TAG_LBR_AMT: num(line.in.tagLabourAmount),
      TAG_OTH_AMT: num(line.in.tagOtherAmount),
      ITM_MRP: num(line.in.mrp),
      RATE_TYPE: str(line.in.rateType).slice(0, 1) || null,
      IT_TYPE: str(line.in.itType).slice(0, 1) || null,
      DATA_TRFR: str(line.in.dataTransfer).slice(0, 1) || null,
      KR_NAME: str(line.in.karigarName).slice(0, 5) || null,
      TAG_COST: num(line.in.tagCost),
      ITM_MARGIN: num(line.in.margin),
      PR_CODE: str(line.in.prCode).slice(0, 2) || null,
      TAG_SRNO: num(line.in.tagSrNo),
      TAG_TYPE: str(line.in.tagType).slice(0, 1) || null,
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
      ITM_REMARK: str(line.in.remark).slice(0, 50) || null,
      DISC_PRC: line.in.discountPct == null ? null : num(line.in.discountPct),
      EMP_CODE: str(line.in.employeeCode).slice(0, 5) || null,
      DESIGN_IMG_ID: str(line.in.designImageId).slice(0, 50) || null,
      VCH_TIME: vchDate,
      HD_VCH_NO: hdVchNo,
      MAIN_USER: mainUser,
    }));
    // B214: a tag the return generates carries ITEM_MAST's identity and its serial (TR_SALE_RTN.cs:4174-4177,
    // :14119-14162); one kept from the voucher's own earlier save keeps its serial.
    const ownTags = new Set<number>();
    for (const [index, tag] of generated) {
      const row = detl[index] as Record<string, unknown>;
      ownTags.add(index);
      row.TAG_SRNO = tag.tagSrno;
      row.PR_CODE ??= tag.item.prCode.slice(0, 2) || null;
      row.TAG_TYPE ??= tag.item.tagType.slice(0, 1) || null;
      row.RATE_TYPE ??= tag.item.rateType.slice(0, 1) || null;
      row.IT_TYPE ??= tag.item.itType.slice(0, 1) || null;
    }
    for (const [index, identity] of identities)
      if (identity.TAG_SRNO != null) {
        ownTags.add(index);
        (detl[index] as Record<string, unknown>).TAG_SRNO = identity.TAG_SRNO;
      }
    const empCode = str(input.empCode) || null;
    // G202: the issued lines' identity columns default from ITEM_MAST as the item pick fills them (:14848-14850).
    const issuedPriced = issued.map((line) => {
      const item = itemIdentity.get(str(line.in.itCode));
      return {
        ...line,
        in: {
          ...line.in,
          itType: line.in.itType ?? (item?.itType || undefined),
          prCode: line.in.prCode ?? (item?.prCode || undefined),
        },
      };
    });
    const issuedDetl = issuedDetailRows({
      key,
      vchDate,
      vchType: bookPolicy.vchType,
      bookName: bookPolicy.bookName,
      acCode: input.acCode,
      empCode,
      hdVchNo,
      mainUser,
      lines: issuedPriced,
      tagIds: issuedTagIds,
      itemNames,
      labourTypeOf: (line) => desktopLabourTypeFor(line.labourType, behavior.labourType) || null,
    });
    const header = {
      ...key,
      BILL_NO: input.billNo ?? formatVoucherNo(vchNo),
      ISU_NO: originalNo,
      ISU_DBCD: originalBook,
      ISU_LC_CODE: originalNo ? input.scope.lcCode : null,
      ISU_YRCD: originalNo ? (input.scope.coYear ?? '') : null,
      AC_CODE: input.acCode,
      AC_NAME: input.acName ?? null,
      EMP_CODE: empCode,
      BANK_AC: str(input.bankAc) || null,
      VCH_DATE: vchDate,
      DISC_AMT: totals.discount,
      TAX_CODE: taxPolicy.taxCode,
      AC_GST_TYPE: taxPolicy.accountGstType,
      TAX_PRC: input.taxRatePct,
      TAX_AMT: totals.tax,
      CGST_TAX: totals.cgst,
      SGST_TAX: totals.sgst,
      IGST_TAX: totals.igst,
      ROF_AMT: 0, // TR_SALE_RTN.cs:12538
      VCH_TIME: vchDate,
      ENTRY_TIME: vchDate,
      HD_VCH_NO: hdVchNo,
      MAIN_USER: mainUser,
    };
    const tenderBase = { ...key, VCH_TYPE: bookPolicy.vchType };
    const tenderParams = {
      partyAc: input.acCode,
      cashAmt: input.cashAmt,
      chequeAmt: input.chequeAmt,
      cardAmt: input.cardAmt,
      upiAmt: input.upiAmt,
      kasar: input.kasar,
      cashAc,
      bankAc: input.bankAc,
      kasarAc,
    };
    // The shop pays on the payment side (legs 24/25, 28/29), the customer on the received side (22/23, 26/27).
    const refund = received
      ? receiptLegs(tenderBase, tenderParams)
      : payoutLegs(tenderBase, tenderParams);
    let ledger: LedgerLine[];
    let residue: number;
    if (exchange) {
      const pay = exchange.side === 'payment';
      const built = buildExchangeLedger({
        base: tenderBase,
        acCode: input.acCode,
        controlAc,
        taxAc,
        ex: exchange,
        returnedLegs: allocate(
          computed,
          round2(exchange.returnedNet - (pay ? totals.discount : 0)),
          lineNetTotal,
        ),
        issuedLegs: allocate(
          issued,
          round2(exchange.issuedNet - (pay ? 0 : totals.discount)),
          issuedNetTotal,
        ),
      });
      ledger = built.legs;
      residue = built.residue;
    } else {
      ledger = buildReturnLedger({
        key,
        acCode: input.acCode,
        salesAc,
        taxAc,
        roundAc,
        controlAc,
        vchType: bookPolicy.vchType,
        totals,
        incomeLegs,
      });
      residue = -totals.roundOff;
    }
    ledger.push(...refund.legs);
    const roundingResidue = returnRoundingResidue(residue);
    assertVoucherBalanced(ledger, roundingResidue);
    Object.assign(
      header,
      exchange
        ? exchangeHeaderAmounts(exchange, refund, input, issued)
        : returnSideAmounts(totals, refund, input),
    );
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

    const taxBase = {
      ...key,
      TRAN_TYPE: 'S',
      BOOK_NAME: bookPolicy.bookName,
      VCH_DATE: vchDate,
      AC_CODE: input.acCode,
      PARTY_NAME: input.acName ?? null,
      NET_AMT: totals.taxable,
      DISC_AMT: totals.discount,
      TOT_AMT: totals.total,
      TAX_SIGN: '-',
      TAX_CODE: taxPolicy.taxCode,
    };
    const taxRows: Record<string, unknown>[] =
      totals.tax !== 0
        ? gstTaxRows(taxBase, taxPolicy, {
            interState: taxPolicy.interState,
            ratePct: input.taxRatePct,
            igst: totals.igst,
            sgst: totals.sgst,
            cgst: totals.cgst,
          })
        : [];
    // SaleReturn_Stk (Ac_Stock.cs:239-249): the returned line comes in as SR_NO 2 with the line's SR_NO in ISR_NO, so
    // an issued line (SR_NO 1, G202) of the same grid row number is its own row.
    const mainStock = computed.map((line, index) => ({
      ...key,
      SR_NO: 2,
      ISR_NO: index + 1,
      VCH_DATE: vchDate,
      STK_DATE: vchDate,
      VCH_TYPE: bookPolicy.vchType,
      BOOK_NAME: bookPolicy.bookName,
      AC_CODE: input.acCode,
      IT_CODE: line.in.itCode,
      TAG_NO: tagOf(index, line),
      VCH_SRNO: tagIdOf(index),
      TBL_CODE: line.in.tblCode ?? null,
      DESIGN_NO: line.in.designNo ?? null,
      ITM_SIZE: line.in.itmSize ?? null,
      TR_TYPE: 'I',
      ITM_SIGN: '+',
      ITM_QTY: 1,
      ITM_PCS: num(line.in.pcs) || 1,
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
      // Ac_Stock.cs:247 copies the returned line into the karigar columns (KR_NWT, KR_TOUCH, KR_WEST, KR_FINE and
      // KR_COST = TAG_COST). Stock Report's movement grid shows KR_FINE for a '+' row (RP_STOCK.cs:2896), so a return
      // must carry its fine there or the report shows 0.000.
      KR_NWT: roundTo(num(line.in.netWt), 3), // the SL_DETL_RTN column scales: NET_WT 3, WEST 4, TAG_COST 2
      KR_TOUCH: num(line.in.touch),
      KR_WEST: roundTo(num(line.in.westPct), 4),
      KR_FINE: line.calc.fine,
      KR_COST: roundTo(num(line.in.tagCost), 2),
    }));
    const issuedStock = issuedStockRows({
      key,
      vchDate,
      vchType: bookPolicy.vchType,
      bookName: bookPolicy.bookName,
      acCode: input.acCode,
      empCode,
      mainUser,
      detail: issuedDetl,
    });
    const { barData, barDetl } = returnTagRows({
      key,
      vchDate,
      acCode: input.acCode,
      vchType: bookPolicy.vchType,
      bookName: bookPolicy.bookName,
      hdVchNo,
      mainUser,
      empCode,
      detail: detl,
      ownTags,
    });

    await insertRowTx(tx, 'TEMP_BOOK_DATA', tenantId, {
      CO_CODE: input.scope.coCode,
      LC_CODE: input.scope.lcCode,
      CO_BOOK: input.scope.coBook ?? 'SRT',
      VCH_NO: hdVchNo,
      BOOK_NAME: bookPolicy.bookName,
    });
    // The Rojmel, inward. A sales return brings metal BACK IN, so its rows carry SIGN '+' and mirror the
    // original sale: the revenue account is debited and the party credited. IT_TYPE comes from the
    // line's own item type, which SL_DETL_RTN already records.
    const rojmelCtx = {
      scope: { coCode: input.scope.coCode, lcCode: input.scope.lcCode, coYear: key.CO_YEAR },
      key,
      coBook: key.CO_BOOK,
      vchNo: key.VCH_NO,
      vchDate,
      vchType: bookPolicy.vchType,
      bookName: bookPolicy.bookName,
      partyName: input.acName ?? '',
      partyCode: input.acCode,
    };
    const rojmelRows = buildSaleRojmel(
      rojmelCtx,
      computed.map((line, index) => {
        const item = String(line.in.itCode ?? '').trim();
        return {
          lineNo: index + 1,
          revenueAc: saleAcByItem[item] ?? salesAc,
          amount: line.calc.net,
          metal: rojmelMetalFor(line.in.itType),
          pcs: num(line.in.pcs),
          grossWt: num(line.in.grossWt),
          netWt: num(line.in.netWt),
          rate: num(line.in.rate),
        };
      }),
      { taxAc, taxAmount: totals.tax, partyAmount: received ? 0 : totals.total },
      false, // inward: metal returns to stock, party credited
    );
    // G202: each issued line is a day-book row of its own (SaleReturn_RojMel type 04 + SR_NO).
    rojmelRows.push(
      ...issuedRojmelRows(rojmelCtx, issuedDetl, (it) => saleAcByItem[it] ?? salesAc, itemNames),
    );
    // TR_SALE_RTN.cs:13194-13295: the outstanding row of the received side, for a named party only.
    const osRow =
      exchange && received && totals.total !== 0 && !isWalkInAccount(input.acCode)
        ? {
            ...key,
            SR_NO: 1,
            VCH_DATE: vchDate,
            HD_VCH_NO: hdVchNo,
            AC_CODE: input.acCode,
            VCH_TYPE: bookPolicy.vchType,
            INOUT_TYPE: bookPolicy.inout,
            ENTRY_TYPE: 'O',
            BOOK_NAME: bookPolicy.bookName,
            BILL_AMT: totals.total,
            REC_AMT: round2(totals.total - (num(header.BILL_OS) + refund.kasar)),
            KASAR_AMT: refund.kasar,
            BILL_GOLD: 0,
            REC_GOLD: 0,
            KASAR_GOLD: 0,
            BILL_SILVER: 0,
            REC_SILVER: 0,
            KASAR_SILVER: 0,
            OLD_ADJ_AMT: 0,
            OLD_ADJ_GOLD: 0,
            OLD_ADJ_SILVER: 0,
            BILL_LC: input.scope.lcCode,
            BILL_YRCD: key.CO_YEAR,
            BILL_DBCD: key.CO_BOOK,
            BILL_NO: key.VCH_NO,
            BILL_HD_VCH_NO: hdVchNo,
            BILL_SRNO: 1,
            VCH_TIME: vchDate,
            MAIN_USER: mainUser,
            DATA_TRFR: 'N',
            DATA_TYPE: 'A',
          }
        : null;

    await postVoucherTx(tx, tenantId, {
      ledger: { table: 'AC_DATA', lines: ledger },
      bookName: bookPolicy.bookName,
      desktopRoundingResidue: roundingResidue,
      writes: [
        { table: 'SL_DATA', rows: [header] },
        { table: 'SL_DETL_RTN', rows: detl },
        ...(issuedDetl.length ? [{ table: 'SL_DETL', rows: issuedDetl }] : []),
        { table: 'MAIN_STOCK', rows: [...issuedStock, ...mainStock] },
        ...(barData.length ? [{ table: 'BAR_DATA', rows: barData }] : []),
        ...(barDetl.length ? [{ table: 'BAR_DETL', rows: barDetl }] : []),
        ...(taxRows.length ? [{ table: 'TAX_DATA', rows: taxRows }] : []),
        ...(osRow ? [{ table: 'BILL_OS_DATA', rows: [osRow] }] : []),
        ...(rojmelRows.length ? [{ table: 'ROJ_MEL_DATA', rows: rojmelRows }] : []),
      ],
    });
    return { vchNo, totals };
  };
  return lifecycle ? run(lifecycle.tx) : withTxBudget(prisma, tenantId, 'voucher', run);
}

export async function saleForReturn(
  prisma: any,
  input: {
    scope: VoucherScope;
    origVchNo: string | number;
    origBook?: string;
    /**
     * false (the Import box, TR_SALE_RTN.cs:16528-16545): the whole bill, refused once any return of it exists
     * (:16534-16540). true (the single-item picker, :3882): only the lines whose tag is not on a return of it.
     */
    remaining?: boolean;
  },
): Promise<{
  acCode: string;
  acName: string | null;
  taxRatePct: number;
  interState: boolean;
  billNo: string;
  lines: any[];
}> {
  const tenantId = input.scope.tenantId;
  const book = input.origBook ?? 'SAL';
  return withTxBudget(prisma, tenantId, 'read', async (tx: any) => {
    // A return reverses a SALE. A quotation, order or credit-note book shares SL_DATA but is not a source.
    await resolveBookPolicyTx(tx, { ...input.scope, coBook: book }, 'SALES');
    const hdr: any[] = await tx.$queryRawUnsafe(
      `SELECT "AC_CODE","AC_NAME","TAX_PRC","IGST_TAX","BILL_NO" FROM "SL_DATA"
        WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4
          AND "CO_BOOK"=$5 AND "VCH_NO"=$6 LIMIT 1`,
      tenantId,
      input.scope.coCode,
      input.scope.lcCode,
      input.scope.coYear ?? '',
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
        input.scope.coYear ?? '',
        book,
        formatVoucherNo(input.origVchNo),
      );
      if (earlier.length)
        throw new SaleValidationError(
          SALE_RETURN_MESSAGES.alreadyImported(String(earlier[0]?.VCH_NO ?? '').trim()),
        );
    }
    const detail: any[] = await tx.$queryRawUnsafe(
      `SELECT "IT_CODE","TAG_NO","VCH_SRNO",
              coalesce(NULLIF("ITM_PCS"::text,'')::numeric,0)::float "pcs",
              coalesce(NULLIF("ITM_GWT"::text,'')::numeric,0)::float "grossWt",
              coalesce(NULLIF("ITM_NWT"::text,'')::numeric,0)::float "netWt",
              coalesce(NULLIF("ITM_TOUCH"::text,'')::numeric,0)::float "touch",
              coalesce(NULLIF("ITM_RATE"::text,'')::numeric,0)::float "rate",
              coalesce(NULLIF("ITM_AMT"::text,'')::numeric,0)::float "metalAmount",
              coalesce(NULLIF("LBR_AMT"::text,'')::numeric,0)::float "labourAmount",
              coalesce(NULLIF("NET_AMT"::text,'')::numeric,0)::float "net"
         FROM "SL_DETL" d
        WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4
          AND "CO_BOOK"=$5 AND "VCH_NO"=$6
          ${input.remaining ? returnedTagFilter : ''}
        ORDER BY "SR_NO"`,
      tenantId,
      input.scope.coCode,
      input.scope.lcCode,
      input.scope.coYear ?? '',
      book,
      formatVoucherNo(input.origVchNo),
    );
    return {
      acCode: hdr[0].AC_CODE,
      acName: hdr[0].AC_NAME ?? null,
      taxRatePct: Number(hdr[0].TAX_PRC ?? 3),
      interState: Number(hdr[0].IGST_TAX ?? 0) > 0,
      billNo: hdr[0].BILL_NO ?? formatVoucherNo(input.origVchNo),
      lines: detail,
    };
  });
}

type CompleteSaleReturnScope = VoucherScope & { coYear: string; coBook: string };
const SALE_RETURN_WRITE_TABLES = [
  'SL_DATA',
  'SL_DETL_RTN',
  // G202 / B214: the items given out and the tags the return generates.
  'SL_DETL',
  'BAR_DATA',
  'BAR_DETL',
  'MAIN_STOCK',
  'AC_DATA',
  'TAX_DATA',
  'BILL_OS_DATA',
  'ROJ_MEL_DATA',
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
      `SELECT "VCH_NO","VCH_DATE"::text,"VCH_TIME","BILL_NO","HD_VCH_NO","MAIN_USER",
              "AC_CODE","AC_NAME","ISU_NO","ISU_DBCD","EMP_CODE","BANK_AC","DISC_AMT","TAX_CODE","TAX_PRC",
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
    // G202: the items given out in the same voucher.
    const issuedRows: any[] = await tx.$queryRawUnsafe(
      `SELECT * FROM "SL_DETL"
        WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4
          AND "CO_BOOK"=$5 AND "VCH_NO"=$6 ORDER BY "SR_NO"`,
      ...params,
    );
    return {
      ...savedReturnHeader(headers[0], issuedRows.length > 0),
      lines: details.map(savedReturnLine),
      issuedLines: issuedRows.map(savedIssuedLine),
      // N51/D17: PUT sends this back as expectedVersion; a stale copy is 409 voucher-version-conflict.
      version: await voucherVersionTx(tx, SALE_RETURN_WRITE_TABLES, versionKeyOf(scope, voucherNo)),
    };
  });
}

export async function editSaleReturn(
  prisma: any,
  input: SaleReturnInput,
  lines: SaleLineInput[],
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
      extraColumns: ['ISU_NO', 'ISU_DBCD'],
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
    const consumed: any[] = await tx.$queryRawUnsafe(
      `SELECT r."TAG_NO" FROM "SL_DETL_RTN" r JOIN "SL_DETL" s
         ON s.tenant_id=r.tenant_id AND s."CO_CODE"=r."CO_CODE" AND s."LC_CODE"=r."LC_CODE"
        AND s."TAG_NO"=r."TAG_NO" AND coalesce(s."VCH_SRNO",0)=coalesce(r."VCH_SRNO",0)
       WHERE r.tenant_id=$1 AND r."CO_CODE"=$2 AND r."LC_CODE"=$3 AND r."CO_YEAR"=$4
         AND r."CO_BOOK"=$5 AND r."VCH_NO"=$6 AND r."TAG_NO"::text<>'N'
         AND NOT (s."CO_BOOK"::text=coalesce($7::text,'') AND s."VCH_NO"::text=coalesce($8::text,'')) LIMIT 1 FOR UPDATE OF r`,
      ...returnParams(scope, voucherNo),
      persisted.ISU_DBCD ?? '',
      persisted.ISU_NO ?? '',
    );
    if (consumed.length)
      throw new SaleValidationError(
        `sales return cannot be edited — returned tag ${text(consumed[0].TAG_NO)} was sold again`,
      );
    const hiddenVoucherNo = formatVoucherNo(text(persisted.HD_VCH_NO));
    // B214: the tags this voucher generated keep their number, tag id and serial (TR_SALE_RTN.cs:10420-10425).
    const persistedTags = await persistedReturnTagsTx(tx, returnParams(scope, voucherNo));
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
      persistedTags,
    });
  });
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
      extraColumns: ['AC_CODE', 'AC_NAME', 'TOT_AMT', 'RTN_TOT_AMT'],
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
    // Fail-closed, as the edit: a tag this return generated (B214) may not be removed once it was sold.
    const soldTag: Array<{ TAG_NO: unknown }> = await tx.$queryRawUnsafe(
      `SELECT b."TAG_NO" FROM "BAR_DETL" b JOIN "SL_DETL" s
         ON s.tenant_id=b.tenant_id AND s."CO_CODE"=b."CO_CODE" AND s."LC_CODE"=b."LC_CODE"
        AND s."TAG_NO"=b."TAG_NO" AND coalesce(s."VCH_SRNO",0)=coalesce(b."VCH_SRNO",0)
       WHERE b.tenant_id=$1 AND b."CO_CODE"=$2 AND b."LC_CODE"=$3 AND b."CO_YEAR"=$4
         AND b."CO_BOOK"=$5 AND b."VCH_NO"=$6 LIMIT 1`,
      ...returnParams(scope, voucherNo),
    );
    if (soldTag.length)
      throw new SaleValidationError(
        `sales return cannot be deleted — its tag ${text(soldTag[0]?.TAG_NO)} was sold`,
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
