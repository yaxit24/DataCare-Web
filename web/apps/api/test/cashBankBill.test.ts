import { describe, expect, it } from 'vitest';
import { cashBankBillHtml } from '../src/modules/documents/cashBankBill.js';

/**
 * B134 (WP-P1): CashBankBill (web/apps/api/report-specs/CashBankBill.spec.json). `@VchGroup` includes SR_NO, so a
 * two-party receipt prints two receipts, each with its own party, REC_AMT, words and Vch Desc; "Amt Bal :" @OpAmt
 * (> 0 Cr else Dr) and "Net Due Amount :" @ClAmt (< 0 Dr else Cr) are row 1's party balances (TR_CASH.cs:3099-3101).
 * The QA voucher: rows of 1,000.00 and 500.00 from two parties.
 */
describe('B134: a Cash/Bank voucher prints CashBankBill, one receipt per row', () => {
  const rows = [
    {
      SR_NO: 1,
      VCH_NO: '00001',
      VCH_DATE: '2026-07-15',
      AC_CODE: 'P1',
      AC_NAME: 'FIRST PARTY',
      REC_AMT: 1000,
      KASAR_AMT: 2.5,
      IT_DESC: 'ROW ONE',
      CHQ_NO: '',
    },
    {
      SR_NO: 2,
      VCH_NO: '00001',
      VCH_DATE: '2026-07-15',
      AC_CODE: 'P2',
      AC_NAME: 'SECOND PARTY',
      REC_AMT: 500,
      KASAR_AMT: 0,
      IT_DESC: 'ROW TWO',
      CHQ_NO: '',
    },
  ];
  const html = cashBankBillHtml(rows, {
    company: { CO_NAME: 'E2E JEWELLERS' },
    bookName: 'CASH RECEIVED',
    parties: new Map([
      [
        'P1',
        { AC_ADD1: 'MAIN ROAD', AC_ADD2: 'NEAR TEMPLE', AC_CITY: 'SURAT', AC_MOBILE: '9800000001' },
      ],
      ['P2', { AC_MOBILE: '9800000002' }],
    ]),
    balances: { opAmt: -2000, clAmt: -1000 },
  });

  it('titles the book and prints a group per row with its own party and amount', () => {
    expect(html).toContain('<title>CASH RECEIVED</title>');
    expect(html).not.toContain('RECEIPT VOUCHER');
    expect(html.match(/class="cbill"/g)).toHaveLength(2);
    expect(html).toContain('<b>Party Name :</b> FIRST PARTY');
    expect(html).toContain('<b>Party Name :</b> SECOND PARTY');
    expect(html).toContain('<b>Rs :</b> 1,000.00');
    expect(html).toContain('<b>Rs :</b> 500.00');
    expect(html).toContain('Ruppes : ONE THOUSAND');
    expect(html).toContain('Ruppes : FIVE HUNDRED');
    expect(html).toContain('<b>Vch Desc :</b> ROW ONE');
    expect(html).not.toContain('1,502.50');
  });

  it('prints Amt Bal and Net Due Amount with the report Cr/Dr rules', () => {
    expect(html).toContain('<b>Amt Bal :</b> -2,000.00 Dr');
    expect(html).toContain('<b>Net Due Amount :</b> -1,000.00 Dr');
    const credit = cashBankBillHtml([rows[0]], { balances: { opAmt: 300, clAmt: 0 } });
    expect(credit).toContain('<b>Amt Bal :</b> 300.00 Cr');
    expect(credit).toContain('<b>Net Due Amount :</b> 0.00 Cr');
  });

  /** CashBankBill.xml Section6: "Chq No :" (Text2) is suppressed by `{CASH_DATA.CHQ_NO} = ''`; Field10 prints the number. */
  it('prints "Chq No :" only for a receipt that has a cheque number', () => {
    expect(html).not.toContain('Chq No');
    const withChq = cashBankBillHtml([{ ...rows[0], CHQ_NO: '445566' }, rows[1]], {});
    expect(withChq).toContain('<b>Chq No :</b> 445566');
    expect(withChq.match(/Chq No :/g)).toHaveLength(1);
  });

  it('prints the party address formulas, the copy and the signature footer', () => {
    expect(html).toContain('MAIN ROAD , NEAR TEMPLE');
    expect(html).toContain(' , SURAT');
    expect(html).toContain('Mo : 9800000001');
    expect(html).toContain('ORIGINAL');
    expect(cashBankBillHtml(rows, { copy: 'ACCOUNT COPY' })).toContain('ACCOUNT COPY');
    expect(html).toContain('For : E2E JEWELLERS');
    expect(html).toContain('Party signature.');
  });
});
