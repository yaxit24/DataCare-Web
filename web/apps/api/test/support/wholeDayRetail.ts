import { expect } from 'vitest';
import type { DayBooks, Entry, Leg, Move } from './wholeDayBooks.js';
import type { Json, Shop } from './wholeDay.js';

/**
 * Day 1 of the shop: one retail day over the Lite menus, on 30 March 2026. Every figure is worked out here from the
 * desktop's rules (NextDm sources, named beside each voucher), not taken from the program under test.
 *
 * The shop rounds item amounts to the rupee (TR_SALE.cs:10788-10799), so all bills below come out whole and no round-off
 * leg is due. Gold is 72000 (24k), ornaments 6600 a gram; purchases are priced on fine (CO_SET.PR_AMT_TYPE F).
 */
export const DAY1 = '2026-03-30';
export const YEAR = '2025-2026';
export const PERIOD1 = { from: '2025-04-01', to: DAY1 };
const TAX = { taxRatePct: 3, taxCode: '10', interState: false };

export interface Step {
  name: string;
  run: () => Promise<void>;
}

/** Sales_Ledr (Ac_Ledr.cs:61-169) and Sale_Stk (Ac_Stock.cs:108-114) of a bill in book SL. */
export function saleEntry(
  party: string,
  bill: { net: number; tax: number },
  stock: Move[],
  paid: { cash?: number; card?: number; upi?: number; oldGold?: number } = {},
): Entry {
  const pair = (amount: number | undefined, book: string): Leg[] =>
    amount
      ? [
          [party, book, -amount],
          [book, party, amount],
        ]
      : [];
  return {
    legs: [
      [party, '00003', bill.net + bill.tax], // 01, :62
      ['00003', party, -bill.net], // 07, :90
      ...(bill.tax ? [['GST', party, -bill.tax] as Leg] : []), // 09, :94
      ...pair(paid.card, 'BANK'), // 17/18, :120-122
      ...pair(paid.oldGold, 'OLDGOLD'), // 23/24, :135-137
      ...pair(paid.cash, 'CASH'), // 25/26, :139-141
      ...pair(paid.upi, 'BANK'), // 36/37, :161-163
    ],
    stock,
    sale: { ...bill, total: bill.net + bill.tax },
    gst: ['S', '+', bill.net, bill.tax], // Sales_GST, Ac_Tax.cs:92
  };
}

/** The tag cells the Sales grid fills on a scan (TR_SALE.cs:12390-12410); Lite leaves the hidden touch blank (:9148-9172). */
const TAG = {
  DAY1: { tagNo: 'DAY1', vchSrno: 3, pcs: 1, grossWt: 5.5, netWt: 5 },
  DAY2: { tagNo: 'DAY2', vchSrno: 4, pcs: 1, grossWt: 6.5, netWt: 6 },
  DAY3: { tagNo: 'DAY3', vchSrno: 5, pcs: 1, grossWt: 7.5, netWt: 7 },
};

/** Bill 1: tag DAY1, 5 g x 6600 + 5 g x 500 labour = 35500, GST 1065; old gold 2 g at 80 = 1.6 fine x 6000 = 9600. */
export const bill1 = {
  body: (extra: Json = {}) => ({
    coBook: 'SL',
    acCode: 'CUST2',
    vchDate: DAY1,
    ...TAX,
    lines: [
      {
        itCode: 'ORG',
        ...TAG.DAY1,
        rate: 6600,
        labourType: 'per_gram',
        labourRate: 500,
        huid: 'HUIDT1',
      },
    ],
    // SL is a tax-invoice book: its Old Gold row opens Gold URD Purchase 043 (TR_SALE.cs:18756-18842).
    linkedOldPurchase: {
      gold: {
        taxRatePct: 0,
        lines: [{ itCode: 'OG', netWt: 2, grossWt: 2, touch: 80, rate: 6000 }],
      },
    },
    cashAmt: 5000,
    cardAmt: 3000,
    cardAc: 'BANK',
    upiAmt: 2000,
    upiRows: [{ acCode: 'BANK', upiId: 'U1', amount: 2000 }],
    ...extra,
  }),
  entry: (): Entry => ({
    ...saleEntry(
      'CUST2',
      { net: 35500, tax: 1065 },
      [
        // The Lite grid hides Touch, West and Ghat, so the fine sold is the net weight (TR_SALE.cs:10576-10587).
        ['ORG', 'DAY1', 3, '-', 1, 5.5, 5, 5, 'S'],
      ],
      { cash: 5000, card: 3000, upi: 2000 },
    ),
    // Sales_Rojmel 02, 03, 05, 17, 24 (Ac_Rojmel.cs:49-106). Outstanding 36565 - 9600 - 5000 - 3000 - 2000 = 16965.
    dayBook: [
      ['00003', 'CUST2', -35500],
      ['CUST2', '00003', 16965],
      ['GST', 'CUST2', -1065],
      ['BANK', 'CUST2', 3000],
      ['BANK', 'CUST2', 2000],
    ],
  }),
  /**
   * The old gold as its own purchase: Purc_Ledr 01 and 10 with slot 1 of book 043 (Ac_Ledr.cs:377, :419). URD, so without
   * tax and tax code (TR_PURC.cs:11657), and without a code no TAX_DATA row (Ac_Tax.cs:122-126, C.SR_NO 1 to 3).
   */
  oldGold: (): Entry => ({
    legs: [
      ['CUST2', 'OLDGOLD', -9600],
      ['OLDGOLD', 'CUST2', 9600],
    ],
    stock: [['OG', 'N', 0, '+', 0, 2, 2, 1.6, 'P']], // Purc_Stk, Ac_Stock.cs:131
    purchase: { net: 9600, tax: 0, total: 9600 },
    // Purc_Rojmel 02 (Ac_Rojmel.cs:124); the party's row 13 is only for a purchase without a sale (:156).
    dayBook: [['OLDGOLD', 'CUST2', 9600]],
  }),
};
/** Saves bill 1 with its old gold purchase and enters both; gives the bill's number. */
export async function enterBill1(shop: Shop, books: DayBooks): Promise<string> {
  const r = await shop.ok('POST', '/sales', bill1.body());
  const no = String(r.vchNo).padStart(5, '0');
  books.set(`SL/${no}`, bill1.entry());
  books.set(`043/${String(r.linkedOldPurchases[0].vchNo).padStart(5, '0')}`, bill1.oldGold());
  return no;
}
/** The linked purchase goes with the bill (TR_SALE.cs:16159-16175). */
export function dropOldGold(books: DayBooks) {
  for (const key of [...books.entries.keys()])
    if (key.includes(' 043/')) books.drop(key.split(' ')[1]!);
}

/** Bill 2: 8 g loose x 6600 = 52800, GST 1584, against order 1 with its advance of 20000, 30000 cash, 4384 on credit. */
export const bill2 = {
  body: (extra: Json = {}) => ({
    coBook: 'SL',
    acCode: 'CUST1',
    vchDate: DAY1,
    ...TAX,
    lines: [{ itCode: 'ORG', pcs: 1, grossWt: 8, netWt: 8, rate: 6600 }],
    orders: [{ ordNo: '00001', ordBook: 'SOR', amount: 20000 }],
    cashAmt: 30000,
    ...extra,
  }),
  entry: (): Entry => ({
    // The order's advance is on the party already: legs 21/22 are for account 00020 only (Ac_Ledr.cs:131-133).
    ...saleEntry('CUST1', { net: 52800, tax: 1584 }, [['ORG', 'N', 0, '-', 1, 8, 8, 8, 'S']], {
      cash: 30000,
    }),
    advance: [[`${YEAR} SOR/00001`, -20000]],
  }),
};

/** Bill 3: tag DAY3 out on approval 1, 7 g x 6600 = 46200, GST 1386, all on credit. */
export const bill3 = {
  body: (extra: Json = {}) => ({
    coBook: 'SL',
    acCode: 'CUST2',
    vchDate: DAY1,
    ...TAX,
    issueNo: '00001',
    issueYear: YEAR,
    issueBook: 'TUR',
    lines: [
      {
        itCode: 'ORG',
        ...TAG.DAY3,
        rate: 6600,
        huid: 'HUIDT3',
        isuNo: '00001',
        isuYrcd: YEAR,
        isuDbcd: 'TUR',
        isuSrno: 2,
      },
    ],
    ...extra,
  }),
  entry: (): Entry => ({
    ...saleEntry('CUST2', { net: 46200, tax: 1386 }, [
      ['ORG', 'DAY3', 5, '-', 1, 7.5, 7, 7, 'S'],
      // The piece comes back from the approval and is sold in one voucher (Ac_Stock.cs:112).
      ['ORG', 'DAY3', 5, '+', 1, 7.5, 7, 7, 'I'],
    ]),
    approvalBack: ['DAY3'],
  }),
};

export const purchase1 = {
  body: (extra: Json = {}) => ({
    coBook: 'PR',
    vchDate: DAY1,
    acCode: 'SUPP1',
    billNo: 'B-1',
    ...TAX,
    cashAmt: 10000,
    lines: [
      {
        itCode: 'ORG',
        pcs: 2,
        grossWt: 20.5,
        netWt: 20,
        touch: 92,
        rate: 6000,
        labourType: 'per_gram',
        labourRate: 100,
        withStock: 'N',
        tags: [
          { pcs: 1, grossWt: 10.5, netWt: 10, huid: 'HUIDP1' },
          { pcs: 1, grossWt: 10, netWt: 10, huid: 'HUIDP2' },
        ],
      },
      { itCode: 'ORG', pcs: 5, grossWt: 50, netWt: 50, touch: 92, rate: 6000, withStock: 'Y' },
    ],
    ...extra,
  }),
  // 20 g x 92 = 18.4 fine x 6000 = 110400 + 20 g x 100 = 112400; 50 g x 92 = 46 x 6000 = 276000 (TR_PURC.cs:7167-7192).
  // Net 388400, GST 11652, total 400052.
  entry: (): Entry => ({
    legs: [
      ['SUPP1', '00008', -400052], // 01, Ac_Ledr.cs:377
      ['00008', 'SUPP1', 112400], // 08 for each line, :410
      ['00008', 'SUPP1', 276000],
      ['GSTINPUT', 'SUPP1', 11652], // 12, :431
      ['SUPP1', 'CASH', 10000], // 22/23, :452-454
      ['CASH', 'SUPP1', -10000],
    ],
    stock: [
      // The line with stock Y goes in loose (Ac_Stock.cs:131), the other as its tags (:133), whose hidden touch is
      // blank on Lite: fine = net (desktop-adaptations.md, Purchase tag grid).
      ['ORG', 'N', 0, '+', 5, 50, 50, 46, 'P'],
      ['ORG', 'ORG100001', 1, '+', 1, 10.5, 10, 10, 'P'],
      ['ORG', 'ORG100002', 2, '+', 1, 10, 10, 10, 'P'],
    ],
    purchase: { net: 388400, tax: 11652, total: 400052 },
    gst: ['P', '-', 388400, 11652],
  }),
};

/** 10 g of the loose line of purchase 1 go back with their GST. */
export const debitNoteBody = () => ({
  coBook: '348',
  acCode: 'SUPP1',
  vchDate: DAY1,
  origVchNo: '00001',
  origBook: 'PR',
  origYear: YEAR,
  ...TAX,
  lines: [{ itCode: 'ORG', pcs: 1, grossWt: 10, netWt: 10, touch: 92, rate: 6000 }],
});
/** 10 g x 92 = 9.2 fine x 6000 = 55200, GST 1656, total 56856. */
export const debitNoteEntry = (): Entry => ({
  legs: [
    ['SUPP1', '00008', 56856], // Purc_Rtn_Ledr 01, Ac_Ledr.cs:485
    ['00008', 'SUPP1', -55200], // 11, :522
    ['GSTINPUT', 'SUPP1', -1656], // 15, :534
  ],
  stock: [['ORG', 'N', 0, '-', 1, 10, 10, 9.2, 'O']], // Ac_Stock.cs:322
  purchase: { net: 55200, tax: 1656, total: 56856 },
  gst: ['P', '+', 55200, 1656], // Purc_Rtn_GST, Ac_Tax.cs:241
});

const cancel = {
  party: (ac: string, contra: string, amount: number): Leg[] => [
    [ac, contra, amount],
    [contra, ac, -amount],
  ],
};

export async function addParties(shop: Shop) {
  await shop.exec(
    // As the Party screen saves a party: the defaulter box is Y or N, never empty (partyMaster.ts PARTY_FLAGS).
    `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GST_TYPE","AC_GR","DEFAULTER_AC")
     VALUES ($1,'01','01','CUST1','Retail One','L','20','N'),($1,'01','01','CUST2','Retail Two','L','20','N'),
            ($1,'01','01','SUPP1','Supplier One','L','05','N'),($1,'01','01','WHOL1','Wholesaler','L','20','N'),
            ($1,'01','01','CAPTL','Capital','L','01','N')`,
  );
}

/** The steps of the day in order. Each writes its voucher through the API and enters what it must leave. */
export function retailDay(shop: Shop, books: DayBooks): Step[] {
  const vch = (r: Json) => String(r.vchNo ?? r.voucherNo).padStart(5, '0');
  const openings: [string, number][] = [
    ['CASH', 200000],
    ['BANK', 500000],
    ['CUST1', 25000],
    ['SUPP1', -100000],
    ['CAPTL', -625000],
  ];
  const itemOpening = async (type: 'G' | 'S', row: Json) => {
    const sheet = await shop.ok('GET', `/stock/item-opening/type/${type}`);
    await shop.ok('PUT', `/stock/item-opening/type/${type}`, {
      expectedVersion: sheet.version,
      rows: [row],
    });
  };
  return [
    {
      name: 'Party Opening: cash, bank, a customer, a supplier and the capital',
      run: async () => {
        for (const [acCode, amount] of openings)
          await shop.ok('POST', '/ac-opbl', {
            acCode,
            amount: Math.abs(amount),
            sign: amount > 0 ? 'D' : 'C',
          });
        // AcOp_Ledr (Ac_Ledr.cs:9-15): one leg for each account, contra 00000.
        books.set('000/00000', { legs: openings.map(([ac, amount]) => [ac, '00000', amount]) });
      },
    },
    {
      name: 'Item Opening: 100 g gold and 500 g silver ornaments; the rate of the day',
      run: async () => {
        await itemOpening('G', {
          itCode: 'ORG',
          pcs: 10,
          grossWt: 105,
          netWt: 100,
          touch: 92,
          fineWt: 92,
        });
        await itemOpening('S', {
          itCode: 'ORS',
          pcs: 10,
          grossWt: 500,
          netWt: 500,
          touch: 80,
          fineWt: 400,
        });
        await shop.ok('POST', '/daily-rate', {
          date: DAY1,
          goldRate: 72000,
          silverRate: 900,
          rows: [{ grCode: 'GO', rate: 66000 }],
        });
        // Itm_Opbl_Stk (Ac_Stock.cs:15).
        books.set('000/G', { stock: [['ORG', 'N', 0, '+', 10, 105, 100, 92, 'P']] });
        books.set('000/S', { stock: [['ORS', 'N', 0, '+', 10, 500, 500, 400, 'P']] });
      },
    },
    {
      name: 'Purchase with GST, part cash: one line as two tags, one loose',
      run: async () => {
        expect(vch(await shop.ok('POST', '/purchases', purchase1.body()))).toBe('00001');
        books.set('PR/00001', purchase1.entry());
      },
    },
    {
      name: 'Tag Opening of four tags',
      run: async () => {
        const weights = [5, 6, 7, 8];
        await shop.ok('POST', '/stock/tag-opening', {
          coBook: 'TOP',
          vchDate: DAY1,
          lines: weights.map((netWt, i) => ({
            tagNo: `DAY${i + 1}`,
            itCode: 'ORG',
            pcs: 1,
            grossWt: netWt + 0.5,
            netWt,
            lessWt: 0.5,
            touch: 92,
            hallmarkId: `HUIDT${i + 1}`,
          })),
        });
        // Fine = net x 92 % (TR_TAG_OPBL.cs:6480-6568); Tag_Opbl_Stk (Ac_Stock.cs:28).
        books.set('TOP/00001', {
          stock: [
            ['ORG', 'DAY1', 3, '+', 1, 5.5, 5, 4.6, 'P'],
            ['ORG', 'DAY2', 4, '+', 1, 6.5, 6, 5.52, 'P'],
            ['ORG', 'DAY3', 5, '+', 1, 7.5, 7, 6.44, 'P'],
            ['ORG', 'DAY4', 6, '+', 1, 8.5, 8, 7.36, 'P'],
          ],
        });
      },
    },
    {
      name: 'Sales Order of 8 g with an advance of 20000 in cash',
      run: async () => {
        await shop.ok(
          'POST',
          '/sales-orders?coBook=SOR',
          orderBody('CUST1', 'Retail One', 8, 20000),
        );
        books.set('SOR/00001', orderEntry('SOR/00001', 'CUST1', 20000));
      },
    },
    {
      name: 'Sale of a tag with old gold, cash, card, UPI and the rest on credit',
      run: async () => {
        expect(await enterBill1(shop, books)).toBe('00001');
      },
    },
    {
      name: 'Sale of loose goods against the order',
      run: async () => {
        expect(vch(await shop.ok('POST', '/sales', bill2.body()))).toBe('00002');
        books.set('SL/00002', bill2.entry());
      },
    },
    {
      name: 'Approval Isu of two tags',
      run: async () => {
        await shop.ok('POST', '/tour/issue', approvalBody());
        books.set('TUR/00001', {
          // Apr_Isu_Stk (Ac_Stock.cs:66).
          stock: [
            ['ORG', 'DAY2', 4, '-', 1, 6.5, 6, 5.52, 'O'],
            ['ORG', 'DAY3', 5, '-', 1, 7.5, 7, 6.44, 'O'],
          ],
          approvalOut: ['DAY2', 'DAY3'],
        });
      },
    },
    {
      name: 'Approval Rtn of one of them',
      run: async () => {
        await shop.ok('POST', '/tour/return', approvalReturnBody());
        books.set('TRR/00001', approvalReturnEntry());
      },
    },
    {
      name: 'Sale of the tag still out on approval',
      run: async () => {
        expect(vch(await shop.ok('POST', '/sales', bill3.body()))).toBe('00003');
        books.set('SL/00003', bill3.entry());
      },
    },
    {
      name: 'Sales Return of bill 1 as a Credit Note',
      run: async () => {
        await shop.ok('POST', '/sales-returns', creditNoteBody());
        books.set('346/00001', creditNoteEntry(7));
      },
    },
    {
      name: 'Purchase Return of a purchased tag',
      run: async () => {
        await shop.ok('POST', '/purchase-returns', {
          coBook: 'PRT',
          acCode: 'SUPP1',
          vchDate: DAY1,
          origVchNo: '00001',
          origBook: 'PR',
          origYear: YEAR,
          // The return book is no tax book (type F), so the form proposes no tax (TR_KR_ISU.cs:4505).
          taxRatePct: 0,
          interState: false,
          lines: [
            // The pick takes net, touch and fine from the tag's karigar columns (TR_KR_ISU.cs:3420-3427): 10 g, 0, 10.
            {
              itCode: 'ORG',
              tagNo: 'ORG100002',
              vchSrno: 2,
              pcs: 1,
              grossWt: 10,
              netWt: 10,
              touch: 0,
              rate: 6000,
            },
          ],
        });
        books.set('PRT/00001', {
          // Purc_Rtn_Ledr 01 and 11 (Ac_Ledr.cs:485, :522): 10 fine x 6000 (TR_KR_ISU.cs:3956-3958).
          legs: cancel.party('SUPP1', '00008', 60000),
          stock: [['ORG', 'ORG100002', 2, '-', 1, 10, 10, 10, 'O']], // Ac_Stock.cs:322
          purchase: { net: 60000, tax: 0, total: 60000 },
        });
      },
    },
    {
      name: 'Purchase Return with GST as a Debit Note, its book put in use first',
      run: async () => {
        // The installer's Debit Note book is out of use (MS_UPDATE.cs:27493): the operator sets Cur In Use in Books.
        const book = await shop.ok('GET', '/masters/books-master/348');
        expect(book).toMatchObject({ name: 'Debit Note', bookType: 'T', curUse: 'N' });
        await shop.ok('PUT', '/masters/books-master/348', {
          ...book,
          curUse: 'Y',
          expectedVersion: book.version,
        });
        await shop.ok('POST', '/purchase-returns', debitNoteBody());
        books.set('348/00001', debitNoteEntry());
      },
    },
    {
      name: 'Cash Received 5000 with a kasar of 10',
      run: async () => {
        await shop.ok('POST', '/receipts', {
          coBook: 'RCT',
          partyAc: 'CUST2',
          amount: 5000,
          kasar: 10,
          mode: 'cash',
          vchDate: DAY1,
        });
        // Cash_Ledr 01-04 (Ac_Ledr.cs:567-573).
        books.set('RCT/00001', {
          legs: [...cancel.party('CASH', 'CUST2', 5000), ...cancel.party('KASAR', 'CUST2', 10)],
        });
      },
    },
    {
      name: 'Bank Received 7000 by cheque',
      run: async () => {
        await shop.ok('POST', '/receipts', {
          coBook: 'BKR',
          partyAc: 'CUST2',
          amount: 7000,
          mode: 'bank',
          bankAc: 'BANK',
          chqNo: '1001',
          vchDate: DAY1,
        });
        books.set('BKR/00001', { legs: cancel.party('BANK', 'CUST2', 7000) }); // Bank_Ledr 01/02, :585-590
      },
    },
    {
      name: 'Cash Payment 4000',
      run: async () => {
        await shop.ok('POST', '/payments', {
          coBook: 'PAY',
          partyAc: 'SUPP1',
          amount: 4000,
          mode: 'cash',
          vchDate: DAY1,
        });
        books.set('PAY/00001', { legs: cancel.party('SUPP1', 'CASH', 4000) }); // Cash_Ledr 05/06, :575-577
      },
    },
    {
      name: 'Bank Payment 50000',
      run: async () => {
        await shop.ok('POST', '/payments', {
          coBook: 'BKP',
          partyAc: 'SUPP1',
          amount: 50000,
          mode: 'bank',
          bankAc: 'BANK',
          chqNo: '2001',
          vchDate: DAY1,
        });
        books.set('BKP/00001', { legs: cancel.party('SUPP1', 'BANK', 50000) }); // Bank_Ledr 07/08, :600-602
      },
    },
    {
      name: 'Contra: 15000 cash to the bank',
      run: async () => {
        await shop.ok('POST', '/contra', {
          coBook: 'CON',
          vchDate: DAY1,
          lines: [
            { crdr: 'CR', acCode: 'CASH', amount: 15000 },
            { crdr: 'DR', acCode: 'BANK', amount: 15000 },
          ],
        });
        books.set('CON/00001', { legs: cancel.party('BANK', 'CASH', 15000) }); // Contra_Ledr 01/02, :840-843
      },
    },
    {
      name: 'A second Sales Order, advance 3000',
      run: async () => {
        await shop.ok(
          'POST',
          '/sales-orders?coBook=SOR',
          orderBody('CUST2', 'Retail Two', 4, 3000),
        );
        books.set('SOR/00002', orderEntry('SOR/00002', 'CUST2', 3000));
      },
    },
    {
      name: 'Order Cancel of it: 2800 paid back, 200 kept',
      run: async () => {
        await shop.ok('POST', '/order-cancel', orderCancelBody());
        books.set('ORC/00001', orderCancelEntry());
      },
    },
    {
      name: 'Tag Cancel of a tag in stock',
      run: async () => {
        await shop.ok('POST', '/stock/tag-cancel', {
          coBook: 'TGC',
          vchDate: DAY1,
          lines: [{ tagNo: 'DAY4' }],
        });
        books.set('TGC/00001', { stock: [['ORG', 'DAY4', 6, '-', 1, 8.5, 8, 7.36, 'O']] }); // Ac_Stock.cs:54
      },
    },
  ];
}

export const orderBody = (
  acCode: string,
  acName: string,
  weight: number,
  advanceAmount: number,
) => ({
  acCode,
  acName,
  vchDate: DAY1,
  ...TAX,
  advanceAmount,
  lines: [
    {
      itCode: 'ORG',
      pcs: 1,
      grossWt: weight,
      netWt: weight,
      touch: 92,
      rate: 6600,
      components: [],
    },
  ],
});
/** Order_Ledr 01/02 (Ac_Ledr.cs:28-32): the advance is on the party. An order moves no goods (Ac_Stock.cs:86-88). */
export const orderEntry = (key: string, party: string, advance: number): Entry => ({
  legs: cancel.party('CASH', party, advance),
  order: { advance },
  advance: [[`${YEAR} ${key}`, advance]],
});

const tagKarigar = (net: number, fine: number) => ({
  touch: 92,
  fineWt: fine,
  karigarNetWt: net,
  karigarTouch: 92,
  karigarFine: fine,
});
/** The tag pick fills the row and its karigar cells from the tag (TR_APR_ISU.cs:4840-4862). */
export const approvalBody = () => ({
  coBook: 'TUR',
  vchDate: DAY1,
  partyAc: 'CUST2',
  empCode: '001',
  lines: [
    { itCode: 'ORG', ...TAG.DAY2, ...tagKarigar(6, 5.52) },
    { itCode: 'ORG', ...TAG.DAY3, ...tagKarigar(7, 6.44) },
  ],
});
export const approvalReturnBody = () => ({
  coBook: 'TRR',
  origBook: 'TUR',
  origYear: YEAR,
  origVchNo: '00001',
  vchDate: DAY1,
  partyAc: 'CUST2',
  empCode: '001',
  lines: [{ origSrNo: 1, itCode: 'ORG', ...TAG.DAY2, ...tagKarigar(6, 5.52) }],
});
export const approvalReturnEntry = (): Entry => ({
  stock: [['ORG', 'DAY2', 4, '+', 1, 6.5, 6, 5.52, 'I']], // Apr_Rtn_Stk, Ac_Stock.cs:76
  approvalBack: ['DAY2'],
});

/** The bill import gives the returned row the sold line's karigar touch and fine (TR_SALE_RTN.cs:16464-16470). */
export const creditNoteBody = () => ({
  coBook: '346',
  acCode: 'CUST2',
  vchDate: DAY1,
  origVchNo: '00001',
  origBook: 'SL',
  origYear: YEAR,
  ...TAX,
  lines: [
    {
      itCode: 'ORG',
      ...TAG.DAY1,
      oldSrNo: 1,
      touch: 92,
      fineWt: 4.6,
      rate: 6600,
      labourType: 'per_gram',
      labourRate: 500,
      huid: 'HUIDT1',
    },
  ],
});
/** The tag comes back under an id of its own (TR_SALE_RTN.cs:3801, :16644). */
export const creditNoteEntry = (serial: number): Entry => ({
  legs: [
    ...cancel.party('00003', 'CUST2', 35500), // SaleReturn_Ledr 01/02, Ac_Ledr.cs:1322-1330
    ...cancel.party('GST', 'CUST2', 1065), // 12/13
  ],
  stock: [['ORG', 'DAY1', serial, '+', 1, 5.5, 5, 4.6, 'I']], // Ac_Stock.cs:238
  saleReturn: { net: 35500, tax: 1065, total: 36565 },
  gst: ['S', '-', 35500, 1065], // Sales_Rtn_GST, Ac_Tax.cs:191-195
});

export const orderCancelBody = () => ({
  coBook: 'ORC',
  vchDate: DAY1,
  rows: [
    {
      ordNo: '00002',
      ordBook: 'SOR',
      ordYear: YEAR,
      adjAmt: 3000,
      kasarAmt: 200,
      paidAmt: 2800,
      paidAc: 'CASH',
    },
  ],
});
/** Order_Adj_Ledr 01-04 (Ac_Ledr.cs:928-936). */
export const orderCancelEntry = (): Entry => ({
  legs: [...cancel.party('CUST2', 'CASH', 2800), ...cancel.party('CUST2', 'KASAR', 200)],
  advance: [[`${YEAR} SOR/00002`, -3000]],
});

/** Vouchers whose figures do not come out whole: a rounded total, a typed round-off, a discount, a cheque, IGST and an order paid in gold. */
export function unevenDay(shop: Shop, books: DayBooks): Step[] {
  const vch = (r: Json) => String(r.vchNo).padStart(5, '0');
  return [
    {
      name: 'Interstate purchase whose total is rounded to the rupee',
      run: async () => {
        await shop.exec(
          `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GST_TYPE","AC_GR","DEFAULTER_AC")
           VALUES ($1,'01','01','SUPP2','Supplier Two','I','05','N')`,
        );
        await shop.ok('POST', '/purchases', {
          coBook: 'PR',
          vchDate: DAY1,
          acCode: 'SUPP2',
          billNo: 'B-2',
          ...TAX,
          interState: true,
          lines: [
            {
              itCode: 'ORG',
              pcs: 3,
              grossWt: 10.5,
              netWt: 10.5,
              touch: 91.6,
              rate: 6111,
              withStock: 'Y',
            },
          ],
        });
        // 10.5 x 91.6 = 9.618 fine x 6111 = 58775.60 -> 58776 (TR_PURC.cs:7167-7192); IGST 1763.28; 60539.28 -> 60539.
        books.set('PR/00002', {
          legs: [
            ['SUPP2', '00008', -60539],
            ['00008', 'SUPP2', 58776],
            ['GSTINPUT', 'SUPP2', 1763.28],
          ],
          paise: 0.28, // no leg 26: nothing was typed as round-off (Ac_Ledr.cs:460)
          stock: [['ORG', 'N', 0, '+', 3, 10.5, 10.5, 9.618, 'P']],
          purchase: { net: 58776, tax: 1763.28, total: 60539 },
          gst: ['P', '-', 58776, 1763.28],
        });
      },
    },
    {
      name: 'Sales Order paid in with old gold and cash',
      run: async () => {
        await shop.ok('POST', '/sales-orders?coBook=SOR', {
          ...orderBody('CUST1', 'Retail One', 3, 1000),
          oldMetalRows: [
            {
              itCode: 'OG',
              metal: 'G',
              grossWt: 1,
              netWt: 1,
              touch: 80,
              fineWt: 0.8,
              rate: 6000,
              amount: 4800,
            },
          ],
        });
        books.set('SOR/00003', {
          legs: [
            ...cancel.party('CASH', 'CUST1', 1000),
            ...cancel.party('OLDGOLD', 'CUST1', 4800), // 07/08, Ac_Ledr.cs:36-40
          ],
          stock: [['OG', 'N', 0, '+', 0, 1, 1, 0.8, 'P']], // Order_Stk, Ac_Stock.cs:86
          order: { advance: 5800 },
          advance: [[`${YEAR} SOR/00003`, 5800]],
        });
      },
    },
    {
      name: 'Sale on that order with a discount, a cheque and a typed round-off',
      run: async () => {
        await shop.ok('POST', '/sales', {
          coBook: 'SL',
          acCode: 'CUST1',
          vchDate: DAY1,
          ...TAX,
          discountAmount: 100,
          roundOffAmount: -0.24,
          lines: [{ itCode: 'ORG', pcs: 1, grossWt: 3.4, netWt: 3.333, rate: 6633 }],
          orders: [{ ordNo: '00003', ordBook: 'SOR', amount: 5800 }],
          chequeAmt: 10000,
          bankAc: 'BANK',
          chqNo: '3001',
          cashAmt: 6868,
        });
        // 3.333 x 6633 = 22107.79 -> 22108; less 100 = 22008, GST 660.24; 22668.24 - 0.24 = 22668, of which the order pays 5800.
        const entry = saleEntry('CUST1', { net: 22108, tax: 660.24 }, [
          ['ORG', 'N', 0, '-', 1, 3.4, 3.333, 3.333, 'S'],
        ]);
        books.set('SL/00004', {
          ...entry,
          legs: [
            ['CUST1', '00003', 22768], // 01: total and discount
            ...entry.legs!.slice(1),
            ...cancel.party('BANK', 'CUST1', 10000), // 15/16, Ac_Ledr.cs:116-118
            ...cancel.party('CASH', 'CUST1', 6868),
            ...cancel.party('DISCOUNT', 'CUST1', 100), // 33/34
            ['DISCOUNT', 'CUST1', 0.24], // 35, :159: a negative ROF_AMT is a debit of book slot 5
          ],
          sale: { net: 22108, tax: 660.24, total: 22668 },
          gst: ['S', '+', 22108, 660.24, 100],
          advance: [[`${YEAR} SOR/00003`, -5800]],
        });
      },
    },
    {
      name: 'Estimate to the cash customer with old gold in the bill, card and cash',
      run: async () => {
        // Type M: the old gold is a row of the bill itself (TR_SALE.cs:18843-18847, :19098-19123).
        const r = await shop.ok('POST', '/sales', {
          coBook: '032',
          acCode: 'WALKIN',
          vchDate: DAY1,
          taxRatePct: 0,
          interState: false,
          lines: [{ itCode: 'ORG', pcs: 1, grossWt: 2, netWt: 2, rate: 6600 }],
          oldGold: [
            {
              itCode: 'OG',
              netWt: 1,
              grossWt: 1,
              touch: 80,
              rate: 6000,
              amount: 4800,
              metal: 'G',
            },
          ],
          cardAmt: 3000,
          cardAc: 'BANK',
          cashAmt: 5400,
        });
        // 2 x 6600 = 13200; 0.8 fine x 6000 = 4800; the card comes off the cash too (desktop-adaptations.md, Cash
        // party's Cash): 13200 - 4800 - 3000 = 5400. An estimate has no GST row (Ac_Tax.cs:92 is for type T).
        const entry = saleEntry(
          'WALKIN',
          { net: 13200, tax: 0 },
          [
            ['ORG', 'N', 0, '-', 1, 2, 2, 2, 'S'],
            ['OG', 'N', 0, '+', 0, 1, 1, 0.8, 'P'], // Ac_Stock.cs:110
          ],
          { cash: 5400, card: 3000, oldGold: 4800 },
        );
        books.set(`032/${vch(r)}`, {
          ...entry,
          gst: undefined,
          // Sales_Rojmel 02, 17, 21 (Ac_Rojmel.cs:49, :92, :100); nothing is outstanding.
          dayBook: [
            ['00003', 'WALKIN', -13200],
            ['BANK', 'WALKIN', 3000],
            ['OLDGOLD', 'WALKIN', 4800],
          ],
        });
        const taxed = await shop.rows(
          `SELECT DISTINCT btrim("CO_BOOK") AS book FROM "TAX_DATA" WHERE tenant_id=$1 ORDER BY 1`,
        );
        // Neither the estimate nor the URD purchase of bill 1 is in the GST register.
        expect(taxed.map((t) => t.book)).toEqual(['346', '348', 'PR', 'SL']);
      },
    },
  ];
}

/**
 * Lines with an Mrp, both ways the company can have the column: hidden, as Lite is installed, and shown. The Mrp is the
 * price before tax of a line without a Tax% of its own, and the price with tax of a line with one.
 */
export function mrpDay(shop: Shop, books: DayBooks): Step[] {
  const vch = (r: Json) => String(r.vchNo).padStart(5, '0');
  const showMrp = (yes: 'Y' | 'N') =>
    shop.exec(
      `UPDATE "COL_MAST" SET "YES_NO"=$2 WHERE tenant_id=$1 AND "BOOK_NAME"='SALES' AND "COL_NAME"='Mrp'`,
      yes,
    );
  const MRP1 = { tagNo: 'MRP1', vchSrno: 8, pcs: 1, grossWt: 4.5, netWt: 4 };
  const MRP2 = { tagNo: 'MRP2', vchSrno: 9, pcs: 1, grossWt: 3.5, netWt: 3 };
  const mrpTags = async () =>
    ((await shop.ok('GET', '/reports/tag-stock?tab=mrp&itType=G')).rows as Json[])
      .map((r) => [r.tagNo, Number(r.mrp)])
      .sort();
  let hidden = '';
  let shown = '';
  return [
    {
      name: 'Tag Opening of two tags with an Mrp',
      run: async () => {
        await shop.ok('POST', '/stock/tag-opening', {
          coBook: 'TOP',
          vchDate: DAY1,
          lines: [
            { ...MRP1, vchSrno: undefined, itCode: 'ORG', lessWt: 0.5, touch: 92, mrp: 40000 },
            { ...MRP2, vchSrno: undefined, itCode: 'ORG', lessWt: 0.5, touch: 92, mrp: 30000 },
          ],
        });
        books.set('TOP/00002', {
          stock: [
            ['ORG', 'MRP1', 8, '+', 1, 4.5, 4, 3.68, 'P'],
            ['ORG', 'MRP2', 9, '+', 1, 3.5, 3, 2.76, 'P'],
          ],
        });
        expect(await mrpTags()).toEqual([
          ['MRP1', 40000],
          ['MRP2', 30000],
        ]);
      },
    },
    {
      name: 'Sale of an Mrp tag with the Mrp column hidden',
      run: async () => {
        const r = await shop.ok('POST', '/sales', {
          coBook: 'SL',
          acCode: 'CUST2',
          vchDate: DAY1,
          ...TAX,
          lines: [{ itCode: 'ORG', ...MRP1, mrp: 40000 }],
        });
        hidden = vch(r);
        // The walk past the hidden cell leaves the Mrp as the labour amount (TR_SALE.cs:11109-11165, :9148-9154,
        // :11245-11252): net 40000, GST 1200. Fine = net, as on bill 1.
        books.set(
          `SL/${hidden}`,
          saleEntry('CUST2', { net: 40000, tax: 1200 }, [
            ['ORG', 'MRP1', 8, '-', 1, 4.5, 4, 4, 'S'],
          ]),
        );
        expect(await mrpTags()).toEqual([['MRP2', 30000]]);
      },
    },
    {
      name: 'Sale with the Mrp column shown: a tag with LDisc% and Tax% of its own, and loose goods',
      run: async () => {
        await showMrp('Y');
        const r = await shop.ok('POST', '/sales', {
          coBook: 'SL',
          acCode: 'CUST2',
          vchDate: DAY1,
          ...TAX,
          lines: [
            { itCode: 'ORG', ...MRP2, mrp: 30000, discountPct: 10, taxPct: 3 },
            { itCode: 'ORG', pcs: 1, grossWt: 2, netWt: 2, rate: 6600, mrp: 15000 },
          ],
        });
        await showMrp('N');
        shown = vch(r);
        // 30000 - 10 % = 27000 with tax, 27000 / 103 x 100 = 26213.59 -> 26214 (TR_SALE.cs:11109-11150). The loose line is
        // its Mrp, 15000; the rate is cleared (:11153). Net 41214, GST 1236.42; 42450.42 -> 42450.
        const entry = saleEntry('CUST2', { net: 41214, tax: 1236.42 }, [
          ['ORG', 'MRP2', 9, '-', 1, 3.5, 3, 3, 'S'],
          ['ORG', 'N', 0, '-', 1, 2, 2, 2, 'S'],
        ]);
        books.set(`SL/${shown}`, {
          ...entry,
          legs: [
            ['CUST2', '00003', 42450],
            ['00003', 'CUST2', -26214], // 07 for each line, Ac_Ledr.cs:90
            ['00003', 'CUST2', -15000],
            ...entry.legs!.slice(2),
          ],
          paise: -0.42,
          sale: { net: 41214, tax: 1236.42, total: 42450 },
        });
        expect(await mrpTags()).toEqual([]);
      },
    },
    {
      name: 'Credit Notes of the Mrp tag and of the loose Mrp line',
      run: async () => {
        const note = (origVchNo: string, line: Json) =>
          shop.ok('POST', '/sales-returns', {
            coBook: '346',
            acCode: 'CUST2',
            vchDate: DAY1,
            origVchNo,
            origBook: 'SL',
            origYear: YEAR,
            ...TAX,
            lines: [{ itCode: 'ORG', ...line }],
          });
        const entry = (net: number, tax: number, move: Move): Entry => ({
          legs: [...cancel.party('00003', 'CUST2', net), ...cancel.party('GST', 'CUST2', tax)],
          stock: [move],
          saleReturn: { net, tax, total: net + tax },
          gst: ['S', '-', net, tax],
        });
        const tag = await note(hidden, {
          ...{ ...MRP1, oldSrNo: 1, touch: 92, fineWt: 3.68, rate: 0 },
          ...{ labourType: 'fixed', labourFixed: 40000 },
        });
        // The tag comes back under an id of its own, as DAY1 did.
        books.set(
          `346/${vch(tag)}`,
          entry(40000, 1200, ['ORG', 'MRP1', 10, '+', 1, 4.5, 4, 3.68, 'I']),
        );
        // RtnMrp is the line total (TR_SALE_RTN.cs:4985-4988); a loose row gets an id as well (:14364).
        const loose = await note(shown, {
          ...{ oldSrNo: 2, tagNo: 'N', pcs: 1, grossWt: 2, netWt: 2, fineWt: 2, mrp: 15000 },
        });
        books.set(`346/${vch(loose)}`, entry(15000, 450, ['ORG', 'N', 11, '+', 1, 2, 2, 2, 'I']));
      },
    },
  ];
}
