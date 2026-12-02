import { createHash } from 'node:crypto';
import { round } from '@datacare/core';
import { type RefreshCandidate, type RefreshVoucherScope } from '../finance/contraRefresh.js';
import { PostingAccountValidationError, resolveBookSlotRowsTx } from '../shared/postingAccounts.js';
import { onOrAfterOpening, openingDateTx } from './refreshOpeningDate.js';
import { wholesaleReturnDesktopRows } from './wholesaleReturnDesktopPosting.js';

type Row = Record<string, any>;
const text = (v: unknown) => String(v ?? '').trim();
const num = (v: unknown) => (v == null || v === '' ? 0 : Number(v));
const r2 = (n: number) => round(n, 2);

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
 * derived here statement by statement from those two routines, NOT from the web writer: the writer
 * (wholesaleSaleReturn.ts) posts the item, labour and other legs on the wrong side (B44), so a voucher it saved is
 * reported `differs` until the writer is fixed (WP-T4F), and a desktop-saved voucher checks `match`.
 *
 * Ledger, Ac_Ledr.cs:780-839: `RATE_CUT_DATA A LEFT JOIN BOOK_DETL B ON CO_CODE, LC_CODE, CO_BOOK` with
 * `B.MAIN_BOOK IN ('WH RTN') AND B.BOOK_INOUT = 'I' AND B.SR_NO = n`; VCH_TYPE B.BOOK_SNAME, BOOK_NAME B.MAIN_BOOK,
 * DATA_TYPE B.DATA_TYPE, BILL_NO A.BILL_NO, ENTRY_TIME A.VCH_TIME; PARTY_AC_CODE the party on its own legs, '' on
 * the contra legs. No opening-date filter. Column order is AC_CODE, LD_CODE, CR_AMT, DR_AMT:
 *
 *   01/02 gold (slot 1) or 04/05 silver (slot 2), DR_AMT+SL_ITM_AMT <> 0: party Cr DR_AMT+SL_ITM_AMT+SL_TAX_AMT,
 *         IT_TYPE A.IT_TYPE, SIGN '+', FINE_WT CR_FINE, FINE_RATE / slot Dr DR_AMT+SL_ITM_AMT, 'A', FINE_RATE
 *   03 (slot 1) / 06 (slot 2), CR_FINE <> 0: slot, LD party, no money, A.IT_TYPE '+' CR_FINE
 *   07/08 SL_LBR_AMT (slot 4) and 09/10 SL_OTH_AMT (slot 6): party Cr / slot Dr
 *   11/12 (slot 1, G) or 13/14 (slot 2, S), SL_FINE <> 0: party '+' / slot '-' SL_FINE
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

  const lines: Row[] = await tx.$queryRawUnsafe(
    `SELECT r.*, m."AC_NAME" AS master_name FROM "RATE_CUT_REC" r
         LEFT JOIN LATERAL (SELECT "AC_NAME" FROM "AC_MAST" a WHERE a.tenant_id=r.tenant_id
                              AND a."CO_CODE"=r."CO_CODE" AND a."AC_CODE"=r."AC_CODE" LIMIT 1) m ON true
        WHERE r.tenant_id=$1 AND r."CO_CODE"=$2 AND r."LC_CODE"=$3 AND r."CO_YEAR"=$4 AND r."CO_BOOK"=$5
          AND r."VCH_NO"=$6 ORDER BY r."SR_NO"`,
    ...args,
  );
  const { ledger, rojmel } = wholesaleReturnDesktopRows(
    scope,
    voucherNo,
    h,
    slotRows,
    lines,
    onOrAfterOpening(h.VCH_DATE, opening),
  );
  return {
    ledger: { table: 'AC_DATA', lines: ledger },
    writes: rojmel.length ? [{ table: 'ROJ_MEL_DATA', rows: rojmel }] : [],
    configurationFingerprint: createHash('sha256')
      .update(JSON.stringify({ slots: [...slotRows.entries()], opening }))
      .digest('hex'),
  };
}
