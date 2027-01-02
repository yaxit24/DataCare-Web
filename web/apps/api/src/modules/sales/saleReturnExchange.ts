import { billTotals, round, type BillTotals, type MoneyRoundingPolicy } from '@datacare/core';
import type { LedgerLine } from '../posting/posting.js';
import { rojmelLedrKey, blank, rojmelMetalFor, type RojmelContext, type RojmelRow } from '../shared/rojmel.js';
import type { VoucherScope } from '../vouchers/numbering.js';
import type { TenderResult } from '../finance/tender.js';
import { SaleValidationError, type SaleLineInput } from './sales.js';
import { SALE_RETURN_MESSAGES } from './saleReturnSaveChecks.js';

/**
 * G202: the exchange on a Sales Return, items given out in the same voucher as the items taken back.
 *
 * The desktop form has two grids: the top grid MSG for the items handed out ("TagNo ItCode ItName Design Size HmId Pcs
 * GrWt OthWt NetWt ... ItRate ItAmt LType LbrRate LbrAmt OthAmt", TR_SALE_RTN.cs:5867-6050), saved to SL_DETL with
 * ENTRY_TYPE 'C' (:14783-14860), and the "Receive Item" grid MSG_PR, saved to SL_DETL_RTN (:13030). `BILL_TOTAL`
 * (:16381-16429) nets them:
 *
 *   nAcDrAmt = Math.Round(issued NetAmt total, 0)      nAcCrAmt = Math.Round(returned NetAmt total, 0)
 *   num = nAcCrAmt - nAcDrAmt
 *   num >= 0: column 3 "Payment" (the shop pays): net num, tax num x rate, total Math.Round(num + tax, 0)
 *   num < 0:  column 4 "Received" (the customer pays): total |num|, no tax (the tax cell is computed from column 3,
 *             which is blank, and cleared, :16398-16418)
 *
 * The save writes NET_AMT = nAcDrAmt, RTN_NET_AMT = nAcCrAmt, column 4 into TOT_AMT / CHQ_AMT / CARD_AMT / CASH_AMT /
 * KASAR_AMT / BILL_OS and column 3 into the RTN_* columns (:12623-12809); SaleReturn_Ledr posts each issued line as
 * party Dr / SALE_AC Cr (legs 10 and 11, Ac_Ledr.cs:1360-1363), the received tender as party Cr / cash Dr (22/23, kasar
 * slot 4 26/27) and the paid tender as party Dr / cash Cr (24/25, kasar slot 3 28/29); SaleReturn_Stk takes each issued
 * line out of stock (MAIN_STOCK SR_NO 1, TR_TYPE 'O', '-', Ac_Stock.cs:245) and each returned line in (SR_NO 2, 'I',
 * '+', :247); the outstanding row BILL_OS_DATA is written for a named party when column 4 is not 0 (:13194-13295).
 *
 * The web keeps its own leg numbering and one party leg per side (B43). The two side totals are allocated over the item
 * groups at the whole-rupee values the header stores, so the only unposted residue is the bill total's own rounding.
 */

export interface PricedLine {
  in: SaleLineInput;
  calc: { fine: number; metal: number; labour: number; net: number; labourRate?: number };
}

export type ExchangeSide = 'payment' | 'received';

export interface ExchangeTotals {
  /** nAcDrAmt: the issued lines' net in whole rupees (SL_DATA.NET_AMT). */
  issuedNet: number;
  /** nAcCrAmt: the returned lines' net in whole rupees (SL_DATA.RTN_NET_AMT). */
  returnedNet: number;
  side: ExchangeSide;
  /** The side's bill: on the payment side the return's tax applies; on the received side none. */
  totals: BillTotals;
}

const r2 = (n: number): number => round(n, 2);

export function exchangeTotals(
  returnedLineNet: number,
  issuedLineNet: number,
  input: { discountAmount?: number; taxRatePct: number; interState: boolean },
  policy: MoneyRoundingPolicy,
): ExchangeTotals {
  const returnedNet = policy.roundBillTotal(returnedLineNet);
  const issuedNet = policy.roundBillTotal(issuedLineNet);
  const diff = r2(returnedNet - issuedNet);
  if (diff >= 0)
    return {
      issuedNet,
      returnedNet,
      side: 'payment',
      totals: billTotals(
        {
          lineNetTotal: diff,
          discountAmount: input.discountAmount,
          taxRatePct: input.taxRatePct,
          interState: input.interState,
        },
        policy,
      ),
    };
  return {
    issuedNet,
    returnedNet,
    side: 'received',
    totals: billTotals(
      {
        lineNetTotal: -diff,
        discountAmount: input.discountAmount,
        taxRatePct: 0,
        interState: input.interState,
      },
      policy,
    ),
  };
}

/** The header money columns of an exchange (:12623-12809). */
export function exchangeHeaderAmounts(
  ex: ExchangeTotals,
  tender: Pick<TenderResult, 'cashAmt' | 'kasar' | 'paidNow'>,
  input: { chequeAmt?: number; cardAmt?: number; upiAmt?: number },
  issued: PricedLine[],
): Record<string, number> {
  const cheque = r2(Number(input.chequeAmt ?? 0));
  const card = r2(Number(input.cardAmt ?? 0));
  const outstanding = r2(ex.totals.total - tender.paidNow - tender.kasar);
  const side = (active: boolean, value: number) => (active ? value : 0);
  const pay = ex.side === 'payment';
  return {
    NET_AMT: ex.issuedNet,
    RTN_NET_AMT: ex.returnedNet,
    // MSG_TOT[0, 21] / [0, 22]: the issued grid's labour and other totals (:12643-12648).
    LBR_AMT: r2(issued.reduce((sum, line) => sum + line.calc.labour, 0)),
    OTH_AMT: r2(issued.reduce((sum, line) => sum + Number(line.in.otherAmount ?? 0), 0)),
    TOT_AMT: side(!pay, ex.totals.total),
    CASH_AMT: side(!pay, tender.cashAmt),
    CHQ_AMT: side(!pay, cheque),
    CARD_AMT: side(!pay, card),
    KASAR_AMT: side(!pay, tender.kasar),
    BILL_OS: side(!pay, outstanding),
    UPI_AMT: r2(Number(input.upiAmt ?? 0)),
    RTN_TOT_AMT: side(pay, ex.totals.total),
    RTN_CASH_AMT: side(pay, tender.cashAmt),
    RTN_CHQ_AMT: side(pay, cheque),
    RTN_CARD_AMT: side(pay, card),
    RTN_KASAR_AMT: side(pay, tender.kasar),
    RTN_BILL_OS: side(pay, outstanding),
  };
}

/**
 * The exchange ledger before the tender (web numbering, B43): returned items income Dr / party Cr, issued items party
 * Dr / income Cr, the return's tax on the payment side. The side totals are allocated by `allocate` (buildIncomeLegs)
 * at the whole-rupee values; the discount comes off the side that carries the bill.
 */
export function buildExchangeLedger(p: {
  base: Record<string, unknown>;
  acCode: string;
  controlAc: string;
  taxAc: string;
  ex: ExchangeTotals;
  returnedLegs: { ac: string; amount: number }[];
  issuedLegs: { ac: string; amount: number }[];
}): { legs: LedgerLine[]; residue: number } {
  const { ex } = p;
  const legs: LedgerLine[] = [];
  const add = (ac: string, ld: string, dr: number, cr: number) => {
    if (dr === 0 && cr === 0) return;
    legs.push({
      ...p.base,
      AC_CODE: ac,
      LD_CODE: ld,
      DR_AMT: r2(dr),
      CR_AMT: r2(cr),
      SIGN: dr ? 'D' : 'C',
    } as LedgerLine);
  };
  for (const leg of p.returnedLegs) add(leg.ac, p.acCode, leg.amount, 0);
  for (const leg of p.issuedLegs) add(leg.ac, p.acCode, 0, leg.amount);
  const returnedSum = r2(p.returnedLegs.reduce((s, l) => s + l.amount, 0));
  const issuedSum = r2(p.issuedLegs.reduce((s, l) => s + l.amount, 0));
  if (ex.side === 'payment') {
    // The party is owed the bill total: credited the bill and the issued value, debited the issued value.
    add(p.acCode, p.controlAc, 0, r2(ex.totals.total + issuedSum));
    add(p.acCode, p.controlAc, issuedSum, 0);
    add(p.taxAc, p.acCode, ex.totals.tax, 0);
  } else {
    // The party owes the bill total: debited the bill and the returned value, credited the returned value.
    add(p.acCode, p.controlAc, r2(ex.totals.total + returnedSum), 0);
    add(p.acCode, p.controlAc, 0, returnedSum);
  }
  const dr = legs.reduce((s, l) => s + Number(l.DR_AMT ?? 0), 0);
  const cr = legs.reduce((s, l) => s + Number(l.CR_AMT ?? 0), 0);
  return { legs, residue: round(dr - cr, 3) };
}

/** SL_DETL rows of the issued lines (:14783-14860). */
export function issuedDetailRows(p: {
  key: Record<string, unknown>;
  vchDate: unknown;
  vchType: string;
  bookName: string;
  acCode: string;
  empCode: string | null;
  hdVchNo: string;
  mainUser: string;
  lines: PricedLine[];
  tagIds: Map<number, number>;
  itemNames: Map<string, string>;
  labourTypeOf: (line: SaleLineInput) => string | null;
}): Record<string, unknown>[] {
  const str = (v: unknown) => String(v ?? '').trim();
  const num = (v: unknown) => (v == null ? 0 : Number(v));
  return p.lines.map((line, index) => ({
    ...p.key,
    VCH_DATE: p.vchDate,
    HD_VCH_NO: p.hdVchNo,
    AC_CODE: p.acCode,
    VCH_TYPE: p.vchType,
    INOUT_TYPE: 'I',
    ENTRY_TYPE: 'C',
    BOOK_NAME: p.bookName,
    SR_NO: index + 1,
    OLD_SRNO: num(line.in.oldSrNo),
    IT_CODE: line.in.itCode,
    // ITM_REMARK = the grid's ItName cell (:14808).
    ITM_REMARK:
      (str(line.in.remark) || p.itemNames.get(str(line.in.itCode)) || '').slice(0, 50) || null,
    TAG_NO: str(line.in.tagNo) || 'N',
    TBL_CODE: line.in.tblCode ?? null,
    DESIGN_NO: line.in.designNo ?? null,
    ITM_SIZE: line.in.itmSize ?? null,
    HM_ID: str(line.in.huid).slice(0, 10) || null,
    ITM_PCS: num(line.in.pcs),
    BAG_WT: 0,
    ITM_GWT: num(line.in.grossWt),
    ITM_OTH_WT: num(line.in.otherWt ?? line.in.lessWt),
    ITM_NWT: num(line.in.netWt),
    ITM_GHT_WT: num(line.in.ghtWt),
    ITM_TOUCH: num(line.in.touch),
    ITM_WEST_PRC: num(line.in.westPct),
    ITM_FINE: line.calc.fine,
    RATE_TYPE: str(line.in.rateType).slice(0, 1) || null,
    ITM_RATE: num(line.in.rate),
    ITM_AMT: line.calc.metal,
    LBR_PRC: num(line.in.labourPct),
    LBR_TYPE: p.labourTypeOf(line.in),
    LBR_RATE: line.calc.labourRate ?? num(line.in.labourRate),
    LBR_AMT: line.calc.labour,
    OTH_AMT: num(line.in.otherAmount),
    NET_AMT: line.calc.net,
    HM_AMT: 0,
    ITM_MRP: num(line.in.mrp),
    TAG_COST: num(line.in.tagCost),
    KR_NET_WT: num(line.in.karigarNetWt),
    KR_TOUCH: num(line.in.karigarTouch),
    KR_WEST_PRC: num(line.in.karigarWestPct),
    KR_FINE: num(line.in.karigarFine),
    KR_NAME: str(line.in.karigarName).slice(0, 5) || null,
    IT_TYPE: str(line.in.itType).slice(0, 1) || null,
    PR_CODE: str(line.in.prCode).slice(0, 2) || null,
    VCH_SRNO: p.tagIds.get(index) ?? 0,
    DATA_TRFR: 'N',
    VCH_TIME: p.vchDate,
    MAIN_USER: p.mainUser,
    EMP_CODE: p.empCode,
    ORD_TAG_STK_ADD: 'N',
    DESIGN_IMG_ID: str(line.in.designImageId).slice(0, 50) || null,
  }));
}

/** MAIN_STOCK out rows of the issued lines: SaleReturn_Stk SR_NO 1 (Ac_Stock.cs:245). */
export function issuedStockRows(p: {
  key: Record<string, unknown>;
  vchDate: unknown;
  vchType: string;
  bookName: string;
  acCode: string;
  empCode: string | null;
  mainUser: string;
  detail: Record<string, unknown>[];
}): Record<string, unknown>[] {
  const num = (v: unknown) => (v == null ? 0 : Number(v));
  return p.detail.map((row) => ({
    ...p.key,
    SR_NO: 1,
    ISR_NO: row.SR_NO,
    VCH_DATE: p.vchDate,
    STK_DATE: p.vchDate,
    VCH_TYPE: p.vchType,
    BOOK_NAME: p.bookName,
    AC_CODE: p.acCode,
    IT_CODE: row.IT_CODE,
    TAG_NO: row.TAG_NO,
    VCH_SRNO: row.VCH_SRNO,
    TBL_CODE: row.TBL_CODE,
    TR_TYPE: 'O',
    ITM_SIGN: '-',
    ITM_QTY: 1,
    ITM_PCS: num(row.ITM_PCS),
    ITM_GWT: num(row.ITM_GWT),
    ITM_NWT: num(row.ITM_NWT),
    ITM_TOUCH: num(row.ITM_TOUCH),
    ITM_WEST: 0,
    ITM_FINE: num(row.ITM_FINE),
    ITM_RATE: num(row.ITM_RATE),
    ITM_AMT: num(row.ITM_AMT),
    LBR_RATE: num(row.LBR_RATE),
    LBR_AMT: num(row.LBR_AMT),
    OTH_AMT: num(row.OTH_AMT),
    ITM_MRP: 0,
    NET_AMT: num(row.NET_AMT),
    KR_NWT: num(row.KR_NET_WT),
    KR_TOUCH: num(row.KR_TOUCH),
    KR_WEST: num(row.KR_WEST_PRC),
    KR_FINE: num(row.KR_FINE),
    KR_LBR_AMT: 0,
    KR_OTH_AMT: 0,
    KR_COST: 0,
    EMP_CODE: p.empCode,
    ENTRY_TIME: p.vchDate,
    MAIN_USER: p.mainUser,
    DESIGN_NO: row.DESIGN_NO,
    ITM_SIZE: row.ITM_SIZE,
    ITM_DESC: '',
    ITM_LOT: '',
    ITM_DISC: 0,
  }));
}

/** Day-book rows of the issued lines: `Ac_Rojmel.SaleReturn_RojMel` type 04 + SR_NO, party Cr NET_AMT, sign '-'. */
export function issuedRojmelRows(
  ctx: RojmelContext,
  detail: Record<string, unknown>[],
  saleAcOf: (itCode: string) => string,
  itemNames: Map<string, string>,
): RojmelRow[] {
  const num = (v: unknown) => (v == null ? 0 : Number(v));
  return detail
    .filter((row) => num(row.NET_AMT) !== 0)
    .map((row) => {
      const itCode = String(row.IT_CODE ?? '').trim();
      // '04' + STR(SR_NO): the issued line's own row type (Ac_Rojmel.cs SaleReturn_RojMel, the SL_DETL insert).
      const ledrKey = rojmelLedrKey(ctx.scope, ctx.coBook, ctx.vchNo, '04', num(row.SR_NO));
      return {
        ...blank(ctx, ledrKey),
        AC_CODE: ctx.partyCode,
        LD_CODE: saleAcOf(itCode),
        CR_AMT: num(row.NET_AMT),
        DR_AMT: 0,
        AC_NAME: ctx.partyMasterName ?? ctx.partyName,
        IT_TYPE: rojmelMetalFor(String(row.IT_TYPE ?? '')),
        SIGN: '-',
        ITM_PCS: num(row.ITM_PCS),
        ITM_GWT: num(row.ITM_GWT),
        ITM_NWT: num(row.ITM_NWT),
        ITM_RATE: num(row.ITM_RATE),
        ITM_AMT: num(row.ITM_AMT),
        LBR_RATE: num(row.LBR_RATE),
        LBR_AMT: num(row.LBR_AMT),
        OTH_AMT: num(row.OTH_AMT),
        NET_AMT: num(row.NET_AMT),
        IT_DESC: itemNames.get(itCode) ?? '',
        IT_CODE: itCode,
      };
    });
}

/**
 * The tag id (VCH_SRNO) of each tagged issued line: the tag must be in stock at the location now (its MAIN_STOCK rows
 * net to one piece in), as the grid's tag help lists only stocked tags. A tag given twice is the desktop's
 * "Duplicate Tag No" (TR_SALE_RTN.cs:9313).
 */
export async function issuedTagIdsTx(
  tx: any,
  scope: VoucherScope,
  lines: SaleLineInput[],
): Promise<Map<number, number>> {
  const out = new Map<number, number>();
  const seen = new Set<string>();
  for (const [index, line] of lines.entries()) {
    const tagNo = String(line.tagNo ?? '').trim();
    if (!tagNo || tagNo.toUpperCase() === 'N') continue;
    if (seen.has(tagNo)) throw new SaleValidationError(SALE_RETURN_MESSAGES.duplicateTag);
    seen.add(tagNo);
    await tx.$executeRawUnsafe(
      'SELECT pg_advisory_xact_lock(hashtext($1))',
      `tag-issue|${scope.coCode}|${scope.lcCode}|${tagNo}`,
    );
    const stocked: Array<{ srno: unknown }> = await tx.$queryRawUnsafe(
      `SELECT coalesce(s."VCH_SRNO",0)::float8 srno FROM "MAIN_STOCK" s
        WHERE s.tenant_id=$1 AND s."CO_CODE"=$2 AND s."LC_CODE"=$3 AND s."TAG_NO"::text=$4
          AND s."IT_CODE"::text=$5
        GROUP BY coalesce(s."VCH_SRNO",0)
       HAVING sum(CASE WHEN s."ITM_SIGN"::text='+' THEN 1 ELSE -1 END) > 0`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      tagNo,
      String(line.itCode ?? '').trim(),
    );
    if (stocked.length !== 1)
      throw new SaleValidationError(`tag not available for issue: ${tagNo}`);
    out.set(index, Number(stocked[0]!.srno));
  }
  return out;
}
