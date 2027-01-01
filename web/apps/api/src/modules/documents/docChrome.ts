import { round } from '@datacare/core';
import { escapeHtml } from '../reports/render.js';
import { billFigures, percentText } from './billFormats.js';
import { rupeesLine } from './crystalWords.js';
import { desktopShell } from './desktopPaper.js';
/** Shared A4 print-document chrome for faithful customer/vendor/karigar-facing
 *  documents (GST tax invoice, purchase bill, karigar issue voucher…), mirroring
 *  the desktop Crystal bills (company GSTIN header, bill-to w/ GSTIN + state,
 *  line table, tax split, bank/UPI footer, signatory). One shell, many documents. */

export const esc = escapeHtml;
export const num = (v: any): number => Number(v ?? 0) || 0;
export const money = (v: any): string =>
  num(v).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const wt = (v: any): string =>
  num(v).toLocaleString('en-IN', { minimumFractionDigits: 3, maximumFractionDigits: 3 });

/** Indian rupees in words (paise ignored). */
export function rupeesInWords(amount: number): string {
  const a = Math.floor(Math.abs(amount));
  if (a === 0) return 'Zero Rupees';
  const ones = [
    '',
    'One',
    'Two',
    'Three',
    'Four',
    'Five',
    'Six',
    'Seven',
    'Eight',
    'Nine',
    'Ten',
    'Eleven',
    'Twelve',
    'Thirteen',
    'Fourteen',
    'Fifteen',
    'Sixteen',
    'Seventeen',
    'Eighteen',
    'Nineteen',
  ];
  const tens = [
    '',
    '',
    'Twenty',
    'Thirty',
    'Forty',
    'Fifty',
    'Sixty',
    'Seventy',
    'Eighty',
    'Ninety',
  ];
  const two = (n: number): string =>
    n < 20
      ? (ones[n] ?? '')
      : `${tens[Math.floor(n / 10)] ?? ''}${n % 10 ? ' ' + (ones[n % 10] ?? '') : ''}`;
  const three = (n: number): string =>
    n >= 100
      ? `${ones[Math.floor(n / 100)] ?? ''} Hundred${n % 100 ? ' ' + two(n % 100) : ''}`
      : two(n);
  let n = a;
  const parts: string[] = [];
  const crore = Math.floor(n / 10000000);
  n %= 10000000;
  const lakh = Math.floor(n / 100000);
  n %= 100000;
  const thousand = Math.floor(n / 1000);
  n %= 1000;
  if (crore) parts.push(`${three(crore)} Crore`);
  if (lakh) parts.push(`${two(lakh)} Lakh`);
  if (thousand) parts.push(`${two(thousand)} Thousand`);
  if (n) parts.push(three(n));
  return `${parts.join(' ')} Rupees`;
}

export const DOC_CSS = `
  *{box-sizing:border-box} body{font:12px 'Segoe UI',Arial,sans-serif;color:#111;margin:0;padding:0;background:#f5f5f5;-webkit-print-color-adjust:exact;print-color-adjust:exact;}
  .page{width:210mm;min-height:290mm;margin:10px auto;background:#fff;padding:12mm 10mm;box-shadow:0 1px 6px rgba(0,0,0,.15);}
  .co-hdr{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #0b5cab;padding-bottom:10px;}
  .co-name{font-size:22px;font-weight:800;color:#0b5cab;letter-spacing:.3px;} .co-sub{font-size:10.5px;color:#333;line-height:1.5;margin-top:2px;}
  .co-reg{font-size:10.5px;text-align:right;line-height:1.6;} .co-reg b{color:#0b5cab;}
  .doc-title{text-align:center;font-size:15px;font-weight:700;letter-spacing:2px;margin:8px 0 2px;color:#111;text-transform:uppercase;}
  .copy{font-size:10px;font-weight:700;color:#b45309;border:1px dashed #b45309;padding:1px 7px;border-radius:3px;margin-left:8px;vertical-align:middle;}
  .parties{display:flex;gap:10px;margin:8px 0;}
  .party{flex:1;border:1px solid #cbd5e1;border-radius:4px;padding:7px 9px;} .party .cap{font-size:9.5px;color:#64748b;text-transform:uppercase;letter-spacing:.5px;}
  .party .nm{font-weight:700;font-size:13px;margin:1px 0;} .party .ln{font-size:10.5px;color:#333;line-height:1.5;}
  .meta{width:36%;} .meta table{width:100%;border-collapse:collapse;} .meta td{border:1px solid #cbd5e1;padding:3px 7px;font-size:10.5px;} .meta td.k{background:#f1f5f9;font-weight:600;width:45%;}
  table.items{border-collapse:collapse;width:100%;margin-top:8px;} table.items th,table.items td{border:1px solid #94a3b8;padding:4px 6px;font-size:10.5px;}
  table.items th{background:#0b5cab;color:#fff;text-align:center;font-weight:600;} table.items td.r{text-align:right;font-variant-numeric:tabular-nums;} table.items td.c{text-align:center;}
  table.items tfoot td{font-weight:700;background:#eef3f9;}
  .hu{color:#64748b;font-size:8.5px;display:block;}
  .lower{display:flex;gap:10px;margin-top:8px;} .hsn{flex:1;} .hsn table{border-collapse:collapse;width:100%;} .hsn th,.hsn td{border:1px solid #94a3b8;padding:3px 6px;font-size:9.5px;text-align:right;} .hsn th{background:#eef3f9;text-align:center;}
  .tot{width:42%;} .tot table{width:100%;border-collapse:collapse;} .tot td{padding:3px 8px;font-size:11px;} .tot td.r{text-align:right;font-variant-numeric:tabular-nums;} .tot tr.sub td{border-top:1px solid #cbd5e1;} .tot tr.grand td{border-top:2px solid #0b5cab;border-bottom:2px solid #0b5cab;font-weight:800;font-size:13px;color:#0b5cab;}
  .words{margin-top:8px;font-size:11px;} .words b{font-style:italic;}
  .foot{display:flex;justify-content:space-between;margin-top:16px;border-top:1px dashed #94a3b8;padding-top:8px;font-size:10px;color:#333;}
  .foot .bank{line-height:1.6;} .foot .sign{text-align:right;min-width:180px;} .foot .sign .for{font-weight:700;margin-bottom:34px;}
  .decl{margin-top:10px;font-size:9px;color:#64748b;font-style:italic;border-top:1px dotted #cbd5e1;padding-top:5px;}
  @media print{body{background:#fff;} .page{box-shadow:none;margin:0;width:auto;} .noprint{display:none!important;}}
`;

export interface DocParty {
  cap: string;
  name?: string;
  addr?: string[];
  gstin?: string;
  state?: string;
  extra?: string[];
}
export interface DocMeta {
  k: string;
  v: string;
}

function companyBlock(company: any, fallbackName: string, head?: string[]): string {
  const c = company ?? {};
  const addr = [c.CO_ADD1, c.CO_ADD2, c.CO_ADD3, [c.CO_CITY, c.CO_PIN].filter(Boolean).join(' ')]
    .filter(Boolean)
    .map(esc)
    .join(', ');
  const contact = [
    c.CO_PHONE && `Ph: ${c.CO_PHONE}`,
    c.CO_MOBILE && `Mob: ${c.CO_MOBILE}`,
    c.CO_MAIL,
  ]
    .filter(Boolean)
    .map(esc)
    .join(' · ');
  // U470: beside the lines of `head` only the GST files print something of the company, its State.
  const gstHead = head?.some((l) => l.startsWith('GSTIN'));
  const reg = head
    ? gstHead && `<b>State :</b> ${esc(c.CO_STATE)}`
    : [
        c.CO_GST_NO && `<b>GSTIN:</b> ${esc(c.CO_GST_NO)}`,
        c.CO_PAN_NO && `<b>PAN:</b> ${esc(c.CO_PAN_NO)}`,
        c.CO_STATE &&
          `<b>State:</b> ${esc(c.CO_STATE)}${c.CO_STATE_CODE ? ` (${esc(c.CO_STATE_CODE)})` : ''}`,
      ]
        .filter(Boolean)
        .join('<br/>');
  return `<div class="co-hdr">
    <div><div class="co-name">${esc(c.CO_NAME ?? fallbackName)}</div><div class="co-sub">${
      head ? head.map(esc).join('<br/>') : addr + (contact ? `<br/>${contact}` : '')
    }</div></div>
    <div class="co-reg">${reg || ''}</div>
  </div>`;
}

function partyBox(p?: DocParty): string {
  if (!p) return '';
  const ln = (p.addr ?? [])
    .filter(Boolean)
    .map((l) => `<div class="ln">${esc(l)}</div>`)
    .join('');
  const extra = (p.extra ?? [])
    .filter(Boolean)
    .map((l) => `<div class="ln">${esc(l)}</div>`)
    .join('');
  return (
    `<div class="party"><div class="cap">${esc(p.cap)}</div><div class="nm">${esc(p.name ?? '')}</div>${ln}` +
    `${p.gstin ? `<div class="ln"><b>GSTIN:</b> ${esc(p.gstin)}</div>` : ''}${p.state ? `<div class="ln"><b>State:</b> ${esc(p.state)}</div>` : ''}${extra}</div>`
  );
}

/** Full A4 document shell: company header + title + parties/meta + body + footer. */
export function docShell(opts: {
  title: string;
  copy?: string;
  company?: any;
  /** The lines under the company's name as the layout prints them (`headLines`), in place of the web's own. */
  head?: string[];
  fallbackName?: string;
  billTo?: DocParty;
  shipTo?: DocParty;
  meta?: DocMeta[];
  body: string;
  footer?: string;
  /**
   * G394: the paper. 'web' (the default) is this shell as it always was; 'desktop' puts the same content on the
   * desktop's paper (desktopPaper.ts: closed frame, three head boxes, grey band, label / value grid, item box to the
   * foot, totals on the last sheet). No bill passes 'desktop' yet: each waits for the owner's word.
   */
  paper?: 'web' | 'desktop';
}): string {
  if (opts.paper === 'desktop') return desktopShell(opts);
  const metaRows = (opts.meta ?? [])
    .map((m) => `<tr><td class="k">${esc(m.k)}</td><td>${esc(m.v)}</td></tr>`)
    .join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(opts.title)}</title><style>${DOC_CSS}</style></head><body>
    <div class="noprint" style="max-width:210mm;margin:8px auto 0;"><button onclick="window.print()">🖨 Print</button></div>
    <div class="page">
      ${companyBlock(opts.company, opts.fallbackName ?? 'COMPANY', opts.head)}
      <div class="doc-title">${esc(opts.title)}${opts.copy ? `<span class="copy">${esc(opts.copy)}</span>` : ''}</div>
      <div class="parties">
        ${partyBox(opts.billTo)}
        ${opts.shipTo ? partyBox(opts.shipTo) : ''}
        <div class="meta"><table>${metaRows}</table></div>
      </div>
      ${opts.body}
      ${opts.footer ?? ''}
    </div>
  </body></html>`;
}

/**
 * B116: the HSN summary prints the value the tax was charged on, which is after the bill discount. The desktop
 * taxes net minus discount (TR_SALE.cs:19202 `(MSG2_TOTAL[0,3] - MSG2_TOTAL[1,3]) * tax% / 100`; TR_PURC.cs the same)
 * and spreads the header discount over the lines as `Round(line NET_AMT * DISC_AMT / NET_AMT, 2)` after save
 * (SL_DETL.IT_DISC_AMT, TR_SALE.cs:16168-16187). Each HSN group takes its taxable share of SL_DATA.DISC_AMT (or
 * PR_DATA.DISC_AMT), rounded to the paisa, and the last group takes the remainder, so the Taxable column adds up to
 * NET_AMT − DISC_AMT exactly.
 */
function allocateHeaderDiscountToHsn(
  hsn: Record<string, { taxable: number; cgst: number; sgst: number; igst: number }>,
  header: any,
): void {
  const discount = num(header.DISC_AMT);
  const groups = Object.values(hsn);
  if (!discount || groups.length === 0) return;
  const totalTaxable = groups.reduce((sum, g) => sum + g.taxable, 0);
  let allocated = 0;
  groups.forEach((group, index) => {
    const share =
      index === groups.length - 1
        ? round(discount - allocated, 2)
        : totalTaxable === 0
          ? 0
          : round((discount * group.taxable) / totalTaxable, 2);
    group.taxable = round(group.taxable - share, 2);
    allocated = round(allocated + share, 2);
  });
}

/**
 * The HSN summary prints the voucher's header tax heads, split across the HSN groups (G95, G181).
 *
 * Every desktop GST bill prints the header heads and never the line halves: the sales bills `SalesBillA4Gst`,
 * `B2BSaleBillA4Tax`, `SalesBillHzGst` and `SalesBillOrgDup` use `SL_DATA.CGST_TAX` and `SGST_TAX`, with
 * `SL_DETL.ITM_CGST_AMT` and `ITM_SGST_AMT` unused (`extraction_output/rpt_xml/*.xml`, UseCount 0), and purchase rows
 * carry no line tax at all (`TR_KR_ISU.cs:5516-5520`, `PrRtnBillGst.xml`). The web also stores per-line halves, each
 * rounded on its own for the GST return and the e-invoice; printing them made the HSN table disagree with the summary
 * beside it by a paisa (G181: 954.14 in the table against 954.15 in the summary on a 1,908.29 tax).
 *
 * Each group takes its taxable share of a head, rounded half-up to the paisa, and the last group takes the exact
 * remainder. Every column therefore adds up to the head printed in the summary, and the Tax column to the bill tax.
 * The halves stay equal, as the desktop stores and prints them (`TR_SALE.cs:15288-15289` writes tax / 2 unrounded),
 * so an odd-paise tax prints as two equal halves each rounded the same way.
 */
function allocateHeaderTaxToHsn(
  hsn: Record<string, { taxable: number; cgst: number; sgst: number; igst: number }>,
  header: any,
): void {
  const groups = Object.values(hsn);
  if (groups.length === 0) return;
  const totalTaxable = groups.reduce((sum, g) => sum + g.taxable, 0);
  for (const component of ['cgst', 'sgst', 'igst'] as const) {
    const headerTax = num(header[`${component.toUpperCase()}_TAX`]);
    let allocated = 0;
    groups.forEach((group, index) => {
      // A head is a paisa amount or half of one (tax / 2), so three places hold the remainder exactly.
      const share =
        index === groups.length - 1
          ? round(headerTax - allocated, 3)
          : totalTaxable === 0
            ? 0
            : round((headerTax * group.taxable) / totalTaxable, 2);
      group[component] = share;
      allocated = round(allocated + share, 3);
    });
  }
}

/** Shared GST metal-bill body (line table w/ HSN + weights + making + taxable, HSN-wise tax summary,
 *  intra CGST+SGST vs inter IGST, hallmark/TCS/round-off, grand total, amount in words). Header-driven
 *  so sales (SL_DATA) and purchase (PR_DATA) render identically. Lines must carry HSN_CODE. */
export function gstBillBody(
  header: any,
  lines: any[],
  opts: {
    sale?: boolean;
    /** SalesBillA4: Labour (`@LbrAmt`) in place of Amount, and Other Charg without the labour. */
    a4Labour?: boolean;
    hideLineOther?: boolean;
    /** SalesRtnA4Gst suppresses the Other Charg total too (`@LbrPrint` = 'N'), which SalesBillA4Gst prints. */
    hideOtherTotal?: boolean;
    /** SalesRtnA4Gst prints IGST, CGST and SGST at 0 too (as a dash); the other bills hide each at 0. */
    allTaxHeads?: boolean;
    /** The number formats of the file (U415). */
    layout?: 'gstBill' | 'SalesRtnA4Gst';
    /** The HUID print lists each line's HUID; no bill does (U417). */
    huidLines?: boolean;
  } = {},
): string {
  if (opts.sale) return saleBillBody(header, lines, opts);
  const h = header;
  let sPcs = 0,
    sGwt = 0,
    sNwt = 0,
    sMaking = 0,
    sTaxable = 0;
  const hsn: Record<string, { taxable: number; cgst: number; sgst: number; igst: number }> = {};
  const rows = lines
    .map((l, i) => {
      // A caller may supply the persisted taxable value (E CRNT stores it in SL_DETL.NET_AMT, which
      // also includes other charges and MRP pricing); otherwise it is derived as before.
      const taxable =
        l.PRINT_TAXABLE != null
          ? num(l.PRINT_TAXABLE)
          : num(l.ITM_AMT) + num(l.LBR_AMT) + num(l.GHT_AMT) + num(l.HM_AMT);
      sPcs += num(l.ITM_PCS);
      sGwt += num(l.ITM_GWT);
      sNwt += num(l.ITM_NWT);
      sMaking += num(l.LBR_AMT);
      sTaxable += taxable;
      const key = String(l.HSN_CODE ?? '').trim() || '—';
      const e = (hsn[key] ??= { taxable: 0, cgst: 0, sgst: 0, igst: 0 });
      e.taxable += taxable;
      const desc =
        esc(l.IT_CODE) +
        (l.DESIGN_NO
          ? `<span class="hu">Design: ${esc(l.DESIGN_NO)}${l.ITM_SIZE ? ' · Size ' + esc(l.ITM_SIZE) : ''}</span>`
          : '') +
        (l.HM_ID ? `<span class="hu">HUID: ${esc(l.HM_ID)}</span>` : '') +
        (l.IT_DESC || l.ITM_REMARK
          ? `<span class="hu">${esc(l.IT_DESC ?? l.ITM_REMARK)}</span>`
          : '');
      return (
        `<tr><td class="c">${i + 1}</td><td>${desc}</td><td class="c">${esc(key)}</td>` +
        `<td class="r">${num(l.ITM_PCS) || ''}</td><td class="r">${wt(l.ITM_GWT)}</td><td class="r">${wt(l.ITM_NWT)}</td>` +
        `<td class="r">${money(l.ITM_RATE)}</td><td class="r">${money(l.LBR_AMT)}</td><td class="r">${money(taxable)}</td></tr>`
      );
    })
    .join('');
  const itemsTable = `<table class="items"><thead><tr>
      <th>#</th><th style="width:34%">Description</th><th>HSN</th><th>Pcs</th><th>Gross Wt</th><th>Net Wt</th><th>Rate</th><th>Making</th><th>Taxable</th>
    </tr></thead><tbody>${rows || '<tr><td colspan="9" class="c">No line items</td></tr>'}</tbody>
    <tfoot><tr><td class="c" colspan="3">Total</td><td class="r">${sPcs || ''}</td><td class="r">${wt(sGwt)}</td><td class="r">${wt(sNwt)}</td><td></td><td class="r">${money(sMaking)}</td><td class="r">${money(sTaxable)}</td></tr></tfoot></table>`;
  return itemsTable + billLowerHtml(h, hsn);
}

/** The HSN summary, the totals and the amount in words, shared by the purchase and sale bodies. */
function billLowerHtml(
  h: any,
  hsn: Record<string, { taxable: number; cgst: number; sgst: number; igst: number }>,
  allTaxHeads = false,
  layout: 'gstBill' | 'SalesRtnA4Gst' = 'gstBill',
): string {
  const figure = billFigures(layout);
  const money = (v: unknown) => figure('foot', v);
  const inter = num(h.IGST_TAX) > 0;
  allocateHeaderDiscountToHsn(hsn, h);
  allocateHeaderTaxToHsn(hsn, h);
  const hsnRows = Object.entries(hsn)
    .map(
      ([code, e]) =>
        `<tr><td>${esc(code)}</td><td>${money(e.taxable)}</td>` +
        (inter
          ? `<td>${money(e.igst)}</td>`
          : `<td>${money(e.cgst)}</td><td>${money(e.sgst)}</td>`) +
        `<td>${money(inter ? e.igst : e.cgst + e.sgst)}</td></tr>`,
    )
    .join('');
  const hsnTable =
    `<div class="hsn"><table><thead><tr><th>HSN</th><th>Taxable</th>` +
    (inter ? `<th>IGST</th>` : `<th>CGST</th><th>SGST</th>`) +
    `<th>Tax</th></tr></thead>` +
    `<tbody>${hsnRows || `<tr><td colspan="${inter ? 4 : 5}">—</td></tr>`}</tbody></table></div>`;
  // SalesBillA4Gst, SalesRtnA4Gst and PurcBillA4Gst caption this row "Net Amount :": NET_AMT is before the discount.
  const t: string[] = [`<tr><td>Net Amount :</td><td class="r">${money(h.NET_AMT)}</td></tr>`];
  if (num(h.DISC_AMT) !== 0)
    t.push(`<tr><td>Discount Amt :</td><td class="r">${money(h.DISC_AMT)}</td></tr>`);
  // Each head is a section of its own, hidden by its own figure at 0 (SalesBillA4Gst.xml:2194, 2236, 2278;
  // PurcBillA4Gst.xml:2021, 2063, 2105); SalesRtnA4Gst places them without a condition (U447, U449).
  const heads = (['IGST', 'CGST', 'SGST'] as const).filter(
    (head) => allTaxHeads || num(h[`${head}_TAX`]) !== 0,
  );
  // `@TaxIGST` 'IGST : ' & TAX_PRC & '% :', `@TaxCGST` and `@TaxSGST` with half of it (U416).
  const percent = (head: string) => num(h.TAX_PRC) / (head === 'IGST' ? 1 : 2);
  heads.forEach((head, i) =>
    t.push(
      `<tr${i ? '' : ' class="sub"'}><td>${head} : ${percentText(percent(head))} :</td>` +
        `<td class="r">${figure('tax', h[`${head}_TAX`])}</td></tr>`,
    ),
  );
  if (num(h.HM_TAX_AMT) > 0)
    t.push(
      `<tr><td>Hallmark Tax${num(h.HM_TAX_PRC) ? ` (${num(h.HM_TAX_PRC)}%)` : ''}</td><td class="r">${money(h.HM_TAX_AMT)}</td></tr>`,
    );
  if (num(h.TCS_AMT) > 0) t.push(`<tr><td>TCS</td><td class="r">${money(h.TCS_AMT)}</td></tr>`);
  if (num(h.ROF_AMT)) t.push(`<tr><td>Round Off</td><td class="r">${money(h.ROF_AMT)}</td></tr>`);
  t.push(`<tr class="grand"><td>Total Amount :</td><td class="r">${money(h.TOT_AMT)}</td></tr>`);
  return (
    `<div class="lower">${hsnTable}<div class="tot"><table>${t.join('')}</table></div></div>` +
    `<div class="words"><b>${esc(rupeesLine(num(h.TOT_AMT)))}</b></div>`
  );
}

/**
 * B132 (WP-P1): the sale bill's line table as SalesBillA4Gst places it (web/apps/api/report-specs/
 * SalesBillA4Gst.spec.json, PageHeader Section1 and GroupHeader Section9): SNo, Product (`@ItemName` = TAG_NO + ' - ' +
 * ITEM_MAST.IT_NAME, or IT_NAME alone without a tag), HSN Code, Pcs, Gr Wt., Net Wt, Rate, Amount (SL_DETL.ITM_AMT),
 * Other Charg (`@OtherCharg` = LBR_AMT + OTH_AMT) and Taxable Value (SL_DETL.NET_AMT), with the totals of Pcs, the
 * weights, Amount and Other Charg (Section7). The web prints the item code when the item has no name.
 */
function saleBillBody(
  h: any,
  lines: any[],
  opts: NonNullable<Parameters<typeof gstBillBody>[2]>,
): string {
  const { a4Labour, hideLineOther, hideOtherTotal } = opts;
  const figure = billFigures(opts.layout ?? 'gstBill');
  /** SalesBillA4 `@LbrAmt`: the per cent, else the rate, else the amount; suppressed for a silver item. */
  const labour = (l: any): string => {
    if (String(l.ITEM_TYPE ?? '').trim() === 'S') return '';
    if (num(l.LBR_PRC)) return `${figure('amount', l.LBR_PRC)}%`;
    return figure('amount', num(l.LBR_RATE) || l.LBR_AMT);
  };
  /**
   * SalesBillA4Gst Section5 (Detail): one row per SL_IDTL record under its line, the stone's name under Product and its
   * Pcs, Gr Wt., Rate and Amount under the same columns; the other columns stay empty. The totals row adds the lines only.
   */
  const saleSubItemRows = (items: any): string =>
    (Array.isArray(items) ? items : [])
      .map(
        (d: any) =>
          `<tr class="idtl"><td></td><td style="padding-left:16px">${esc(d.name)}</td><td></td>` +
          `<td class="r">${figure('stonePcs', d.pcs)}</td><td class="r">${figure('stoneGwt', d.grossWt)}</td><td></td>` +
          `<td class="r">${figure('stoneRate', d.rate)}</td><td class="r">${figure('stoneAmt', d.amount)}</td><td></td><td></td></tr>`,
      )
      .join('');
  let sPcs = 0,
    sGwt = 0,
    sNwt = 0,
    sAmt = 0,
    sOther = 0,
    sTaxable = 0;
  const hsn: Record<string, { taxable: number; cgst: number; sgst: number; igst: number }> = {};
  const rows = lines
    .map((l, i) => {
      const other = (a4Labour ? 0 : num(l.LBR_AMT)) + num(l.OTH_AMT);
      const taxable =
        l.PRINT_TAXABLE != null
          ? num(l.PRINT_TAXABLE)
          : l.NET_AMT != null
            ? num(l.NET_AMT)
            : num(l.ITM_AMT) + num(l.LBR_AMT) + num(l.GHT_AMT) + num(l.HM_AMT);
      sPcs += num(l.ITM_PCS);
      sGwt += num(l.ITM_GWT);
      sNwt += num(l.ITM_NWT);
      sAmt += num(l.ITM_AMT);
      sOther += other;
      sTaxable += taxable;
      const key = String(l.HSN_CODE ?? '').trim() || '—';
      const e = (hsn[key] ??= { taxable: 0, cgst: 0, sgst: 0, igst: 0 });
      e.taxable += taxable;
      const name = String(l.IT_NAME ?? '').trim() || String(l.IT_CODE ?? '').trim();
      const tag = String(l.TAG_NO ?? '').trim();
      const desc =
        esc(tag ? `${tag} - ${name}` : name) +
        (opts.huidLines && l.HM_ID ? `<span class="hu">HUID: ${esc(l.HM_ID)}</span>` : '');
      return (
        `<tr><td class="c">${figure('srNo', num(l.SR_NO) || i + 1)}</td><td>${desc}</td><td class="c">${esc(key)}</td>` +
        `<td class="r">${figure('pcs', l.ITM_PCS)}</td><td class="r">${figure('gwt', l.ITM_GWT)}</td><td class="r">${figure('nwt', l.ITM_NWT)}</td>` +
        `<td class="r">${figure('rate', l.ITM_RATE)}</td><td class="r">${a4Labour ? labour(l) : figure('amount', l.ITM_AMT)}</td><td class="r">${hideLineOther ? '' : figure('other', other)}</td>` +
        `<td class="r">${figure('taxable', taxable)}</td></tr>` +
        saleSubItemRows(l.SUB_ITEMS)
      );
    })
    .join('');
  const itemsTable = `<table class="items"><thead><tr>
      <th>SNo</th><th style="width:30%">Product</th><th>HSN Code</th><th>Pcs</th><th>Gr Wt.</th><th>Net Wt</th><th>Rate</th><th>${a4Labour ? 'Labour' : 'Amount'}</th><th>Other Charg</th><th>Taxable Value</th>
    </tr></thead><tbody>${rows || '<tr><td colspan="10" class="c">No line items</td></tr>'}</tbody>
    <tfoot><tr><td class="c" colspan="3">Total</td><td class="r">${figure('sumPcs', sPcs)}</td><td class="r">${figure('sumWt', sGwt)}</td><td class="r">${figure('sumWt', sNwt)}</td><td></td><td class="r">${figure('sumAmt', sAmt)}</td><td class="r">${hideOtherTotal ? '' : figure('sumOther', sOther)}</td><td class="r">${figure('sumAmt', sTaxable)}</td></tr></tfoot></table>`;
  return itemsTable + billLowerHtml(h, hsn, opts.allTaxHeads, opts.layout);
}

/**
 * B132: the sale bill's page footer (SalesBillA4Gst PageFooter Section2): "Terms & conditions :", "Certified that
 * the particulars given above are true and correct", `@for` = 'For : ' + CO_NAME, "Party signatory" and
 * "Authorised signatory".
 */
export function saleBillFooter(company: any, fallbackName = 'Company'): string {
  const c = company ?? {};
  return (
    `<div class="foot"><div class="bank"><b>Terms &amp; conditions :</b><br/>Certified that the particulars given above are true and correct</div>` +
    `<div class="sign"><div class="for">For : ${esc(c.FOR_NAME ?? c.CO_NAME ?? fallbackName)}</div></div></div>` +
    `<div class="foot"><div>Party signatory</div><div class="sign">Authorised signatory</div></div>`
  );
}

/** Shared bank + declaration + signatory footer. */
export function billFooter(company: any, fallbackName = 'Company', declaration?: string): string {
  const c = company ?? {};
  const bank = c.BANK_NAME
    ? `<div class="bank"><b>Bank Details</b><br/>${esc(c.BANK_NAME)}${c.BANK_AREA ? ', ' + esc(c.BANK_AREA) : ''}<br/>A/c: ${esc(c.BANK_AC_NO ?? '')}${c.BANK_RTGS_NO ? ` · IFSC: ${esc(c.BANK_RTGS_NO)}` : ''}</div>`
    : `<div class="bank"></div>`;
  return (
    `<div class="foot">${bank}<div class="sign"><div class="for">For ${esc(c.CO_NAME ?? fallbackName)}</div><div>Authorised Signatory</div></div></div>` +
    `<div class="decl">${esc(declaration ?? 'Certified that the particulars given above are true and correct. Subject to local jurisdiction. E.&O.E.')}</div>`
  );
}
