import { round, roundHalfEven, type BillTotals } from '@datacare/core';
import {
  assertVoucherBalanced,
  type LedgerLine,
  type PostInput,
  type DesktopRoundingResidue,
} from '../posting/posting.js';
import { buildLineLegs, lineLegKey, type LineLeg } from '../posting/lineLegs.js';
import { requirePostingAccount } from '../shared/postingAccounts.js';
import { gstTaxRows } from '../shared/taxDataRows.js';
import type { ResolvedTaxPolicy } from '../shared/taxPolicy.js';
import { buildPurchaseRojmel, type PurchaseRojmelOptions } from '../shared/purchaseRojmel.js';
import { purchaseExpenseSplit } from '../shared/settingsBehavior.js';
import { rojmelMetalFor } from '../shared/rojmel.js';
import { purchaseDetailCharges, requirePurchaseTds } from './purchaseDesktopRows.js';
import { PurchaseValidationError } from './purchaseValidation.js';
type VoucherKey = {
  CO_CODE: string;
  LC_CODE: string;
  CO_YEAR: string;
  CO_BOOK: string;
  VCH_NO: string;
};
const num = (v: unknown): number => Number(v ?? 0);
const text = (v: unknown): string => String(v ?? '').trim();
const round2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;
const round3 = (n: number): number => Math.round((n + Number.EPSILON) * 1000) / 1000;
export function buildPurchaseLedger(p: {
  key: VoucherKey;
  acCode: string;
  purchaseAc: string;
  taxAc: string;
  roundAc: string;
  controlAc?: string;
  vchType?: string;
  totals: Pick<BillTotals, 'total' | 'taxable' | 'tax' | 'roundOff'>;
  expenseLegs?: LineLeg[];
  tcs?: number;
  tcsAc?: string;
  /** Non-A books with PURC_WITH_LBR='N': labour/other to slot 4 (Ac_Ledr.cs:419-421). */
  labourLeg?: { ac: string; amount: number };
  /**
   * B207: the bill discount (PR_DATA.DISC_AMT) against the book's slot-5 account. Purc_Ledr credits the party
   * TOT_AMT + DISC_AMT (key 01, Ac_Ledr.cs:377) and posts the discount as its own pair: party Dr (27) and slot 5 Cr
   * (28) (Ac_Ledr.cs:462-464). Callers then pass `totals.taxable` before the discount (the expense legs debit
   * NET_AMT, :410-421).
   */
  discount?: { ac: string; amount: number };
  /**
   * B255: the key of the header-path purchase leg - 09 with PURC_WITH_LBR 'Y' (Ac_Ledr.cs:414), 10 without
   * (:419). Line-path legs carry their own `srNo` and take 08 (:410). Defaults to 09.
   */
  expenseCode?: number;
  /**
   * B255: the fixed-rate hallmark charge and its GST, which leg 01 credits inside TOT_AMT + DISC_AMT (Ac_Ledr.cs:377;
   * PR_DATA.TOT_AMT holds them, purchase.ts grandTotal) while legs 16/17 debit them (:440, :442).
   */
  partyExtra?: number;
}): LedgerLine[] {
  const base = { ...p.key, VCH_TYPE: p.vchType ?? 'PURC' };
  const lines: LedgerLine[] = [];
  const discount = p.discount && round2(p.discount.amount) !== 0 ? p.discount : undefined;
  if (p.totals.total + (p.tcs ?? 0) !== 0)
    lines.push({
      ...base,
      AC_CODE: p.acCode,
      legType: PURC_LEG.party,
      LD_CODE: p.controlAc ?? p.purchaseAc,
      DR_AMT: 0,
      CR_AMT: round2(p.totals.total + (p.tcs ?? 0) + (discount?.amount ?? 0) + (p.partyExtra ?? 0)),
      SIGN: 'C',
    });
  const expense =
    p.expenseLegs && p.expenseLegs.length
      ? p.expenseLegs
      : [{ ac: p.purchaseAc, amount: p.totals.taxable }];
  for (const leg of expense)
    if (leg.amount !== 0)
      lines.push({
        ...base,
        // B255: a line-path leg is keyed STR(SR_NO)+'08' (Ac_Ledr.cs:410); the header path 09/10 (:414, :419).
        ...lineLegKey(
          leg,
          leg.srNo == null ? (p.expenseCode ?? PURC_LEG.purchase) : PURC_LEG.linePurchase,
        ),
        AC_CODE: leg.ac,
        LD_CODE: p.acCode,
        DR_AMT: leg.amount,
        CR_AMT: 0,
        SIGN: 'D',
      });
  if (p.labourLeg && p.labourLeg.amount !== 0)
    lines.push({
      ...base,
      legType: PURC_LEG.labour,
      AC_CODE: p.labourLeg.ac,
      LD_CODE: p.acCode,
      DR_AMT: p.labourLeg.amount,
      CR_AMT: 0,
      SIGN: 'D',
    });
  if (p.totals.tax !== 0)
    lines.push({
      ...base,
      legType: PURC_LEG.tax,
      AC_CODE: p.taxAc,
      LD_CODE: p.acCode,
      DR_AMT: p.totals.tax,
      CR_AMT: 0,
      SIGN: 'D',
    });
  // Ac_Ledr.cs:434: parent TAX_MAST account, debit TCS, supplier as LD_CODE.
  if (p.tcs && !p.tcsAc) throw new PurchaseValidationError('TCS posting account is required');
  if (p.tcs)
    lines.push({
      ...base,
      legType: PURC_LEG.tcs,
      AC_CODE: p.tcsAc!,
      LD_CODE: p.acCode,
      DR_AMT: p.tcs,
      CR_AMT: 0,
      SIGN: 'D',
    });
  if (p.totals.roundOff > 0)
    lines.push({
      ...base,
      legType: PURC_LEG.roundOff,
      AC_CODE: p.roundAc,
      LD_CODE: p.acCode,
      DR_AMT: p.totals.roundOff,
      CR_AMT: 0,
      SIGN: 'D',
    });
  else if (p.totals.roundOff < 0)
    lines.push({
      ...base,
      legType: PURC_LEG.roundOff,
      AC_CODE: p.roundAc,
      LD_CODE: p.acCode,
      DR_AMT: 0,
      CR_AMT: Math.abs(p.totals.roundOff),
      SIGN: 'C',
    });
  if (discount) {
    lines.push({
      ...base,
      legType: PURC_LEG.discountParty,
      AC_CODE: p.acCode,
      LD_CODE: discount.ac,
      DR_AMT: round2(discount.amount),
      CR_AMT: 0,
      SIGN: 'D',
    });
    lines.push({
      ...base,
      legType: PURC_LEG.discount,
      AC_CODE: discount.ac,
      LD_CODE: p.acCode,
      DR_AMT: 0,
      CR_AMT: round2(discount.amount),
      SIGN: 'C',
    });
  }
  return lines;
}

/** Allocate the bill taxable across distinct per-group expense accounts, proportional to each group's
 *  line-net share; the last account absorbs the rounding remainder so Σ legs == taxable exactly. */
export function buildExpenseLegs(
  items: { net: number; ac: string }[],
  taxable: number,
  lineNetTotal: number,
): { ac: string; amount: number }[] {
  const R2 = (x: number): number => Math.round((x + 1e-9) * 100) / 100;
  const byAc = new Map<string, number>();
  for (const it of items) byAc.set(it.ac, R2((byAc.get(it.ac) ?? 0) + it.net));
  const acs = [...byAc.keys()];
  // Every item carries a resolved expense account (writer resolves purchaseAc fail-closed, per-group
  // PURC_AC falls back to it), so acs is never empty here; guard the invariant rather than a literal.
  if (acs.length <= 1) {
    const only = acs[0];
    if (!only) throw new PurchaseValidationError('purchase expense account could not be resolved');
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

export function buildPurchaseFineLedger(p: {
  key: VoucherKey;
  acCode: string;
  purchaseAc: string;
  vchType?: string;
  rateUnfix?: boolean;
  purcAcByItem?: Record<string, string>;
  lines: Array<{
    itCode: string;
    metal?: string; // IT_TYPE: G, S or O
    fine: number;
    metalAmount: number;
    otherFineWt?: number;
    silverFineWt?: number;
  }>;
}): LedgerLine[] {
  if (p.rateUnfix) return [];
  // B255: Purc_Ledr's fixed-rate fine legs (Ac_Ledr.cs:466-468), one per detail line, keyed
  // VCH_NO + STR(A.SR_NO) + code, so the line and the code sit right-aligned in 12 after the voucher number:
  //   29  party / D.PURC_AC, A.IT_TYPE, '+', ITM_FINE + ITM_OTH_FINE   when ITM_AMT = 0 AND ITM_FINE <> 0   (:466)
  //   30  party / '00009',   'S',       '+', SILVER_FINE              when ITM_AMT = 0 AND SILVER_FINE <> 0 (:468)
  // (The 2024-25 data was written by an older build that keyed the fine leg 21; the newer build writes 29.)
  const suffix = (line: number, code: number): string =>
    `${line}${String(code).padStart(2, '0')}`.padStart(12, ' ');
  const out: LedgerLine[] = [];
  const leg = (
    line: number,
    code: number,
    ldCode: string,
    metal: string,
    fine: number,
  ): LedgerLine => ({
    ...p.key,
    legKeySuffix: suffix(line, code),
    VCH_TYPE: p.vchType ?? 'PURC',
    AC_CODE: p.acCode,
    LD_CODE: ldCode,
    IT_TYPE: metal,
    SIGN: '+',
    FINE_WT: fine,
    FINE_RATE: 0,
    DR_AMT: 0,
    CR_AMT: 0,
  });
  p.lines.forEach((line, idx) => {
    if (round2(line.metalAmount) !== 0) return;
    const metal = line.metal ?? 'G';
    if (round3(line.fine) !== 0)
      out.push(
        leg(
          idx + 1,
          PURC_LEG.fine,
          p.purcAcByItem?.[line.itCode.trim()] ?? p.purchaseAc,
          metal,
          round3(line.fine + num(line.otherFineWt)),
        ),
      );
    const silver = round3(num(line.silverFineWt));
    if (silver !== 0) out.push(leg(idx + 1, PURC_LEG.silverFine, '00009', 'S', silver));
  });
  return out;
}

/**
 * Purchase leg type codes: Purc_Ledr's own numbering (Ac_Ledr.cs:374-478), the numbering the newer desktop build
 * writes (B255: the 2025-26 real purchase is keyed 09 / fine 29, exactly as the source). The 2024-25 data was
 * written by an older build with tighter codes (03 purchase, 06 tax, 07 TCS, 16/17 cash, 18/19 kasar, 12/13 cheque,
 * 21 fine); the web follows the source, not that build (coordinator decision B255).
 *
 * Fixed-rate (RATE_UNFIX <> 'Y') legs:
 *   01 party Cr TOT_AMT + DISC_AMT, LD slot 1                     (:377)
 *   08 per line D.PURC_AC Dr A.NET_AMT, key STR(SR_NO)+'08'        (:410, book ITM_TYPE 'A')
 *   09 slot 1 Dr NET_AMT                                           (:414, ITM_TYPE <> 'A', PURC_WITH_LBR 'Y')
 *   10 slot 1 Dr NET_AMT - (LBR_AMT + OTH_AMT), 11 slot 4 Dr LBR_AMT + OTH_AMT   (:419, :421, PURC_WITH_LBR 'N')
 *   12 D.TAX_AC Dr TAX_AMT (:431), 13 D.TAX_AC Dr TCS_AMT (:434)
 *   14 party Dr / 15 D.TAX_AC Cr TDS_AMT (:436, :438)
 *   16 00096 Dr HM_AMT (:440), 17 D.TAX_AC Dr HM_TAX_AMT (:442)
 *   18 party Dr / 19 BANK_AC Cr CHQ_AMT   (:444, :446)
 *   20 party Dr / 21 CARD_AC Cr CARD_AMT  (:448, :450)
 *   22 party Dr / 23 slot 2 Cr CASH_AMT   (:452, :454)
 *   24 party Dr / 25 slot 3 Cr KASAR_AMT  (:456, :458)
 *   26 slot 3 ROF_AMT (:460), 27 party Dr / 28 slot 5 Cr DISC_AMT (:462, :464)
 *   29 / 30 per-line fine legs (:466, :468), see buildPurchaseFineLedger
 * The rate-unfixed branch's 07 (HM_TAX_AMT, :406) is the one unfixed leg the web posts.
 */
export const PURC_LEG = {
  party: 1,
  unfixedHallmarkTax: 7,
  linePurchase: 8,
  purchase: 9,
  purchaseLessLabour: 10,
  labour: 11,
  tax: 12,
  tcs: 13,
  tdsParty: 14,
  tds: 15,
  hallmark: 16,
  hallmarkTax: 17,
  chequeParty: 18,
  cheque: 19,
  cardParty: 20,
  card: 21,
  cashParty: 22,
  cash: 23,
  kasarParty: 24,
  kasar: 25,
  /** The typed round-off PR_DATA.ROF_AMT on slot 3 (Ac_Ledr.cs:460); nothing posts the bill total's own rounding. */
  roundOff: 26,
  /** B207: bill discount, party Dr (Ac_Ledr.cs:462) and slot 5 Cr (:464). */
  discountParty: 27,
  discount: 28,
  fine: 29,
  silverFine: 30,
} as const;

/**
 * B252: Purc_Ledr's settlement pairs, each its own key and account (Ac_Ledr.cs:444-458):
 *   18 party Dr / 19 BANK_AC Cr CHQ_AMT; 20 party Dr / 21 CARD_AC Cr CARD_AMT;
 *   22 party Dr / 23 slot 2 Cr CASH_AMT; 24 party Dr / 25 slot 3 Cr KASAR_AMT.
 * The party legs carry PARTY_AC_CODE = A.AC_CODE (:444, :448, :452, :456), as the posting layer gives every leg.
 * Web adaptation: UPI (never stored on PR_DATA) settles with the cheque pair on BANK_AC. A card has its own account only;
 * the save refuses a blank one (TR_PURC.cs:12414-12419 NextDm).
 */
export function purchaseSettlementLegs(
  base: Record<string, unknown>,
  p: {
    partyAc: string;
    cashAmt?: number;
    chequeAmt?: number;
    cardAmt?: number;
    upiAmt?: number;
    kasar?: number;
    cashAc?: string;
    bankAc?: string;
    cardAc?: string;
    kasarAc?: string;
  },
): LedgerLine[] {
  const out: LedgerLine[] = [];
  const pair = (
    partyCode: number,
    accountCode: number,
    amount: number,
    account: () => string,
  ): void => {
    if (amount === 0) return; // any amount but zero, a negative one too (`<> 0`, Ac_Ledr.cs:444-458)
    const ac = account();
    out.push({
      ...base,
      legType: partyCode,
      AC_CODE: p.partyAc,
      LD_CODE: ac,
      DR_AMT: amount,
      CR_AMT: 0,
      SIGN: 'D',
    } as LedgerLine);
    out.push({
      ...base,
      legType: accountCode,
      AC_CODE: ac,
      LD_CODE: p.partyAc,
      DR_AMT: 0,
      CR_AMT: amount,
      SIGN: 'C',
    } as LedgerLine);
  };
  const cheque = round2(round2(num(p.chequeAmt)) + round2(num(p.upiAmt)));
  const card = round2(num(p.cardAmt));
  const cash = round2(num(p.cashAmt));
  const kasar = round2(num(p.kasar));
  const where = 'purchase';
  pair(PURC_LEG.chequeParty, PURC_LEG.cheque, cheque, () =>
    requirePostingAccount('bank-settlement', p.bankAc, `${where} settles ${cheque} by cheque/UPI`),
  );
  pair(PURC_LEG.cardParty, PURC_LEG.card, card, () =>
    requirePostingAccount('bank-settlement', p.cardAc, `${where} settles ${card} by card`),
  );
  pair(PURC_LEG.cashParty, PURC_LEG.cash, cash, () =>
    requirePostingAccount('cash-settlement', p.cashAc, `${where} settles ${cash} in cash`),
  );
  pair(PURC_LEG.kasarParty, PURC_LEG.kasar, kasar, () =>
    requirePostingAccount('kasar', p.kasarAc, `${where} writes off ${kasar}`),
  );
  return out;
}

/**
 * G48: the account a purchase's hallmark charge is debited to when the request names none. The desktop's Purc_Ledr
 * debits it to 00096 HALLMARK EXP A/C (Ac_Ledr.cs:440, `'00096',A.AC_CODE,0,HM_AMT` with LEDR_KEY tail 16), the
 * account Old Field creates (MS_UPDATE.cs:19646); HMEXP is the web's code of that account (seedCompany.ts). The
 * hallmark INCOME account HMCHRG (00097) is the sale's (Ac_Ledr.cs:107) and the purchase day book's (Ac_Rojmel.cs:151).
 */
export const PURCHASE_HALLMARK_EXPENSE_AC = 'HMEXP';

/** PR_DATA.RATE_UNFIX 'Y'. Purc_Ledr first sets a NULL to 'N' (Ac_Ledr.cs:376), so only a stored 'Y' is unfixed. */
export function purchaseRateUnfixed(h: Record<string, unknown>): boolean {
  return text(h.RATE_UNFIX).toUpperCase() === 'Y';
}

/**
 * Whether Purc_Ledr posts the hallmark-charge leg 16 (Dr 00096 HM_AMT) and its GST leg 17: only on a purchase whose
 * rate is fixed, `AND A.HM_AMT <> 0 AND A.RATE_UNFIX <> 'Y'` (Ac_Ledr.cs:440, :442). The day book's hallmark row has
 * no such filter (Ac_Rojmel.cs:151) and is written either way.
 */
export function purchaseHallmarkChargePosts(h: Record<string, unknown>): boolean {
  return num(h.HM_AMT) > 0 && !purchaseRateUnfixed(h);
}

export interface PurchasePostingSettings {
  vchType: string;
  bookName: string;
  purchaseAc: string;
  controlAc: string;
  taxAc: string;
  tcsAc: string;
  roundAc: string;
  cashAc: string;
  kasarAc: string;
  hmChargeAc?: string;
  /** Writer-only fallback when the supplier master has no name; PR_DATA does not retain it. */
  partyName?: string;
  /** AC_MAST.AC_NAME, which the metal day-book rows show (Ac_Rojmel.cs:173); a cash bill's typed name differs. */
  partyMasterName?: string;
  labourAc?: string;
  linePathBook: boolean;
  withLabour: boolean;
  purcAcByItem: Record<string, string>;
  itemNameByItem: Record<string, string>;
  taxPolicy: ResolvedTaxPolicy;
  rojmelOptions: PurchaseRojmelOptions;
  roundBillTotal: (n: number) => number;
  roundTaxAmount: (n: number) => number;
  billTotalDecimals: number;
  /** B207: the book's slot-5 discount account; defaults to the one the day book resolved. */
  discountAc?: string;
  /** UPI is not persisted. Refresh only admits a zero unexplained settlement residual. */
  upiAmt?: number;
  /**
   * B24: false on a book that is not a tax-invoice purchase book (BOOK_TYPE 'T', Ac_Tax.cs:111-132): no TAX_DATA
   * rows. Absent means true (Data Refresh refuses such a voucher before it gets here, purchaseRefresh.ts:79).
   */
  gstRegister?: boolean;
}

/**
 * Pure posting projection of PR_DATA/PR_DETL. Ac_Ledr.cs:377-476, Ac_Rojmel.cs:115-177,
 * Ac_Tax.cs:111-132 (unified/src/csharp_nextdm/DataCareNext).
 * No rate, fine, tax or TCS recalculation: these are saved economic facts. Legs and day-book rows carry the
 * source's codes (PURC_LEG, PURCHASE_ROJMEL_TYPE; B252, B255).
 */
export function purchasePostInput(
  h: Record<string, unknown>,
  details: Record<string, unknown>[],
  s: PurchasePostingSettings,
): PostInput {
  const key: VoucherKey = {
    CO_CODE: text(h.CO_CODE),
    LC_CODE: text(h.LC_CODE),
    CO_YEAR: text(h.CO_YEAR),
    CO_BOOK: text(h.CO_BOOK),
    VCH_NO: text(h.VCH_NO),
  };
  const acCode = text(h.AC_CODE);
  const supplierName = text(h.AC_NAME);
  const taxable = round2(num(h.NET_AMT) - num(h.DISC_AMT));
  // B207: Purc_Ledr debits the purchase accounts with NET_AMT before the bill discount (Ac_Ledr.cs:410-421) and posts
  // the discount as its own pair against the book's slot 5 (:462-464).
  const discountAmt = round2(num(h.DISC_AMT));
  const discountAc = s.discountAc ?? s.rojmelOptions.discountAccount ?? '';
  if (discountAmt !== 0 && !discountAc)
    throw new PurchaseValidationError('discount account is required (purchase book slot 5)');
  const expenseBase = discountAmt ? round2(num(h.NET_AMT)) : taxable;
  const tcs = num(h.TCS_AMT);
  const tax = num(h.TAX_AMT);
  const rof = num(h.ROF_AMT);
  const gross = taxable + tax + tcs + rof;
  // Row 5 is rounded after the TDS and TOT_AMT adds it back (TR_PURC.cs:15081, :12594).
  const tds = num(h.TDS_AMT);
  const billWithTcs = round2(s.roundBillTotal(round(gross - tds, 4)) + tds);
  // With a discount the debits carry NET_AMT and the credits TOT + DISC, so the residue is measured on that pair.
  const posted = discountAmt ? expenseBase - discountAmt + tax + tcs + rof : gross;
  const residue: DesktopRoundingResidue = {
    amount: billWithTcs === 0 ? 0 : roundHalfEven(posted - billWithTcs, 3),
    bound: 0.5 * 10 ** -s.billTotalDecimals,
  };
  // The line legs post A.NET_AMT (Ac_Ledr.cs:410), commission or Mrp included (purchaseDetailCharges).
  const charges = details.map(purchaseDetailCharges);
  const splits = charges.map((c) =>
    purchaseExpenseSplit(c.net, c.labour, c.other, s.linePathBook || s.withLabour),
  );
  const labourOther = round2(splits.reduce((n, d) => n + d.labourOther, 0));
  const expenseLegs = s.linePathBook
    ? buildLineLegs(
        details.map((d, i) => ({
          net: splits[i]!.primary,
          ac: s.purcAcByItem[text(d.IT_CODE)] ?? s.purchaseAc,
        })),
        round2(expenseBase - labourOther),
        splits.reduce((n, d) => n + d.primary, 0),
        // B255: Purc_Ledr's line path posts one leg per detail line even when every line maps to one account
        // (Ac_Ledr.cs:410, `STR(A.SR_NO)+'08'` joined to PR_DETL).
        { perLine: true },
      )
    : [{ ac: s.controlAc, amount: round2(expenseBase - labourOther) }];
  const hmAmt = num(h.HM_AMT),
    hmTax = num(h.HM_TAX_AMT),
    hmPct = num(h.HM_TAX_PRC);
  const hallmarkPosts = purchaseHallmarkChargePosts(h);
  const ledger = buildPurchaseLedger({
    key,
    acCode,
    purchaseAc: s.purchaseAc,
    controlAc: s.controlAc,
    taxAc: s.taxAc,
    roundAc: s.roundAc,
    vchType: s.vchType,
    totals: { total: billWithTcs - tcs, taxable: expenseBase, tax, roundOff: rof },
    expenseLegs,
    tcs,
    tcsAc: s.tcsAc,
    labourLeg: labourOther ? { ac: s.labourAc!, amount: labourOther } : undefined,
    discount: discountAmt ? { ac: discountAc, amount: discountAmt } : undefined,
    expenseCode: s.withLabour ? PURC_LEG.purchase : PURC_LEG.purchaseLessLabour,
    // B255: leg 01 credits TOT_AMT + DISC_AMT, the hallmark charge and its GST included (Ac_Ledr.cs:377); the
    // desktop has no separate party credit for them.
    partyExtra: hallmarkPosts ? round2(hmAmt + (hmTax > 0 ? hmTax : 0)) : 0,
  });
  const base = { ...key, VCH_TYPE: s.vchType };
  if (hallmarkPosts) {
    // 16: '00096' (HALLMARK EXP A/C) Dr HM_AMT, party as LD_CODE (Ac_Ledr.cs:440).
    ledger.push({
      ...base,
      legType: PURC_LEG.hallmark,
      AC_CODE: s.hmChargeAc ?? PURCHASE_HALLMARK_EXPENSE_AC,
      LD_CODE: acCode,
      DR_AMT: hmAmt,
      CR_AMT: 0,
      SIGN: 'D',
    });
    // 17: D.TAX_AC Dr HM_TAX_AMT (:442).
    if (hmTax > 0)
      ledger.push({
        ...base,
        legType: PURC_LEG.hallmarkTax,
        AC_CODE: s.taxAc,
        LD_CODE: acCode,
        DR_AMT: hmTax,
        CR_AMT: 0,
        SIGN: 'D',
      });
  } else if (purchaseRateUnfixed(h) && hmTax > 0) {
    // A rate-unfixed purchase posts no hallmark charge (Ac_Ledr.cs:440 `AND A.RATE_UNFIX <> 'Y'`), but the GST on it
    // still is: leg 07 Dr TAX_AC HM_TAX_AMT on `A.RATE_UNFIX = 'Y'` (:406; the same account leg 17 uses on 'N', :442).
    // The supplier is credited only that tax; the charge itself never reaches the party (:383-393).
    ledger.push({
      ...base,
      legType: PURC_LEG.unfixedHallmarkTax,
      AC_CODE: s.taxAc,
      LD_CODE: acCode,
      DR_AMT: hmTax,
      CR_AMT: 0,
      SIGN: 'D',
    });
    ledger.push({
      ...base,
      AC_CODE: acCode,
      LD_CODE: s.taxAc,
      DR_AMT: 0,
      CR_AMT: round2(hmTax),
      SIGN: 'C',
    });
  }
  // 14 party Dr / 15 the TDS code's TAX_AC Cr TDS_AMT (Ac_Ledr.cs:436-438).
  if (tds !== 0) {
    const tdsAc = s.rojmelOptions.tdsAccount ?? '';
    requirePurchaseTds(tds, text(h.TDS_CODE), tdsAc);
    const pair = { ...base, LD_CODE: tdsAc, DR_AMT: tds, CR_AMT: 0, SIGN: 'D' };
    ledger.push(
      { ...pair, legType: PURC_LEG.tdsParty, AC_CODE: acCode } as LedgerLine,
      {
        ...{ ...pair, legType: PURC_LEG.tds, AC_CODE: tdsAc, LD_CODE: acCode },
        ...{ DR_AMT: 0, CR_AMT: tds, SIGN: 'C' },
      } as LedgerLine,
    );
  }
  assertVoucherBalanced(ledger, residue);
  ledger.push(
    ...purchaseSettlementLegs(
      { ...key, VCH_TYPE: s.vchType },
      {
        partyAc: acCode,
        cashAmt: num(h.CASH_AMT),
        chequeAmt: num(h.CHQ_AMT),
        cardAmt: num(h.CARD_AMT),
        upiAmt: s.upiAmt,
        kasar: num(h.KASAR_AMT),
        cashAc: s.cashAc,
        bankAc: text(h.BANK_AC),
        cardAc: text(h.CARD_AC),
        kasarAc: s.kasarAc,
      },
    ),
  );
  ledger.push(
    ...buildPurchaseFineLedger({
      key,
      acCode,
      purchaseAc: s.purchaseAc,
      vchType: s.vchType,
      rateUnfix: purchaseRateUnfixed(h),
      purcAcByItem: s.purcAcByItem,
      lines: details.map((d) => ({
        itCode: text(d.IT_CODE),
        metal: text(d.IT_TYPE),
        fine: num(d.ITM_FINE),
        metalAmount: num(d.ITM_AMT),
        otherFineWt: num(d.ITM_OTH_FINE),
        silverFineWt: num(d.SILVER_FINE),
      })),
    }),
  );
  for (const line of ledger) {
    line.VCH_DATE = h.VCH_DATE;
    line.ENTRY_TIME = h.VCH_TIME;
    // Every Purc_Ledr leg copies the header's HD_VCH_NO and MAIN_USER (Ac_Ledr.cs:377-476 A.HD_VCH_NO, A.MAIN_USER).
    (line as any).HD_VCH_NO ??= h.HD_VCH_NO;
    (line as any).MAIN_USER ??= h.MAIN_USER;
    // B208: the voucher-level legs carry A.BILL_NO; the per-line legs (05/08, fine 29-33, STR(A.SR_NO) in the key)
    // carry '' (Ac_Ledr.cs:377-464 vs :395, :410, :466-470).
    const perLine = (line as any).legKeySuffix != null || (line as any).legLine != null;
    if (!perLine && text(h.BILL_NO)) (line as any).BILL_NO ??= String(h.BILL_NO);
    if (line.legType === PURC_LEG.party || line.legType === PURC_LEG.cash)
      line.LDR_NAME = supplierName;
  }
  const taxBase = {
    ...key,
    TRAN_TYPE: 'P',
    BOOK_NAME: s.bookName,
    VCH_DATE: h.VCH_DATE,
    AC_CODE: acCode,
    PARTY_NAME: supplierName || null,
    // B206: Purc_GST copies the pre-discount PR_DATA.NET_AMT beside DISC_AMT (Ac_Tax.cs:122, A.NET_AMT,...,A.DISC_AMT).
    NET_AMT: num(h.NET_AMT),
    DISC_AMT: num(h.DISC_AMT),
    TOT_AMT: billWithTcs,
    TAX_SIGN: '-',
    TAX_CODE: s.taxPolicy.taxCode,
  };
  const interState = text(h.AC_GST_TYPE) === 'I';
  // Purc_GST has no tax test: a bill with a net amount gets its rows, with zero tax too, when the tax code has the
  // component rows the insert joins (Ac_Tax.cs:122-126, C.SR_NO 1 / 2 / 3). The installer's code 00 has none.
  const components = s.taxPolicy.components;
  const joined = interState ? components.has(3) : components.has(1) && components.has(2);
  // B280 (WEB-CHANGE): every row holds the bill's total. The March 2026 build takes OTH_AMT + OTH_TAX_AMT off row 1 only
  // (:122 against :124, :126), so one bill has two totals and two lines in the GSTR 2 grid, which groups by TOT_AMT
  // (RP_GST.cs:2642). The July 2025 build writes the bill's total on both rows.
  const taxRows: Record<string, unknown>[] =
    (tax || (joined && num(h.NET_AMT) !== 0)) && s.gstRegister !== false
      ? gstTaxRows(taxBase, s.taxPolicy, {
          interState,
          ratePct: num(h.TAX_PRC),
          igst: num(h.IGST_TAX),
          sgst: num(h.SGST_TAX),
          cgst: num(h.CGST_TAX),
        })
      : [];
  if (hmAmt > 0 && hmTax > 0 && s.gstRegister !== false) {
    const cgst = s.roundTaxAmount(hmTax / 2);
    for (const amount of interState ? [hmTax] : [cgst, s.roundTaxAmount(hmTax - cgst)]) {
      taxRows.push({
        ...taxBase,
        NET_AMT: hmAmt,
        SR_NO: taxRows.length + 1,
        TAX_TYPE: s.taxPolicy.taxGroup,
        TAX_PRC: interState ? hmPct : Math.round((hmPct / 2 + 1e-9) * 100) / 100,
        TAX_AMT: amount,
      });
    }
  }
  const rojmelRows = buildPurchaseRojmel(
    {
      scope: { coCode: key.CO_CODE, lcCode: key.LC_CODE, coYear: key.CO_YEAR },
      key,
      coBook: key.CO_BOOK,
      vchNo: key.VCH_NO,
      vchDate: h.VCH_DATE as Date,
      vchType: s.vchType,
      bookName: s.bookName,
      partyName: s.partyName ?? supplierName,
      partyCode: acCode,
      voucherDescription: text(h.VCH_DESC),
      partyMasterName: s.partyMasterName ?? supplierName,
    },
    details.map((d, i) => ({
      lineNo: num(d.SR_NO),
      revenueAc: s.purcAcByItem[text(d.IT_CODE)] ?? s.purchaseAc,
      amount: charges[i]!.net,
      itemCode: text(d.IT_CODE),
      itemName: s.itemNameByItem[text(d.IT_CODE)] ?? '',
      metal: rojmelMetalFor(text(d.IT_TYPE)),
      pcs: num(d.ITM_PCS),
      grossWt: num(d.ITM_GWT),
      netWt: num(d.ITM_NWT),
      touch: num(d.ITM_TOUCH),
      wastage: num(d.ITM_WEST_PRC),
      fine: num(d.ITM_FINE),
      otherFine: num(d.ITM_OTH_FINE),
      silverFine: num(d.SILVER_FINE),
      rate: num(d.ITM_RATE),
      itemAmount: num(d.ITM_AMT),
      labourRate: num(d.LBR_RATE),
      labourAmount: num(d.LBR_AMT),
      otherAmount: num(d.OTH_AMT),
      netAmount: charges[i]!.net,
    })),
    h,
    s.rojmelOptions,
  );
  return {
    ledger: { table: 'AC_DATA', lines: ledger },
    bookName: s.bookName,
    partyAc: acCode,
    desktopRoundingResidue: residue,
    writes: [
      ...(taxRows.length ? [{ table: 'TAX_DATA', rows: taxRows }] : []),
      ...(rojmelRows.length ? [{ table: 'ROJ_MEL_DATA', rows: rojmelRows }] : []),
    ],
  };
}
