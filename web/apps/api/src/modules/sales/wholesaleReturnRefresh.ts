import { createHash } from 'node:crypto';
import { round } from '@datacare/core';
import { type RefreshCandidate, type RefreshVoucherScope } from '../finance/contraRefresh.js';
import { PostingAccountValidationError, resolveBookSlotRowsTx } from '../shared/postingAccounts.js';
import { readWholesaleSettingsTx } from './rateCutMasters.js';
import { onOrAfterOpening, openingDateTx } from './refreshOpeningDate.js';

type Row = Record<string, any>;
const text = (v: unknown) => String(v ?? '').trim();
const num = (v: unknown) => (v == null || v === '' ? 0 : Number(v));
const r2 = (n: number) => round(n, 2);
/** SQL Server STR(n): the number right-aligned in 10 characters. */
const str10 = (n: number) => String(n).padStart(10, ' ');

/** The tables a wholesale sale return save writes (wholesaleSaleReturn.ts writeTables). */
export const WHOLESALE_RETURN_REFRESH_VERSION_TABLES = [
  'AC_DATA',
  'ROJ_MEL_DATA',
  'MAIN_STOCK',
  'DM_DATA',
  'BAR_IDTL',
  'BAR_DETL',
  'BAR_DATA',
  'SL_IDTL',
  'RATE_CUT_REC',
  'TAX_DATA',
  'RATE_CUT_DATA',
] as const;

/**
 * Data Refresh > Account for Wh Sales Return (preview only). AcRefresh rebuilds WH RTN vouchers with
 * Wh_Sales_Rtn_Ledr and Wh_Sales_Rtn_Rojmel and no GST builder (MS_UPDATE.cs:2626-2628). The expected rows are
 * derived here statement by statement from those two routines. The writer (wholesaleSaleReturn.ts) posts the rows
 * this function returns for the header and lines it just stored, as the desktop's save runs the same two routines
 * (TR_WH_SALE_RTN.cs:7754, :7757), so a web-saved and a desktop-saved voucher check `match` alike (B44).
 *
 * Ledger, Ac_Ledr.cs:780-839: `RATE_CUT_DATA A LEFT JOIN BOOK_DETL B ON CO_CODE, LC_CODE, CO_BOOK` with
 * `B.MAIN_BOOK IN ('WH RTN') AND B.BOOK_INOUT = 'I' AND B.SR_NO = n`; VCH_TYPE B.BOOK_SNAME, BOOK_NAME B.MAIN_BOOK,
 * DATA_TYPE B.DATA_TYPE, BILL_NO A.BILL_NO, ENTRY_TIME A.VCH_TIME; PARTY_AC_CODE the party on its own legs, '' on
 * the contra legs. No opening-date filter. Column order is AC_CODE, LD_CODE, CR_AMT, DR_AMT:
 *
 *   01/02 gold (slot 1) or 04/05 silver (slot 2), DR_AMT+SL_ITM_AMT <> 0: party Cr DR_AMT+SL_ITM_AMT+SL_TAX_AMT,
 *         IT_TYPE A.IT_TYPE, SIGN '+', FINE_WT CR_FINE, FINE_RATE / slot Dr DR_AMT+SL_ITM_AMT, 'A', FINE_RATE
 *   03 (slot 1) / 06 (slot 2), CR_FINE <> 0, only when CO_SET.TRAD_FINE = 'Y' (MsTradFine): slot, LD party, no
 *         money, A.IT_TYPE '+' CR_FINE
 *   07/08 SL_LBR_AMT (slot 4) and 09/10 SL_OTH_AMT (slot 6): party Cr / slot Dr
 *   11/12 (slot 1, G) or 13/14 (slot 2, S), SL_FINE <> 0: party '+' / slot '-' SL_FINE; 12 and 14 only when
 *         TRAD_FINE = 'Y' (Ac_Ledr.cs:810, :817)
 *   15/16 SL_CHQ_AMT: party Dr / BANK_AC Cr     17/18 SL_CARD_AMT: party Dr / CARD_AC Cr  (slot 1 joined)
 *   19/20 SL_CASH_AMT: party Dr / slot 3 Cr     21/22 SL_KASAR_AMT > 0: party Cr / slot 4 Dr
 *
 * Day book, Ac_Rojmel.cs:312-335, every statement `VCH_DATE >= MOp_dt` (the year's opening date):
 *
 *   01 slot 1, G, DR_FINE <> 0 OR SL_BILL_OS > 0: party, CR SL_BILL_OS (if > 0), AC_NAME BOOK_SNAME+' - '+AC_NAME,
 *      A.IT_TYPE '-', ITM_FINE DR_FINE, ITM_RATE FINE_RATE         04 the same on slot 9 for S, CR PR_BILL_OS
 *   02 slot 1, G / 05 slot 9, S, CR_AMT+SL_ITM_AMT <> 0: slot, LD party, DR that sum; AC_NAME prefixed on 02, '' on 05
 *   03 slot 1, G / 06 slot 2, S + STR(SR_NO), per RATE_CUT_REC line with ITM_FINE <> 0 AND ITM_AMT = 0: the line's
 *      party, LD slot, AC_NAME from AC_MAST, metal columns of the line; IT_DESC ITM_REMARK on 03, '' on 06
 *   07 SL_CHQ_AMT: BANK_AC Cr   08 SL_CARD_AMT: CARD_AC Cr (slot 1 joined)   09 slot 5 Cr SL_KASAR_AMT, 'KSR - '
 *   10 slot 4 Dr SL_LBR_AMT+SL_OTH_AMT, 'LBR - '
 */
export async function deriveWholesaleReturnPostingsTx(
  tx: any,
  scope: RefreshVoucherScope,
  voucherNo: string,
): Promise<RefreshCandidate> {
  const refuse = (reason: string): RefreshCandidate => ({
    ledger: { table: 'AC_DATA', lines: [] },
    unverifiedReason: `voucher ${voucherNo}: ${reason}`,
  });
  const args = [scope.tenantId, scope.coCode, scope.lcCode, scope.coYear, scope.coBook, voucherNo];
  const where = `tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4 AND "CO_BOOK"=$5 AND "VCH_NO"=$6`;
  let slotRows;
  try {
    slotRows = await resolveBookSlotRowsTx(tx, scope, 'party-control');
  } catch (error) {
    if (error instanceof PostingAccountValidationError)
      return refuse('configuration drift: the book has repeated BOOK_DETL slots');
    throw error;
  }
  // `B.MAIN_BOOK IN ('WH RTN') AND B.BOOK_INOUT = 'I'` is a condition on the BOOK_DETL row of each slot.
  const joined = (n: number) => {
    const s = slotRows.get(n);
    return s && s.bookInout.toUpperCase() === 'I' && s.mainBook.toUpperCase() === 'WH RTN'
      ? s
      : undefined;
  };

  const heads: Row[] = await tx.$queryRawUnsafe(
    `SELECT t.*, "VCH_DATE"::text AS "VCH_DATE", "VCH_TIME"::text AS "VCH_TIME" FROM "RATE_CUT_DATA" t
      WHERE ${where}`,
    ...args,
  );
  if (heads.length !== 1) return refuse('older shape: expected exactly one RATE_CUT_DATA header');
  const h = heads[0]!;
  const party = text(h.AC_CODE);
  if (!party) return refuse('older shape: missing party');
  if (!text(h.VCH_DATE)) return refuse('older shape: missing VCH_DATE');
  const itType = text(h.IT_TYPE).toUpperCase();
  const cols = [
    'DR_AMT',
    'CR_AMT',
    'DR_FINE',
    'CR_FINE',
    'FINE_RATE',
    'SL_ITM_AMT',
    'SL_TAX_AMT',
    'SL_LBR_AMT',
    'SL_OTH_AMT',
    'SL_CHQ_AMT',
    'SL_CARD_AMT',
    'SL_CASH_AMT',
    'SL_KASAR_AMT',
    'SL_FINE',
    'SL_BILL_OS',
    'PR_BILL_OS',
  ];
  if (!cols.every((c) => Number.isFinite(num(h[c]))))
    return refuse('older shape: nonfinite posting facts');
  // Leg 01 adds SL_TAX_AMT and leg 02 does not: a one-sided entry no decision covers (D16 is orders only).
  if (r2(num(h.SL_TAX_AMT)) !== 0)
    return refuse('SL_TAX_AMT is not 0: Wh_Sales_Rtn_Ledr would post it on one side only');
  const opening = await openingDateTx(tx, scope);
  if (!opening)
    return refuse(
      'the year has no opening date (YEAR_MAST.OP_DATE), which the day book filters on',
    );
  const dayBook = onOrAfterOpening(h.VCH_DATE, opening);
  // Legs 03/06 and 12/14 sit inside `if (MsTradFine == "Y")` (Ac_Ledr.cs:786, :795, :810, :817).
  const { tradeFine } = await readWholesaleSettingsTx(tx, scope.tenantId, scope.coCode);

  const prefix = `${scope.coCode}${scope.lcCode}${scope.coYear}${scope.coBook}${voucherNo}`;
  const vchTime = text(h.VCH_TIME) || text(h.VCH_DATE);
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
  if (tradeFine && itemSlot && crFine !== 0)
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
    if (tradeFine)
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
    const lines: Row[] = await tx.$queryRawUnsafe(
      `SELECT r.*, m."AC_NAME" AS master_name FROM "RATE_CUT_REC" r
         LEFT JOIN LATERAL (SELECT "AC_NAME" FROM "AC_MAST" a WHERE a.tenant_id=r.tenant_id
                              AND a."CO_CODE"=r."CO_CODE" AND a."AC_CODE"=r."AC_CODE" LIMIT 1) m ON true
        WHERE r.tenant_id=$1 AND r."CO_CODE"=$2 AND r."LC_CODE"=$3 AND r."CO_YEAR"=$4 AND r."CO_BOOK"=$5
          AND r."VCH_NO"=$6 ORDER BY r."SR_NO"`,
      ...args,
    );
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
  return {
    ledger: { table: 'AC_DATA', lines: ledger },
    writes: rojmel.length ? [{ table: 'ROJ_MEL_DATA', rows: rojmel }] : [],
    beforeOpening: !dayBook,
    configurationFingerprint: createHash('sha256')
      .update(JSON.stringify({ slots: [...slotRows.entries()], opening, tradeFine }))
      .digest('hex'),
  };
}
