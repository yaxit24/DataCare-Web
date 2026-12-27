/**
 * The Sales Return's postings from its saved rows (pure): the ledger (SaleReturn_Ledr), the day book
 * (SaleReturn_RojMel), the stock rows (SaleReturn_Stk) and the outstanding row. The writer feeds them the
 * rows it saves; the Data Refresh account check (saleReturnRefresh.ts) feeds them the stored rows, so both post one way
 * (G202, B43).
 */
import { isWalkInAccount } from '../masters/walkInParty.js';
import { round, toIsoDate } from '@datacare/core';
import type { LedgerLine } from '../posting/posting.js';
import { blank, rojmelLedrKey, type RojmelContext, type RojmelRow } from '../shared/rojmel.js';

type Row = Record<string, unknown>;
const num = (v: unknown): number => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};
const text = (v: unknown): string => String(v ?? '').trim();
const r2 = (n: number): number => round(n, 2);

/** One saved line as the builders read it: its SR_NO, its group's SALE_AC and the stored row. */
export interface SaleReturnPostedLine {
  srNo: number;
  saleAc: string;
  itemName: string;
  row: Row;
}

export interface SaleReturnPostingFacts {
  key: { CO_CODE: string; LC_CODE: string; CO_YEAR: string; CO_BOOK: string; VCH_NO: string };
  /** BOOK_DATA.BOOK_SNAME (VCH_TYPE), MAIN_BOOK (BOOK_NAME) and BOOK_TYPE. */
  vchType: string;
  bookName: string;
  bookType: string;
  /** The saved SL_DATA row. */
  header: Row;
  /** AC_MAST.AC_NAME of the party ('KSR - ', 'GST - ' rows of the day book, Ac_Rojmel.cs:604-608). */
  partyMasterName: string;
  returned: SaleReturnPostedLine[];
  issued: SaleReturnPostedLine[];
  accounts: {
    /** BOOK_DETL slot 1, the day book's party contra (Ac_Rojmel.cs:586-592). */
    control: string;
    /** TAX_MAST.TAX_AC of the header's code (Ac_Ledr.cs:1349-1351). */
    tax: string;
    /** The day book's GST row ('11'): the literal 00085 (Ac_Rojmel.cs:608; saleReturnDayBook.ts). */
    dayBookTax: string;
    /** Slot 2: cash, legs 22-25 (Ac_Ledr.cs:1369-1375). */
    cash: string | null;
    /** Slot 3: refund kasar in the ledger (legs 28/29, :1381-1383), received kasar in the day book ('09', :604). */
    slot3: string | null;
    /** Slot 4: received kasar in the ledger (legs 26/27, :1377-1379), refund kasar in the day book ('10', :606). */
    slot4: string | null;
  };
}

/** Web-only UPI pairs, in the reserved band (posting.ts, 50+): the desktop return has no UPI column. */
const UPI_REFUND = [60, 61] as const;
const UPI_RECEIVED = [62, 63] as const;

/**
 * SaleReturn_Ledr (Ac_Ledr.cs:1321-1396), every leg a balanced pair keyed by its role:
 *
 *   01/02 + SR_NO  each SL_DETL_RTN line: party Cr NET_AMT, the group's SALE_AC Dr (:1324-1327)
 *   10/11 + SR_NO  each SL_DETL line (items given): party Dr NET_AMT, SALE_AC Cr (:1345-1348)
 *   12/13          TAX_AMT: party Cr, TAX_MAST.TAX_AC Dr (:1349-1352)
 *   14/15 16/17    CHQ_AMT party Cr / BANK_AC Dr; RTN_CHQ_AMT party Dr / BANK_AC Cr (:1353-1360)
 *   18/19 20/21    CARD_AMT and RTN_CARD_AMT with CARD_AC (:1361-1368)
 *   22/23 24/25    CASH_AMT and RTN_CASH_AMT with BOOK_DETL slot 2 (:1369-1376)
 *   26/27 28/29    KASAR_AMT with slot 4 and RTN_KASAR_AMT with slot 3 (:1377-1384)
 *
 * The party leg names the party in PARTY_AC_CODE and the contra leg leaves it blank; header legs carry BILL_NO, line
 * legs ''. IT_TYPE 'A', SIGN '', FINE_WT 0, CLR_DATE NULL, HD_VCH_NO and MAIN_USER from the rows. The RATE_UNFIX 'Y',
 * hallmark, UAE and HM376NEHM legs (:1328-1342, :1385-1392) belong to rows the web return does not write.
 */
export function buildSaleReturnLedger(f: SaleReturnPostingFacts): LedgerLine[] {
  const h = f.header;
  const party = text(h.AC_CODE);
  const base = {
    ...f.key,
    VCH_TYPE: f.vchType,
    VCH_DATE: h.VCH_DATE,
    BOOK_NAME: f.bookName,
    BILL_DATE: null,
    CHQ_NO: '',
    IT_TYPE: 'A',
    SIGN: '',
    FINE_WT: 0,
    IT_DESC: '',
    ENTRY_TIME: h.VCH_TIME,
    HD_VCH_NO: h.HD_VCH_NO,
    CLR_DATE: null,
    DATA_TRFR: 'N',
    MAIN_USER: h.MAIN_USER,
    FINE_RATE: 0,
    LDR_NAME: '',
  };
  const legs: LedgerLine[] = [];
  const pair = (
    types: readonly [number, number],
    other: string | null,
    amount: number,
    partyCredit: boolean,
    line?: number,
  ) => {
    if (r2(amount) === 0) return;
    if (!other) throw new Error(`sales return leg ${types[0]} has no account`);
    const shared = {
      ...base,
      BILL_NO: line == null ? text(h.BILL_NO) : '',
      ...(line == null ? {} : { legLine: line }),
    };
    legs.push({
      ...shared,
      legType: types[0],
      AC_CODE: party,
      LD_CODE: other,
      CR_AMT: partyCredit ? r2(amount) : 0,
      DR_AMT: partyCredit ? 0 : r2(amount),
      // Every party leg names the party, except the tax leg 12 (Ac_Ledr.cs:1349 selects '' there).
      PARTY_AC_CODE: types[0] === 12 ? '' : party,
    });
    legs.push({
      ...shared,
      legType: types[1],
      AC_CODE: other,
      LD_CODE: party,
      CR_AMT: partyCredit ? 0 : r2(amount),
      DR_AMT: partyCredit ? r2(amount) : 0,
      PARTY_AC_CODE: '',
    });
  };
  for (const line of f.returned) pair([1, 2], line.saleAc, num(line.row.NET_AMT), true, line.srNo);
  for (const line of f.issued) pair([10, 11], line.saleAc, num(line.row.NET_AMT), false, line.srNo);
  pair([12, 13], f.accounts.tax, num(h.TAX_AMT), true);
  pair([14, 15], text(h.BANK_AC) || null, num(h.CHQ_AMT), true);
  pair([16, 17], text(h.BANK_AC) || null, num(h.RTN_CHQ_AMT), false);
  pair([18, 19], text(h.CARD_AC) || null, num(h.CARD_AMT), true);
  pair([20, 21], text(h.CARD_AC) || null, num(h.RTN_CARD_AMT), false);
  pair([22, 23], f.accounts.cash, num(h.CASH_AMT), true);
  pair([24, 25], f.accounts.cash, num(h.RTN_CASH_AMT), false);
  pair([26, 27], f.accounts.slot4, num(h.KASAR_AMT), true);
  pair([28, 29], f.accounts.slot3, num(h.RTN_KASAR_AMT), false);
  // UPI: the web's addition, on the side its amount settles.
  const upi = num(h.UPI_AMT);
  const received = num(h.TOT_AMT) !== 0 && num(h.RTN_TOT_AMT) === 0;
  pair(received ? UPI_RECEIVED : UPI_REFUND, text(h.BANK_AC) || null, upi, received);
  return legs;
}

/**
 * SaleReturn_RojMel (Ac_Rojmel.cs:584-613), the day book of the voucher (LEDR_KEY CO+LC+YEAR+BOOK+VCH + type):
 *
 *   01  RTN_BILL_OS <> 0: party, slot 1, Cr                        (:586)
 *   02  BOOK_TYPE 'T', RTN_NET_AMT <> 0: party, slot 1, Dr, 'RTN - ' + name (:588)
 *   02 + SR_NO  any other book, each SL_DETL_RTN line: SALE_AC, party, Dr NET_AMT, the line's IT_TYPE, SIGN '-',
 *               pieces, weights, rate, amounts, IT_DESC = item name (:590)
 *   03  BILL_OS <> 0: party, slot 1, Dr                            (:592)
 *   04 + SR_NO  each SL_DETL line: party, SALE_AC, Cr NET_AMT, SIGN '-' (:594)
 *   05/06  CHQ_AMT Dr / RTN_CHQ_AMT Cr on BANK_AC                  (:596-598)
 *   07/08  CARD_AMT Dr / RTN_CARD_AMT Cr on CARD_AC                (:600-602)
 *   09/10  KASAR_AMT Dr on slot 3 / RTN_KASAR_AMT Cr on slot 4, 'KSR - ' + the party's master name (:604-606)
 *   11  TAX_AMT Dr, 'GST - ' + the party's master name (:608)
 *
 * The money rows' IT_DESC is SL_DATA.VCH_DESC. Cash has no row: the day book is the cash book. The '11' row's account
 * is the literal 00085, not the code's TAX_MAST.TAX_AC (saleReturnDayBook.ts). A slot the book does not have writes no row, as the
 * desktop's join on B.SR_NO does.
 */
export function buildSaleReturnRojmel(f: SaleReturnPostingFacts): RojmelRow[] {
  const h = f.header;
  const party = text(h.AC_CODE);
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
  const description = text(h.VCH_DESC);
  const key = (type: string, line?: number) =>
    rojmelLedrKey(ctx.scope, ctx.coBook, ctx.vchNo, type as never, line);
  const rows: RojmelRow[] = [];
  const money = (
    type: string,
    ac: string | null,
    ld: string,
    amount: number,
    debit: boolean,
    name = '',
  ) => {
    if (r2(amount) === 0 || !ac) return;
    rows.push({
      ...blank(ctx, key(type)),
      AC_CODE: ac,
      LD_CODE: ld,
      CR_AMT: debit ? 0 : r2(amount),
      DR_AMT: debit ? r2(amount) : 0,
      AC_NAME: name,
      IT_DESC: description,
    });
  };
  const metal = (type: string, line: SaleReturnPostedLine, debit: boolean) => {
    const d = line.row;
    const amount = num(d.NET_AMT);
    if (r2(amount) === 0) return;
    rows.push({
      ...blank(ctx, key(type, line.srNo)),
      AC_CODE: debit ? line.saleAc : party,
      LD_CODE: debit ? party : line.saleAc,
      CR_AMT: debit ? 0 : r2(amount),
      DR_AMT: debit ? r2(amount) : 0,
      AC_NAME: text(h.AC_NAME),
      IT_TYPE: text(d.IT_TYPE) as RojmelRow['IT_TYPE'],
      SIGN: '-',
      ITM_PCS: num(d.ITM_PCS),
      ITM_GWT: num(d.ITM_GWT),
      ITM_NWT: num(d.ITM_NWT),
      ITM_RATE: num(d.ITM_RATE),
      ITM_AMT: num(d.ITM_AMT),
      LBR_RATE: num(d.LBR_RATE),
      LBR_AMT: num(d.LBR_AMT),
      OTH_AMT: num(d.OTH_AMT),
      NET_AMT: amount,
      IT_DESC: line.itemName,
      IT_CODE: text(d.IT_CODE),
    });
  };
  money('01', party, f.accounts.control, num(h.RTN_BILL_OS), false);
  if (f.bookType === 'T')
    money('02', party, f.accounts.control, num(h.RTN_NET_AMT), true, `RTN - ${text(h.AC_NAME)}`);
  else for (const line of f.returned) metal('02', line, true);
  money('03', party, f.accounts.control, num(h.BILL_OS), true);
  for (const line of f.issued) metal('04', line, false);
  money('05', text(h.BANK_AC) || null, party, num(h.CHQ_AMT), true);
  money('06', text(h.BANK_AC) || null, party, num(h.RTN_CHQ_AMT), false);
  money('07', text(h.CARD_AC) || null, party, num(h.CARD_AMT), true);
  money('08', text(h.CARD_AC) || null, party, num(h.RTN_CARD_AMT), false);
  money('09', f.accounts.slot3, party, num(h.KASAR_AMT), true, `KSR - ${f.partyMasterName}`);
  money('10', f.accounts.slot4, party, num(h.RTN_KASAR_AMT), false, `KSR - ${f.partyMasterName}`);
  money('11', f.accounts.dayBookTax, party, num(h.TAX_AMT), true, `GST - ${f.partyMasterName}`);
  return rows;
}

/**
 * SaleReturn_Stk (Ac_Stock.cs:239-248): one MAIN_STOCK row per line. An item given (SL_DETL) goes out as SR_NO 1,
 * TR_TYPE 'O', '-', ITM_WEST 0 and the line's karigar weight block (KR_NET_WT, KR_TOUCH, KR_WEST_PRC, KR_FINE), KR_COST 0
 * (:245); an item taken back (SL_DETL_RTN) comes in as SR_NO 2, TR_TYPE 'I', '+', with its own weights as the karigar
 * block and KR_COST = TAG_COST (:247). ISR_NO is the line's SR_NO; ITM_QTY 1, ITM_MRP 0, ENTRY_TIME = VCH_TIME,
 * GHT_PRC = ITM_GHT_PRC, ITM_DESC and ITM_LOT '', ITM_DISC 0.
 */
export function buildSaleReturnStock(f: SaleReturnPostingFacts): Row[] {
  // The builders read the STORED line, so its values are taken at the SL_DETL / SL_DETL_RTN column scales (weights,
  // touch and fine 3, percentages 4, money 2): MAIN_STOCK's KR_NWT, KR_WEST and KR_COST are floats that would keep the
  // unrounded figure.
  const at = (value: unknown, dp: number) => round(num(value), dp);
  const common = (d: Row) => ({
    ...f.key,
    VCH_DATE: d.VCH_DATE,
    STK_DATE: toIsoDate(d.VCH_DATE),
    VCH_TYPE: f.vchType,
    BOOK_NAME: f.bookName,
    AC_CODE: d.AC_CODE,
    IT_CODE: d.IT_CODE,
    TAG_NO: d.TAG_NO,
    VCH_SRNO: d.VCH_SRNO,
    TBL_CODE: d.TBL_CODE,
    ITM_QTY: 1,
    ITM_PCS: at(d.ITM_PCS, 3),
    ITM_GWT: at(d.ITM_GWT, 3),
    ITM_NWT: at(d.ITM_NWT, 3),
    ITM_TOUCH: at(d.ITM_TOUCH, 3),
    ITM_FINE: at(d.ITM_FINE, 3),
    ITM_RATE: at(d.ITM_RATE, 2),
    ITM_AMT: at(d.ITM_AMT, 2),
    LBR_RATE: at(d.LBR_RATE, 2),
    LBR_AMT: at(d.LBR_AMT, 2),
    OTH_AMT: at(d.OTH_AMT, 2),
    ITM_MRP: 0,
    NET_AMT: at(d.NET_AMT, 2),
    KR_LBR_AMT: 0,
    KR_OTH_AMT: 0,
    EMP_CODE: text(d.EMP_CODE).slice(0, 3) || null,
    ENTRY_TIME: d.VCH_TIME,
    MAIN_USER: d.MAIN_USER,
    DESIGN_NO: d.DESIGN_NO ?? null,
    ITM_SIZE: d.ITM_SIZE ?? null,
    ITM_DESC: '',
    GHT_PRC: at(d.ITM_GHT_PRC, 4),
    ITM_LOT: '',
    ITM_DISC: 0,
  });
  return [
    ...f.issued.map(({ row: d, srNo }) => ({
      ...common(d),
      SR_NO: 1,
      ISR_NO: srNo,
      TR_TYPE: 'O',
      ITM_SIGN: '-',
      ITM_WEST: 0,
      KR_NWT: at(d.KR_NET_WT, 3),
      KR_TOUCH: at(d.KR_TOUCH, 3),
      KR_WEST: at(d.KR_WEST_PRC, 4),
      KR_FINE: at(d.KR_FINE, 3),
      KR_COST: 0,
    })),
    ...f.returned.map(({ row: d, srNo }) => ({
      ...common(d),
      SR_NO: 2,
      ISR_NO: srNo,
      TR_TYPE: 'I',
      ITM_SIGN: '+',
      ITM_WEST: at(d.ITM_WEST_PRC, 4),
      KR_NWT: at(d.ITM_NWT, 3),
      KR_TOUCH: at(d.ITM_TOUCH, 3),
      KR_WEST: at(d.ITM_WEST_PRC, 4),
      KR_FINE: at(d.ITM_FINE, 3),
      KR_COST: at(d.TAG_COST, 2),
    })),
  ];
}

/**
 * BILL_OS_DATA (TR_SALE_RTN.cs:13193-13372): one outstanding row when the party is not 00045 and the Received column
 * has a total (MSG2_TOTAL[3,4] <> 0): BILL_AMT = that total, REC_AMT = total - (outstanding + kasar), KASAR_AMT, the
 * voucher as its own bill (BILL_LC/YRCD/DBCD/NO/HD_VCH_NO, BILL_SRNO 1), ENTRY_TYPE 'O'.
 */
export function buildSaleReturnOutstanding(f: SaleReturnPostingFacts & { inout: string }): Row[] {
  const h = f.header;
  const total = num(h.TOT_AMT);
  if (isWalkInAccount(h.AC_CODE) || r2(total) === 0) return [];
  return [
    {
      ...f.key,
      SR_NO: 1,
      VCH_DATE: h.VCH_DATE,
      VCH_TIME: h.VCH_TIME,
      HD_VCH_NO: h.HD_VCH_NO,
      AC_CODE: h.AC_CODE,
      VCH_TYPE: f.vchType,
      INOUT_TYPE: f.inout,
      ENTRY_TYPE: 'O',
      BOOK_NAME: f.bookName,
      BILL_AMT: total,
      REC_AMT: r2(total - (num(h.BILL_OS) + num(h.KASAR_AMT))),
      KASAR_AMT: num(h.KASAR_AMT),
      BILL_GOLD: 0,
      REC_GOLD: 0,
      KASAR_GOLD: 0,
      BILL_SILVER: 0,
      REC_SILVER: 0,
      KASAR_SILVER: 0,
      OLD_ADJ_AMT: 0,
      OLD_ADJ_GOLD: 0,
      OLD_ADJ_SILVER: 0,
      BILL_LC: f.key.LC_CODE,
      BILL_YRCD: f.key.CO_YEAR,
      BILL_DBCD: f.key.CO_BOOK,
      BILL_NO: f.key.VCH_NO,
      BILL_HD_VCH_NO: h.HD_VCH_NO,
      BILL_SRNO: 1,
      MAIN_USER: h.MAIN_USER,
      DATA_TRFR: 'N',
      DATA_TYPE: 'A',
    },
  ];
}
