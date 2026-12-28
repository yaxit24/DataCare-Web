import { salePartyBalancesTx } from './salePrintChoice.js';
import { formatDesktopDate } from '@datacare/core';
import { withTxBudget } from '../shared/txBudget.js';
import {
  docShell,
  saleBillFooter,
  gstBillBody,
  billFooter,
  type DocMeta,
} from '../documents/docChrome.js';
import {
  saleBalanceMeta,
  saleBillParty,
  saleInvoiceNo,
  saleSettlementHtml,
} from '../documents/saleSettlement.js';
import { attachSaleSubItemsTx } from '../documents/saleSubItems.js';
import {
  documentCompanyTx,
  documentHeadTx,
  documentPartyTx,
  requireVoucherDocumentScope,
  voucherKeyParams,
  voucherKeyWhere,
  type VoucherDocumentScope,
} from '../documents/voucherDocument.js';
import { headLines } from '../documents/billFormats.js';

/**
 * Sales-bill document (G125): SL_DATA header + SL_DETL lines (joined CO_MAST seller + AC_MAST customer
 * + ITEM/GROUP HSN), rendered on the shared A4 GST-bill body — the retail sales counterpart of
 * `purchaseBill.ts`, mirroring the desktop SaleBillA4Gst.rpt. The HTML chrome (docShell + gstBillBody
 * + billFooter) is shared with the purchase bill so both prints stay visually consistent.
 */
export type SalesBillScope = VoucherDocumentScope;

export async function salesBillData(
  prisma: any,
  scope: SalesBillScope,
  /** `companyHead`: the file prints CO_MAST's name and address whatever Report Hader says (SalesBillHz, SalesBillVr). */
  opts: { balances?: boolean; companyHead?: boolean } = {},
): Promise<{
  header: any;
  lines: any[];
  company: any;
  party: any;
  balances?: { opAmt: number; clAmt: number };
  /** BOOK_DATA.BOOK_NAME heads the bill (`@RptTitle`), BOOK_SR_NAME starts its number (`@RefNo`). */
  bookName: string;
  bookSrName?: string;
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
    const lines: any[] = await tx.$queryRawUnsafe(
      `SELECT d.*, COALESCE(NULLIF(i."HSN_CODE",''), g."HSN_CODE") AS "HSN_CODE", i."IT_NAME",
              i."IT_TYPE" AS "ITEM_TYPE"
         FROM "SL_DETL" d
         LEFT JOIN "ITEM_MAST" i ON i.tenant_id=d.tenant_id AND i."CO_CODE"=d."CO_CODE" AND i."IT_CODE"=d."IT_CODE"
         LEFT JOIN "GROUP_MAST" g ON g.tenant_id=i.tenant_id AND g."CO_CODE"=i."CO_CODE" AND g."GR_CODE"=i."GR_CODE"
        WHERE ${voucherKeyWhere('d')} ORDER BY d."SR_NO"`,
      ...params,
    );
    // SalesBillA4Gst Section5: the line's SL_IDTL rows print under it.
    await attachSaleSubItemsTx(tx, params, lines);
    const [book]: any[] = await tx.$queryRawUnsafe(
      `SELECT btrim(coalesce("BOOK_NAME",'')) AS name, btrim(coalesce("BOOK_SR_NAME",'')) AS sr
         FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_BOOK"=$4 ORDER BY row_id LIMIT 1`,
      ...[s.tenantId, s.coCode, s.lcCode, s.coBook],
    );
    const company = await (opts.companyHead ? documentCompanyTx : documentHeadTx)(tx, s);
    const party = await documentPartyTx(tx, s, header.AC_CODE);
    // WP-26: OpAmt/ClAmt of the party at the voucher time (TR_SALE.cs:16259-16261, :16505-16506).
    const at = header.VCH_TIME instanceof Date ? header.VCH_TIME : new Date(header.VCH_DATE);
    const balances = opts.balances
      ? await salePartyBalancesTx(tx, s as any, String(header.AC_CODE), at)
      : undefined;
    return {
      ...{ header, lines, company, party, balances },
      ...{ bookName: book?.name ?? '', bookSrName: book?.sr },
    };
  });
}

export interface SalesBillCtx {
  company?: any;
  party?: any;
  copy?: string;
  fallbackName?: string;
  title?: string;
  /** The book's series name in front of the voucher number. */
  bookSrName?: string;
  partyCaption?: string;
  footerText?: string;
  /** WP-26: the party's opening/closing balance the desktop passes as OpAmt/ClAmt. */
  balances?: { opAmt: number; clAmt: number };
  /**
   * Section34 of the layouts this document stands for, SalesBillA4Gst, SalesBillA4 and SalesQuotation (book 099): Bill
   * Outstanding and "Ref By :" print even at 0.00. On unless a caller turns it off.
   */
  a4gstFooter?: boolean;
  /** The bill is SalesBillA4: its Labour column (B356). */
  a4Labour?: boolean;
  /** The HUID print: each line's HUID under its product (U417). */
  huidLines?: boolean;
}

export function salesBillHtml(header: any, lines: any[], ctx: SalesBillCtx = {}): string {
  const h = header;
  const p = ctx.party ?? {};
  const vchDate = formatDesktopDate(h.VCH_DATE); // N56 (D19): dd/MM/yyyy, always with the year
  const meta: DocMeta[] = [
    // The voucher number, with the typed Bill No box behind it when there is one (TR_SALE.cs:15196).
    { k: 'Invoice No', v: saleInvoiceNo(h, ctx.bookSrName) },
    { k: 'Date', v: vchDate },
    { k: 'Book / Vch', v: `${h.CO_BOOK ?? ''} / ${h.VCH_NO ?? ''}` },
    // G106: SalesBillA4Gst's page header holds the party's opening and closing balance (not for 00045).
    ...saleBalanceMeta(h, ctx.balances),
  ];

  return docShell({
    title: ctx.title ?? 'Tax Invoice',
    copy: ctx.copy,
    company: ctx.company,
    head: headLines(ctx.company, true),
    fallbackName: ctx.fallbackName,
    billTo: {
      cap: ctx.partyCaption ?? 'Customer',
      ...saleBillParty(h, p),
    },
    meta,
    // G106: the SalesBillA4Gst settlement rows below the totals.
    body:
      gstBillBody(h, lines, { sale: true, a4Labour: ctx.a4Labour, huidLines: ctx.huidLines }) +
      saleSettlementHtml(h, { a4gst: ctx.a4gstFooter !== false }),
    // B132: the SalesBillA4Gst page footer unless the caller names its own wording.
    footer: ctx.footerText
      ? billFooter(ctx.company, ctx.fallbackName, ctx.footerText)
      : saleBillFooter(ctx.company, ctx.fallbackName),
  });
}
