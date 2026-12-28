import { formatDesktopDate } from '@datacare/core';
import { BILL_FORMATS, billFigures, headLines, percentText } from '../documents/billFormats.js';
import { crystalToWords } from '../documents/crystalWords.js';
import { docShell, esc, num } from '../documents/docChrome.js';
import { balanceText, saleSettlementRows, type SaleBalances } from '../documents/saleSettlement.js';
import type { SaleSubItem } from '../documents/saleSubItems.js';
import { isWalkInAccount } from '../masters/walkInParty.js';

/**
 * W9 (B356): SalesBillHz.rpt and SalesBillVr.rpt, which the installer gives the Sales books of type M, Estimate and Mix
 * Sales, beside SalesBillA4 (PRINT_MAST; TR_SALE.cs:13780-13817, :16288-16315). Read from extraction_output/rpt_xml.
 *
 * - The head is the company's name, address and phones, always CO_MAST's; no GSTIN, no HSN and no split of the tax.
 * - The columns are SNO, Item Name, Pcs., Gr Wt., Net Wt, Rate, Lbr Rate, Net Amount; Hz has Oth Amt before the last.
 *   `@ItemName` is the tag number and, on Hz, the line's remark, on Vr the item's name. No row adds the columns up.
 * - The stones print on Vr alone, their IT_NET_AMT under Lbr Rate (Field20 at 5753, Lbr Rate at 5775). Hz hides its Detail
 *   area (EnableHideForDrillDown, SalesBillHz.xml:1195-1196), as WhSalesBill does (U341).
 * - Below: Vch Desc, Net Amount, then Discount, one Tax row and each tender only when its column is not 0, Total Amount
 *   with the words, and Bill Oustanding always. The captions are the files'.
 * - The party's balances, not for the counter cash party: on Hz both at the foot, on Vr "Amt Bal :" in the head and
 *   "Os Bal :" at the foot.
 */
export type SaleMemoLayout = 'hz' | 'vr';

export interface SaleMemoBill {
  header: any;
  lines: any[];
  company: any;
  party: any;
  bookName: string;
  balances?: SaleBalances;
}

const text = (value: unknown): string => String(value ?? '').trim();
const joined = (a: unknown, b: unknown): string => `${text(a)} , ${text(b)}`;

/** `@AcMobile`: Hz takes the bill's own mobile when it has one, Vr when the bill has its own address. */
function contact(layout: SaleMemoLayout, h: any, p: any): string {
  if (text(layout === 'hz' ? h.MOBILE : h.ADD1)) return `Mo : ${text(h.MOBILE)}`;
  if (text(p.AC_MOBILE)) return `Mo : ${text(p.AC_MOBILE)}`;
  return text(p.AC_PHONE) ? 'Ph : ' : `Mo : ${text(p.AC_MOBILE2)}`;
}

export function saleMemoBillHtml(
  layout: SaleMemoLayout,
  bill: SaleMemoBill,
  copy?: string,
): string {
  const hz = layout === 'hz';
  const figure = billFigures(hz ? 'SalesBillHz' : 'SalesBillVr');
  const formats = BILL_FORMATS[hz ? 'SalesBillHz' : 'SalesBillVr'];
  const h = bill.header;
  const p = bill.party ?? {};
  const c = bill.company ?? {};
  const right = (value: string) => `<td class="r">${value}</td>`;
  const stone = (d: SaleSubItem) =>
    `<tr class="idtl"><td></td><td style="padding-left:16px">${esc(d.name)}</td>` +
    right(figure('stonePcs', d.pcs)) +
    right(figure('stoneGwt', d.grossWt)) +
    right('') +
    right(figure('stoneRate', d.rate)) +
    right(figure('stoneAmt', d.netAmount)) +
    right('') +
    '</tr>';
  const rows = bill.lines
    .map((l) => {
      const name = hz ? text(l.ITM_REMARK) : text(l.IT_NAME) || text(l.IT_CODE);
      const tag = text(l.TAG_NO);
      return (
        `<tr><td class="c">${num(l.SR_NO)}</td><td>${esc(tag ? `${tag} - ${name}` : name)}</td>` +
        right(figure('pcs', l.ITM_PCS)) +
        right(figure('wt', l.ITM_GWT)) +
        right(figure('wt', l.ITM_NWT)) +
        right(figure('rate', l.ITM_RATE)) +
        right(figure('lbrRate', l.LBR_RATE)) +
        (hz ? right(figure('oth', l.OTH_AMT)) : '') +
        right(figure('amount', l.NET_AMT)) +
        '</tr>' +
        (hz ? [] : ((l.SUB_ITEMS ?? []) as SaleSubItem[])).map(stone).join('')
      );
    })
    .join('');
  const captions: Record<string, string> = {
    'Scheme Amt :': 'Scheme Amount :',
    'Bill Outstanding :': 'Bill Oustanding :',
  };
  const totals: Array<[string, string]> = [
    [hz ? 'Net Amount :' : 'Net Amt :', figure('foot', h.NET_AMT)],
    ...(num(h.DISC_AMT)
      ? [['Discount Amt :', figure('foot', h.DISC_AMT)] as [string, string]]
      : []),
    ...(num(h.TAX_AMT)
      ? [[`Tax : ${percentText(h.TAX_PRC)}`, figure('foot', h.TAX_AMT)] as [string, string]]
      : []),
    ['Total Amount :', figure('foot', h.TOT_AMT)],
    ...saleSettlementRows(h).map(([k, v]): [string, string] => [captions[k] ?? k, v]),
  ];
  const total = num(h.TOT_AMT);
  const words = total ? crystalToWords(total) : '';
  const b = isWalkInAccount(h.AC_CODE) ? undefined : bill.balances;
  const balance = (caption: string, amount: number, format: string) =>
    `<div><b>${caption}</b> ${esc(balanceText(amount, format))}</div>`;
  const foot = !b
    ? ''
    : hz
      ? balance('Ledger Opening Bal :', b.opAmt, formats.opAmt) +
        balance('Ledger Closing Bal :', b.clAmt, formats.clAmt)
      : balance('Os Bal :', b.clAmt, formats.clAmt);
  const own = text(h.ADD1) !== '';
  const billNo = text(h.BILL_NO);
  return docShell({
    title: bill.bookName || 'Sales',
    copy: copy || 'ORIGINAL',
    company: { CO_NAME: c.CO_NAME },
    head: headLines(c),
    billTo: {
      cap: 'Party Name :',
      name: text(h.AC_NAME) || text(p.AC_NAME),
      addr: [
        own ? joined(h.ADD1, h.ADD2) : joined(p.AC_ADD1, p.AC_ADD2),
        own ? joined(h.ADD3, h.CITY) : joined(p.AC_ADD3, p.AC_CITY),
        contact(layout, h, p),
      ],
    },
    meta: [
      { k: 'Vch Date :', v: formatDesktopDate(h.VCH_DATE) },
      { k: 'Vch No :', v: text(h.VCH_NO) },
      ...(hz ? [{ k: 'Ref No :', v: billNo }] : []),
      ...(!hz && b ? [{ k: 'Amt Bal :', v: balanceText(b.opAmt, formats.opAmt) }] : []),
    ],
    body:
      `<table class="items"><thead><tr><th>SNO</th><th style="width:30%">Item Name</th><th>Pcs.</th><th>Gr Wt.</th>` +
      `<th>Net Wt</th><th>Rate</th><th>Lbr Rate</th>${hz ? '<th>Oth Amt</th>' : ''}<th>Net Amount</th></tr></thead>` +
      `<tbody>${rows}</tbody></table>` +
      `<div class="lower"><div style="flex:1"><div><b>Vch Desc :</b> ${esc(h.VCH_DESC ?? '')}</div>` +
      `<div><b>Rupees :</b> ${hz && words ? `${words.toUpperCase()} ONLY` : words}</div></div>` +
      `<div class="tot"><table>` +
      totals.map(([k, v]) => `<tr><td>${esc(k)}</td>${right(v)}</tr>`).join('') +
      `</table></div></div>`,
    footer:
      `<div class="foot"><div>${foot}<div style="margin-top:34px">Party signature.</div></div>` +
      `<div class="sign"><div class="for">For : ${esc(c.CO_NAME ?? '')}</div>${hz ? '<div>signature.</div>' : ''}</div></div>`,
  });
}
