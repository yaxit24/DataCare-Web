import { formatDesktopDate } from '@datacare/core';
import { withTxBudget } from '../shared/txBudget.js';
import { docShell, num, gstBillBody, billFooter, type DocMeta } from '../documents/docChrome.js';
import {
  documentCompanyTx,
  documentPartyTx,
  requireVoucherDocumentScope,
  voucherKeyParams,
  voucherKeyWhere,
  type VoucherDocumentScope,
} from '../documents/voucherDocument.js';

/** Purchase-bill document: PR_DATA header + PR_DETL lines (joined CO_MAST seller + AC_MAST supplier +
 *  ITEM/GROUP HSN), rendered on the shared A4 GST-bill body — mirroring desktop PurcBillA4Gst.rpt. */
export type PurchaseBillScope = VoucherDocumentScope;

export async function purchaseBillData(
  prisma: any,
  scope: PurchaseBillScope,
): Promise<{ header: any; lines: any[]; company: any; party: any } | null> {
  const s = requireVoucherDocumentScope(scope);
  return withTxBudget(prisma, s.tenantId, 'read', async (tx: any) => {
    const params = voucherKeyParams(s);
    const h: any[] = await tx.$queryRawUnsafe(
      `SELECT * FROM "PR_DATA" WHERE ${voucherKeyWhere()} LIMIT 1`,
      ...params,
    );
    if (!h.length) return null;
    const header = h[0];
    const lines: any[] = await tx.$queryRawUnsafe(
      `SELECT d.*, i."IT_NAME", COALESCE(NULLIF(i."HSN_CODE",''), g."HSN_CODE") AS "HSN_CODE"
         FROM "PR_DETL" d
         LEFT JOIN "ITEM_MAST" i ON i.tenant_id=d.tenant_id AND i."CO_CODE"=d."CO_CODE" AND i."IT_CODE"=d."IT_CODE"
         LEFT JOIN "GROUP_MAST" g ON g.tenant_id=i.tenant_id AND g."CO_CODE"=i."CO_CODE" AND g."GR_CODE"=i."GR_CODE"
        WHERE ${voucherKeyWhere('d')} ORDER BY d."SR_NO"`,
      ...params,
    );
    const company = await documentCompanyTx(tx, s);
    const party = await documentPartyTx(tx, s, header.AC_CODE);
    return { header, lines, company, party };
  });
}

export interface PurchaseBillCtx {
  company?: any;
  party?: any;
  copy?: string;
  fallbackName?: string;
  title?: string;
  partyCaption?: string;
  footerText?: string;
  /** A purchase return prints PrRtnBillGst's columns and payments. */
  returned?: boolean;
}

export function purchaseBillHtml(header: any, lines: any[], ctx: PurchaseBillCtx = {}): string {
  const h = header;
  const p = ctx.party ?? {};
  const vchDate = formatDesktopDate(h.VCH_DATE); // N56 (D19): dd/MM/yyyy, always with the year
  const meta: DocMeta[] = [
    { k: 'Bill No', v: String(h.BILL_NO ?? h.VCH_NO ?? '') },
    { k: 'Date', v: vchDate },
    { k: 'Book / Vch', v: `${h.CO_BOOK ?? ''} / ${h.VCH_NO ?? ''}` },
  ];
  if (h.SL_BILL_NO) meta.push({ k: 'Supplier Bill', v: String(h.SL_BILL_NO) });

  const mob = h.MOBILE ?? p.AC_MOBILE;
  return docShell({
    title: ctx.title ?? 'Purchase Bill',
    copy: ctx.copy,
    company: ctx.company,
    fallbackName: ctx.fallbackName,
    billTo: {
      cap: ctx.partyCaption ?? 'Supplier',
      name: p.AC_NAME ?? h.AC_NAME ?? h.AC_CODE,
      addr: [
        h.ADD1 ?? p.AC_ADD1,
        h.ADD2 ?? p.AC_ADD2,
        h.ADD3 ?? p.AC_ADD3,
        h.CITY ?? p.AC_CITY,
        mob && `Mob: ${mob}`,
      ].filter(Boolean),
      gstin: p.AC_GSTNO,
      state: p.AC_STATE,
    },
    meta,
    body: gstBillBody(h, lines, { returned: ctx.returned }),
    footer: billFooter(
      ctx.company,
      ctx.fallbackName,
      ctx.footerText ??
        'Purchase bill — goods received as per particulars above. Subject to verification. E.&O.E.',
    ),
  });
}
