import { describe, expect, it } from 'vitest';
import { prRtnBillHtml } from '../src/modules/documents/purchaseReturnBill.js';

/**
 * B133 (WP-P1): PrRtnBill (web/apps/api/report-specs/PrRtnBill.spec.json). Values worked by hand: one line 10.000 g net,
 * touch 91.6, fine 9.160, rate 6,200 = 62,000; receive = cash 2,000 + card 0 + chq 1,000 = 3,000.
 */
describe('B133: a non-tax Purchase Return prints PrRtnBill', () => {
  const html = prRtnBillHtml({
    header: {
      VCH_NO: '00004',
      VCH_DATE: '2026-07-15',
      AC_NAME: 'RETURN SUPPLIER',
      TAX_PRC: 0,
      TAX_AMT: 0,
      TOT_AMT: 62000,
      CASH_AMT: 2000,
      CHQ_AMT: 1000,
      KASAR_AMT: 5,
      BILL_OS: 58995,
      VCH_DESC: 'BACK TO MAKER',
    },
    lines: [
      {
        SR_NO: 1,
        IT_CODE: 'GLD',
        IT_NAME: 'GOLD CHAIN',
        ITM_PCS: 1,
        ITM_GWT: 10.5,
        ITM_NWT: 10,
        ITM_TOUCH: 91.6,
        ITM_WEST_PRC: 2,
        ITM_FINE: 9.16,
        ITM_RATE: 6200,
        NET_AMT: 62000,
      },
    ],
    company: { CO_NAME: 'E2E JEWELLERS' },
    party: { AC_ADD1: 'A1', AC_ADD2: 'A2', AC_CITY: 'SURAT', AC_MOBILE: '9800000001' },
    bookName: 'PURC RETURN',
    balances: { opAmt: 1000, clAmt: -57995, opGold: 0, clGold: 9.16, opSilver: 0, clSilver: -1.5 },
  });

  it('prints the PrRtnBill columns in order with the line values and totals', () => {
    expect(html).toContain('<title>PURC RETURN</title>');
    expect(html).toContain(
      '<td class="c">1</td><td>GOLD CHAIN</td><td class="r">1</td><td class="r">10.500</td><td class="r">10.000</td><td class="r">91.60</td><td class="r">2.00</td><td class="r">9.160</td><td class="r">6,200.00</td><td class="r">62,000.00</td>',
    );
    expect(html).toContain('<td>Total :</td>');
    expect(html).not.toContain('class="hsn"');
    expect(html).not.toContain('HSN');
  });

  it('prints Receive Amt, Vch Desc, Kasar, Outstanding and the six balances with Cr/Dr', () => {
    expect(html).toContain('<td>Receive Amt :</td><td class="r">3,000.00</td>');
    expect(html).toContain('<td>Kasar Amt :</td><td class="r">5.00</td>');
    expect(html).toContain('<td>Oustanding Amt :</td><td class="r">58,995.00</td>');
    expect(html).toContain('<b>Vch Desc :</b> BACK TO MAKER');
    expect(html).toContain('Opning Bal : 1,000.00 Cr');
    expect(html).toContain('Closing Bal : 57,995.00 Dr');
    expect(html).toContain('Closing Gold : 9.160 Cr');
    expect(html).toContain('Silver Bal : 1.500 Dr');
    expect(html).toContain('Mo : 9800000001');
    expect(html).toContain('ORIGINAL');
  });
});
