import { round } from '@datacare/core';
import type { BookSlotRow } from '../shared/postingAccounts.js';

type Row = Record<string, any>;
const text = (v: unknown) => String(v ?? '').trim();
const num = (v: unknown) => (v == null || v === '' ? 0 : Number(v));
const r2 = (n: number) => round(n, 2);
/** SQL Server STR(n): the number right-aligned in 10 characters. */
const str10 = (n: number) => String(n).padStart(10, ' ');

/**
 * The AC_DATA and ROJ_MEL_DATA rows of one wholesale sale return as the desktop builds them from the voucher's
 * RATE_CUT_DATA header (`h`) and RATE_CUT_REC lines: Wh_Sales_Rtn_Ledr (Ac_Ledr.cs:780-839) and Wh_Sales_Rtn_Rojmel
 * (Ac_Rojmel.cs:312-335), which TR_WH_SALE_RTN runs after every save (TR_WH_SALE_RTN.cs:7754, :7757) and Account
 * Refresh runs again (MS_UPDATE.cs:2626-2628). Pure: the writer (wholesaleSaleReturn.ts) and the Data Refresh check
 * (wholesaleReturnRefresh.ts) both call it, so a saved return checks clean against the desktop statements (B44).
 *
 * `slotRows` is BOOK_DETL by SR_NO; a statement joins its slot with `B.MAIN_BOOK IN ('WH RTN') AND
 * B.BOOK_INOUT = 'I'`, so a slot whose row is not that posts nothing, as on the desktop. Every leg takes VCH_TYPE,
 * BOOK_NAME and DATA_TYPE from that BOOK_DETL row. `dayBook` is the day book's `A.VCH_DATE >= MOp_dt` filter. Each
 * line row carries `master_name`, the line party's AC_MAST name (E.AC_NAME of types 03/06).
 */
export function wholesaleReturnDesktopRows(
  scope: { coCode: string; lcCode: string; coYear: string; coBook: string },
  voucherNo: string,
  h: Row,
  slotRows: ReadonlyMap<number, BookSlotRow>,
  lines: readonly Row[],
  dayBook: boolean,
): { ledger: Record<string, unknown>[]; rojmel: Record<string, unknown>[] } {
  const party = text(h.AC_CODE);
  const itType = text(h.IT_TYPE).toUpperCase();
  // `B.MAIN_BOOK IN ('WH RTN') AND B.BOOK_INOUT = 'I'` is a condition on the BOOK_DETL row of each slot.
  const joined = (n: number) => {
    const s = slotRows.get(n);
    return s && s.bookInout.toUpperCase() === 'I' && s.mainBook.toUpperCase() === 'WH RTN'
      ? s
      : undefined;
  };

  const prefix = `${scope.coCode}${scope.lcCode}${scope.coYear}${scope.coBook}${voucherNo}`;
  // ENTRY_TIME = A.VCH_TIME: the stored text in the check, the voucher's own timestamp in the writer.
  const vchTime = h.VCH_TIME ?? h.VCH_DATE;
  const ledger: Record<string, unknown>[] = [];
  const leg = (
    tail: string,
    s: { accountCode: string; shortName: string; mainBook: string; dataType: string },
    row: Record<string, unknown>,
  ) =>
    ledger.push({
      CO_CODE: scope.coCode,
      LC_CODE: scope.lcCode,
      CO_YEAR: scope.coYear,
      CO_BOOK: scope.coBook,
      VCH_TYPE: s.shortName,
      VCH_NO: voucherNo,
      VCH_DATE: h.VCH_DATE,
      LEDR_KEY: prefix + tail,
      BOOK_NAME: s.mainBook,
      BILL_NO: h.BILL_NO ?? '',
      BILL_DATE: null,
      CHQ_NO: '',
      CR_AMT: 0,
      DR_AMT: 0,
      IT_TYPE: 'A',
      SIGN: '',
      FINE_WT: 0,
      IT_DESC: '',
      ENTRY_TIME: vchTime,
      HD_VCH_NO: h.HD_VCH_NO,
      CLR_DATE: null,
      DATA_TYPE: s.dataType,
      DATA_TRFR: 'N',
      MAIN_USER: h.MAIN_USER,
      FINE_RATE: 0,
      PARTY_AC_CODE: '',
      LDR_NAME: '',
      ...row,
    });
  const P = { PARTY_AC_CODE: party };
  const drAmt = num(h.DR_AMT);
  const crAmt = num(h.CR_AMT);
  const item = num(h.SL_ITM_AMT);
  const crFine = num(h.CR_FINE);
  const slFine = num(h.SL_FINE);
  const fineRate = num(h.FINE_RATE);
  const metal = (gold: number, silver: number) =>
    itType === 'G' ? joined(gold) : itType === 'S' ? joined(silver) : undefined;
  const itemSlot = metal(1, 2);
  const [saleLeg, slotLeg, fineLeg, partyFine, slotFine] =
    itType === 'S' ? ['04', '05', '06', '13', '14'] : ['01', '02', '03', '11', '12'];
  if (itemSlot && drAmt + item !== 0) {
    leg(saleLeg, itemSlot, {
      ...P,
      AC_CODE: party,
      LD_CODE: itemSlot.accountCode,
      CR_AMT: r2(drAmt + item + num(h.SL_TAX_AMT)),
      IT_TYPE: h.IT_TYPE,
      SIGN: '+',
      FINE_WT: crFine,
      FINE_RATE: fineRate,
    });
    leg(slotLeg, itemSlot, {
      AC_CODE: itemSlot.accountCode,
      LD_CODE: party,
      DR_AMT: r2(drAmt + item),
      FINE_RATE: fineRate,
    });
  }
  if (itemSlot && crFine !== 0)
    leg(fineLeg, itemSlot, {
      AC_CODE: itemSlot.accountCode,
      LD_CODE: party,
      IT_TYPE: h.IT_TYPE,
      SIGN: '+',
      FINE_WT: crFine,
    });
  const pair = (
    n: number,
    tails: [string, string],
    amount: number,
    partySide: 'CR' | 'DR',
    contra?: string,
  ) => {
    const s = joined(n);
    if (!s || amount === 0) return;
    const ac = contra ?? s.accountCode;
    const [p, c] = partySide === 'CR' ? ['CR_AMT', 'DR_AMT'] : ['DR_AMT', 'CR_AMT'];
    leg(tails[0], s, { ...P, AC_CODE: party, LD_CODE: ac, [p]: amount });
    leg(tails[1], s, { AC_CODE: ac, LD_CODE: party, [c]: amount });
  };
  pair(4, ['07', '08'], num(h.SL_LBR_AMT), 'CR');
  pair(6, ['09', '10'], num(h.SL_OTH_AMT), 'CR');
  if (itemSlot && slFine !== 0) {
    leg(partyFine, itemSlot, {
      ...P,
      AC_CODE: party,
      LD_CODE: itemSlot.accountCode,
      IT_TYPE: h.IT_TYPE,
      SIGN: '+',
      FINE_WT: slFine,
    });
    leg(slotFine, itemSlot, {
      AC_CODE: itemSlot.accountCode,
      LD_CODE: party,
      IT_TYPE: h.IT_TYPE,
      SIGN: '-',
      FINE_WT: slFine,
    });
  }
  pair(1, ['15', '16'], num(h.SL_CHQ_AMT), 'DR', text(h.BANK_AC));
  pair(1, ['17', '18'], num(h.SL_CARD_AMT), 'DR', text(h.CARD_AC));
  pair(3, ['19', '20'], num(h.SL_CASH_AMT), 'DR');
  if (num(h.SL_KASAR_AMT) > 0) pair(4, ['21', '22'], num(h.SL_KASAR_AMT), 'CR');

  const rojmel: Record<string, unknown>[] = [];
  if (dayBook) {
    const day = (
      tail: string,
      s: { shortName: string; mainBook: string; dataType: string },
      row: Record<string, unknown>,
    ) =>
      rojmel.push({
        CO_CODE: scope.coCode,
        LC_CODE: scope.lcCode,
        CO_YEAR: scope.coYear,
        CO_BOOK: scope.coBook,
        VCH_NO: voucherNo,
        LEDR_KEY: prefix + tail,
        VCH_DATE: h.VCH_DATE,
        VCH_TYPE: s.shortName,
        BOOK_NAME: s.mainBook,
        CR_AMT: 0,
        DR_AMT: 0,
        AC_NAME: '',
        IT_TYPE: 'A',
        SIGN: '',
        ITM_PCS: 0,
        ITM_GWT: 0,
        ITM_NWT: 0,
        ITM_TOUCH: 0,
        ITM_WEST: 0,
        ITM_FINE: 0,
        ITM_RATE: 0,
        ITM_AMT: 0,
        LBR_RATE: 0,
        LBR_AMT: 0,
        OTH_AMT: 0,
        NET_AMT: 0,
        IT_DESC: h.VCH_DESC ?? '',
        IT_CODE: '',
        MEMB_CODE: '',
        SCHM_CODE: '',
        REF_NO: '',
        DATA_TYPE: s.dataType,
        ...row,
      });
    const acName = String(h.AC_NAME ?? '');
    const billOs = num(h.SL_BILL_OS);
    const head = itType === 'G' ? joined(1) : itType === 'S' ? joined(9) : undefined;
    if (head && (num(h.DR_FINE) !== 0 || billOs > 0))
      day(itType === 'S' ? '04' : '01', head, {
        AC_CODE: party,
        LD_CODE: head.accountCode,
        CR_AMT: billOs > 0 ? (itType === 'S' ? num(h.PR_BILL_OS) : billOs) : 0,
        AC_NAME: `${head.shortName} - ${acName}`,
        IT_TYPE: h.IT_TYPE,
        SIGN: '-',
        ITM_FINE: num(h.DR_FINE),
        ITM_RATE: fineRate,
      });
    if (head && crAmt + item !== 0)
      day(itType === 'S' ? '05' : '02', head, {
        AC_CODE: head.accountCode,
        LD_CODE: party,
        DR_AMT: r2(crAmt + item),
        AC_NAME: itType === 'S' ? '' : `${head.shortName} - ${acName}`,
      });
    for (const l of lines) {
      const lt = text(l.IT_TYPE).toUpperCase();
      const s = lt === 'G' ? joined(1) : lt === 'S' ? joined(2) : undefined;
      if (!s || num(l.ITM_FINE) === 0 || num(l.ITM_AMT) !== 0) continue;
      day(`${lt === 'S' ? '06' : '03'}${str10(num(l.SR_NO))}`, s, {
        AC_CODE: text(l.AC_CODE),
        LD_CODE: s.accountCode,
        AC_NAME: l.master_name ?? null,
        IT_TYPE: l.IT_TYPE,
        SIGN: '+',
        ITM_PCS: num(l.ITM_PCS),
        ITM_GWT: num(l.ITM_GWT),
        ITM_NWT: num(l.ITM_NWT),
        ITM_TOUCH: num(l.ITM_TOUCH),
        ITM_WEST: num(l.ITM_WEST_PRC),
        ITM_FINE: num(l.ITM_FINE),
        IT_DESC: lt === 'S' ? '' : (l.ITM_REMARK ?? ''),
        IT_CODE: l.IT_CODE ?? '',
      });
    }
    const s1 = joined(1);
    if (s1 && num(h.SL_CHQ_AMT) !== 0)
      day('07', s1, { AC_CODE: text(h.BANK_AC), LD_CODE: party, CR_AMT: num(h.SL_CHQ_AMT) });
    if (s1 && num(h.SL_CARD_AMT) !== 0)
      day('08', s1, { AC_CODE: text(h.CARD_AC), LD_CODE: party, CR_AMT: num(h.SL_CARD_AMT) });
    const s5 = joined(5);
    if (s5 && num(h.SL_KASAR_AMT) !== 0)
      day('09', s5, {
        AC_CODE: s5.accountCode,
        LD_CODE: party,
        CR_AMT: num(h.SL_KASAR_AMT),
        AC_NAME: `KSR - ${acName}`,
      });
    const s4 = joined(4);
    const lbr = r2(num(h.SL_LBR_AMT) + num(h.SL_OTH_AMT));
    if (s4 && lbr !== 0)
      day('10', s4, {
        AC_CODE: s4.accountCode,
        LD_CODE: party,
        DR_AMT: lbr,
        AC_NAME: `LBR - ${acName}`,
      });
  }
  return { ledger, rojmel };
}
