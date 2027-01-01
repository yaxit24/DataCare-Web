/**
 * The sale's postings (AC_DATA, ROJ_MEL_DATA, TAX_DATA) from its resolved facts (pure). writeSaleTx feeds it the
 * values it saves; the Data Refresh account check (saleRefresh.ts) feeds it the stored SL_* rows, so both post one
 * way: Sales_Ledr (Ac_Ledr.cs:61-172), Sales_Rojmel (Ac_Rojmel.cs:61-113), Sales_GST (Ac_Tax.cs:92-98).
 */
import { isOrderCounterAccount } from '../masters/walkInParty.js';
import { round, type BillTotals } from '@datacare/core';
import type { LedgerLine, PostInput } from '../posting/posting.js';
import type { LineLeg } from '../posting/lineLegs.js';
import type { ResolvedTaxPolicy } from '../shared/taxPolicy.js';
import { gstTaxRows } from '../shared/taxDataRows.js';
import { buildSaleRojmel, rojmelMetalFor } from '../shared/rojmel.js';
import { SALE_LEG, buildSaleLedger } from './saleLedger.js';
import type { SaleHallmark } from './saleHallmark.js';

type Row = Record<string, unknown>;
type VoucherKey = {
  CO_CODE: string;
  LC_CODE: string;
  CO_YEAR: string;
  CO_BOOK: string;
  VCH_NO: string;
};
const num = (v: unknown): number => (v == null ? 0 : Number(v));
const text = (v: unknown): string => String(v ?? '').trim();

/** Desktop Sales_Ledr leg 38: one customer fine-credit row per unfixed sale detail. */
export function buildSaleFineLedger(p: {
  key: VoucherKey;
  acCode: string;
  vchType?: string;
  rateUnfix?: boolean;
  lines: Array<{ metal: string; saleAc: string; fine: number }>;
}): LedgerLine[] {
  if (!p.rateUnfix) return [];
  return p.lines
    .filter((line) => round(line.fine, 3) !== 0)
    .map((line) => ({
      ...p.key,
      VCH_TYPE: p.vchType ?? 'SALE',
      AC_CODE: p.acCode,
      LD_CODE: line.saleAc,
      IT_TYPE: line.metal,
      SIGN: '-',
      FINE_WT: round(line.fine, 3),
      FINE_RATE: 0,
      DR_AMT: 0,
      CR_AMT: 0,
    }));
}

export interface SalePostingLine {
  itCode: string;
  /** GROUP_MAST.SALE_AC of the item's group, else the book's slot-1 account. */
  revenueAc: string;
  /** ITEM_MAST.IT_TYPE as stored (undefined when unknown) and the request's metal, its day-book fallback. */
  metal?: string;
  requestMetal?: string;
  itemName: string;
  fine: number;
  net: number;
  pcs: number;
  grossWt: number;
  netWt: number;
  rate: number;
  /** The SL_DETL row as saved. */
  detail: Row;
}

export interface SalePostingFacts {
  key: VoucherKey;
  acCode: string;
  acName: string;
  /** TAX_DATA.PARTY_NAME: the customer's name as given, null when none was (TR_SALE's Sales_GST). */
  taxPartyName: unknown;
  /** SL_DATA.BILL_NO, VCH_DESC; the voucher date as the day book writes it. */
  billNo: unknown;
  voucherDescription: string;
  voucherDate: unknown;
  /** SL_DATA.VCH_DATE as saved, the TAX_DATA and ledger date; SL_DATA.VCH_TIME, the ledger's ENTRY_TIME. */
  taxDate: unknown;
  entryTime: unknown;
  /** SL_DATA.HD_VCH_NO and MAIN_USER, which every Sales_Ledr leg copies (Ac_Ledr.cs:64 A.HD_VCH_NO, A.MAIN_USER). */
  hdVchNo: unknown;
  mainUser: unknown;
  bookName: string;
  vchType: string;
  inout: string;
  /** BOOK_DATA.BOOK_TYPE ('M' estimate, 'T' tax invoice). */
  bookType: string;
  rateUnfix: boolean;
  totals: BillTotals;
  /** SL_DATA.TOT_AMT. */
  grand: number;
  incomeLegs?: LineLeg[];
  lines: SalePostingLine[];
  accounts: {
    salesAc: string;
    controlAc: string;
    taxAc: string;
    roundAc: string;
    tdsAc: string;
    tcsAc: string;
    /** AC_MAST.AC_NAME of `tcsAc`, on the day-book row (Ac_Rojmel.cs:58). */
    tcsName?: string;
    hmChargeAc: string;
    discountAc: string;
    cashAc: string;
    cashPaidAc: string;
    bankAc: string;
    cardAc: string;
    kasarAc: string;
    advanceAc: string;
  };
  tdsAmt: number;
  tcs: number;
  hm: {
    amount: number;
    tax: number;
    taxPct: number;
    cgst: number;
    sgst: number;
    igst: number;
    /** The hallmark tax chosen by its code (saleHallmark.ts): its account and component rows. */
    byCode?: Pick<SaleHallmark, 'code' | 'taxAc' | 'components'>;
  };
  roundOffAmt: number;
  postedCash: number;
  chequeAmt: number;
  /** The card leg's amount (0 when the commission is adjusted on a tax book) and the day book's card-net amount. */
  cardLegs: number;
  cardAdjusted: number;
  /** SL_DATA.SCHM_AMT and SCHM_AC (Ac_Ledr.cs:124-128); absent or blank account: no leg. */
  scheme?: { ac: string; amount: number };
  upiLegs: Array<{ srNo: number; ac: string; amount: number }>;
  orders: Array<{ ordAcCode: string; amount: number }>;
  orderAdjust: number;
  /** SL_PR_DETL rows as saved, with each one's ledger amount and account. */
  oldMetal: Array<{ row: Row; ac: string; amount: number }>;
  /** 'OLD PURC - ' + this name on the day book's old-metal rows (Ac_Rojmel.cs:100). */
  partyMasterName: string;
  kasar: number;
  pointValue: number;
  cashPaidLegs: number;
  billOS: number;
  tax: {
    policy: Pick<ResolvedTaxPolicy, 'components' | 'taxGroup' | 'taxCode'>;
    interState: boolean;
    ratePct: number;
    writesRegister: boolean;
  };
}

/** The sale's ledger, day book and GST register rows, as writeSaleTx posts them. */
export function salePostingRows(f: SalePostingFacts): {
  ledger: LedgerLine[];
  rojmelRows: Row[];
  taxRows: Row[];
} {
  const a = f.accounts;
  const ledger = buildSaleLedger({
    key: f.key,
    acCode: f.acCode,
    salesAc: a.salesAc,
    taxAc: a.taxAc,
    roundAc: a.roundAc,
    controlAc: a.controlAc,
    rateUnfix: f.rateUnfix,
    vchType: f.vchType,
    totals: { ...f.totals, total: f.grand },
    tds: { ac: a.tdsAc, amount: f.tdsAmt },
    incomeLegs: f.incomeLegs,
    charges: [
      { legType: SALE_LEG.tcs, ac: a.tcsAc, amount: f.tcs },
      { legType: SALE_LEG.hallmark, ac: a.hmChargeAc, amount: f.hm.amount },
      // Leg 12 posts to the HM tax code's TAX_AC (Ac_Ledr.cs:101 A.HM_TAX_CODE = D.TAX_CODE).
      { legType: SALE_LEG.hallmarkTax, ac: f.hm.byCode?.taxAc ?? a.taxAc, amount: f.hm.tax },
    ],
    discountAc: a.discountAc,
    roundOff: { ac: a.discountAc, amount: f.roundOffAmt },
    payments: {
      cash: { ac: a.cashAc, amount: f.postedCash },
      cheque: { ac: a.bankAc, amount: f.chequeAmt },
      card: { ac: a.cardAc, amount: f.cardLegs },
      scheme: f.scheme,
      upi: f.upiLegs,
      // SL_ORD_ADJ rows whose order account is the advance account, 00020 or ORDADV (C13; Ac_Ledr.cs:131-133).
      orders: f.orders.map((row) => ({
        ac: row.ordAcCode,
        amount: isOrderCounterAccount(row.ordAcCode) ? row.amount : 0,
      })),
      oldMetal: f.oldMetal.map((metal) => ({ ac: metal.ac, amount: metal.amount })),
      // KASAR_AMT + POINT_VAL (Ac_Ledr.cs:151-153).
      kasar: { ac: a.kasarAc, amount: round(f.kasar + f.pointValue, 2) },
      cashPaid: { ac: a.cashPaidAc, amount: f.cashPaidLegs, bookType: f.bookType },
    },
  });
  ledger.push(
    ...buildSaleFineLedger({
      key: f.key,
      acCode: f.acCode,
      vchType: f.vchType,
      rateUnfix: f.rateUnfix,
      lines: f.lines.map((l) => ({ metal: l.metal ?? 'G', saleAc: l.revenueAc, fine: l.fine })),
    }),
  );
  // BILL_NO on the voucher's money legs is SL_DATA.BILL_NO (Ac_Ledr.cs:64-163 select A.BILL_NO); the old-metal pair
  // (:135-137) and the unfixed fine leg (:165) write ''.
  for (const line of ledger)
    if (line.FINE_WT == null && line.BILL_NO == null) line.BILL_NO = f.billNo as any;
  // LDR_NAME is SL_DATA.AC_NAME on the party's bill leg (Ac_Ledr.cs:64, leg 01) and on the cash account's debit
  // (Ac_Ledr.cs:141, leg 26); every other sale leg writes '' (Ac_Ledr.cs:13 default).
  // Every ledger row carries the voucher's date and, as ENTRY_TIME, its VCH_TIME (posting.ts toAcDataRow).
  for (const line of ledger) {
    line.VCH_DATE ??= f.taxDate as any;
    line.ENTRY_TIME ??= f.entryTime as any;
    (line as any).HD_VCH_NO ??= f.hdVchNo;
    (line as any).MAIN_USER ??= f.mainUser;
    if (line.legType === SALE_LEG.partyBill || line.legType === SALE_LEG.cash) {
      line.LDR_NAME = f.acName;
    }
  }

  // TAX_DATA: desktop writes SEPARATE CGST+SGST rows (intra) or one IGST row (inter) — Ac_Tax.Sales_GST.
  const taxBase = {
    ...f.key,
    TRAN_TYPE: 'S',
    BOOK_NAME: f.bookName,
    VCH_DATE: f.taxDate,
    AC_CODE: f.acCode,
    PARTY_NAME: f.taxPartyName,
    // B128, Ac_Tax.cs:92-96: SL_DATA.NET_AMT before the bill discount and the discount beside it; the GSTR-1 B2CS reads
    // NET_AMT - DISC_AMT once (RP_GST.cs:2679-2683).
    NET_AMT: f.totals.net,
    DISC_AMT: f.totals.discount,
    TOT_AMT: f.totals.total,
    TAX_SIGN: '+',
    TAX_CODE: f.tax.policy.taxCode,
  };
  // TAX_TYPE, TAX_PRC and SR_NO come from the tax code's COMPONENT rows (Ac_Tax.Sales_GST :92-96; G90 for
  // the other families). Confirmed by data: all 184 real TAX_DATA rows are two per voucher, SGST at SR_NO 1
  // then CGST at SR_NO 2. Inter-state has no rows in that dataset, so its SR_NO 3 and full amount rest on the
  // source alone.
  // B432: the insert has no test on the tax, it joins the component rows of a bill with NET_AMT <> 0. A 0% code that has
  // them is in the register; TAX FREE 00 has none, so a tax-free sale is not. A code without them that does carry tax
  // keeps the web's rows (gstTaxRows).
  const components = f.tax.policy.components;
  const joined = f.tax.interState ? components.has(3) : components.has(1) && components.has(2);
  const carriesTax = f.totals.igst + f.totals.sgst + f.totals.cgst !== 0;
  const taxRows: Row[] =
    carriesTax || (joined && f.totals.net !== 0)
      ? gstTaxRows(taxBase, f.tax.policy, {
          interState: f.tax.interState,
          ratePct: f.tax.ratePct,
          igst: f.totals.igst,
          sgst: f.totals.sgst,
          cgst: f.totals.cgst,
        })
      : [];
  const hm = f.hm;
  const hmComponents = hm.byCode?.code ? hm.byCode.components : null;
  if (hm.amount > 0 && hm.tax > 0 && hmComponents) {
    // Sales_GST rows 10/20/30 (Ac_Tax.cs:98-102): the HM tax code's components, TAX_CODE the bill's (A.TAX_CODE),
    // NET_AMT HM_AMT, TAX_AMT HM_TAX_AMT/2 or whole, DISC_AMT 0, TOT_AMT HM_AMT + HM_TAX_AMT.
    const parts: Array<[number, number, number]> = f.tax.interState
      ? [[3, 30, hm.tax]]
      : [
          [1, 10, hm.tax / 2],
          [2, 20, hm.tax / 2],
        ];
    for (const [component, srNo, amount] of parts) {
      const c = hmComponents.get(component);
      if (!c) continue;
      taxRows.push({
        ...taxBase,
        SR_NO: srNo,
        TAX_TYPE: c.group,
        TAX_PRC: c.pct,
        NET_AMT: hm.amount,
        TAX_AMT: amount,
        DISC_AMT: 0,
        TOT_AMT: round(hm.amount + hm.tax, 2),
      });
    }
  } else if (hm.amount > 0 && hm.tax > 0) {
    const hmBase = { ...taxBase, NET_AMT: hm.amount };
    if (f.tax.interState)
      taxRows.push({
        ...hmBase,
        SR_NO: taxRows.length + 1,
        TAX_TYPE: f.tax.policy.taxGroup,
        TAX_PRC: hm.taxPct,
        TAX_AMT: hm.igst,
      });
    else {
      taxRows.push({
        ...hmBase,
        SR_NO: taxRows.length + 1,
        TAX_TYPE: f.tax.policy.taxGroup,
        TAX_PRC: round(hm.taxPct / 2, 2),
        TAX_AMT: hm.cgst,
      });
      taxRows.push({
        ...hmBase,
        SR_NO: taxRows.length + 1,
        TAX_TYPE: f.tax.policy.taxGroup,
        TAX_PRC: round(hm.taxPct / 2, 2),
        TAX_AMT: hm.sgst,
      });
    }
  }

  // The Rojmel — the day book the desktop binds to F11. A second projection of this sale showing metal
  // movement beside money, which AC_DATA cannot carry. Verified against the real desktop database:
  // 3179 rows, and a sale's three ledger legs become one metal row per detail line (the revenue leg
  // split, each carrying that line's pieces and weight) plus a party row and a tax row.
  // See project-memory/parity/ROJMEL-MODEL-VERIFIED.md and modules/shared/rojmel.ts.
  const rojmelRows = buildSaleRojmel(
    {
      scope: { coCode: f.key.CO_CODE, lcCode: f.key.LC_CODE, coYear: f.key.CO_YEAR },
      key: f.key,
      coBook: f.key.CO_BOOK,
      vchNo: f.key.VCH_NO,
      vchDate: f.voucherDate,
      vchType: f.vchType,
      bookName: f.bookName,
      partyName: f.acName,
      partyCode: f.acCode,
      partyMasterName: f.partyMasterName,
      voucherDescription: f.voucherDescription,
    },
    f.lines.map((l, idx) => {
      const d = l.detail as any;
      return {
        lineNo: idx + 1,
        revenueAc: l.revenueAc,
        amount: l.net,
        metal: rojmelMetalFor(l.metal ?? l.requestMetal),
        pcs: l.pcs,
        grossWt: l.grossWt,
        netWt: l.netWt,
        rate: l.rate,
        // Ac_Rojmel.Sales_Rojmel copies these from SL_DETL onto the day-book row. All 245 real sale
        // metal rows carry IT_DESC / IT_CODE / NET_AMT and 237 of 245 carry LBR_AMT, so leaving them
        // blank was a measurable gap. Reading them off the persisted detail row keeps the two
        // projections from drifting apart.
        itemCode: l.itCode,
        itemName: l.itemName,
        labourRate: num(d?.LBR_RATE),
        // ITM_AMT is the METAL amount, not the line total. Verified against the real database: on book 027
        // ROJ_MEL_DATA.ITM_AMT mirrors SL_DETL.ITM_AMT exactly (354.00 where the line net is 428.00), and it
        // is 0.00 on a labour-only line where the whole value is making charges.
        itemAmount: num(d?.ITM_AMT),
        labourAmount: num(d?.LBR_AMT),
        otherAmount: num(d?.OTH_AMT),
        netAmount: num(d?.NET_AMT) || l.net,
      };
    }),
    // The party row exists ONLY when the bill is outstanding, and its side follows the sign. Measured
    // on the real database: of 47 sales with BILL_OS = 0, ZERO carry a party row; of 42 with
    // BILL_OS <> 0, all 42 do. A fully settled bill leaves no receivable for a day book to show.
    {
      taxAc: a.taxAc,
      taxAmount: f.totals.tax,
      tcs: { account: a.tcsAc, name: a.tcsName ?? '', amount: f.tcs },
      partyAmount: f.billOS,
      partyAccount: a.controlAc,
      // Ac_Rojmel.Sales_Rojmel guards each of these with `AND <column> <> 0`, so a sale settled wholly in
      // cash emits none of them. Identified by matching real amounts against SL_DATA across the sale
      // books: cheque 17/17 = CHQ_AMT, kasar 100/100 = KASAR_AMT, advance 23/23 = ADV_AMT on the book's
      // advance slot. Old metal comes from SL_PR_DETL and keeps its weight even though IT_TYPE is 'A',
      // so the day book shows metal taken in exchange without counting it as a metal sale.
      settlements: [
        { kind: 'cheque' as const, account: a.bankAc, amount: f.chequeAmt },
        // Card :92 (CARD_ADJ = 'N' OR BOOK_TYPE = 'M', as the ledger's card leg), card net of commission :104
        // (CARD_ADJ = 'Y'), UPI per UPI_DATA row :106, discount slot 5 :98, kasar slot 3 KASAR_AMT+POINT_VAL :94.
        { kind: 'card' as const, account: a.cardAc, amount: f.cardLegs },
        { kind: 'cardAdjusted' as const, account: a.cardAc, amount: f.cardAdjusted },
        ...f.upiLegs.map((row) => ({
          kind: 'upi' as const,
          account: row.ac,
          amount: row.amount,
          lineNo: row.srNo,
        })),
        { kind: 'discount' as const, account: a.discountAc, amount: f.totals.discount },
        { kind: 'kasar' as const, account: a.kasarAc, amount: round(f.kasar + f.pointValue, 2) },
        { kind: 'advance' as const, account: a.advanceAc, amount: f.orderAdjust },
        // :102 the typed ROF_AMT on slot 5. SOURCE-ONLY: this company's data has ROF_AMT non-zero on zero of 190
        // sales, so there is no real row to check the shape against.
        { kind: 'roundOff' as const, account: a.discountAc, amount: f.roundOffAmt },
        ...f.oldMetal.map(({ row: g, ac }, i) => ({
          kind: 'oldMetal' as const,
          account: ac,
          amount: num((g as any).NET_AMT),
          lineNo: i + 1,
          pcs: num((g as any).ITM_PCS),
          grossWt: num((g as any).ITM_GWT),
          netWt: num((g as any).ITM_NWT),
          touch: num((g as any).ITM_TOUCH),
          fine: num((g as any).ITM_FINE),
          description: text(g.IT_DESC), // SL_PR_DETL.IT_DESC (:100), e.g. 'OLD SILVER'
          itemCode: String((g as any).IT_CODE ?? ''),
        })),
      ],
    },
    f.inout !== 'I', // outward for a sale; an inward book mirrors the direction
  ) as Row[];
  return { ledger, rojmelRows, taxRows };
}

/** The sale's posting as postVoucherTx takes it: the ledger, its day book and (on a tax book) its GST register. */
export function salePostInput(
  f: SalePostingFacts,
  residue?: PostInput['desktopRoundingResidue'],
): PostInput {
  const { ledger, rojmelRows, taxRows } = salePostingRows(f);
  return {
    ledger: { table: 'AC_DATA', lines: ledger },
    bookName: f.bookName,
    partyAc: f.acCode,
    desktopRoundingResidue: residue,
    writes: [
      ...(f.tax.writesRegister && taxRows.length ? [{ table: 'TAX_DATA', rows: taxRows }] : []),
      ...(rojmelRows.length ? [{ table: 'ROJ_MEL_DATA', rows: rojmelRows }] : []),
    ],
  };
}
