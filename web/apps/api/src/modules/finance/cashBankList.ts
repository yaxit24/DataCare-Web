import { formatDesktopDate, round } from '@datacare/core';
import { withTxBudget } from '../shared/txBudget.js';
import type { VoucherScope } from '../vouchers/numbering.js';
import { FinanceValidationError } from './gridLines.js';

/** One line of the TR_CASH F1 voucher help (BtnF1_Click, TR_CASH.cs:3406-3434). */
export interface CashBankListRow {
  vchNo: string;
  /** dd/mm/yyyy (SQL style 103). */
  vchDate: string;
  partyName: string;
  address: string;
  vchDesc: string;
  user: string;
  recAmt: number;
  kasarAmt: number;
}

/**
 * B107: the desktop F1 lists EVERY CASH_DATA row of the book in VCH_NO, SR_NO order (one line per grid row, so a
 * multi-line voucher shows all its parties and amounts): Vch No, Vch Date, Party Name and Address from AC_MAST, the
 * row's Remark, the user, REC_AMT and KASAR_AMT. The desktop joins AC_MAST on company and code; a code that exists at
 * two locations would repeat the row, so the name is looked up once per row here (this location first).
 */
export async function cashBankF1List(prisma: any, scope: VoucherScope): Promise<CashBankListRow[]> {
  if (!scope.coCode || !scope.lcCode || !scope.coYear || !scope.coBook)
    throw new FinanceValidationError(
      'the voucher list needs the company, location, year and book of the session',
    );
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    const rows: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
      `SELECT a."VCH_NO" vch, a."VCH_DATE"::text vd, coalesce(m."AC_NAME",'') party, coalesce(m."AC_ADD1",'') addr,
              coalesce(a."IT_DESC",'') d, coalesce(a."MAIN_USER",'') u,
              coalesce(a."REC_AMT",0)::float8 rec, coalesce(a."KASAR_AMT",0)::float8 kasar
         FROM "CASH_DATA" a
         LEFT JOIN LATERAL (
           SELECT b."AC_NAME", b."AC_ADD1" FROM "AC_MAST" b
            WHERE b.tenant_id=a.tenant_id AND b."CO_CODE"=a."CO_CODE" AND b."AC_CODE"=a."AC_CODE"
            ORDER BY CASE WHEN b."LC_CODE"=a."LC_CODE" THEN 0 ELSE 1 END, b.row_id LIMIT 1) m ON true
        WHERE a.tenant_id=$1 AND a."CO_CODE"=$2 AND a."LC_CODE"=$3 AND a."CO_YEAR"=$4 AND a."CO_BOOK"=$5
        ORDER BY a."VCH_NO", a."SR_NO" NULLS FIRST, a.row_id`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      scope.coYear,
      scope.coBook,
    );
    return rows.map((r) => ({
      vchNo: String(r.vch ?? ''),
      vchDate: r.vd ? formatDesktopDate(r.vd as string) : '',
      partyName: String(r.party ?? ''),
      address: String(r.addr ?? ''),
      vchDesc: String(r.d ?? ''),
      user: String(r.u ?? ''),
      recAmt: round(Number(r.rec ?? 0), 2),
      kasarAmt: round(Number(r.kasar ?? 0), 2),
    }));
  });
}
