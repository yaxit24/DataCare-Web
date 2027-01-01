import { formatDesktopDate } from '@datacare/core';
import { docShell } from '../documents/docChrome.js';
import { billFigures, headLines } from '../documents/billFormats.js';

const esc = (value: unknown): string =>
  String(value ?? '').replace(
    /[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!,
  );
const n = (value: unknown): number => Number(value ?? 0) || 0;
const figure = billFigures('WhSalesBill');

export interface WholesaleBalances {
  opening: { amount: number; gold: number; silver: number };
  closing: { amount: number; gold: number; silver: number };
}

/** The stored RATE_CUT_DATA band the bill prints (column names as the report reads them). */
export interface WholesaleBillBand {
  FINE_RATE: number;
  CR_FINE: number;
  DR_FINE: number;
  KSR_FINE_CR: number;
  KSR_FINE_DR: number;
  TOT_FINE_CR: number;
  TOT_FINE_DR: number;
  CR_AMT: number;
  DR_AMT: number;
  PR_LBR_AMT: number;
  SL_LBR_AMT: number;
  PR_NET_AMT: number;
  SL_NET_AMT: number;
  PR_CASH_AMT: number;
  SL_CASH_AMT: number;
  PR_CARD_AMT: number;
  SL_CARD_AMT: number;
  PR_CHQ_AMT: number;
  SL_CHQ_AMT: number;
  PR_KASAR_AMT: number;
  SL_KASAR_AMT: number;
  PR_BILL_OS: number;
  SL_BILL_OS: number;
}

/**
 * The report's own Cr/Dr formulas read the balance as credit minus debit: `@OpAmtCrDr` is `Cr` when the amount is
 * above zero, else `Dr` (WhSalesBill.spec.json; the balance comes from `DC_Main.MsAcBal`, `SUM(CR_AMT-DR_AMT)`,
 * DC_Main.cs:1471). `amount` here is the ledger's debit minus credit, so a positive amount is a debit. Gold and silver
 * are the signed fine (`+` is positive): above zero is `Cr`, else `Dr` (`@OpGodCrDr`, `@OpSilverCrd`).
 * Only Closing Silver keeps the minus of a debit; the other fields are NotNegative (U450).
 */
const amountSide = (amount: number): string => (amount > 0 ? 'Dr' : amount < 0 ? 'Cr' : 'Dr');
const fineSide = (fine: number): string => (fine > 0 ? 'Cr' : 'Dr');
/** Each caption is a one-line text box of the report (WhSalesBill.xml:2106-2215, CanGrow False): it never wraps (G398c). */
const balanceRow = (
  label: string,
  value: number,
  field: 'bal' | 'gold' | 'opSilver' | 'clSilver',
  side: (x: number) => string,
): string =>
  `<tr><td style="white-space:nowrap">${esc(label)}</td><td class="r">${figure(field, value)}</td><td>${side(value)}</td></tr>`;

/**
 * Issue rows then receive rows. RATE_CUT_ISU_REC is grouped by ENTRY_TYPE: a group header (`@Issue_Rec_Type`, "Issue
 * Item" or "Received Item"), one row per line with the running `@SrNo`, and the group's gross weight
 * (`Sum(ITM_GWT, ENTRY_TYPE)`) under the Gr Wt column.
 */
const grid = (lines: any[], receivedLines: any[], groupWeight = true): string => {
  const row = (line: any, serial: number) => `<tr>
      <td>${figure('srNo', serial)}</td>
      <td>${esc(line.itemName || line.itCode)}</td>
      <td class="r">${figure('pcs', line.pcs)}</td><td class="r">${figure('wt', line.grossWt)}</td><td class="r">${figure('wt', line.netWt)}</td>
      <td class="r">${figure('touch', line.touch)}</td>
      <td class="r">${figure('west', line.westPct)}</td>
      <td class="r">${figure('fine', line.fine)}</td><td class="r">${figure('amount', line.lbrAmt)}</td>
      <td class="r">${figure('amount', line.netAmount ?? line.totalAmount)}</td>
    </tr>`;
  let serial = 0;
  const group = (title: string, group: any[]): string =>
    group.length === 0
      ? ''
      : `<tr class="grp"><td colspan="10"><b>${esc(title)}</b></td></tr>` +
        group.map((line) => row(line, ++serial)).join('') +
        (groupWeight
          ? `<tr class="sub"><td colspan="3"></td><td class="r"><b>${figure(
              'groupGwt',
              group.reduce((sum, line) => sum + n(line.grossWt), 0),
            )}</b></td><td colspan="6"></td></tr>`
          : '');
  const rows = group('Issue Item', lines) + group('Received Item', receivedLines);
  return `<table class="items"><thead><tr>
      <th>SNO</th><th>Item Name</th><th>Pcs.</th><th>Gr Wt.</th><th>Net Wt</th><th>Touch</th><th>West</th>
      <th>FineWt.</th><th>Labour</th><th>Net Amount</th>
    </tr></thead><tbody>${rows || '<tr><td colspan="10" style="text-align:center">No lines</td></tr>'}</tbody></table>`;
};

/**
 * Printable projection of desktop WhSalesBill.RPT (report-specs/WhSalesBill.spec.json), which TR_WH_SALE prints for a
 * WH SALES book (BtnPrint_Click, TR_WH_SALE.cs:13654-13800): the report title (`@RptTitle`, the book's name), the party
 * block, Vch Date / Vch No / Ref No, the issue and receive groups, the four-column band (Purchase Fine, Sales Fine,
 * Purchase Amt, Sales Amt), Vch Desc, and the party's opening and closing money, gold and silver.
 *
 * The band's cells are the report's own formulas: `@RecFine` is TOT_FINE_CR - (KSR_FINE_CR + CR_FINE), `@IsuFine` is
 * TOT_FINE_DR - (KSR_FINE_DR + DR_FINE), `@PurcAmt` is PR_NET_AMT - CR_AMT, `@SlAmt` is SL_NET_AMT - DR_AMT, `@CrTot`
 * is CR_AMT + PR_LBR_AMT, `@DrTot` is DR_AMT + SL_LBR_AMT and `@TotIsuFine` is TOT_FINE_DR - TOT_FINE_CR.
 *
 * The item is `@ItDesc`, the line's own name or else the item's (WhSalesBill.spec.json): no tag number (U327).
 *
 * Deliberate differences: `@InVoiceType`, printed without a caption as the report does, is the report's constant 'ESTIMATE' unless the print passes the MS_PRINT copy's
 * ORIGINAL, DUPLICATE or TRIPLICATE (TR_WH_SALE.cs:13824-13841, G14); the fine
 * kasar row prints the stored KSR_FINE_CR and KSR_FINE_DR; the report's `@AcMobile`
 * prints the empty mobile in its phone branch (a formula slip), the web prints the phone there. The stone rows
 * (SL_IDTL) do not print: the report hides its detail area (`EnableHideForDrillDown`, U341).
 */
export function wholesaleSaleBillHtml(
  voucher: any,
  band: WholesaleBillBand,
  context: {
    company?: any;
    party?: any;
    copy?: string;
    /** G14: the MS_PRINT copy's `InVoiceType` (ORIGINAL, DUPLICATE, TRIPLICATE; TR_WH_SALE.cs:13824-13841). */
    invoiceType?: string;
    balances?: WholesaleBalances;
    bookName?: string;
    /** WP-P1F: RateCutItmBill has no per-group gross weight (RateCutItmBill.spec.json vs WhSalesBill.spec.json). */
    file?: string;
  } = {},
): string {
  const party = context.party ?? {};
  const cells = (
    label: string,
    [purchaseFine, salesFine, purchaseAmt, salesAmt]: [
      number | null,
      number | null,
      number | null,
      number | null,
    ],
    extra = '',
  ) => {
    const cell = (value: number | null, field: 'footFine' | 'footAmt') =>
      `<td class="r">${value === null ? '' : figure(field, value)}</td>`;
    return `<tr><td>${esc(label)}${extra}</td>${cell(purchaseFine, 'footFine')}${cell(salesFine, 'footFine')}${cell(
      purchaseAmt,
      'footAmt',
    )}${cell(salesAmt, 'footAmt')}</tr>`;
  };
  /** The report leaves out a section whose two cells add to 0 (`EnableSuppress`, U341). */
  const whenUsed = (cr: number, dr: number, html: string) => (n(cr) + n(dr) === 0 ? '' : html);
  const tender = (label: string, purchase: number, sale: number) =>
    whenUsed(purchase, sale, cells(label, [null, null, n(purchase), n(sale)]));
  const bandTable = `<table class="tot" style="width:100%"><thead><tr><th></th><th class="r">Purchase Fine</th>
      <th class="r">Sales Fine</th><th class="r">Purchase Amt</th><th class="r">Sales Amt</th></tr></thead><tbody>
      ${cells('Isu / Rec Fine :', [
        n(band.TOT_FINE_CR) - (n(band.KSR_FINE_CR) + n(band.CR_FINE)),
        n(band.TOT_FINE_DR) - (n(band.KSR_FINE_DR) + n(band.DR_FINE)),
        n(band.PR_NET_AMT) - n(band.CR_AMT),
        n(band.SL_NET_AMT) - n(band.DR_AMT),
      ])}
      ${whenUsed(
        band.CR_FINE,
        band.DR_FINE,
        cells(
          'Rate Cut Rate :',
          [n(band.CR_FINE), n(band.DR_FINE), n(band.CR_AMT), n(band.DR_AMT)],
          ` ${figure('rate', band.FINE_RATE)}`,
        ),
      )}
      ${whenUsed(
        band.KSR_FINE_CR,
        band.KSR_FINE_DR,
        cells('Kasar Fine', [n(band.KSR_FINE_CR), n(band.KSR_FINE_DR), null, null]),
      )}
      ${cells('Bill Total :', [
        n(band.TOT_FINE_CR),
        n(band.TOT_FINE_DR),
        n(band.CR_AMT) + n(band.PR_LBR_AMT),
        n(band.DR_AMT) + n(band.SL_LBR_AMT),
      ])}
      ${tender('Cash Amount :', band.PR_CASH_AMT, band.SL_CASH_AMT)}
      ${tender('Card Amount :', band.PR_CARD_AMT, band.SL_CARD_AMT)}
      ${tender('Chq Amount :', band.PR_CHQ_AMT, band.SL_CHQ_AMT)}
      ${tender('Kasar Amount :', band.PR_KASAR_AMT, band.SL_KASAR_AMT)}
      ${cells('Bill Oustanding :', [
        n(band.TOT_FINE_DR) >= n(band.TOT_FINE_CR) ? null : n(band.TOT_FINE_CR),
        n(band.TOT_FINE_DR) - n(band.TOT_FINE_CR),
        n(band.PR_BILL_OS),
        n(band.SL_BILL_OS),
      ]).replace('<tr>', '<tr class="grand">')}
    </tbody></table>`;
  const balances = context.balances
    ? `<table class="tot"><tbody>
        ${balanceRow('Oppning Bal :', context.balances.opening.amount, 'bal', amountSide)}
        ${balanceRow('Closing Bal :', context.balances.closing.amount, 'bal', amountSide)}
        ${balanceRow('OppningGold :', context.balances.opening.gold, 'gold', fineSide)}
        ${balanceRow('Closing Gold :', context.balances.closing.gold, 'gold', fineSide)}
        ${balanceRow('Oppning Silver :', context.balances.opening.silver, 'opSilver', fineSide)}
        ${balanceRow('Closing Silver :', context.balances.closing.silver, 'clSilver', fineSide)}
      </tbody></table>`
    : '';
  const body =
    grid(
      voucher.lines ?? [],
      voucher.receivedLines ?? [],
      String(context.file ?? '').toLowerCase() !== 'ratecutitmbill',
    ) +
    // The file's order: the summary band (to Bill Oustanding, Section29), the full-width Vch Desc row (Section30,
    // WhSalesBill.xml:1986, never suppressed: the caption prints with an empty description too), then the balances
    // (Section11, Section31) (G398c).
    `${bandTable}<p class="vch-desc">Vch Desc : ${esc(voucher.vchDesc ?? '')}</p>${balances}`;
  // @AcMobile: the mobile, else the phone, else the second mobile.
  const mobile = String(party.AC_MOBILE ?? voucher.mobile ?? '').trim();
  const phone = String(party.AC_PHONE ?? '').trim();
  const mobile2 = String(party.AC_MOBILE2 ?? '').trim();
  const contact = mobile ? `Mo : ${mobile}` : phone ? `Ph : ${phone}` : `Mo : ${mobile2}`;
  return docShell({
    title: context.bookName || 'Wholesale Sale',
    // U470: the page header has CO_NAME, `@CoCity`, AC_NAME and `@AcMobile`; no address, GSTIN or PAN.
    head: headLines(context.company).slice(2),
    copy: context.copy || context.invoiceType || 'ESTIMATE',
    company: context.company,
    fallbackName: 'Company',
    billTo: {
      cap: 'Party',
      name: String(voucher.acName || party.AC_NAME || voucher.acCode || ''),
      addr: [contact],
    },
    meta: [
      { k: 'Vch Date', v: formatDesktopDate(voucher.vchDate) },
      { k: 'Vch No', v: String(voucher.voucherNo ?? '') },
      { k: 'Ref No', v: String(voucher.billNo ?? '') },
    ],
    body,
  });
}
