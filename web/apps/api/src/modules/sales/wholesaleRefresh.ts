import { createHash } from 'node:crypto';
import { round } from '@datacare/core';
import { type RefreshCandidate, type RefreshVoucherScope } from '../finance/contraRefresh.js';
import { materializeVoucherRowsTx, type PostInput } from '../posting/posting.js';
import {
  buildRateCutLedger,
  RateCutValidationError,
  resolveBookAccounts,
  resolveBookClassification,
  type RateCutPostingFigures,
} from './rateCut.js';
import { readPartyTx, readWholesaleSettingsTx } from './rateCutMasters.js';
import { rateCutRojmelRows } from './wholesaleResiduals.js';
import { onOrAfterOpening, openingDateTx } from './refreshOpeningDate.js';

type Row = Record<string, any>;
const text = (v: unknown) => String(v ?? '').trim();
const num = (v: unknown) => (v == null || v === '' ? 0 : Number(v));

/** The books Wh_Sales_Ledr and Wh_Sales_Rojmel rebuild (Ac_Ledr.cs:613-779, Ac_Rojmel.cs:221-311). */
export const WHOLESALE_REFRESH_BOOKS = [
  'WH SALES',
  'RATE CUT',
  'BUL WH SALE',
  'TOUR SALES',
] as const;

/** The tables a wholesale save writes (rateCut.ts RATE_CUT_WRITE_TABLES). */
export const WHOLESALE_REFRESH_VERSION_TABLES = [
  'RATE_CUT_DATA',
  'RATE_CUT_ISU',
  'RATE_CUT_REC',
  'SL_IDTL',
  'AC_DATA',
  'ROJ_MEL_DATA',
  'MAIN_STOCK',
  'DM_DATA',
  'REMARK_DATA',
] as const;

/**
 * Header columns of legs the web writer does not build (rateCut.ts buildRateCutLedger "Deferred"): 53/54
 * interest fine (dormant, D9), 55/56 bullion tax, 57-60 silver amounts and 61-64 TDS. A voucher
 * that carries any of them is unverified: the web has no posting to compare it with.
 */
const NOT_BUILT = [
  'INT_FINE',
  'SL_TAX_AMT',
  'PR_TAX_AMT',
  'SLV_FINE_CR',
  'SLV_FINE_DR',
  'SLV_AMT_CR',
  'SLV_AMT_DR',
  'SL_TDS_AMT',
  'PR_TDS_AMT',
];

/**
 * Data Refresh > Account for Wholesale (Wh Sales, Rate Cut, Tour Sales, bullion Wh sale). AcRefresh
 * rebuilds them with Wh_Sales_Ledr, Wh_Sales_Rojmel and Bul_Sales_GST (MS_UPDATE.cs:2478-2482). Every ledger leg is a
 * function of the RATE_CUT_DATA header and the book's BOOK_DETL slots (Ac_Ledr.cs:613-779), so the stored header gives
 * the posting figures directly; the day book adds the stored RATE_CUT_ISU / RATE_CUT_REC lines (Ac_Rojmel.cs:221-311).
 * Both go through the writer's own builders (buildRateCutLedger, rateCutRojmelRows). Nothing is written; no stock,
 * tag, order or approval row is read.
 *
 * TAX_DATA: the desktop rebuilds GST only for BUL WH SALE (Ac_Tax.cs:251-266); the web wholesale writer writes none and
 * a bullion voucher with tax is unverified, so the expected TAX_DATA is always empty.
 */
export async function deriveWholesalePostingsTx(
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
  const bookRows: Row[] = await tx.$queryRawUnsafe(
    `SELECT "MAIN_BOOK","BOOK_INOUT" FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_BOOK"=$4`,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
    scope.coBook,
  );
  const mainBook = text(bookRows[0]?.MAIN_BOOK).toUpperCase();
  if (bookRows.length !== 1 || !(WHOLESALE_REFRESH_BOOKS as readonly string[]).includes(mainBook))
    return refuse('unsupported or ambiguous wholesale book coverage');
  // Every Wh_Sales_Ledr and Wh_Sales_Rojmel insert requires BOOK_INOUT = 'O' (Ac_Ledr.cs:615-776).
  if (text(bookRows[0]!.BOOK_INOUT).toUpperCase() !== 'O')
    return refuse(`book direction is not O: Wh_Sales_Ledr posts nothing for it`);
  // BOOK_DATA by CO_BOOK alone, CUR_USE not read: Wh_Sales_Ledr rebuilds a retired book too.
  const cls = await resolveBookClassification(
    tx,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
    scope.coBook,
  );
  const heads: Row[] = await tx.$queryRawUnsafe(
    `SELECT t.*, "VCH_DATE"::text AS "VCH_DATE", "VCH_TIME"::text AS "VCH_TIME" FROM "RATE_CUT_DATA" t
      WHERE ${where}`,
    ...args,
  );
  if (heads.length !== 1) return refuse('older shape: expected exactly one RATE_CUT_DATA header');
  const h = heads[0]!;
  const customer = text(h.AC_CODE);
  if (!customer) return refuse('older shape: missing party');
  if (!text(h.VCH_DATE)) return refuse('older shape: missing VCH_DATE');
  const itType = text(h.IT_TYPE).toUpperCase();
  if (itType !== 'G' && itType !== 'S') return refuse('older shape: header IT_TYPE is not G or S');
  const figureCols = [
    'FINE_RATE',
    'DR_AMT',
    'CR_AMT',
    'DR_FINE',
    'CR_FINE',
    'SL_FINE',
    'PR_FINE',
    'SL_ITM_AMT',
    'PR_ITM_AMT',
    'SL_LBR_AMT',
    'SL_OTH_AMT',
    'PR_LBR_AMT',
    'PR_OTH_AMT',
    'SL_CHQ_AMT',
    'SL_CARD_AMT',
    'SL_CASH_AMT',
    'SL_KASAR_AMT',
    'PR_CHQ_AMT',
    'PR_CARD_AMT',
    'PR_CASH_AMT',
    'PR_KASAR_AMT',
    'KSR_FINE_DR',
    'KSR_FINE_CR',
    'SILVER_FINE_DR',
    'SILVER_FINE_CR',
    'SL_BILL_OS',
    'PR_BILL_OS',
    ...NOT_BUILT,
  ];
  if (!figureCols.every((c) => Number.isFinite(num(h[c]))))
    return refuse('older shape: nonfinite posting facts');
  const unbuilt = NOT_BUILT.filter((c) => num(h[c]) !== 0);
  if (unbuilt.length)
    return refuse(`the web does not build the legs of ${unbuilt.join(', ')} (Ac_Ledr.cs:633-765)`);

  const opening = await openingDateTx(tx, scope);
  if (!opening)
    return refuse(
      'the year has no opening date (YEAR_MAST.OP_DATE), which the day book filters on',
    );

  const issued: Row[] = await tx.$queryRawUnsafe(
    `SELECT * FROM "RATE_CUT_ISU" WHERE ${where} ORDER BY "SR_NO", row_id`,
    ...args,
  );
  const received: Row[] = await tx.$queryRawUnsafe(
    `SELECT * FROM "RATE_CUT_REC" WHERE ${where} ORDER BY "SR_NO", row_id`,
    ...args,
  );
  const figures: RateCutPostingFigures = {
    itType,
    fineRate: num(h.FINE_RATE),
    drAmt: num(h.DR_AMT),
    crAmt: num(h.CR_AMT),
    drFine: num(h.DR_FINE),
    crFine: num(h.CR_FINE),
    slFine: num(h.SL_FINE),
    prFine: num(h.PR_FINE),
    slItmAmt: num(h.SL_ITM_AMT),
    prItmAmt: num(h.PR_ITM_AMT),
    slLbrAmt: num(h.SL_LBR_AMT),
    slOthAmt: num(h.SL_OTH_AMT),
    prLbrAmt: num(h.PR_LBR_AMT),
    prOthAmt: num(h.PR_OTH_AMT),
    slChqAmt: num(h.SL_CHQ_AMT),
    slCardAmt: num(h.SL_CARD_AMT),
    slCashAmt: num(h.SL_CASH_AMT),
    slKasarAmt: num(h.SL_KASAR_AMT),
    prChqAmt: num(h.PR_CHQ_AMT),
    prCardAmt: num(h.PR_CARD_AMT),
    prCashAmt: num(h.PR_CASH_AMT),
    prKasarAmt: num(h.PR_KASAR_AMT),
    ksrFineDr: num(h.KSR_FINE_DR),
    ksrFineCr: num(h.KSR_FINE_CR),
    silverFineDr: num(h.SILVER_FINE_DR),
    silverFineCr: num(h.SILVER_FINE_CR),
  };
  const accounts = await resolveBookAccounts(
    tx,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
    scope.coBook,
  );
  const settings = await readWholesaleSettingsTx(tx, scope.tenantId, scope.coCode);
  const party = await readPartyTx(tx, scope.tenantId, scope.coCode, scope.lcCode, customer);
  const key = {
    CO_CODE: scope.coCode,
    LC_CODE: scope.lcCode,
    CO_YEAR: scope.coYear,
    CO_BOOK: scope.coBook,
    VCH_NO: voucherNo,
  };
  // The voucher carries one BANK_AC and one CARD_AC (the writer stores pay's, else receivedPay's), as A.BANK_AC and
  // A.CARD_AC on legs 35-42.
  const bankAc = text(h.BANK_AC);
  const cardAc = text(h.CARD_AC);
  // Stored text, cast back by the database: the wall clock survives whatever the server's time zone.
  const vchDate = h.VCH_DATE as unknown as Date;
  const vchTime = text(h.VCH_TIME) || text(h.VCH_DATE);
  let ledger;
  try {
    ledger = buildRateCutLedger(key, {
      customer,
      figures,
      accounts,
      bankAc,
      cardAc,
      receivedBankAc: bankAc,
      receivedCardAc: cardAc,
      tradeFine: settings.tradeFine,
      vchDate,
      vchType: cls.vchType,
      bookName: cls.bookName,
      coBook: scope.coBook,
      billNo: text(h.BILL_NO).slice(0, 30) || undefined,
      hdVchNo: text(h.HD_VCH_NO),
      // A.MAIN_USER on every leg (Ac_Ledr.cs:615-776): the stored header's user, never the session's (B245).
      mainUser: text(h.MAIN_USER),
      dataType: cls.dataType,
    }).map((line) => ({ ...line, ENTRY_TIME: vchTime }));
  } catch (error) {
    if (error instanceof RateCutValidationError) return refuse(error.message);
    throw error;
  }
  const rojmelRows = rateCutRojmelRows({
    scope: { coCode: scope.coCode, lcCode: scope.lcCode, coYear: scope.coYear },
    key,
    coBook: scope.coBook,
    vchNo: voucherNo,
    vchDate,
    vchType: cls.vchType,
    bookName: cls.bookName,
    dataType: cls.dataType,
    customer,
    headerName: String(h.AC_NAME ?? ''),
    masterName: party?.name ?? String(h.AC_NAME ?? ''),
    vchDesc: String(h.VCH_DESC ?? ''),
    itType,
    accounts: accounts as Record<string, string | undefined>,
    figures: figures as unknown as Row,
    headerTotals: { prBillOs: num(h.PR_BILL_OS), slBillOs: num(h.SL_BILL_OS) },
    bankAc,
    cardAc,
    slots: accounts.slotRows ?? {},
    labourAmount: round(figures.slLbrAmt + figures.slOthAmt, 2),
    ksrFineDr: figures.ksrFineDr ?? 0,
    ksrFineCr: figures.ksrFineCr ?? 0,
    issuedRows: issued,
    receivedRows: received,
  });
  const posting: PostInput = {
    ledger: { table: 'AC_DATA', lines: ledger },
    bookName: cls.bookName,
    partyAc: customer,
    // Wh_Sales_Rojmel filters A.VCH_DATE >= MOp_dt (Ac_Rojmel.cs:221-311); Wh_Sales_Ledr does not.
    writes:
      rojmelRows.length && onOrAfterOpening(h.VCH_DATE, opening)
        ? [{ table: 'ROJ_MEL_DATA', rows: rojmelRows }]
        : [],
  };
  // BOOK_DETL accounts are today's; a leg the voucher posted to another account (a changed slot, or an account the
  // request typed, `accounts` in RateCutInput) cannot be settled from the stored rows.
  const expected = (await materializeVoucherRowsTx(tx, scope.tenantId, posting)).get('AC_DATA');
  const stored: Row[] = await tx.$queryRawUnsafe(
    `SELECT "LEDR_KEY","AC_CODE","LD_CODE" FROM "AC_DATA" WHERE ${where}`,
    ...args,
  );
  const byKey = new Map(stored.map((r) => [text(r.LEDR_KEY), r]));
  // The day book of an overpaid purchase (type 13) as an older desktop build wrote it: a metal row with SIGN '-', where
  // Ac_Rojmel.cs:247 now writes a money row. Three real vouchers carry it (WIN2-VERIFY-4); they are left as they are.
  const olderRow13: Row[] = await tx.$queryRawUnsafe(
    `SELECT 1 FROM "ROJ_MEL_DATA" WHERE ${where} AND "SIGN"='-'
        AND btrim("LEDR_KEY")=$2||$3||$4||$5||$6||'13' LIMIT 1`,
    ...args,
  );
  if (olderRow13.length)
    return refuse('older shape: day-book row 13 as an older desktop build wrote it');
  const drifted = (expected ?? []).filter((row) => {
    const have = byKey.get(text(row.LEDR_KEY));
    return (
      have && (text(have.AC_CODE) !== text(row.AC_CODE) || text(have.LD_CODE) !== text(row.LD_CODE))
    );
  });
  if (drifted.length)
    return refuse(
      `configuration drift or damaged rows: ${drifted.length} leg(s) name other accounts than the book's slots today (a slot changed since the save, an account the request typed, or the stored row was altered)`,
    );
  return {
    ...posting,
    beforeOpening: !onOrAfterOpening(h.VCH_DATE, opening),
    configurationFingerprint: createHash('sha256')
      .update(
        JSON.stringify(
          { cls, accounts, settings, opening, party: party?.name ?? null },
          (_k, value) => (typeof value === 'bigint' ? value.toString() : value),
        ),
      )
      .digest('hex'),
  };
}
