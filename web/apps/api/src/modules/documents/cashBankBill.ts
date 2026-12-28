import { formatDesktopDate } from '@datacare/core';
import { billFigures, headLines, joinedParts } from './billFormats.js';
import { docShell, esc, num, rupeesInWords } from './docChrome.js';

/**
 * B134 (WP-P1): Cash Received, Cash Payment, Bank Received and Bank Payment print `CashBankBill` (book type not T) or
 * `CashBankBillAc` (type T) for the voucher's CASH_DATA rows (TR_CASH.cs:3251-3288, :3325-3335). Both files place
 * the same objects (web/apps/api/report-specs/CashBankBill.spec.json, CashBankBillAc.spec.json). The group is
 * `@VchGroup` = CO_YEAR + CO_BOOK + VCH_NO + SR_NO, so every CASH_DATA row prints as its own receipt:
 *
 * - the title `@RptTitle` = BOOK_DATA.BOOK_NAME; the company block; `@InVoiceType` ('ORIGINAL', or the copy the print
 *   passes: CUSTOMER COPY / ACCOUNT COPY, TR_CASH.cs:3288-3300); Vch Date and Vch No, and Chq No when the row has one
 *   (the whole group header repeats per receipt, so Chq No sits with its own receipt);
 * - "Party Name :" CASH_DATA.AC_NAME with `@AcAdd1`, `@AcAdd2`, `@AcMobile` of its AC_MAST row, and "Amt Bal :"
 *   `@OpAmt` with `@OpAmtCrDr` (> 0 Cr, else Dr), a debit with its minus: the file has no Abs (`-500.00 Dr`, Win(2));
 * - "Rs :" CASH_DATA.REC_AMT and `@WordRuppes` = 'Ruppes : ' + ucase(ToWords(REC_AMT, 0)) when it is not 0;
 * - "Net Due Amount :" `@ClAmt` with `@CrDrType` (< 0 Dr, else Cr) and "Vch Desc :" CASH_DATA.IT_DESC;
 * - the page footer `@for`, 'Party signature.' and 'signature.'.
 *
 * TR_CASH passes one OpAmt / ClAmt, the balances of row 1's party before and after the voucher (`PartyAcCode`,
 * TR_CASH.cs:2785-2805, :3099-3101), so every receipt of a multi-line voucher shows those, as the desktop does.
 */
export interface CashBankBillCtx {
  company?: any;
  bookName?: string;
  copy?: string;
  /** AC_MAST rows by AC_CODE. */
  parties?: Map<string, any>;
  balances?: { opAmt: number; clAmt: number };
}

const figure = billFigures('CashBankBill');

export function cashBankBillHtml(rows: any[], ctx: CashBankBillCtx = {}): string {
  const c = ctx.company ?? {};
  const op = num(ctx.balances?.opAmt);
  const cl = num(ctx.balances?.clAmt);
  const groups = rows
    .map((r) => {
      const p = ctx.parties?.get(String(r.AC_CODE ?? '').trim()) ?? {};
      const mobile = String(p.AC_MOBILE ?? '').trim()
        ? `Mo : ${p.AC_MOBILE}`
        : String(p.AC_PHONE ?? '').trim()
          ? `Ph : ${p.AC_MOBILE ?? ''}`
          : `Mo : ${p.AC_MOBILE2 ?? ''}`;
      const amount = num(r.REC_AMT);
      const words =
        amount !== 0
          ? `Ruppes : ${rupeesInWords(amount)
              .replace(/ Rupees$/, '')
              .toUpperCase()}`
          : '';
      return (
        `<section class="cbill" data-sr="${esc(r.SR_NO)}">` +
        `<table class="items"><tbody>` +
        // Text2 "Chq No :" is suppressed by {CASH_DATA.CHQ_NO} = '' (CashBankBill.xml Section6).
        (String(r.CHQ_NO ?? '').trim()
          ? `<tr><td colspan="2"><b>Chq No :</b> ${esc(r.CHQ_NO)}</td></tr>`
          : '') +
        `<tr><td style="width:62%"><b>Party Name :</b> ${esc(r.AC_NAME ?? '')}</td>` +
        `<td><b>Amt Bal :</b> ${figure('opAmt', op)} ${op > 0 ? 'Cr' : 'Dr'}</td></tr>` +
        `<tr><td colspan="2">${esc(joinedParts(p.AC_ADD1, p.AC_ADD2))}</td></tr>` +
        `<tr><td colspan="2">${esc(joinedParts(p.AC_ADD3, p.AC_CITY))}</td></tr>` +
        `<tr><td colspan="2">${esc(mobile)}</td></tr>` +
        `<tr><td colspan="2" style="text-align:center"><b>Rs :</b> ${figure('recAmt', amount)}</td></tr>` +
        (words ? `<tr><td colspan="2">${esc(words)}</td></tr>` : '') +
        `<tr><td colspan="2"><b>Net Due Amount :</b> ${figure('clAmt', cl)} ${cl < 0 ? 'Dr' : 'Cr'}</td></tr>` +
        `<tr><td colspan="2"><b>Vch Desc :</b> ${esc(r.IT_DESC ?? '')}</td></tr>` +
        `</tbody></table></section>`
      );
    })
    .join('');
  const h = rows[0] ?? {};
  const footer =
    `<div class="foot"><div class="bank" style="align-self:flex-end">Party signature.</div>` +
    `<div class="sign"><div class="for">For : ${esc(c.FOR_NAME ?? c.CO_NAME ?? 'Company')}</div><div>signature.</div></div></div>`;
  return docShell({
    title: ctx.bookName || 'Cash Bank',
    copy: ctx.copy || 'ORIGINAL',
    company: ctx.company,
    head: headLines(ctx.company),
    meta: [
      { k: 'Vch Date :', v: formatDesktopDate(h.VCH_DATE) },
      { k: 'Vch No :', v: String(h.VCH_NO ?? '') },
    ],
    body: groups,
    footer,
  });
}
