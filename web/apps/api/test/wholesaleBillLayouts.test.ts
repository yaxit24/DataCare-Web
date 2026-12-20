import { describe, expect, it } from 'vitest';
import {
  rateCutBillHtml,
  wholesaleBillSummHtml,
} from '../src/modules/sales/wholesaleBillLayouts.js';
import { chooseWholesaleTemplate } from '../src/modules/sales/wholesalePrintChoice.js';
import type { WholesaleBillBand } from '../src/modules/sales/wholesaleSaleBill.js';

/**
 * G14 (WP-W1): WhSalesBillSumm (report-specs/WhSalesBillSumm.spec.json, groups ENTRY_TYPE / CO_BOOK / IT_TYPE /
 * AC_CODE / VCH_NO with the detail suppressed) and RateCutBill (report-specs/RateCutBill.spec.json), which
 * TR_WH_SALE prints for a voucher with no lines (TR_WH_SALE.cs:13782-13786).
 */
const text = (html: string): string =>
  html
    .replace(/<style>[\s\S]*?<\/style>/g, '')
    .replace(/<[^>]+>/g, '|')
    .replace(/\s*\|[\s|]*/g, '|');

const band: WholesaleBillBand & { VCH_DESC?: string } = {
  FINE_RATE: 6500,
  CR_FINE: 0,
  DR_FINE: 0,
  KSR_FINE_CR: 0,
  KSR_FINE_DR: 0,
  TOT_FINE_CR: 2.5,
  TOT_FINE_DR: 10,
  CR_AMT: 16250,
  DR_AMT: 65000,
  PR_LBR_AMT: 0,
  SL_LBR_AMT: 0,
  PR_NET_AMT: 0,
  SL_NET_AMT: 0,
  PR_CASH_AMT: 16250,
  SL_CASH_AMT: 50000,
  PR_CARD_AMT: 0,
  SL_CARD_AMT: 0,
  PR_CHQ_AMT: 0,
  SL_CHQ_AMT: 10000,
  PR_KASAR_AMT: 0,
  SL_KASAR_AMT: 0,
  PR_BILL_OS: 0,
  SL_BILL_OS: 5000,
};

describe('WhSalesBillSumm print', () => {
  const voucher = {
    acName: 'Wholesale Customer',
    lines: [
      { itCode: 'GC', pcs: 1, grossWt: 10, netWt: 10, fine: 9.16, netAmount: 100 },
      { itCode: 'GR', pcs: 2, grossWt: 5.5, netWt: 5, fine: 4.58, netAmount: 50 },
      { itCode: 'SB', pcs: 1, grossWt: 100, netWt: 100, fine: 80, netAmount: 0 },
    ],
    receivedLines: [{ itCode: 'OG', pcs: 1, grossWt: 3, netWt: 3, fine: 2.7, netAmount: 0 }],
  };
  const html = wholesaleBillSummHtml(voucher, {
    bookName: 'WH SALES',
    company: { CO_NAME: 'Demo Jewellers' },
    itemTypes: { GC: 'G', GR: 'G', SB: 'S', OG: 'G' },
  });
  const t = text(html);
  it('prints the column captions of the page header', () => {
    expect(t).toContain('|Vch No|Date|Item Name|Pcs.|Gr Wt.|Net Wt|Touch|West|FineWt.|Net Amount|');
  });
  it('groups by entry type, then item type, with the party row and the totals (no detail rows)', () => {
    // Gold issue: pcs 3, Gr Wt 15.5, Net 15, fine 13.74, amount 150.
    expect(t).toContain(
      '|Issue Item|Gold|Wholesale Customer|3|15.500|15.000|13.740|150.00|Gold|Total :|3|15.500|15.000|13.740|150.00|',
    );
    expect(t).toContain(
      '|Silver|Wholesale Customer|1|100.000|100.000|80.000|0.00|Silver|Total :|1|100.000|100.000|80.000|0.00|',
    );
    // The entry type's own total: pcs 4, 115.5, 115, 93.74, 150.
    expect(t).toContain('|4|115.500|115.000|93.740|150.00|');
    expect(t).toContain('|Received Item|Gold|Wholesale Customer|1|3.000|3.000|2.700|0.00|');
    expect(t).not.toContain('GC');
    // A new page before each entry type (Area13 EnableNewPageBefore).
    expect(html).toContain('page-break-before:always');
  });
});

describe('RateCutBill print', () => {
  const html = rateCutBillHtml(
    { voucherNo: '00003', vchDate: '2026-07-15', acName: 'Wholesale Customer', vchDesc: 'cut' },
    band,
    {
      bookName: 'RATE CUT',
      company: { CO_NAME: 'Demo Jewellers' },
      invoiceType: 'DUPLICATE',
      balances: {
        opening: { amount: 1000, gold: 2, silver: 0 },
        closing: { amount: -500, gold: -1, silver: 0 },
      },
    },
  );
  const t = text(html);
  it('prints the fine rows with the 10 Gm rate and both settlement stacks', () => {
    expect(t).toContain('|Receive (Jama) Fine :|2.500|10 Gm Rate :|6,500.00|');
    expect(t).toContain('|Issue (Udhar) Fine :|10.000|10 Gm Rate :|6,500.00|');
    expect(t).toContain(
      '|Total amount :|65,000.00|Cash Rec Amt :|50,000.00|Cheque Rec Amt :|10,000.00|Kasar Amt :|0.00|Os Amt :|5,000.00|',
    );
    expect(t).toContain(
      '|Total amount :|16,250.00|Cash Pay Amt :|16,250.00|Cheque Pay Amt :|0.00|Kasr Amt :|0.00|Os Amt :|0.00|',
    );
  });
  it('prints the party, the voucher, Vch Desc, balances and the copy word', () => {
    expect(t).toContain('Party Name :|Wholesale Customer|');
    expect(t).toContain('Vch No : 00003');
    expect(t).toContain('Vch Desc : cut');
    expect(t).toContain('|Oppning Bal :|1,000.00|Dr|Closing Bal :|500.00|Cr|');
    expect(t).toContain('|OppningGold :|2.000|Cr|Closing Gold :|1.000|Dr|');
    expect(t).toContain('DUPLICATE');
    expect(t).toContain('For : Demo Jewellers');
  });
  it('the file names map to their layouts', () => {
    expect(chooseWholesaleTemplate('WhSalesBillSumm')).toEqual({
      file: 'WhSalesBillSumm',
      template: 'wh-sales-bill-summ',
      isDefault: false,
    });
    expect(chooseWholesaleTemplate('RateCutBill').template).toBe('rate-cut-bill');
  });
});
