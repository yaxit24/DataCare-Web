import { formatDesktopDate } from '@datacare/core';
import { withTxBudget } from '../shared/txBudget.js';
import {
  docShell,
  saleBillFooter,
  num,
  gstBillBody,
  type DocMeta,
} from '../documents/docChrome.js';
import {
  saleBalanceMeta,
  saleSettlementHtml,
  type SaleBalances,
} from '../documents/saleSettlement.js';
import { attachSaleSubItemsTx } from '../documents/saleSubItems.js';
import { salePartyBalancesTx } from './salePrintChoice.js';
import {
  documentCompanyTx,
  documentPartyTx,
  requireVoucherDocumentScope,
  voucherKeyParams,
  voucherKeyWhere,
  type VoucherDocumentScope,
} from '../documents/voucherDocument.js';

export { rupeesInWords } from '../documents/docChrome.js';

/** GST Tax-Invoice builder: reads a sale (SL_DATA header + SL_DETL lines, joined to CO_MAST for the
 *  seller GSTIN and AC_MAST for the buyer GSTIN, and ITEM/GROUP for HSN) and renders a faithful A4
 *  GST tax invoice — mirroring the desktop SalesBillA4Gst.rpt: company+party GSTIN/state, per-line
 *  HSN/weights/rate/making/taxable, intra (CGST+SGST) vs inter-state (IGST) split, HSN-wise summary,
 *  hallmark tax, round-off, grand total, amount in words, bank + signatory. */
export type InvoiceScope = VoucherDocumentScope;

export async function invoiceData(
  prisma: any,
  scope: InvoiceScope,
  opts: { balances?: boolean } = {},
): Promise<{
  header: any;
  lines: any[];
  company: any;
  party: any;
  balances?: SaleBalances;
} | null> {
  const s = requireVoucherDocumentScope(scope);
  return withTxBudget(prisma, s.tenantId, 'read', async (tx: any) => {
    const params = voucherKeyParams(s);
    const h: any[] = await tx.$queryRawUnsafe(
      `SELECT * FROM "SL_DATA" WHERE ${voucherKeyWhere()} LIMIT 1`,
      ...params,
    );
    if (!h.length) return null;
    const header = h[0];
    // Lines of THIS voucher only, enriched with HSN (ITEM_MAST → GROUP_MAST fallback).
    const lines: any[] = await tx.$queryRawUnsafe(
      `SELECT d.*, COALESCE(NULLIF(i."HSN_CODE",''), g."HSN_CODE") AS "HSN_CODE", i."IT_NAME"
         FROM "SL_DETL" d
         LEFT JOIN "ITEM_MAST" i ON i.tenant_id=d.tenant_id AND i."CO_CODE"=d."CO_CODE" AND i."IT_CODE"=d."IT_CODE"
         LEFT JOIN "GROUP_MAST" g ON g.tenant_id=i.tenant_id AND g."CO_CODE"=i."CO_CODE" AND g."GR_CODE"=i."GR_CODE"
        WHERE ${voucherKeyWhere('d')} ORDER BY d."SR_NO"`,
      ...params,
    );
    // SalesBillA4Gst Section5: the line's SL_IDTL rows print under it.
    await attachSaleSubItemsTx(tx, params, lines);
    const company = await documentCompanyTx(tx, s);
    const party = await documentPartyTx(tx, s, header.AC_CODE);
    // G106: OpAmt / ClAmt of the party at the voucher time (TR_SALE.cs:16259-16261, :16503-16507; TR_SALE_HM.cs:11888-11891).
    const at = header.VCH_TIME instanceof Date ? header.VCH_TIME : new Date(header.VCH_DATE);
    const balances = opts.balances
      ? await salePartyBalancesTx(tx, s as any, String(header.AC_CODE), at)
      : undefined;
    return { header, lines, company, party, balances };
  });
}

export interface InvoiceCtx {
  company?: any;
  party?: any;
  copy?: string;
  fallbackName?: string;
  title?: string;
  /** G106: the party's opening and closing balance (`OpAmt` / `ClAmt`). */
  balances?: SaleBalances;
  /**
   * The sale bill itself (SalesBillA4Gst footer: Bill Outstanding and "Ref By :" always). A quotation, a credit note
   * or an e-bill built on the same body leaves it out and lists only the tenders it carries.
   */
  a4gstFooter?: boolean;
}

export function invoiceHtml(header: any, lines: any[], ctx: InvoiceCtx = {}): string {
  const h = header;
  const p = ctx.party ?? {};
  const vchDate = formatDesktopDate(h.VCH_DATE); // N56 (D19): dd/MM/yyyy, always with the year
  const meta: DocMeta[] = [
    { k: 'Invoice No', v: String(h.BILL_NO ?? h.VCH_NO ?? '') },
    { k: 'Date', v: vchDate },
    { k: 'Book / Vch', v: `${h.CO_BOOK ?? ''} / ${h.VCH_NO ?? ''}` },
  ];
  if (num(h.CR_DAYS) > 0) meta.push({ k: 'Credit Days', v: String(num(h.CR_DAYS)) });
  if (h.EMP_CODE) meta.push({ k: 'Salesman', v: String(h.EMP_CODE) });
  // G106: SalesBillA4Gst's page header holds the party's opening and closing balance (not for 00045).
  meta.push(...saleBalanceMeta(h, ctx.balances));

  return docShell({
    title: ctx.title ?? 'Tax Invoice',
    copy: ctx.copy,
    company: ctx.company,
    fallbackName: ctx.fallbackName,
    billTo: {
      cap: 'Bill To',
      name: p.AC_NAME ?? h.AC_NAME ?? h.AC_CODE,
      addr: [
        p.AC_ADD1,
        p.AC_ADD2,
        p.AC_ADD3,
        [p.AC_CITY, p.AC_PIN].filter(Boolean).join(' '),
        p.AC_MOBILE && `Mob: ${p.AC_MOBILE}`,
      ].filter(Boolean),
      gstin: p.AC_GSTNO,
      state: p.AC_STATE,
    },
    meta,
    body:
      gstBillBody(h, lines, { sale: true }) +
      saleSettlementHtml(h, { a4gst: ctx.a4gstFooter === true }),
    // B132: the SalesBillA4Gst page footer.
    footer: saleBillFooter(ctx.company, ctx.fallbackName),
  });
}
