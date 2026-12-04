import { toIsoDate } from '@datacare/core';
import type { VoucherScope } from '../vouchers/numbering.js';
import { text } from './lifecycle.js';
import { deleteFactsTx } from './cashBankLock.js';

const numv = (v: unknown): number => Number(v ?? 0);

/** A payment written to PAY_DATA by the web before payments moved to CASH_DATA. */
export async function readLegacyPaymentTx(
  tx: any,
  scope: VoucherScope,
  voucherNo: string,
): Promise<Record<string, unknown> | null> {
  const rows: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
    `SELECT "VCH_NO","VCH_DATE"::text,"VCH_TIME",to_char("VCH_TIME",'HH24:MI:SS') AS vch_time,"HD_VCH_NO","MAIN_USER",
            "AC_CODE","AC_NAME","NET_AMT","TOT_AMT","KASAR_AMT","BANK_AC","CASH_AMT","CHQ_AMT","CARD_AMT","CHQ_NO",
            "VCH_DESC","BOOK_NAME","EMP_CODE"
       FROM "PAY_DATA" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3
        AND "CO_YEAR"=$4 AND "CO_BOOK"=$5 AND "VCH_NO"=$6`,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
    scope.coYear,
    scope.coBook,
    voucherNo,
  );
  const h = rows[0];
  if (!h) return null;
  const mode = numv(h.CHQ_AMT)
    ? 'cheque'
    : numv(h.CARD_AMT)
      ? 'card'
      : numv(h.CASH_AMT) || !text(h.BANK_AC)
        ? 'cash'
        : 'bank';
  return {
    voucherNo: text(h.VCH_NO),
    hiddenVoucherNo: text(h.HD_VCH_NO),
    mainUser: text(h.MAIN_USER),
    vchDate: toIsoDate(h.VCH_DATE),
    vchTime: text(h.vch_time),
    partyAc: text(h.AC_CODE),
    partyName: text(h.AC_NAME),
    amount: numv(h.NET_AMT) || numv(h.TOT_AMT),
    kasar: numv(h.KASAR_AMT),
    bankAc: text(h.BANK_AC),
    chqNo: text(h.CHQ_NO),
    empCode: text(h.EMP_CODE),
    mode,
    // PAY_DATA's narration column is VCH_DESC; CASH_DATA's is IT_DESC.
    description: text(h.VCH_DESC),
    bookName: text(h.BOOK_NAME),
    ...(await deleteFactsTx(tx, scope, [])),
  };
}
