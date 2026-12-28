import { describe, expect, it } from 'vitest';
import { contraVoucherHtml, fineJvVoucherHtml } from '../src/modules/finance/contraVoucher.js';

/**
 * B135 (WP-P1): ContraBill (web/apps/api/report-specs/ContraBill.spec.json). Column heads Party Name, Cr Amount,
 * Dr Amount; one record per CONTRA_DATA row with its IT_DESC under it; title BOOK_NAME; no serial, totals, words or
 * declaration; footer 'For : ' + CO_NAME, 'Party signature.' and 'signature.'.
 */
describe('B135: Contra prints as ContraBill', () => {
  const rows = [
    {
      VCH_NO: '00003',
      VCH_DATE: '2026-07-15',
      AC_CODE: 'CASH',
      RESOLVED_NAME: 'CASH ON HAND',
      CR_AMT: 777,
      DR_AMT: 0,
      IT_DESC: 'TO BANK',
      LDR_TYPE: '1',
    },
    {
      VCH_NO: '00003',
      VCH_DATE: '2026-07-15',
      AC_CODE: 'BANK',
      RESOLVED_NAME: 'BANK A/C',
      CR_AMT: 0,
      DR_AMT: 777,
      IT_DESC: '',
      LDR_TYPE: '0',
    },
  ];
  const html = contraVoucherHtml(rows, {
    company: { CO_NAME: 'E2E JEWELLERS' },
    bookName: 'CONTRA ENTRY',
  });

  it('prints Party Name, Cr Amount, Dr Amount in that order, a record per row, the narration under it', () => {
    expect(html).toContain(
      '<th style="width:56%">Party Name</th><th class="r">Cr Amount</th><th class="r">Dr Amount</th>',
    );
    expect(html).toContain(
      '<tr><td>CASH ON HAND</td><td class="r">777.00</td><td class="r"></td></tr>',
    );
    expect(html).toContain(
      '<tr><td>BANK A/C</td><td class="r"></td><td class="r">777.00</td></tr>',
    );
    expect(html.indexOf('CASH ON HAND')).toBeLessThan(html.indexOf('TO BANK'));
    expect(html.indexOf('TO BANK')).toBeLessThan(html.indexOf('BANK A/C</td>'));
  });

  it('titles the book, and prints no total, words, serial or declaration', () => {
    expect(html).toContain('<title>CONTRA ENTRY</title>');
    expect(html).toContain('ORIGINAL');
    for (const text of [
      'Total',
      'Amount in words',
      '<th>Sr</th>',
      'E.&amp;O.E',
      'Authorised Signatory',
    ])
      expect(html).not.toContain(text);
  });

  it('U470, U471: the file’s address lines and no tax numbers; no separator; a zero side of a Fine JV is blank', () => {
    const company = {
      ...{ CO_NAME: 'E2E JEWELLERS', CO_ADD1: '12 Bazar', CO_CITY: 'Surat', CO_PIN: '395003' },
      ...{ CO_GST_NO: '24ABCDE1234F1Z5', CO_PAN_NO: 'ABCDE1234F', CO_STATE: 'Gujarat' },
    };
    const contra = contraVoucherHtml([{ ...rows[0], CR_AMT: 123456.5 }], { company });
    expect(contra).toContain('<td class="r">123456.50</td><td class="r"></td>');
    const fine = fineJvVoucherHtml([{ RESOLVED_NAME: 'P1', CR_FINE: 1.5, DR_FINE: 0 }], {
      company,
    });
    expect(fine).toContain('<td class="r">1.500</td><td class="r"></td>');
    for (const page of [contra, fine]) {
      expect(page).toContain('12 Bazar<br/> , <br/>Surat Mo :  Ph : <');
      expect(page).not.toMatch(/24ABCDE1234F1Z5|ABCDE1234F|Gujarat|395003/);
    }
  });

  it('ends with For : company, Party signature. and signature.', () => {
    expect(html).toContain('For : E2E JEWELLERS');
    expect(html).toContain('Party signature.');
    expect(html).toContain('<div>signature.</div>');
  });
});
