/**
 * The Purchase Return's ledger and day book from its saved rows (pure, B42): Purc_Rtn_Ledr
 * (unified/src/csharp/DataCareNext/Ac_Ledr.cs:481-564) and Purc_Rtn_Rojmel (Ac_Rojmel.cs:763-796). The writer
 * (`writePurchaseReturnTx`) feeds them the PR_DATA / PR_DETL rows it saves; the Data Refresh account check
 * (purchaseReturnRefresh.ts) feeds them the stored rows, so both post one way.
 *
 * Only the branch a Lite company reaches is built: the `MCo_SName = 'UAE'` block (:487-517, the rate-unfixed and
 * hallmark legs 02-09) and the rate-unfixed fine leg 25 (:554) post only rows with RATE_UNFIX 'Y', which TR_KR_ISU
 * never writes outside that company type; a stored 'Y' is refused, never guessed.
 */
import { round } from '@datacare/core';
import type { DesktopRoundingResidue, LedgerLine } from '../posting/posting.js';
import { sqlStr } from '../posting/lineLegs.js';
import {
  blank,
  rojmelLedrKey,
  ROJMEL_PURC_RETURN_ROW_TYPE,
  type RojmelContext,
  type RojmelRow,
} from '../shared/rojmel.js';

type Row = Record<string, unknown>;
const num = (v: unknown): number => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};
const text = (v: unknown): string => String(v ?? '').trim();
const r2 = (n: number): number => round(n, 2);
const r3 = (n: number): number => round(n, 3);

/** One saved PR_DETL line: its SR_NO, its group's GROUP_MAST.PURC_AC, ITEM_MAST.IT_NAME and the stored row. */
export interface PurchaseReturnPostedLine {
  srNo: number;
  purcAc: string;
  itemName: string;
  row: Row;
}

export interface PurchaseReturnPostingFacts {
  key: { CO_CODE: string; LC_CODE: string; CO_YEAR: string; CO_BOOK: string; VCH_NO: string };
  /** BOOK_DATA.BOOK_SNAME (VCH_TYPE) and MAIN_BOOK (BOOK_NAME). */
  vchType: string;
  bookName: string;
  /** BOOK_DATA.ITM_TYPE: 'A' posts one leg per line to its group (:518), any other type slot 1 (:520-528). */
  itmType: string;
  /** The saved PR_DATA row. */
  header: Row;
  lines: PurchaseReturnPostedLine[];
  /** AC_MAST.AC_NAME of the party: the day book's unpriced-fine row joins it (E.AC_NAME, Ac_Rojmel.cs:793). */
  partyMasterName: string;
  /** CO_SET.PURC_WITH_LBR (MsPurcWithLbr, blank Y) and CO_SET.TRAD_FINE (MsTradFine, blank N). */
  purchaseWithLabour: boolean;
  tradeFine: boolean;
  accounts: {
    /** BOOK_DETL slot 1: the party leg's contra (01) and the non-'A' item legs 11/12. */
    slot1: string;
    /** Slot 2: cash, legs 20/21. */
    slot2: string | null;
    /** Slot 3: kasar 22/23 and round-off 24; the day book's kasar row 08. */
    slot3: string | null;
    /** Slot 4: labour and other on a non-'A' book with PURC_WITH_LBR 'N' (leg 13; day book 02). */
    slot4: string | null;
    /** Slot 5: the day book's discount (09) and round-off (10) rows; no ledger leg. */
    slot5: string | null;
    /** TAX_MAST.TAX_AC (SR_NO 0) of TAX_CODE, leg 14 / day book 03. */
    tax: string | null;
    /** TAX_MAST.TAX_AC (SR_NO 0) of TCS_CODE, leg 15 / day book 04. */
    tcs: string | null;
  };
}

/** Leg codes of Purc_Rtn_Ledr (Ac_Ledr.cs:485-561): the last two characters of LEDR_KEY. */
export const PURC_RTN_LEG = {
  party: 1,
  lineGroup: 10,
  slot1Net: 11,
  slot1Metal: 12,
  slot4Labour: 13,
  tax: 14,
  tcs: 15,
  chequeParty: 16,
  chequeBank: 17,
  cardParty: 18,
  cardAccount: 19,
  cashParty: 20,
  cashAccount: 21,
  kasarParty: 22,
  kasarAccount: 23,
  roundOff: 24,
  fineOut: 26,
  fineTrade: 27,
} as const;

function need(account: string | null | undefined, what: string): string {
  if (!text(account)) throw new Error(`purchase return ${what} has no account`);
  return text(account);
}

/**
 * Purc_Rtn_Ledr (Ac_Ledr.cs:481-564), the Lite branch (RATE_UNFIX <> 'Y'):
 *
 *   01            TOT_AMT: party Dr, LD slot 1, BILL_NO, PARTY_AC_CODE the party, LDR_NAME PR_DATA.AC_NAME (:485)
 *   STR(SR)+10    ITM_TYPE 'A' book, each PR_DETL line NET_AMT <> 0: the group's PURC_AC Cr, LD the line's party,
 *                 BILL_NO '', date, clock, HD_VCH_NO and MAIN_USER of the line (:518)
 *   11            other book, PURC_WITH_LBR 'Y': slot 1 Cr PR_DATA.NET_AMT (:522)
 *   12 / 13       other book, PURC_WITH_LBR 'N': slot 1 Cr NET_AMT-(LBR_AMT+OTH_AMT), slot 4 Cr LBR_AMT+OTH_AMT (:527-529)
 *   14 / 15       TAX_AMT / TCS_AMT Cr on TAX_MAST.TAX_AC (:532, :534)
 *   16/17 18/19   CHQ_AMT with BANK_AC, CARD_AMT with CARD_AC: party Cr, account Dr (:536-542)
 *   20/21 22/23   CASH_AMT with slot 2, KASAR_AMT with slot 3: party Cr, account Dr; 21 names PR_DATA.AC_NAME (:544-550)
 *   24            ROF_AMT: slot 3, Cr when positive, Dr when negative (:552)
 *   STR(SR)+26    each line ITM_AMT = 0 AND ITM_FINE <> 0: party, LD PURC_AC, no money, the line's IT_TYPE, SIGN '-',
 *                 FINE_WT ITM_FINE+ITM_OTH_FINE (:556)
 *   STR(SR)+27    the same lines when TRAD_FINE is 'Y': PURC_AC, LD party, SIGN '+' (:560)
 *
 * Every other column is the statement's literal: BILL_DATE and CLR_DATE NULL, CHQ_NO '', IT_TYPE 'A', SIGN '',
 * FINE_WT 0, IT_DESC '', DATA_TRFR 'N', FINE_RATE 0; ENTRY_TIME is VCH_TIME. No leg posts DISC_AMT: the party is
 * debited the total after discount and the items credited before it, so a discounted return does not balance on
 * the desktop either (purchaseReturnLedgerResidue).
 */
export function buildPurchaseReturnLedger(f: PurchaseReturnPostingFacts): LedgerLine[] {
  const h = f.header;
  if (text(h.RATE_UNFIX).toUpperCase() === 'Y')
    throw new Error('purchase return: RATE_UNFIX Y legs (Ac_Ledr.cs:487-517) are not posted');
  const party = text(h.AC_CODE);
  const common = {
    ...f.key,
    VCH_TYPE: f.vchType,
    BOOK_NAME: f.bookName,
    BILL_DATE: null,
    CHQ_NO: '',
    IT_TYPE: 'A',
    SIGN: '',
    FINE_WT: 0,
    IT_DESC: '',
    CLR_DATE: null,
    DATA_TRFR: 'N',
    FINE_RATE: 0,
    LDR_NAME: '',
    PARTY_AC_CODE: '',
  };
  const fromHeader = {
    ...common,
    VCH_DATE: h.VCH_DATE,
    ENTRY_TIME: h.VCH_TIME,
    HD_VCH_NO: h.HD_VCH_NO,
    MAIN_USER: h.MAIN_USER,
    BILL_NO: text(h.BILL_NO),
  };
  const fromLine = (row: Row) => ({
    ...common,
    VCH_DATE: row.VCH_DATE,
    ENTRY_TIME: row.VCH_TIME,
    HD_VCH_NO: row.HD_VCH_NO,
    MAIN_USER: row.MAIN_USER,
    BILL_NO: '',
  });
  const legs: LedgerLine[] = [];
  const leg = (
    legType: number,
    ac: string,
    ld: string,
    cr: number,
    dr: number,
    extra: Record<string, unknown> = {},
  ) =>
    legs.push({
      ...fromHeader,
      legType,
      AC_CODE: ac,
      LD_CODE: ld,
      CR_AMT: cr,
      DR_AMT: dr,
      ...extra,
    });
  const L = PURC_RTN_LEG;

  const total = r2(num(h.TOT_AMT));
  if (total !== 0)
    leg(L.party, party, need(f.accounts.slot1, 'slot 1'), 0, total, {
      PARTY_AC_CODE: party,
      LDR_NAME: h.AC_NAME ?? null,
    });
  if (text(f.itmType).toUpperCase() === 'A') {
    for (const line of f.lines) {
      const net = r2(num(line.row.NET_AMT));
      if (net === 0) continue;
      legs.push({
        ...fromLine(line.row),
        legKeySuffix: `${sqlStr(line.srNo)}${L.lineGroup}`,
        AC_CODE: need(line.purcAc, `line ${line.srNo} group purchase account`),
        LD_CODE: text(line.row.AC_CODE),
        CR_AMT: net,
        DR_AMT: 0,
      });
    }
  } else if (f.purchaseWithLabour) {
    const net = r2(num(h.NET_AMT));
    if (net !== 0) leg(L.slot1Net, need(f.accounts.slot1, 'slot 1'), party, net, 0);
  } else {
    const charges = r2(num(h.LBR_AMT) + num(h.OTH_AMT));
    const metal = r2(num(h.NET_AMT) - charges);
    if (metal !== 0) leg(L.slot1Metal, need(f.accounts.slot1, 'slot 1'), party, metal, 0);
    if (charges !== 0) leg(L.slot4Labour, need(f.accounts.slot4, 'slot 4'), party, charges, 0);
  }
  const tax = r2(num(h.TAX_AMT));
  if (tax !== 0) leg(L.tax, need(f.accounts.tax, 'tax'), party, tax, 0);
  const tcs = r2(num(h.TCS_AMT));
  if (tcs !== 0) leg(L.tcs, need(f.accounts.tcs, 'TCS'), party, tcs, 0);
  const pair = (
    types: readonly [number, number],
    account: string | null | undefined,
    amount: unknown,
    what: string,
    accountLegName?: unknown,
  ) => {
    const value = r2(num(amount));
    if (value === 0) return;
    const ac = need(account, what);
    leg(types[0], party, ac, value, 0, { PARTY_AC_CODE: party });
    leg(types[1], ac, party, 0, value, accountLegName == null ? {} : { LDR_NAME: accountLegName });
  };
  pair([L.chequeParty, L.chequeBank], text(h.BANK_AC), h.CHQ_AMT, 'cheque');
  pair([L.cardParty, L.cardAccount], text(h.CARD_AC), h.CARD_AMT, 'card');
  pair([L.cashParty, L.cashAccount], f.accounts.slot2, h.CASH_AMT, 'cash', h.AC_NAME ?? null);
  pair([L.kasarParty, L.kasarAccount], f.accounts.slot3, h.KASAR_AMT, 'kasar');
  const rof = r2(num(h.ROF_AMT));
  if (rof !== 0)
    leg(
      L.roundOff,
      need(f.accounts.slot3, 'round-off'),
      party,
      rof > 0 ? Math.abs(rof) : 0,
      rof < 0 ? Math.abs(rof) : 0,
    );
  for (const line of f.lines) {
    const row = line.row;
    if (num(row.ITM_AMT) !== 0 || num(row.ITM_FINE) === 0) continue;
    const purcAc = need(line.purcAc, `line ${line.srNo} group purchase account`);
    const fine = r3(num(row.ITM_FINE) + num(row.ITM_OTH_FINE));
    const metal = { IT_TYPE: row.IT_TYPE ?? null, FINE_WT: fine, CR_AMT: 0, DR_AMT: 0 };
    legs.push({
      ...fromLine(row),
      ...metal,
      legKeySuffix: `${sqlStr(line.srNo)}${L.fineOut}`,
      AC_CODE: text(row.AC_CODE),
      LD_CODE: purcAc,
      SIGN: '-',
      PARTY_AC_CODE: text(row.AC_CODE),
    });
    if (f.tradeFine)
      legs.push({
        ...fromLine(row),
        ...metal,
        legKeySuffix: `${sqlStr(line.srNo)}${L.fineTrade}`,
        AC_CODE: purcAc,
        LD_CODE: text(row.AC_CODE),
        SIGN: '+',
      });
  }
  return legs;
}

/**
 * What Purc_Rtn_Ledr leaves unbalanced, stated from the bill totals rather than the legs: TOT_AMT is debited while the
 * items are credited their NET_AMT and the tax its TAX_AMT (TR_KR_ISU BILL_TOTAL, :6517-6526: TOT_AMT =
 * round(NET - DISC + TAX, 0) with NET = round(Σ line NET_AMT, 0)), so the voucher keeps the whole-rupee roundings and
 * minus the discount. `itemCredit` is Σ line NET_AMT on an 'A' book and PR_DATA.NET_AMT elsewhere. The bound allows
 * three whole-rupee roundings (net, taxable, total) plus the discount.
 */
export function purchaseReturnLedgerResidue(p: {
  total: number;
  tax: number;
  tcs?: number;
  roundOff?: number;
  itemCredit: number;
  discount: number;
}): DesktopRoundingResidue {
  // A typed ROF_AMT posts as leg 24 against slot 3 (Cr when positive): it moves the residue by its own amount.
  const amount = r3(p.total - p.itemCredit - p.tax - (p.tcs ?? 0) - (p.roundOff ?? 0));
  return { amount, bound: r3(1.5 + Math.abs(p.discount) + Math.abs(p.roundOff ?? 0)) };
}

/**
 * Purc_Rtn_Rojmel (Ac_Rojmel.cs:763-796), the day book of the voucher (LEDR_KEY CO+LC+YEAR+BOOK+VCH + type):
 *
 *   01+STR(SR)  PURC_WITH_LBR 'Y': each line ITM_AMT+LBR_AMT+OTH_AMT <> 0, PURC_AC Cr that sum, AC_NAME PR_DATA.AC_NAME;
 *               'N': each line ITM_AMT <> 0, Cr ITM_AMT, AC_NAME ''. LD the line's party, the line's IT_TYPE, SIGN '+',
 *               pieces, weights, rate, amounts, touch/wastage/fine 0, IT_DESC the item name (:767, :772)
 *   02          'N' only: slot 4 Cr PR_DATA.LBR_AMT+OTH_AMT (:774)
 *   03 / 04     TAX_AMT / TCS_AMT Cr on TAX_MAST.TAX_AC (:777-779)
 *   05          BILL_OS: party Dr, LD slot 1, AC_NAME PR_DATA.AC_NAME (:781)
 *   06 / 07     CHQ_AMT Dr on BANK_AC, CARD_AMT Dr on CARD_AC (:783-785)
 *   08          KASAR_AMT Dr on slot 3, 'KSR - ' + AC_NAME (:787)
 *   09          DISC_AMT Dr on slot 5, 'DISC - ' + AC_NAME (:789)
 *   10          ROF_AMT: party, LD slot 5, Cr when positive, Dr when negative, 'ROF - ' + AC_NAME (:791)
 *   11+STR(SR)  each line ITM_FINE <> 0 AND ITM_AMT = 0: party, LD PURC_AC, AC_NAME AC_MAST.AC_NAME, SIGN '-',
 *               pieces, weights, touch, wastage, FINE ITM_FINE+ITM_OTH_FINE (:793)
 *
 * The money rows' IT_DESC is PR_DATA.VCH_DESC. A row whose BOOK_DETL slot the book lacks is not written, as the
 * desktop's join on B.SR_NO leaves it out.
 */
export function buildPurchaseReturnDayBook(f: PurchaseReturnPostingFacts): RojmelRow[] {
  const h = f.header;
  const party = text(h.AC_CODE);
  const partyName = text(h.AC_NAME);
  const T = ROJMEL_PURC_RETURN_ROW_TYPE;
  const ctx: RojmelContext = {
    scope: { coCode: f.key.CO_CODE, lcCode: f.key.LC_CODE, coYear: f.key.CO_YEAR },
    key: f.key,
    coBook: f.key.CO_BOOK,
    vchNo: f.key.VCH_NO,
    vchDate: h.VCH_DATE,
    vchType: f.vchType,
    bookName: f.bookName,
    partyName: '',
    partyCode: party,
  };
  const key = (type: (typeof T)[keyof typeof T], line?: number) =>
    rojmelLedrKey(ctx.scope, ctx.coBook, ctx.vchNo, type, line);
  const description = text(h.VCH_DESC);
  const rows: RojmelRow[] = [];
  for (const line of f.lines) {
    const d = line.row;
    const amount = f.purchaseWithLabour
      ? r2(num(d.ITM_AMT) + num(d.LBR_AMT) + num(d.OTH_AMT))
      : r2(num(d.ITM_AMT));
    if (amount === 0 || !f.accounts.slot1) continue;
    rows.push({
      ...blank(ctx, key(T.ITEM_MONEY, line.srNo)),
      VCH_DATE: d.VCH_DATE,
      AC_CODE: need(line.purcAc, `line ${line.srNo} group purchase account`),
      LD_CODE: text(d.AC_CODE),
      CR_AMT: amount,
      AC_NAME: f.purchaseWithLabour ? partyName : '',
      IT_TYPE: (d.IT_TYPE ?? null) as RojmelRow['IT_TYPE'],
      SIGN: '+',
      ITM_PCS: num(d.ITM_PCS),
      ITM_GWT: num(d.ITM_GWT),
      ITM_NWT: num(d.ITM_NWT),
      ITM_RATE: num(d.ITM_RATE),
      ITM_AMT: num(d.ITM_AMT),
      LBR_RATE: num(d.LBR_RATE),
      LBR_AMT: num(d.LBR_AMT),
      OTH_AMT: num(d.OTH_AMT),
      NET_AMT: num(d.NET_AMT),
      IT_DESC: line.itemName,
      IT_CODE: text(d.IT_CODE),
    });
  }
  const money = (
    type: (typeof T)[keyof typeof T],
    ac: string | null | undefined,
    ld: string,
    cr: number,
    dr: number,
    name = '',
  ) => {
    if ((r2(cr) === 0 && r2(dr) === 0) || !text(ac)) return;
    rows.push({
      ...blank(ctx, key(type)),
      AC_CODE: text(ac),
      LD_CODE: ld,
      CR_AMT: r2(cr),
      DR_AMT: r2(dr),
      AC_NAME: name,
      IT_DESC: description,
    });
  };
  if (!f.purchaseWithLabour)
    money(T.LABOUR, f.accounts.slot4, party, num(h.LBR_AMT) + num(h.OTH_AMT), 0);
  if (f.accounts.slot1) {
    money(T.TAX, f.accounts.tax, party, num(h.TAX_AMT), 0);
    money(T.TCS, f.accounts.tcs, party, num(h.TCS_AMT), 0);
    money(T.PARTY, party, f.accounts.slot1, 0, num(h.BILL_OS), partyName);
    money(T.CHEQUE, text(h.BANK_AC), party, 0, num(h.CHQ_AMT));
    money(T.CARD, text(h.CARD_AC), party, 0, num(h.CARD_AMT));
  }
  money(T.KASAR, f.accounts.slot3, party, 0, num(h.KASAR_AMT), `KSR - ${partyName}`);
  money(T.DISCOUNT, f.accounts.slot5, party, 0, num(h.DISC_AMT), `DISC - ${partyName}`);
  const rof = num(h.ROF_AMT);
  if (f.accounts.slot5)
    money(
      T.ROUND_OFF,
      party,
      f.accounts.slot5,
      rof > 0 ? Math.abs(rof) : 0,
      rof < 0 ? Math.abs(rof) : 0,
      `ROF - ${partyName}`,
    );
  for (const line of f.lines) {
    const d = line.row;
    if (num(d.ITM_FINE) === 0 || num(d.ITM_AMT) !== 0 || !f.accounts.slot1) continue;
    rows.push({
      ...blank(ctx, key(T.ITEM_METAL, line.srNo)),
      VCH_DATE: d.VCH_DATE,
      AC_CODE: text(d.AC_CODE),
      LD_CODE: need(line.purcAc, `line ${line.srNo} group purchase account`),
      AC_NAME: f.partyMasterName,
      IT_TYPE: (d.IT_TYPE ?? null) as RojmelRow['IT_TYPE'],
      SIGN: '-',
      ITM_PCS: num(d.ITM_PCS),
      ITM_GWT: num(d.ITM_GWT),
      ITM_NWT: num(d.ITM_NWT),
      ITM_TOUCH: num(d.ITM_TOUCH),
      ITM_WEST: num(d.ITM_WEST_PRC),
      ITM_FINE: r3(num(d.ITM_FINE) + num(d.ITM_OTH_FINE)),
      IT_DESC: line.itemName,
      IT_CODE: text(d.IT_CODE),
    });
  }
  return rows;
}
