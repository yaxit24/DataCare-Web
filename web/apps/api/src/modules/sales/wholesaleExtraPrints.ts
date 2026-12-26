import { formatDesktopDate } from '@datacare/core';
import { docShell, esc } from '../documents/docChrome.js';
import { withTxBudget } from '../shared/txBudget.js';
import type { VoucherScope } from '../vouchers/numbering.js';

/**
 * The two prints of TR_WH_SALE that are ticked beside the print file (C4; WHS-052, WHS-411, WHS-412):
 *
 * - HuId Prn → WhHuidPrint (TR_WH_SALE.cs:13730-13733): the issue lines, in SR_NO order, each with its four hallmark ids and
 *   their weights. `{@ItemName}` is "tag - item" for a tagged line. The company block is LOCT_MAST's when
 *   CO_MAST.REP_ADD_TYPE is 'L'. Printed once per ticked copy, with that copy's caption.
 * - Itm Img → WhSalesImage (:13735-13737, :13808-13815): issue then received lines with one running number, gross and net
 *   weight, the stones and other items of the line, and the picture of its tag; no metal rate, amount or balance. Shown once,
 *   and `{@InVoiceType}` keeps the report's own 'ESTIMATE'.
 *
 * Bands and captions from extraction_output/rpt_xml/WhHuidPrint.xml and WhSalesImage.xml.
 */
interface Context {
  company?: any;
  party?: any;
  bookName?: string;
}

const text = (value: unknown): string => String(value ?? '').trim();
const n = (value: unknown): number => Number(value ?? 0) || 0;
const wt = (value: unknown): string => n(value).toFixed(3);
const money = (value: unknown): string => n(value).toFixed(2);
const join = (...parts: unknown[]): string => parts.map(text).filter(Boolean).join(' , ');

/** The company block of a company that prints its location's address (REP_ADD_TYPE 'L'). */
export async function printedCompany(prisma: any, scope: VoucherScope, company: any): Promise<any> {
  if (text(company?.REP_ADD_TYPE).toUpperCase() !== 'L') return company;
  const [location]: Array<Record<string, unknown>> = await withTxBudget(
    prisma,
    scope.tenantId,
    'read',
    (tx: any) =>
      tx.$queryRawUnsafe(
        `SELECT * FROM "LOCT_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 LIMIT 1`,
        scope.tenantId,
        scope.coCode,
        scope.lcCode,
      ),
  );
  if (!location) return company;
  return {
    ...company,
    CO_NAME: location.LC_NAME,
    CO_ADD1: location.LC_ADD1,
    CO_ADD2: location.LC_ADD2,
    CO_ADD3: location.LC_ADD3,
    CO_CITY: location.LC_CITY,
    CO_MOBILE: location.LC_MOBILE,
    CO_PHONE: location.LC_PHONE,
  };
}

const signatures = (company: any): string =>
  `<div style="display:flex;justify-content:space-between;margin-top:24px">
    <div>Party signature.</div><div><div>For : ${esc(company?.CO_NAME ?? '')}</div><div>signature.</div></div></div>`;

export function wholesaleHuidHtml(
  voucher: any,
  context: Context & { invoiceType?: string } = {},
): string {
  const party = context.party ?? {};
  const rows = [...(voucher.lines ?? [])].map((line: any, index: number) => {
    const name = text(line.itemName) || text(line.itCode);
    const tag = text(line.tagNo);
    const ids = ['', '2', '3', '4']
      .map(
        (i) =>
          `<td class="r">${esc(line[`hallmarkId${i}`] ?? '')}</td><td class="r">${wt(line[`hallmarkId${i}Wt`])}</td>`,
      )
      .join('');
    return `<tr><td>${index + 1}</td><td>${esc(tag && tag !== 'N' ? `${tag} - ${name}` : name)}</td>${ids}</tr>`;
  });
  return docShell({
    title: `${context.bookName || 'Wh Sales'} - Huid Print`,
    copy: context.invoiceType || 'ORIGINAL',
    company: context.company,
    fallbackName: 'Company',
    billTo: {
      cap: 'Party  :',
      name: text(party.AC_NAME) || text(voucher.acName),
      addr: [join(party.AC_ADD1, party.AC_ADD2), join(party.AC_ADD3, party.AC_CITY)],
      extra: [`Mo : ${text(party.AC_MOBILE)}`],
    },
    meta: [
      { k: 'Vch Date :', v: formatDesktopDate(voucher.vchDate) },
      { k: 'Vch No :', v: text(voucher.voucherNo) },
    ],
    body: `<table class="items" data-huid-print><thead><tr><th>SNO</th><th>Item Name</th><th>HuId</th><th>HuIdWt</th>
      <th>HuId2</th><th>HuIdWt</th><th>HuId3</th><th>HuIdWt</th><th>HuId4</th><th>HuIdWt</th></tr></thead>
      <tbody>${rows.join('')}</tbody></table>
      <p>Vch Desc : ${esc(voucher.vchDesc ?? '')}</p>${signatures(context.company)}`,
  });
}

export function wholesaleImageHtml(
  voucher: any,
  /** The picture of each tag that has one, as a data URL. */
  pictures: ReadonlyMap<string, string>,
  context: Context = {},
): string {
  const party = context.party ?? {};
  // {@AcMobile}: the mobile, else the phone, else the second mobile. The report's phone branch prints the empty mobile.
  const contact = text(party.AC_MOBILE)
    ? `Mo : ${text(party.AC_MOBILE)}`
    : text(party.AC_PHONE)
      ? `Ph : ${text(party.AC_PHONE)}`
      : `Mo : ${text(party.AC_MOBILE2)}`;
  const rows = [...(voucher.lines ?? []), ...(voucher.receivedLines ?? [])].map(
    (line: any, index: number) => {
      const details: any[] = Array.isArray(line.details) ? line.details : [];
      const cells = (of: (d: any) => string) => details.map((d) => `<div>${of(d)}</div>`).join('');
      const tag = text(line.tagNo);
      const picture = pictures.get(tag);
      return `<tr style="height:26mm;vertical-align:top"><td>${index + 1}</td>
        <td>${esc(text(line.itemName) || text(line.itCode))}</td>
        <td class="r">${wt(line.grossWt)}</td><td class="r">${wt(line.netWt)}</td>
        <td>${cells((d) => esc(d.itCode))}</td><td class="r">${cells((d) => String(n(d.pcs)))}</td>
        <td class="r">${cells((d) => wt(d.grossWt))}</td><td class="r">${cells((d) => money(d.rate))}</td>
        <td class="r">${cells((d) => money(d.netAmt))}</td>
        <td>${picture ? `<img alt="${esc(tag)}" src="${picture}" style="max-width:32mm;max-height:25mm">` : ''}</td></tr>`;
    },
  );
  return docShell({
    title: context.bookName || 'Wh Sales',
    copy: 'ESTIMATE',
    company: context.company,
    fallbackName: 'Company',
    billTo: { cap: '', name: text(voucher.acName) || text(party.AC_NAME), extra: [contact] },
    meta: [
      { k: 'Vch Date :', v: formatDesktopDate(voucher.vchDate) },
      { k: 'Vch No :', v: text(voucher.voucherNo) },
      { k: 'Ref No :', v: text(voucher.billNo) },
    ],
    body: `<table class="items" data-bill-pictures><thead><tr><th>SNO</th><th>Item Name</th><th>Gr Wt.</th><th>Net Wt</th>
      <th>Oth Itm</th><th>Pcs</th><th>Wt.</th><th>Rate</th><th>Net Amt</th><th>Itm Image</th></tr></thead>
      <tbody>${rows.join('')}</tbody></table>
      <p>Vch Desc : ${esc(voucher.vchDesc ?? '')}</p>`,
  });
}
