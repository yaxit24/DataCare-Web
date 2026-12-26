import { describe, expect, it } from 'vitest';
import { assertBalanced } from '../src/modules/posting/posting.js';
import {
  buildSaleReturnLedger,
  buildSaleReturnRojmel,
  type SaleReturnPostingFacts,
} from '../src/modules/sales/saleReturnPosting.js';

/**
 * SaleReturn_Ledr and SaleReturn_RojMel as pure builders (B43, G202). Every expected leg is read from the desktop SQL
 * (Ac_Ledr.cs:1324-1384, Ac_Rojmel.cs:586-608), not from the builder: each leg is a pair with the party first, its type
 * in the key (lines add STR(SR_NO), right-aligned in 10), and the tenders on the column they were paid in.
 */
const facts = (
  header: Record<string, unknown>,
  overrides: Partial<SaleReturnPostingFacts> = {},
): SaleReturnPostingFacts => ({
  key: { CO_CODE: '01', LC_CODE: '01', CO_YEAR: '2024-2025', CO_BOOK: 'SRT', VCH_NO: '00004' },
  vchType: 'SRTN',
  bookName: 'SALES RETURNE',
  bookType: 'F',
  header: {
    AC_CODE: 'CUST',
    AC_NAME: 'Walk-in',
    BILL_NO: '00004',
    HD_VCH_NO: '00041',
    MAIN_USER: 'counter',
    VCH_DATE: '2024-04-10',
    VCH_TIME: '2024-04-10 10:15:00',
    ...header,
  },
  partyMasterName: 'CUSTOMER',
  returned: [
    {
      srNo: 1,
      saleAc: 'GOLDSALE',
      itemName: 'Gold',
      row: { NET_AMT: 12900, IT_CODE: 'G', IT_TYPE: 'G', ITM_PCS: 1, ITM_GWT: 2, ITM_NWT: 2 },
    },
  ],
  issued: [
    {
      srNo: 1,
      saleAc: 'GOLDSALE',
      itemName: 'Gold',
      row: { NET_AMT: 6450, IT_CODE: 'G', IT_TYPE: 'G', ITM_PCS: 1, ITM_GWT: 4, ITM_NWT: 4 },
    },
  ],
  accounts: {
    control: 'CTRL',
    tax: 'GSTOUT',
    dayBookTax: '00085',
    cash: 'CASH',
    slot3: 'RKASAR',
    slot4: 'KASAR',
  },
  ...overrides,
});
const legs = (f: SaleReturnPostingFacts) =>
  buildSaleReturnLedger(f).map((l) => [
    `${String(l.legType).padStart(2, '0')}${l.legLine == null ? '' : `+${l.legLine}`}`,
    l.AC_CODE,
    l.LD_CODE,
    l.DR_AMT,
    l.CR_AMT,
    l.PARTY_AC_CODE,
  ]);

describe('SaleReturn_Ledr (Ac_Ledr.cs:1321-1396)', () => {
  it('the Payment side of an exchange: lines 01/02 and 10/11, refund legs 16/17, 20/21, 24/25, 28/29', () => {
    const f = facts({
      RTN_CHQ_AMT: 1000,
      RTN_CARD_AMT: 500,
      RTN_CASH_AMT: 4900,
      RTN_KASAR_AMT: 50,
      BANK_AC: 'BANK',
      CARD_AC: 'CARDBANK',
    });
    expect(legs(f)).toEqual([
      ['01+1', 'CUST', 'GOLDSALE', 0, 12900, 'CUST'],
      ['02+1', 'GOLDSALE', 'CUST', 12900, 0, ''],
      ['10+1', 'CUST', 'GOLDSALE', 6450, 0, 'CUST'],
      ['11+1', 'GOLDSALE', 'CUST', 0, 6450, ''],
      ['16', 'CUST', 'BANK', 1000, 0, 'CUST'],
      ['17', 'BANK', 'CUST', 0, 1000, ''],
      ['20', 'CUST', 'CARDBANK', 500, 0, 'CUST'],
      ['21', 'CARDBANK', 'CUST', 0, 500, ''],
      ['24', 'CUST', 'CASH', 4900, 0, 'CUST'],
      ['25', 'CASH', 'CUST', 0, 4900, ''],
      ['28', 'CUST', 'RKASAR', 50, 0, 'CUST'],
      ['29', 'RKASAR', 'CUST', 0, 50, ''],
    ]);
    expect(() => assertBalanced(buildSaleReturnLedger(f))).not.toThrow();
  });

  it('the Received side and the tax: 12/13 (no party on 12), 14/15, 18/19, 22/23 and 26/27 on slot 4', () => {
    const f = facts({
      TAX_AMT: 193.5,
      CHQ_AMT: 100,
      CARD_AMT: 200,
      CASH_AMT: 300,
      KASAR_AMT: 4,
      BANK_AC: 'BANK',
      CARD_AC: 'CARDBANK',
    });
    expect(legs(f).slice(4)).toEqual([
      ['12', 'CUST', 'GSTOUT', 0, 193.5, ''],
      ['13', 'GSTOUT', 'CUST', 193.5, 0, ''],
      ['14', 'CUST', 'BANK', 0, 100, 'CUST'],
      ['15', 'BANK', 'CUST', 100, 0, ''],
      ['18', 'CUST', 'CARDBANK', 0, 200, 'CUST'],
      ['19', 'CARDBANK', 'CUST', 200, 0, ''],
      ['22', 'CUST', 'CASH', 0, 300, 'CUST'],
      ['23', 'CASH', 'CUST', 300, 0, ''],
      ['26', 'CUST', 'KASAR', 0, 4, 'CUST'],
      ['27', 'KASAR', 'CUST', 4, 0, ''],
    ]);
  });

  it('copies BILL_NO to the header legs only, and HD_VCH_NO, MAIN_USER and the voucher time to every leg', () => {
    const [line, , , , cash] = buildSaleReturnLedger(facts({ RTN_CASH_AMT: 10 }));
    expect(line).toMatchObject({ BILL_NO: '', HD_VCH_NO: '00041', MAIN_USER: 'counter' });
    expect(cash).toMatchObject({
      BILL_NO: '00004',
      ENTRY_TIME: '2024-04-10 10:15:00',
      IT_TYPE: 'A',
      SIGN: '',
      FINE_WT: 0,
      CHQ_NO: '',
      CLR_DATE: null,
    });
  });
});

describe('SaleReturn_RojMel (Ac_Rojmel.cs:584-613)', () => {
  const rows = (f: SaleReturnPostingFacts) =>
    buildSaleReturnRojmel(f).map((r) => [
      r.LEDR_KEY.slice('01012024-2025SRT00004'.length),
      r.AC_CODE,
      r.LD_CODE,
      r.DR_AMT,
      r.CR_AMT,
      r.SIGN,
      r.AC_NAME,
    ]);
  it('a book that is not a tax invoice: the line taken back Dr and the line given Cr, both SIGN "-"', () => {
    expect(rows(facts({ RTN_BILL_OS: 6450 }))).toEqual([
      ['01', 'CUST', 'CTRL', 0, 6450, '', ''],
      ['02         1', 'GOLDSALE', 'CUST', 12900, 0, '-', 'Walk-in'],
      ['04         1', 'CUST', 'GOLDSALE', 0, 6450, '-', 'Walk-in'],
    ]);
  });
  it('a tax-invoice book: the party Dr RTN_NET_AMT, the kasar and GST rows on the master name, cheque and card', () => {
    const f = facts(
      {
        RTN_NET_AMT: 12900,
        TAX_AMT: 193.5,
        BILL_OS: 20,
        CHQ_AMT: 5,
        RTN_CHQ_AMT: 6,
        CARD_AMT: 7,
        RTN_CARD_AMT: 8,
        KASAR_AMT: 9,
        RTN_KASAR_AMT: 10,
        BANK_AC: 'BANK',
        CARD_AC: 'CARDBANK',
      },
      { bookType: 'T' },
    );
    expect(rows(f)).toEqual([
      ['02', 'CUST', 'CTRL', 12900, 0, '', 'RTN - Walk-in'],
      ['03', 'CUST', 'CTRL', 20, 0, '', ''],
      ['04         1', 'CUST', 'GOLDSALE', 0, 6450, '-', 'Walk-in'],
      ['05', 'BANK', 'CUST', 5, 0, '', ''],
      ['06', 'BANK', 'CUST', 0, 6, '', ''],
      ['07', 'CARDBANK', 'CUST', 7, 0, '', ''],
      ['08', 'CARDBANK', 'CUST', 0, 8, '', ''],
      // '09' KASAR_AMT on slot 3 and '10' RTN_KASAR_AMT on slot 4: the day book has the ledger's slots the other way.
      ['09', 'RKASAR', 'CUST', 9, 0, '', 'KSR - CUSTOMER'],
      ['10', 'KASAR', 'CUST', 0, 10, '', 'KSR - CUSTOMER'],
      ['11', '00085', 'CUST', 193.5, 0, '', 'GST - CUSTOMER'],
    ]);
  });
});
