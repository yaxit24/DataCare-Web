import { formatDesktopDate, round } from '@datacare/core';
import { withTxBudget } from '../shared/txBudget.js';
import { docShell, esc, money, num, rupeesInWords, wt } from './docChrome.js';
import {
  documentCompanyTx,
  documentPartyTx,
  requireVoucherDocumentScope,
  voucherKeyParams,
  voucherKeyWhere,
  type VoucherDocumentScope,
} from './voucherDocument.js';

/**
 * B133 (WP-P1): a Purchase Return on a book whose type is not T prints `PrRtnBill` (TR_KR_ISU.cs:5466-5474,
 * :5517-5533; web/apps/api/report-specs/PrRtnBill.spec.json), with OpAmt / ClAmt, OpGold / ClGold and OpSilver /
 * ClSilver of the party before and after the voucher (TR_KR_ISU.cs:5525-5532, DC_Main.MsAcBal). A T book keeps the GST
 * bill (PrRtnBillGst).
 *
 * PrRtnBill: title `@RptTitle` = BOOK_DATA.BOOK_NAME, `@InVoiceTipe` 'ORIGINAL', Vch Date, Vch No; Party Name
 * PR_DATA.AC_NAME with `@AcAdd1`, `@AcAdd2`, `@AcMobile` and `@AcGstNo` ('Gst No : ', the formula names no field); the
 * columns SNO, Item Name (ITEM_MAST.IT_NAME), Pcs., Gr Wt., Net Wt, Touch%, West%, Fine Wt, Rate, Amount
 * (PR_DETL.NET_AMT) with the totals of Pcs, the weights, Fine and Amount; `@Tax` 'Tax : ' & TAX_PRC & '%' with TAX_AMT;
 * then "Rupees :" `@WordRuppes`, Total Amount, Receive Amt (`@TotalRecAmt` = CASH + CARD + CHQ), Vch Desc, Kasar Amt,
 * Oustanding Amt and the Opning / Closing balances of money, gold and silver, each with Cr (> 0) or Dr.
 */
export interface PartyBalances {
  opAmt: number;
  clAmt: number;
  opGold: number;
  clGold: number;
  opSilver: number;
  clSilver: number;
}

/** DC_Main.MsAcBal (DC_Main.cs:1462-1488): Sum(CR_AMT - DR_AMT) and the signed fine by metal, before and up to `at`. */
export async function partyBalancesTx(
  tx: any,
  scope: { tenantId: string; coCode: string; lcCode: string; coYear: string },
  acCode: string,
  at: Date,
): Promise<PartyBalances> {
  const sum = async (op: '<' | '<=') => {
    const [r]: any[] = await tx.$queryRawUnsafe(
      `SELECT coalesce(sum(coalesce("CR_AMT",0)-coalesce("DR_AMT",0)),0)::float8 AS amt,
              coalesce(sum(CASE WHEN "IT_TYPE"='G' THEN (CASE WHEN "SIGN"='+' THEN coalesce("FINE_WT",0)
                ELSE -coalesce("FINE_WT",0) END) ELSE 0 END),0)::float8 AS gold,
              coalesce(sum(CASE WHEN "IT_TYPE"='S' THEN (CASE WHEN "SIGN"='+' THEN coalesce("FINE_WT",0)
                ELSE -coalesce("FINE_WT",0) END) ELSE 0 END),0)::float8 AS silver
         FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4 AND "AC_CODE"=$5
          AND coalesce("ENTRY_TIME","VCH_DATE"::timestamp) ${op} $6::timestamp`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      scope.coYear,
      acCode,
      at,
    );
    return {
      amt: round(num(r?.amt), 2),
      gold: round(num(r?.gold), 3),
      silver: round(num(r?.silver), 3),
    };
  };
  const o = await sum('<');
  const c = await sum('<=');
  return {
    opAmt: o.amt,
    clAmt: c.amt,
    opGold: o.gold,
    clGold: c.gold,
    opSilver: o.silver,
    clSilver: c.silver,
  };
}

export interface PrRtnBillData {
  header: any;
  lines: any[];
  company: any;
  party: any;
  bookName: string;
  bookType: string;
  balances: PartyBalances;
  /** CO_SET_NEW.SILVER_THREE_DIGIT 'Y': the silver balances print three decimals, else two (:5461-5462). */
  silverThreeDigit?: boolean;
}

export async function prRtnBillData(
  prisma: any,
  scope: VoucherDocumentScope,
): Promise<PrRtnBillData | null> {
  const s = requireVoucherDocumentScope(scope);
  return withTxBudget(prisma, s.tenantId, 'read', async (tx: any) => {
    const params = voucherKeyParams(s);
    const [header]: any[] = await tx.$queryRawUnsafe(
      `SELECT * FROM "PR_DATA" WHERE ${voucherKeyWhere()} LIMIT 1`,
      ...params,
    );
    if (!header) return null;
    const lines: any[] = await tx.$queryRawUnsafe(
      `SELECT d.*, i."IT_NAME" FROM "PR_DETL" d
         LEFT JOIN LATERAL (SELECT m."IT_NAME" FROM "ITEM_MAST" m
            WHERE m.tenant_id=d.tenant_id AND m."CO_CODE"=d."CO_CODE" AND m."IT_CODE"=d."IT_CODE"
            LIMIT 1) i ON true
        WHERE ${voucherKeyWhere('d')} ORDER BY d."SR_NO"`,
      ...params,
    );
    const [book]: any[] = await tx.$queryRawUnsafe(
      `SELECT coalesce("BOOK_NAME",'') AS name, coalesce("BOOK_TYPE",'') AS type FROM "BOOK_DATA"
        WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_BOOK"=$4 ORDER BY row_id LIMIT 1`,
      s.tenantId,
      s.coCode,
      s.lcCode,
      s.coBook,
    );
    const [setting]: any[] = await tx.$queryRawUnsafe(
      `SELECT "SILVER_THREE_DIGIT" AS v FROM "CO_SET_NEW" WHERE tenant_id=$1 AND "CO_CODE"=$2 LIMIT 1`,
      s.tenantId,
      s.coCode,
    );
    const company = await documentCompanyTx(tx, s);
    const party = await documentPartyTx(tx, s, header.AC_CODE);
    const at = header.VCH_TIME instanceof Date ? header.VCH_TIME : new Date(header.VCH_DATE);
    const balances = await partyBalancesTx(tx, s as any, String(header.AC_CODE ?? ''), at);
    return {
      header,
      lines,
      company,
      party,
      bookName: String(book?.name ?? '').trim(),
      bookType: String(book?.type ?? '').trim(),
      balances,
      silverThreeDigit: String(setting?.v ?? '').trim() === 'Y',
    };
  });
}

/** The balances print as they stand, a debit with its minus (`-500.00 Dr`): the layout has no Abs (Win(2), measured). */
const side = (v: number) => (v > 0 ? 'Cr' : 'Dr');

export function prRtnBillHtml(
  data: Pick<
    PrRtnBillData,
    'header' | 'lines' | 'company' | 'party' | 'bookName' | 'balances' | 'silverThreeDigit'
  >,
  ctx: { copy?: string } = {},
): string {
  const h = data.header;
  const p = data.party ?? {};
  const b = data.balances;
  const silver = (v: number) => (data.silverThreeDigit ? wt(v) : money(v));
  let pcs = 0,
    gwt = 0,
    nwt = 0,
    fine = 0,
    amt = 0;
  const rows = data.lines
    .map((l) => {
      pcs += num(l.ITM_PCS);
      gwt += num(l.ITM_GWT);
      nwt += num(l.ITM_NWT);
      fine += num(l.ITM_FINE);
      amt += num(l.NET_AMT);
      return (
        `<tr><td class="c">${esc(l.SR_NO)}</td><td>${esc(l.IT_NAME ?? l.IT_CODE ?? '')}</td>` +
        `<td class="r">${num(l.ITM_PCS) || ''}</td><td class="r">${wt(l.ITM_GWT)}</td><td class="r">${wt(l.ITM_NWT)}</td>` +
        `<td class="r">${money(l.ITM_TOUCH)}</td><td class="r">${money(l.ITM_WEST_PRC)}</td><td class="r">${wt(l.ITM_FINE)}</td>` +
        `<td class="r">${money(l.ITM_RATE)}</td><td class="r">${money(l.NET_AMT)}</td></tr>`
      );
    })
    .join('');
  const mobile = String(p.AC_MOBILE ?? '').trim()
    ? `Mo : ${p.AC_MOBILE}`
    : String(p.AC_PHONE ?? '').trim()
      ? `Ph : ${p.AC_MOBILE ?? ''}`
      : `Mo : ${p.AC_MOBILE2 ?? ''}`;
  const table =
    `<table class="items"><thead><tr><th>SNO</th><th style="width:26%">Item Name</th><th>Pcs.</th><th>Gr Wt.</th>` +
    `<th>Net Wt</th><th>Touch%</th><th>West%</th><th>Fine Wt</th><th>Rate</th><th>Amount</th></tr></thead>` +
    `<tbody>${rows}</tbody><tfoot><tr><td></td><td>Total :</td><td class="r">${pcs || ''}</td>` +
    `<td class="r">${wt(gwt)}</td><td class="r">${wt(nwt)}</td><td></td><td></td><td class="r">${wt(fine)}</td><td></td>` +
    `<td class="r">${money(amt)}</td></tr></tfoot></table>`;
  const received = num(h.CASH_AMT) + num(h.CARD_AMT) + num(h.CHQ_AMT);
  const total = num(h.TOT_AMT);
  const tot = (k: string, v: string) => `<tr><td>${esc(k)}</td><td class="r">${esc(v)}</td></tr>`;
  const lower =
    `<div class="lower"><div style="flex:1">` +
    `<div><b>Rupees :</b> ${total !== 0 ? esc(rupeesInWords(total).replace(/ Rupees$/, '')) : ''}</div>` +
    `<div><b>Vch Desc :</b> ${esc(h.VCH_DESC ?? '')}</div></div>` +
    `<div class="tot"><table>` +
    tot(`Tax : ${num(h.TAX_PRC)}%`, money(h.TAX_AMT)) +
    tot('Total Amount :', money(total)) +
    tot('Receive Amt :', money(received)) +
    tot('Kasar Amt :', money(h.KASAR_AMT)) +
    tot('Oustanding Amt :', money(h.BILL_OS)) +
    `</table></div></div>` +
    `<table class="items bal"><tbody>` +
    `<tr><td>Opning Bal : ${money(b.opAmt)} ${side(b.opAmt)}</td><td>Opning Gold : ${wt(b.opGold)} ${side(b.opGold)}</td><td>Silver Bal : ${silver(b.opSilver)} ${side(b.opSilver)}</td></tr>` +
    `<tr><td>Closing Bal : ${money(b.clAmt)} ${side(b.clAmt)}</td><td>Closing Gold : ${wt(b.clGold)} ${side(b.clGold)}</td><td>Silver Bal : ${silver(b.clSilver)} ${side(b.clSilver)}</td></tr>` +
    `</tbody></table>`;
  return docShell({
    title: data.bookName || 'Purchase Return',
    copy: ctx.copy || 'ORIGINAL',
    company: data.company,
    billTo: {
      cap: 'Party Name :',
      name: String(h.AC_NAME ?? p.AC_NAME ?? h.AC_CODE ?? ''),
      addr: [
        `${p.AC_ADD1 ?? ''} , ${p.AC_ADD2 ?? ''}`,
        `${p.AC_ADD3 ?? ''} , ${p.AC_CITY ?? ''}`,
        mobile,
        'Gst No : ',
      ],
    },
    meta: [
      { k: 'Vch Date :', v: formatDesktopDate(h.VCH_DATE) },
      { k: 'Vch No :', v: String(h.VCH_NO ?? '') },
    ],
    body: table + lower,
    footer: '',
  });
}
