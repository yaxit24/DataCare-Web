import { describe, expect, it } from 'vitest';
import { invoiceHtml } from '../src/modules/sales/invoice.js';
import { salesBillHtml } from '../src/modules/sales/salesBill.js';
import { rateCutBillHtml } from '../src/modules/sales/wholesaleBillLayouts.js';
import { purchaseGstBillHtml } from '../src/modules/purchase/purchasePrint.js';
import { saleInvoiceNo } from '../src/modules/documents/saleSettlement.js';

/** U415-U419: the figures, captions and address lines of the voucher bills, as their .rpt files have them. */
const text = (html: string) =>
  html
    .replace(/<style>[\s\S]*?<\/style>/g, '')
    .replace(/<[^>]*>/g, '|')
    .replace(/\s*\|[\s|]*/g, '|');

const header = {
  ...{ CO_BOOK: 'T1', VCH_NO: '00028', AC_CODE: 'P1', AC_NAME: 'Party One', TAX_PRC: 3 },
  ...{ NET_AMT: 180466, CGST_TAX: 2707, SGST_TAX: 2707, IGST_TAX: 0, TOT_AMT: 185880 },
};
const line = {
  ...{ SR_NO: 1, IT_CODE: 'RNG', IT_NAME: 'Ring', TAG_NO: 'A1', HSN_CODE: '7113', ITM_PCS: 1 },
  ...{ ITM_GWT: 20, ITM_NWT: 19, ITM_RATE: 9000, ITM_AMT: 171000, LBR_AMT: 9466, OTH_AMT: 0 },
  ...{ NET_AMT: 180466, DESIGN_NO: 'DSN9', HM_ID: 'HU1234', ITM_REMARK: 'Print name of ring' },
};
const party = { AC_NAME: 'Party One', AC_ADD1: '1 Road', AC_STATE: 'Gujarat' };
const company = { CO_NAME: 'Demo Jewellers', CO_ADD1: '12 Bazar', CO_CITY: 'Surat' };
const balances = { opAmt: -250000, clAmt: 0 };

describe('SalesBillA4Gst and SalesBillA4', () => {
  const t = text(salesBillHtml(header, [line], { company, party, balances }));

  it('U415: amounts have no thousands separator, and a closing balance of 0 is blank', () => {
    expect(t).toContain('|171000.00|9466.00|180466.00|');
    expect(t).toContain('|Ledger Opening Bal :|250000.00 Dr|');
    expect(t).toContain('|Ledger Closing Bal :|Dr|');
    expect(t).not.toMatch(/\d,\d/);
  });

  it('U416: the captions of the tax heads and the total, and the amount in words, are the file’s', () => {
    expect(t).toContain('|CGST : 1.50% :|2707.00|SGST : 1.50% :|2707.00|Total Amount :|185880.00|');
    expect(t).not.toContain('IGST');
    expect(t).not.toContain('Grand Total');
    expect(t).toContain('RUPEES : ONE LAKHS EIGHTY-FIVE THOUSAND EIGHT HUNDRED EIGHTY ONLY');
    const paise = { ...header, IGST_TAX: 5414.5, CGST_TAX: 0, SGST_TAX: 0, TOT_AMT: 20050000.5 };
    const inter = text(salesBillHtml({ ...paise, DISC_AMT: 100 }, [line], { company, party }));
    expect(inter).toContain('|Discount Amt :|100.00|IGST : 3.00% :|5414.50|Total Amount :|');
    expect(inter).toContain('RUPEES : TWO CRORES FIFTY THOUSAND AND FIFTY PAISA ONLY');
  });

  it('U470: beside the address a GST bill prints the State of the company, and no PAN', () => {
    const co = { ...company, CO_STATE: 'Gujarat', CO_STATE_CODE: '24', CO_PAN_NO: 'ABCDE1234F' };
    const page = text(salesBillHtml(header, [line], { company: co, party, balances }));
    expect(page).toContain('|State :|Gujarat|');
    expect(page).not.toContain('ABCDE1234F');
  });

  it('a total below 0 has no words, as each part of the formula prints above 0 only', () => {
    const minus = text(salesBillHtml({ ...header, TOT_AMT: -500 }, [line], { company, party }));
    expect(minus).toContain('|RUPEES : ONLY|');
  });

  it('U416: SalesBillA4 prints a dash for an Other Charg of 0', () => {
    const a4 = text(salesBillHtml(header, [line], { company, party, a4Labour: true }));
    expect(a4).toContain('|9000.00|9466.00|-|180466.00|');
  });

  it('U417: no Print Name, Design or HUID under the product; the HUID print keeps its HUID', () => {
    expect(t).toContain('|A1 - Ring|7113|');
    expect(t).not.toMatch(/Print name of ring|DSN9|HU1234/);
    expect(text(invoiceHtml(header, [line], { company, party }))).not.toMatch(/DSN9|HU1234/);
    const huid = text(salesBillHtml(header, [line], { company, party, huidLines: true }));
    expect(huid).toContain('|A1 - Ring|HUID: HU1234|');
    expect(huid).not.toMatch(/Print name of ring|DSN9/);
  });

  it('U419: address lines, mobile and GSTIN print with their empty parts', () => {
    expect(t).toContain('|12 Bazar|,|Surat Mo :  Ph :|GSTIN :|');
    expect(t).toContain('|Party One|1 Road ,|,|Mobile :|GSTIN :  State : Gujarat|');
  });
});

it('U419: PurcBillA4Gst and PrRtnBillGst print GSTIN : of a party without a number', () => {
  const t = text(
    purchaseGstBillHtml({
      ...{ file: 'PurcBillA4Gst', header, lines: [line], company, party, bookName: 'Purchase' },
      ...{ bookSrName: 'P1', bookType: 'T', mainBook: 'PURCHASE', balances: {} as any },
    } as any),
  );
  expect(t).toContain('|Mobile :|GSTIN :  State : Gujarat|');
  expect(t).toContain('|Total Amount :|185880.00|');
});

it('U418, U419: RateCutBill prints silver to 3 decimals, a zero balance blank, and every address line', () => {
  const band = { TOT_FINE_CR: 2.5, FINE_RATE: 65000 } as any;
  const t = text(
    rateCutBillHtml({ voucherNo: '3', vchDate: '2026-07-15', acName: 'Party One' }, band, {
      ...{ company, party: { AC_ADD1: '1 Road' } },
      balances: {
        opening: { amount: 0, gold: 0, silver: 99.7 },
        ...{ closing: { amount: 0, gold: 1.5, silver: 0 } },
      },
    }),
  );
  expect(t).toContain('|10 Gm Rate :|65000.00|');
  expect(t).toContain(
    '|Oppning Bal :|Dr|Closing Bal :|Dr|OppningGold :|Dr|Closing Gold :|1.500|Cr|',
  );
  expect(t).toContain('|Oppning Silver :|99.700|Cr|Closing Silver :|Dr|');
  expect(t).toContain('|1 Road ,|,|Mo :|');
  expect(t).toContain('|12 Bazar|,|Surat Mo :  Ph :|');
});

it('U450: a debit balance keeps its minus only where the field of the file does (LeadingMinus)', () => {
  const debit = { amount: 500, gold: -1.5, silver: -20 };
  const t = text(
    rateCutBillHtml({ voucherNo: '3', vchDate: '2026-07-15' }, {} as any, {
      ...{ company, party: {}, balances: { opening: debit, closing: debit } },
    }),
  );
  expect(t).toContain('|Oppning Bal :|500.00|Dr|Closing Bal :|500.00|Dr|');
  expect(t).toContain('|OppningGold :|1.500|Dr|Closing Gold :|1.500|Dr|');
  expect(t).toContain('|Oppning Silver :|20.000|Dr|Closing Silver :|-20.000|Dr|');
});

describe('G388: a book without a series prints the number alone (WEB-CHANGE, decided by the Mac, 1 Jan 2027)', () => {
  it('SalesBillA4 / SalesBillA4Gst Invoice No', () => {
    expect(saleInvoiceNo({ VCH_NO: '00004' }, '')).toBe('00004');
    expect(saleInvoiceNo({ VCH_NO: '00004' }, '  ')).toBe('00004');
    expect(saleInvoiceNo({ VCH_NO: '00004', BILL_NO: 'R1' }, '')).toBe('00004 / Ref No : R1');
    expect(saleInvoiceNo({ VCH_NO: '00004' }, 'T1')).toBe('T1-00004');
    const t = text(
      salesBillHtml({ ...header, VCH_NO: '00004' }, [line], { company, party, bookSrName: '' }),
    );
    expect(t).toContain('|Invoice No|00004|');
    expect(t).not.toContain('-00004');
  });

  it('PurcBillA4Gst / PrRtnBillGst Invoice No', () => {
    const bill = (bookSrName: string, BILL_NO: string) =>
      text(
        purchaseGstBillHtml({
          ...{ file: 'PrRtnBillGst', lines: [line], company, party, bookName: 'Purchase Return' },
          ...{ header: { ...header, VCH_NO: '00013', BILL_NO }, bookSrName, bookType: 'T' },
          ...{ mainBook: 'PURC RETURN', balances: {} as any },
        } as any),
      );
    expect(bill('', 'F1/RTN/001')).toContain('|Invoice No :|00013 / Ref No : F1/RTN/001|');
    expect(bill('', '')).toContain('|Invoice No :|00013|');
    expect(bill('', '')).not.toContain('-00013');
    expect(bill('P1', '')).toContain('|Invoice No :|P1-00013|');
  });
});
