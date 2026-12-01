import { createHash } from 'node:crypto';
import { type RefreshCandidate, type RefreshVoucherScope } from '../finance/contraRefresh.js';
import {
  BookPolicyValidationError,
  resolveBookAccountTx,
  resolveBookPolicyTx,
} from '../shared/bookPolicy.js';
import { wholesaleReturnPostings } from './wholesaleReturnPosting.js';

type Row = Record<string, any>;
const text = (v: unknown) => String(v ?? '').trim();
const num = (v: unknown) => (v == null || v === '' ? 0 : Number(v));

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
 * Wh_Sales_Rtn_Ledr and Wh_Sales_Rtn_Rojmel and no GST builder (MS_UPDATE.cs:2626-2628; Ac_Ledr.cs:780-839,
 * Ac_Rojmel.cs:312-335). Both read the RATE_CUT_DATA header (and the day book the RATE_CUT_REC lines) joined to
 * BOOK_DATA / BOOK_DETL by CO_BOOK. The stored rows go through wholesaleReturnPostings, the builder the writer posts
 * through. RATE_CUT_DATA is shared with the wholesale family; the family's book filter (MAIN_BOOK 'WH RTN') keeps
 * the two apart. The writer lists TAX_DATA in its write set but writes none, so no TAX_DATA is expected.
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
  let policy;
  try {
    // A retired book (CUR_USE 'N') keeps its vouchers, and Wh_Sales_Rtn_Ledr rebuilds them.
    policy = await resolveBookPolicyTx(tx, scope, 'WHOLESALE SALE RETURN', {
      includeRetired: true,
    });
  } catch (error) {
    if (error instanceof BookPolicyValidationError) return refuse(error.message);
    throw error;
  }
  const books: Row[] = await tx.$queryRawUnsafe(
    `SELECT "DATA_TYPE","BOOK_INOUT" FROM "BOOK_DATA"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_BOOK"=$4`,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
    scope.coBook,
  );
  if (books.length !== 1 || text(books[0]!.BOOK_INOUT).toUpperCase() !== 'I')
    return refuse('unsupported or ambiguous wholesale return book coverage');
  const heads: Row[] = await tx.$queryRawUnsafe(
    `SELECT t.*, "VCH_DATE"::text AS "VCH_DATE", "VCH_TIME"::text AS "VCH_TIME" FROM "RATE_CUT_DATA" t
      WHERE ${where}`,
    ...args,
  );
  if (heads.length !== 1) return refuse('older shape: expected exactly one RATE_CUT_DATA header');
  const h = heads[0]!;
  if (!text(h.AC_CODE)) return refuse('older shape: missing party');
  if (!text(h.VCH_DATE)) return refuse('older shape: missing VCH_DATE');
  const itemType = text(h.IT_TYPE).toUpperCase();
  if (itemType !== 'G' && itemType !== 'S')
    return refuse('older shape: header IT_TYPE is not G or S');
  const cols = [
    'SL_ITM_AMT',
    'SL_LBR_AMT',
    'SL_OTH_AMT',
    'SL_CHQ_AMT',
    'SL_CARD_AMT',
    'SL_CASH_AMT',
    'SL_KASAR_AMT',
    'SL_FINE',
    'SL_BILL_OS',
  ];
  if (!cols.every((c) => Number.isFinite(num(h[c]))))
    return refuse('older shape: nonfinite posting facts');
  const amounts = {
    item: num(h.SL_ITM_AMT),
    labour: num(h.SL_LBR_AMT),
    other: num(h.SL_OTH_AMT),
    cheque: num(h.SL_CHQ_AMT),
    card: num(h.SL_CARD_AMT),
    cash: num(h.SL_CASH_AMT),
    kasar: num(h.SL_KASAR_AMT),
    fine: num(h.SL_FINE),
    billOutstanding: num(h.SL_BILL_OS),
  };
  // The writer refuses a negative settlement; the desktop's legs would then post on the other side.
  if ([amounts.cheque, amounts.card, amounts.cash, amounts.kasar].some((v) => v < 0))
    return refuse('older shape: negative settlement');
  if (amounts.cheque && !text(h.BANK_AC))
    return refuse('payment ambiguity: cheque without bank account');
  if (amounts.card && !text(h.CARD_AC))
    return refuse('payment ambiguity: card without card account');
  // VCH_DESC is stored cut to 150 characters while the day book carried the description as typed.
  if (text(h.VCH_DESC).length >= 150)
    return refuse('the day-book description may be longer than the stored VCH_DESC');

  // The accounts exactly as the writer takes them (wholesaleSaleReturn.ts writeTx), from today's BOOK_DETL.
  const slot = (n: number) => resolveBookAccountTx(tx, scope, policy, n);
  let accounts;
  try {
    const item = await slot(itemType === 'G' ? 1 : 2);
    const labour = amounts.labour || amounts.other || amounts.kasar ? await slot(4) : item;
    accounts = {
      item,
      labour,
      other: amounts.other ? await slot(6) : item,
      cash: amounts.cash ? await slot(3) : item,
      kasarRojmel: amounts.kasar ? await slot(5) : labour,
      bank: amounts.cheque ? text(h.BANK_AC) : '',
      card: amounts.card ? text(h.CARD_AC) : '',
    };
  } catch (error) {
    if (error instanceof BookPolicyValidationError) return refuse(error.message);
    throw error;
  }
  const lines: Row[] = await tx.$queryRawUnsafe(
    `SELECT * FROM "RATE_CUT_REC" WHERE ${where} ORDER BY "SR_NO", row_id`,
    ...args,
  );
  const { ledger, rojmel } = wholesaleReturnPostings({
    scope,
    policy: {
      vchType: policy.vchType,
      mainBook: policy.mainBook,
      dataType: text(books[0]!.DATA_TYPE) || 'A',
    },
    identity: {
      voucherNo,
      // Stored text, cast back by the database: the wall clock survives whatever the server's time zone.
      voucherDate: text(h.VCH_DATE),
      voucherTime: text(h.VCH_TIME) || text(h.VCH_DATE),
      hiddenVoucherNo: text(h.HD_VCH_NO),
      mainUser: text(h.MAIN_USER),
    },
    party: { code: text(h.AC_CODE), name: text(h.AC_NAME) },
    itemType,
    description: text(h.VCH_DESC),
    accounts,
    amounts,
    lines: lines.map((r) => ({
      srNo: num(r.SR_NO),
      itemType: text(r.IT_TYPE),
      itemAmount: num(r.ITM_AMT),
      fineWt: num(r.ITM_FINE),
      pcs: num(r.ITM_PCS),
      grossWt: num(r.ITM_GWT),
      netWt: num(r.ITM_NWT),
      touch: num(r.ITM_TOUCH),
      westPct: num(r.ITM_WEST_PRC),
      remark: text(r.ITM_REMARK),
      itemCode: text(r.IT_CODE),
    })),
  });
  return {
    ledger: { table: 'AC_DATA', lines: ledger },
    writes: rojmel.length ? [{ table: 'ROJ_MEL_DATA', rows: rojmel }] : [],
    configurationFingerprint: createHash('sha256')
      .update(JSON.stringify({ policy, accounts, dataType: books[0]!.DATA_TYPE ?? null }))
      .digest('hex'),
  };
}
