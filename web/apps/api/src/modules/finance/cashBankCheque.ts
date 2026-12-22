import { toIsoDate } from '@datacare/core';
import { withTxBudget } from '../shared/txBudget.js';
import { esc } from '../documents/docChrome.js';
import {
  requireVoucherDocumentScope,
  voucherKeyParams,
  voucherKeyWhere,
  type VoucherDocumentScope,
} from '../documents/voucherDocument.js';
import { amountInWords } from './chequePrint.js';

/**
 * The cheques of a SAVED Cash/Bank voucher (G21). TR_CASH's Chq button prints ChqPrint<book>.RPT over the voucher's
 * CASH_DATA rows (TR_CASH.cs:3641-3697, selection formula on CO_CODE/LC_CODE/CO_YEAR/CO_BOOK/VCH_NO). The report
 * groups on year + book + voucher + SR_NO, so every CASH_DATA row is one cheque: payee {@AcName} =
 * CASH_DATA.CHQ_PRINT_NAME, amount {@ChqAmt} = REC_AMT, words {@WordAmt} = UpperCase(towords(REC_AMT)), date
 * {@DateDtMonth} = VCH_DATE, and the fixed text "A/c Payee's Only" (extraction_output/rpt_xml/ChqPrint010.xml).
 *
 * Web differences, recorded in desktop-adaptations.md: a row that moves no money (Amount 0, a kasar-only line) has no
 * cheque; a row saved without a Chq Ac Name prints the account name; the slip is the web's cheque layout, not the
 * Crystal one (D8).
 */
export interface ChequeSlip {
  payee: string;
  amount: number;
  /** YYYY-MM-DD, the voucher date. */
  date: string;
  chqNo: string;
}

export async function chequeVoucherSlips(
  prisma: any,
  scope: VoucherDocumentScope,
): Promise<ChequeSlip[] | null> {
  const s = requireVoucherDocumentScope(scope);
  return withTxBudget(prisma, s.tenantId, 'read', async (tx: any) => {
    const rows: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
      `SELECT "AC_NAME","CHQ_PRINT_NAME","REC_AMT"::float amt,"CHQ_NO","VCH_DATE"::text vd
         FROM "CASH_DATA" WHERE ${voucherKeyWhere()} ORDER BY "SR_NO" NULLS FIRST, row_id`,
      ...voucherKeyParams(s),
    );
    if (!rows.length) return null;
    return rows
      .filter((r) => Number(r.amt) !== 0)
      .map((r) => ({
        payee: String(r.CHQ_PRINT_NAME ?? '').trim() || String(r.AC_NAME ?? '').trim(),
        amount: Number(r.amt),
        date: toIsoDate(r.vd),
        chqNo: String(r.CHQ_NO ?? '').trim(),
      }));
  });
}

/**
 * The `InVoiceType` captions of a printed copy. A Lite shop gets the first three (TR_CASH.cs:3330-3348), one per ticked
 * MS_PRINT box: the other print path (:3283-3300, CUSTOMER COPY and ACCOUNT COPY) runs only when CO_SET.CRYSTAL_RPT is N,
 * and the installer leaves it empty. Its captions are still answered, by name, for the RP_ALL report that chooses them.
 */
export const FINANCE_VOUCHER_COPIES: Readonly<Record<string, string>> = {
  O: 'ORIGINAL FOR RECIPIENT',
  D: 'DUPLICATE FOR SUPPLIER',
  T: 'TRIPLICATE FOR TRANSPORTER',
  'CUSTOMER COPY': 'CUSTOMER COPY',
  'ACCOUNT COPY': 'ACCOUNT COPY',
};

/** The 400 body for a `copy` or `copies` value outside the labels above. */
export const financeCopyRefusal = {
  error: 'DocumentCopyError',
  message:
    'copy must be O (original), D (duplicate supplier), T (triplicate transporter), CUSTOMER COPY or ACCOUNT COPY',
} as const;

/** The caption for a copy query value, undefined when none was asked for, null when it is not one the desktop prints. */
export function financeVoucherCopy(raw: unknown): string | null | undefined {
  const label = String(raw ?? '')
    .trim()
    .toUpperCase();
  if (!label) return undefined;
  return Object.hasOwn(FINANCE_VOUCHER_COPIES, label) ? FINANCE_VOUCHER_COPIES[label]! : null;
}

const STYLE = `*{box-sizing:border-box;font-family:Arial,sans-serif}body{margin:12px}
  .chq{width:640px;height:280px;border:1px solid #888;border-radius:6px;padding:18px;position:relative;font-size:14px;margin-bottom:16px;page-break-inside:avoid}
  .date{position:absolute;top:14px;right:18px;letter-spacing:6px;font-family:monospace}
  .payee{margin-top:44px}.line{border-bottom:1px dotted #888;min-height:20px;padding:2px 4px}
  .words{margin-top:8px}.amtbox{position:absolute;right:18px;bottom:80px;border:1px solid #333;padding:6px 12px;font-weight:700}
  .acp{position:absolute;top:14px;left:18px;font-weight:700;text-decoration:underline}
  @media print{.noprint{display:none}.chq{page-break-after:always}}`;

const ddmmyyyy = (iso: string): string => {
  const [y = '', m = '', d = ''] = iso.split('-');
  return `${d}${m}${y}`;
};

/** One printable page with a cheque per slip; the same slip layout as the single Cheque Print page. */
export function chequeVoucherHtml(slips: ChequeSlip[], autoPrint = false): string {
  const cheques = slips
    .map(
      (slip) => `<div class="chq">
      <div class="acp">A/c Payee Only</div>
      <div class="date">${esc(ddmmyyyy(slip.date))}</div>
      <div class="payee">Pay <span class="line" style="display:inline-block;min-width:420px">${esc(slip.payee)}</span></div>
      <div class="words">Rupees <span class="line" style="display:inline-block;min-width:520px">${esc(amountInWords(slip.amount).toUpperCase())}</span></div>
      <div class="amtbox">₹ ${slip.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</div>
      ${slip.chqNo ? `<div style="position:absolute;bottom:14px;left:18px;font-family:monospace">Chq: ${esc(slip.chqNo)}</div>` : ''}
    </div>`,
    )
    .join('\n');
  return `<!doctype html><html><head><meta charset="utf-8"><title>Cheque Print</title><style>${STYLE}</style></head><body>
    <div class="noprint" style="margin-bottom:8px"><button onclick="window.print()">Print</button></div>
    ${cheques || '<p>No cheque to print: every row of this voucher has a zero amount.</p>'}
    ${autoPrint ? '<script>window.addEventListener("load",function(){setTimeout(function(){window.print();},50);});</script>' : ''}</body></html>`;
}
