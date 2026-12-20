import { describe, it, expect } from 'vitest';
import {
  buildPurchaseReturnDayBook,
  buildPurchaseReturnLedger,
  purchaseReturnLedgerResidue,
  type PurchaseReturnPostingFacts,
} from '../src/modules/purchase/purchaseReturnPosting.js';
import { assertVoucherBalanced } from '../src/modules/posting/posting.js';

/**
 * Purc_Rtn_Ledr (Ac_Ledr.cs:481-564) and Purc_Rtn_Rojmel (Ac_Rojmel.cs:763-796), legs worked by hand from the desktop
 * statements (B42). Bill: gold line NET 15000 (metal 14000, labour 900, other 100), silver line NET 8200, a fine-only
 * gold line (ITM_AMT 0, fine 1.5 + other fine 0.25); NET 23200, discount 100, tax 3% of 23100 = 693, TOT 23793;
 * cash 1000, cheque 2000, card 500, kasar 3, BILL_OS 20290.
 */
const header = {
  AC_CODE: 'SUP',
  AC_NAME: 'Typed Name',
  BILL_NO: 'B1',
  VCH_DATE: '2024-06-10',
  VCH_TIME: '2024-06-10 11:12:13',
  HD_VCH_NO: '00007',
  MAIN_USER: 'u1',
  NET_AMT: 23200,
  DISC_AMT: 100,
  TAX_AMT: 693,
  TOT_AMT: 23793,
  LBR_AMT: 900,
  OTH_AMT: 100,
  CASH_AMT: 1000,
  CHQ_AMT: 2000,
  CARD_AMT: 500,
  KASAR_AMT: 3,
  BILL_OS: 20290,
  BANK_AC: 'BANK',
  CARD_AC: 'CARDAC',
  VCH_DESC: 'narration',
};
const lineRow = (over: Record<string, unknown>) => ({
  AC_CODE: 'SUP',
  VCH_DATE: '2024-06-10',
  VCH_TIME: '2024-06-10 11:12:13',
  HD_VCH_NO: '00007',
  MAIN_USER: 'u1',
  ...over,
});
const facts = (over: Partial<PurchaseReturnPostingFacts> = {}): PurchaseReturnPostingFacts => ({
  key: { CO_CODE: '01', LC_CODE: '01', CO_YEAR: '2024-2025', CO_BOOK: 'PRT', VCH_NO: '00004' },
  vchType: 'PRTN',
  bookName: 'PURC RETURN',
  itmType: 'A',
  header,
  lines: [
    {
      srNo: 1,
      purcAc: 'PURAC',
      itemName: 'Gold',
      row: lineRow({
        IT_CODE: 'G',
        IT_TYPE: 'G',
        ITM_PCS: 1,
        ITM_GWT: 2.5,
        ITM_NWT: 2.5,
        ITM_RATE: 5600,
        ITM_AMT: 14000,
        LBR_RATE: 360,
        LBR_AMT: 900,
        OTH_AMT: 100,
        NET_AMT: 15000,
        ITM_FINE: 2.5,
      }),
    },
    {
      srNo: 2,
      purcAc: 'SILAC',
      itemName: 'Silver',
      row: lineRow({ IT_CODE: 'S', IT_TYPE: 'S', ITM_AMT: 8200, NET_AMT: 8200, ITM_FINE: 100 }),
    },
    {
      srNo: 3,
      purcAc: 'PURAC',
      itemName: 'Gold',
      row: lineRow({
        IT_CODE: 'G',
        IT_TYPE: 'G',
        ITM_PCS: 1,
        ITM_GWT: 2,
        ITM_NWT: 1.9,
        ITM_TOUCH: 80,
        ITM_WEST_PRC: 2,
        ITM_AMT: 0,
        NET_AMT: 0,
        ITM_FINE: 1.5,
        ITM_OTH_FINE: 0.25,
      }),
    },
  ],
  partyMasterName: 'Master Name',
  purchaseWithLabour: true,
  tradeFine: false,
  accounts: {
    slot1: 'CTRL',
    slot2: 'CASH',
    slot3: 'KASAR',
    slot4: 'LABOUR',
    slot5: 'DISCOUNT',
    tax: 'GSTIN',
    tcs: null,
  },
  ...over,
});
const tail = (l: Record<string, unknown>) =>
  typeof l.legKeySuffix === 'string' ? l.legKeySuffix : String(l.legType).padStart(2, '0');
const brief = (lines: Record<string, unknown>[]) =>
  lines.map((l) => [tail(l), l.AC_CODE, l.LD_CODE, l.CR_AMT, l.DR_AMT]);
const STR = (n: number) => String(n).padStart(10, ' ');

describe('Purc_Rtn_Ledr (B42)', () => {
  it("an ITM_TYPE 'A' book: party 01, one leg per line STR(SR_NO)+10, tax 14, tender pairs 16-23, fine 26", () => {
    const legs = buildPurchaseReturnLedger(facts()) as Record<string, unknown>[];
    expect(brief(legs)).toEqual([
      ['01', 'SUP', 'CTRL', 0, 23793],
      [`${STR(1)}10`, 'PURAC', 'SUP', 15000, 0],
      [`${STR(2)}10`, 'SILAC', 'SUP', 8200, 0],
      ['14', 'GSTIN', 'SUP', 693, 0],
      ['16', 'SUP', 'BANK', 2000, 0],
      ['17', 'BANK', 'SUP', 0, 2000],
      ['18', 'SUP', 'CARDAC', 500, 0],
      ['19', 'CARDAC', 'SUP', 0, 500],
      ['20', 'SUP', 'CASH', 1000, 0],
      ['21', 'CASH', 'SUP', 0, 1000],
      ['22', 'SUP', 'KASAR', 3, 0],
      ['23', 'KASAR', 'SUP', 0, 3],
      [`${STR(3)}26`, 'SUP', 'PURAC', 0, 0],
    ]);
    // Columns the statements select (Ac_Ledr.cs:485, :518, :544-546, :556).
    const [party, gold] = legs;
    expect(party).toMatchObject({
      BILL_NO: 'B1',
      PARTY_AC_CODE: 'SUP',
      LDR_NAME: 'Typed Name',
      HD_VCH_NO: '00007',
      MAIN_USER: 'u1',
      ENTRY_TIME: '2024-06-10 11:12:13',
      IT_TYPE: 'A',
      SIGN: '',
      FINE_WT: 0,
      CLR_DATE: null,
    });
    expect(gold).toMatchObject({
      BILL_NO: '',
      PARTY_AC_CODE: '',
      LDR_NAME: '',
      HD_VCH_NO: '00007',
    });
    expect(legs.find((l) => l.legType === 16)).toMatchObject({ PARTY_AC_CODE: 'SUP' });
    expect(legs.find((l) => l.legType === 21)).toMatchObject({
      LDR_NAME: 'Typed Name',
      PARTY_AC_CODE: '',
    });
    expect(legs.at(-1)).toMatchObject({
      IT_TYPE: 'G',
      SIGN: '-',
      FINE_WT: 1.75,
      PARTY_AC_CODE: 'SUP',
      BILL_NO: '',
    });
  });

  it('posts no discount leg: the voucher is short by the discount, as on the desktop', () => {
    const legs = buildPurchaseReturnLedger(facts());
    const residue = purchaseReturnLedgerResidue({
      total: 23793,
      tax: 693,
      itemCredit: 23200,
      discount: 100,
    });
    expect(residue.amount).toBe(-100);
    expect(() => assertVoucherBalanced(legs, residue)).not.toThrow();
    expect(() => assertVoucherBalanced(legs)).toThrow();
  });

  it('another book with PURC_WITH_LBR Y posts PR_DATA.NET_AMT to slot 1 (leg 11)', () => {
    const legs = buildPurchaseReturnLedger(facts({ itmType: 'G' }));
    expect(brief(legs).slice(0, 3)).toEqual([
      ['01', 'SUP', 'CTRL', 0, 23793],
      ['11', 'CTRL', 'SUP', 23200, 0],
      ['14', 'GSTIN', 'SUP', 693, 0],
    ]);
    expect(legs[1]).toMatchObject({ BILL_NO: 'B1' });
  });

  it('another book with PURC_WITH_LBR N splits labour and other to slot 4 (legs 12, 13)', () => {
    const legs = buildPurchaseReturnLedger(facts({ itmType: '', purchaseWithLabour: false }));
    expect(brief(legs).slice(1, 3)).toEqual([
      ['12', 'CTRL', 'SUP', 22200, 0],
      ['13', 'LABOUR', 'SUP', 1000, 0],
    ]);
  });

  it('TRAD_FINE Y mirrors the fine leg as STR(SR_NO)+27 (Ac_Ledr.cs:558-561)', () => {
    const legs = buildPurchaseReturnLedger(facts({ tradeFine: true })) as Record<string, unknown>[];
    expect(legs.at(-1)).toMatchObject({
      legKeySuffix: `${STR(3)}27`,
      AC_CODE: 'PURAC',
      LD_CODE: 'SUP',
      SIGN: '+',
      FINE_WT: 1.75,
      IT_TYPE: 'G',
      PARTY_AC_CODE: '',
    });
  });

  it('a typed round-off posts leg 24 on slot 3, Cr when positive and Dr when negative', () => {
    const up = buildPurchaseReturnLedger(facts({ header: { ...header, ROF_AMT: 0.4 } }));
    expect(brief(up).find((l) => l[0] === '24')).toEqual(['24', 'KASAR', 'SUP', 0.4, 0]);
    const down = buildPurchaseReturnLedger(facts({ header: { ...header, ROF_AMT: -0.4 } }));
    expect(brief(down).find((l) => l[0] === '24')).toEqual(['24', 'KASAR', 'SUP', 0, 0.4]);
  });

  it('refuses a rate-unfixed return (the UAE legs 02-09 and 25 are not posted)', () => {
    expect(() =>
      buildPurchaseReturnLedger(facts({ header: { ...header, RATE_UNFIX: 'Y' } })),
    ).toThrow(/RATE_UNFIX/);
  });
});

describe('Purc_Rtn_Rojmel (B42)', () => {
  const rows = (f: PurchaseReturnPostingFacts) =>
    buildPurchaseReturnDayBook(f).map((r) => [
      String(r.LEDR_KEY).slice(21),
      r.AC_CODE,
      r.LD_CODE,
      r.CR_AMT,
      r.DR_AMT,
      r.AC_NAME,
    ]);
  it('PURC_WITH_LBR Y: 01 per line with ITM+LBR+OTH, then 03, 05, 06, 07, 08, 09, 11', () => {
    expect(rows(facts())).toEqual([
      [`01${STR(1)}`, 'PURAC', 'SUP', 15000, 0, 'Typed Name'],
      [`01${STR(2)}`, 'SILAC', 'SUP', 8200, 0, 'Typed Name'],
      ['03', 'GSTIN', 'SUP', 693, 0, ''],
      ['05', 'SUP', 'CTRL', 0, 20290, 'Typed Name'],
      ['06', 'BANK', 'SUP', 0, 2000, ''],
      ['07', 'CARDAC', 'SUP', 0, 500, ''],
      ['08', 'KASAR', 'SUP', 0, 3, 'KSR - Typed Name'],
      ['09', 'DISCOUNT', 'SUP', 0, 100, 'DISC - Typed Name'],
      [`11${STR(3)}`, 'SUP', 'PURAC', 0, 0, 'Master Name'],
    ]);
    const day = buildPurchaseReturnDayBook(facts());
    expect(day[0]).toMatchObject({
      IT_TYPE: 'G',
      SIGN: '+',
      ITM_PCS: 1,
      ITM_GWT: 2.5,
      ITM_NWT: 2.5,
      ITM_TOUCH: 0,
      ITM_WEST: 0,
      ITM_FINE: 0,
      ITM_RATE: 5600,
      ITM_AMT: 14000,
      LBR_RATE: 360,
      LBR_AMT: 900,
      OTH_AMT: 100,
      NET_AMT: 15000,
      IT_DESC: 'Gold',
      IT_CODE: 'G',
    });
    expect(day[2]).toMatchObject({ IT_DESC: 'narration', IT_TYPE: 'A', SIGN: '' });
    expect(day.at(-1)).toMatchObject({
      IT_TYPE: 'G',
      SIGN: '-',
      ITM_TOUCH: 80,
      ITM_WEST: 2,
      ITM_FINE: 1.75,
      IT_DESC: 'Gold',
    });
  });
  it("PURC_WITH_LBR N: 01 carries ITM_AMT only with AC_NAME '', and 02 puts labour + other on slot 4", () => {
    expect(rows(facts({ purchaseWithLabour: false })).slice(0, 3)).toEqual([
      [`01${STR(1)}`, 'PURAC', 'SUP', 14000, 0, ''],
      [`01${STR(2)}`, 'SILAC', 'SUP', 8200, 0, ''],
      ['02', 'LABOUR', 'SUP', 1000, 0, ''],
    ]);
  });
});
