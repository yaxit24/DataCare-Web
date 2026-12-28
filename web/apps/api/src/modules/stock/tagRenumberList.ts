import { formatDesktopDate } from '@datacare/core';
import { withTxBudget } from '../shared/txBudget.js';
import { docShell, esc, money, num, wt } from '../documents/docChrome.js';
import {
  documentCompanyTx,
  requireVoucherDocumentScope,
  voucherKeyParams,
  voucherKeyWhere,
} from '../documents/voucherDocument.js';

/**
 * U358: TagReNumberVch.rpt (BtnOldNewtag_Click, TR_TAG_OPBL.cs:13208-13217): the company with its address, `@RptTitel`, and
 * for the voucher its number, date and book over one row per BAR_DETL line, with the totals of the group below. The file
 * places the item's code and name in the first column, the new number (TAG_NO) and the old one (SF_NO).
 */
export async function tagRenumberListHtml(
  prisma: any,
  scope: Parameters<typeof requireVoucherDocumentScope>[0],
): Promise<string | null> {
  const s = requireVoucherDocumentScope(scope);
  return withTxBudget(prisma, s.tenantId, 'read', async (tx: any) => {
    const lines: any[] = await tx.$queryRawUnsafe(
      `SELECT d.*, (SELECT m."IT_NAME" FROM "ITEM_MAST" m WHERE m.tenant_id=d.tenant_id
                AND m."CO_CODE"=d."CO_CODE" AND m."IT_CODE"=d."IT_CODE" LIMIT 1) AS "IT_NAME"
         FROM "BAR_DETL" d WHERE ${voucherKeyWhere('d')} ORDER BY d."SR_NO"`,
      ...voucherKeyParams(s),
    );
    if (!lines.length) return null;
    const [book]: any[] = await tx.$queryRawUnsafe(
      `SELECT coalesce("BOOK_NAME",'') AS name FROM "BOOK_DATA"
        WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_BOOK"=$4 ORDER BY row_id LIMIT 1`,
      ...[s.tenantId, s.coCode, s.lcCode, s.coBook],
    );
    const company = await documentCompanyTx(tx, s);
    const cells = (of: (field: string) => unknown) =>
      `<td class="r">${num(of('ITM_PCS'))}</td><td class="r">${wt(of('ITM_GWT') as any)}</td>` +
      `<td class="r">${wt(of('ITM_NWT') as any)}</td><td class="r">${money(of('LBR_AMT') as any)}</td>` +
      `<td class="r">${money(of('OTH_AMT') as any)}</td>`;
    const rows = lines
      .map(
        (l) =>
          `<tr><td>${esc(l.IT_CODE)} ${esc(l.IT_NAME ?? '')}</td><td>${esc(l.TAG_NO)}</td>` +
          `<td>${esc(l.SF_NO)}</td>${cells((field) => l[field])}</tr>`,
      )
      .join('');
    const total = (field: string) => lines.reduce((sum, l) => sum + num(l[field]), 0);
    return docShell({
      title: 'Tag ReNumbrig Report With Old TagNo',
      company,
      meta: [
        { k: 'Vch No', v: String(lines[0].VCH_NO ?? '') },
        { k: 'Date', v: formatDesktopDate(lines[0].VCH_DATE) },
        { k: 'Book', v: String(book?.name ?? '').trim() },
      ],
      body:
        `<table class="items"><thead><tr><th>Item</th><th>New TagNo</th><th>Old TagNo</th><th>Pcs</th>` +
        `<th>Gr Wt</th><th>Net Wt</th><th>Lbr Amt</th><th>Oth Amt</th></tr></thead><tbody>${rows}</tbody>` +
        `<tfoot><tr><td colspan="3"></td>${cells(total)}</tr></tfoot></table>`,
    });
  });
}
