import { describe, expect, it } from 'vitest';
import {
  wholesaleSaleBillHtml,
  type WholesaleBillBand,
} from '../src/modules/sales/wholesaleSaleBill.js';

/**
 * WhSalesBill (TR_WH_SALE.cs:13654-13800, report-specs/WhSalesBill.spec.json): the title is the book's name
 * (`@RptTitle`), the lines print in an "Issue Item" and a "Received Item" group with the group's gross weight, and the
 * band has four columns (Purchase Fine, Sales Fine, Purchase Amt, Sales Amt) whose cells are the report's formulas.
 */
const band: WholesaleBillBand = {
  FINE_RATE: 6500,
  CR_FINE: 1,
  DR_FINE: 9.2,
  KSR_FINE_CR: 0.1,
  KSR_FINE_DR: 0.2,
  TOT_FINE_CR: 5,
  TOT_FINE_DR: 12,
  CR_AMT: 6500,
  DR_AMT: 59800,
  PR_LBR_AMT: 100,
  SL_LBR_AMT: 2375,
  PR_NET_AMT: 7000,
  SL_NET_AMT: 62175,
  PR_CASH_AMT: 500,
  SL_CASH_AMT: 50000,
  PR_CARD_AMT: 0,
  SL_CARD_AMT: 1000,
  PR_CHQ_AMT: 0,
  SL_CHQ_AMT: 2000,
  PR_KASAR_AMT: 0,
  SL_KASAR_AMT: 40,
  PR_BILL_OS: 500,
  SL_BILL_OS: 9135,
};
const voucher = {
  voucherNo: '00007',
  vchDate: '2026-07-15',
  billNo: 'B-17',
  acName: 'Wholesale Customer',
  vchDesc: 'First lot',
  lines: [
    { itemName: 'Gold Chain', tagNo: 'T1', pcs: 1, grossWt: 10, netWt: 10, fine: 9.16 },
    { itemName: 'Gold Ring', pcs: 2, grossWt: 5.5, netWt: 5, fine: 4.58 },
  ],
  receivedLines: [{ itemName: 'Old Gold', pcs: 1, grossWt: 3, netWt: 3, fine: 2.7 }],
};
const text = (html: string): string =>
  html
    .replace(/<style>[\s\S]*?<\/style>/g, '')
    .replace(/<[^>]+>/g, '|')
    .replace(/\s*\|[\s|]*/g, '|');

describe('WhSalesBill print', () => {
  const html = wholesaleSaleBillHtml(voucher, band, {
    company: {
      ...{ CO_NAME: 'Demo', CO_ADD1: '12 Bazar', CO_CITY: 'Surat', CO_GST_NO: '24AAAAA0000A1Z5' },
      CO_PAN_NO: 'AAAAA0000A',
    },
    party: { AC_NAME: 'Wholesale Customer', AC_MOBILE: '9876543210', AC_GSTNO: '24ABCDE1234F1Z5' },
    bookName: 'WH SALES',
    balances: {
      opening: { amount: 0, gold: 1.5, silver: 0 },
      closing: { amount: -250, gold: -2, silver: 0.25 },
    },
  });

  it('is titled with the book name and carries the report constants and the party block', () => {
    expect(html).toContain('<title>WH SALES</title>');
    expect(html).toContain('Ref No');
    expect(html).toContain('B-17');
    expect(html).toContain('ESTIMATE');
    expect(html).toContain('Mo : 9876543210');
  });

  it('U470: the head is the name and the city line of the company, and the party has no address or GST number', () => {
    const page = wholesaleSaleBillHtml({ ...voucher, add1: '5 Lane', city: 'Rajkot' }, band, {
      company: { CO_NAME: 'Demo', CO_ADD1: '12 Bazar', CO_CITY: 'Surat', CO_PAN_NO: 'AAAAA0000A' },
      party: { AC_NAME: 'Wholesale Customer' },
    });
    expect(text(page)).toContain('|Demo|Surat Mo :  Ph :|');
    expect(text(page)).toContain('|Wholesale Customer|Mo :|');
    expect(html + page).not.toMatch(/24A|AAAAA0000A|12 Bazar|5 Lane|Rajkot/);
  });

  it('names the item alone and the copy word without a caption (U327: @ItDesc and @InVoiceType, WhSalesBill.spec.json)', () => {
    const loose = wholesaleSaleBillHtml(
      { ...voucher, lines: [{ ...voucher.lines[0], tagNo: 'N' }, voucher.lines[0]] },
      band,
      { invoiceType: 'ORIGINAL' },
    );
    expect(text(loose)).not.toMatch(/\((N|T1)\)/);
    expect(loose).not.toContain('Bill Type');
    expect(text(loose)).toContain('|ORIGINAL|');
  });

  it('prints an Issue Item group and a Received Item group with a running serial and the gross weight of each', () => {
    const flat = text(html);
    expect(flat).toMatch(/Issue Item\|1\|Gold Chain/);
    expect(flat).toMatch(/\|2\|Gold Ring/);
    expect(flat).toMatch(/Received Item\|3\|Old Gold/);
    expect(flat).toContain('|15.50|'); // 10.000 + 5.500 issued
    expect(flat).toContain('|3.00|'); // received gross
  });

  it('RateCutItmBill is the same bill without the gross weight of each group (RateCutItmBill.spec.json)', () => {
    const rateCut = wholesaleSaleBillHtml(voucher, band, { file: 'RateCutItmBill' });
    const flat = text(rateCut);
    expect(flat).toMatch(/Issue Item\|1\|Gold Chain/);
    expect(flat).toMatch(/Received Item\|3\|Old Gold/);
    expect(flat).not.toContain('|15.50|');
    expect(flat).toContain('Rate Cut Rate :');
  });

  it('U362: has no signature and no "Certified" line, as WhSalesBill and RateCutItmBill have none', () => {
    for (const absent of ['Signatory', 'Certified', 'E.&O.E.'])
      expect(html, absent).not.toContain(absent);
  });
  it('prints the four-column band with the report formulas', () => {
    const flat = text(html);
    expect(flat).toContain('Purchase Fine|Sales Fine|Purchase Amt|Sales Amt');
    // @RecFine 5 - (0.1 + 1) = 3.9, @IsuFine 12 - (0.2 + 9.2) = 2.6, @PurcAmt 7000 - 6500, @SlAmt 62175 - 59800.
    expect(flat).toContain('Isu / Rec Fine :|3.900|2.600|500.00|2375.00');
    expect(flat).toContain('Rate Cut Rate : 6500.00|1.000|9.200|6500.00|59800.00');
    expect(flat).toContain('Kasar Fine|0.100|0.200');
    // @CrTot CR_AMT + PR_LBR_AMT, @DrTot DR_AMT + SL_LBR_AMT.
    expect(flat).toContain('Bill Total :|5.000|12.000|6600.00|62175.00');
    expect(flat).toContain('Cash Amount :|500.00|50000.00');
    expect(flat).toContain('Card Amount :|1000.00');
    expect(flat).toContain('Chq Amount :|2000.00');
    expect(flat).toContain('Kasar Amount :|40.00');
    // @TotIsuFine = TOT_FINE_DR - TOT_FINE_CR; @TotRecFine is suppressed while TOT_FINE_DR >= TOT_FINE_CR.
    expect(flat).toContain('Bill Oustanding :|7.000|500.00|9135.00');
  });

  it('labels gold and silver Cr when above zero and Dr otherwise, and money Dr for a debit balance', () => {
    const flat = text(html);
    expect(flat).toContain('Oppning Bal :|Dr');
    expect(flat).toContain('Closing Bal :|250.00|Cr'); // a credit balance (debit minus credit is -250)
    expect(flat).toContain('OppningGold :|1.500|Cr');
    expect(flat).toContain('Closing Gold :|2.000|Dr');
    expect(flat).toContain('Closing Silver :|0.250|Cr');
    expect(flat).toContain('Vch Desc : First lot');
  });

  it('G398c: each balance caption stays on one line, as its one-line box (WhSalesBill.xml:2106-2215, CanGrow False)', () => {
    // Z14-w2-print-web.png: `OppningGold` / `:`, `Closing Gold` / `:`, `Oppning` / `Silver :` wrapped in a narrow column.
    const captions = [
      'Oppning Bal :',
      'Closing Bal :',
      'OppningGold :',
      'Closing Gold :',
      'Oppning Silver :',
      'Closing Silver :',
    ];
    for (const caption of captions)
      expect(html).toContain(`<td style="white-space:nowrap">${caption}</td>`);
  });

  it('G398c: always prints "Vch Desc :", under the summary and above the balances (WhSalesBill.xml:1986, never suppressed)', () => {
    // Section30 (:1986): Text22 `Vch Desc :` (:2003) and Field39 VCH_DESC (:2015), after Bill Oustanding (Section29) and
    // before the balances (Section11, Section31).
    const flat = text(html);
    expect(flat.indexOf('Bill Oustanding :')).toBeLessThan(flat.indexOf('Vch Desc : First lot'));
    expect(flat.indexOf('Vch Desc : First lot')).toBeLessThan(flat.indexOf('Oppning Bal :'));
    const empty = wholesaleSaleBillHtml({ ...voucher, vchDesc: '' }, band, {
      bookName: 'WH SALES',
      balances: {
        opening: { amount: 0, gold: 0, silver: 0 },
        closing: { amount: 0, gold: 0, silver: 0 },
      },
    });
    expect(empty).toContain('<p class="vch-desc">Vch Desc : </p>');
  });

  it('prints no stone rows: the detail area of WhSalesBill.rpt is hidden (U341, EnableHideForDrillDown)', () => {
    const details = [{ itemName: 'Diamond', pcs: 2, grossWt: 3, rate: 101, netAmt: 763 }];
    const withStones = {
      ...voucher,
      lines: [voucher.lines[0], { ...voucher.lines[1], details }],
      receivedLines: [{ ...voucher.receivedLines[0], details }],
    };
    for (const file of ['WhSalesBill', 'RateCutItmBill']) {
      const context = { bookName: 'WH SALES', file };
      expect(wholesaleSaleBillHtml(withStones, band, context)).toBe(
        wholesaleSaleBillHtml(voucher, band, context),
      );
    }
  });

  it('leaves out each row whose two cells add to 0, and prints it when one of them has a value (U341)', () => {
    const rows = [
      ['Rate Cut Rate :', 'CR_FINE', 'DR_FINE'],
      ['Kasar Fine', 'KSR_FINE_CR', 'KSR_FINE_DR'],
      ['Cash Amount :', 'PR_CASH_AMT', 'SL_CASH_AMT'],
      ['Card Amount :', 'PR_CARD_AMT', 'SL_CARD_AMT'],
      ['Chq Amount :', 'PR_CHQ_AMT', 'SL_CHQ_AMT'],
      ['Kasar Amount :', 'PR_KASAR_AMT', 'SL_KASAR_AMT'],
    ] as const;
    const none = {
      ...band,
      ...Object.fromEntries(
        rows.flatMap(([, a, b]) => [
          [a, 0],
          [b, 0],
        ]),
      ),
    };
    const empty = text(wholesaleSaleBillHtml(voucher, none));
    for (const [label, cr, dr] of rows) {
      expect(empty, label).not.toContain(label);
      for (const key of [cr, dr]) {
        expect(text(wholesaleSaleBillHtml(voucher, { ...none, [key]: 1 })), key).toContain(label);
      }
    }
    expect(empty).toContain('Isu / Rec Fine :');
    expect(empty).toContain('Bill Total :');
    expect(empty).toContain('Bill Oustanding :');
  });

  it('Bill Oustanding shows the Purchase Fine only when more fine came in than went out (U341)', () => {
    const outstanding = (cr: number, dr: number) =>
      wholesaleSaleBillHtml(voucher, { ...band, TOT_FINE_CR: cr, TOT_FINE_DR: dr }).match(
        /Bill Oustanding :<\/td><td class="r">([^<]*)<\/td><td class="r">([^<]*)</,
      )!;
    expect(outstanding(5, 12).slice(1)).toEqual(['', '7.000']);
    expect(outstanding(5, 5).slice(1)).toEqual(['', '']);
    expect(outstanding(12, 5).slice(1)).toEqual(['12.000', '-7.000']);
  });
});
