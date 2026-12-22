import type { Json, Shop } from './wholeDay.js';
import type { DayBooks, Entry } from './wholeDayBooks.js';
import type { Step } from './wholeDayRetail.js';

/** Day 2 of the shop: the fine-weight menus, 31 March 2026. Figures by hand from Wh_Sales_Ledr and its neighbours. */
export const DAY2 = '2026-03-31';

export const wholesaleGoldBody = (extra: Json = {}) => ({
  coBook: 'WHS',
  vchDate: DAY2,
  acCode: 'WHOL1',
  itType: 'G',
  lines: [{ tagNo: 'DAY2' }],
  receivedLines: [{ itCode: '999', grossWt: 3, netWt: 3, touch: 100 }],
  fineRate: 7200,
  settleCrFine: 1,
  pay: { cash: 2000 },
  ...extra,
});
/**
 * 6 g x 92 = 5.52 fine given, 3 fine received, 1 fine of the rest cut into money at 7200; 2000 of it paid in cash. The
 * party is left owing 5.52 - 3 - 1 = 1.52 fine and 5200.
 */
export const wholesaleGoldEntry = (): Entry => ({
  legs: [
    ['WHOL1', 'SALES', 7200], // 01, Ac_Ledr.cs:615
    ['SALES', 'WHOL1', -7200], // 02, :617
    ['WHOL1', 'CASH', -2000], // 43/44, :723-725
    ['CASH', 'WHOL1', 2000],
  ],
  // The party's side only: the counter legs 03, 24 and 30 are for MsTradFine 'Y' (:619, :673, :691).
  fine: [
    ['WHOL1', 'SALES', 'G', 1], // 01, CR_FINE
    ['WHOL1', 'SALES', 'G', -5.52], // 23, :671
    ['WHOL1', 'PURCHASE', 'G', 3], // 29, :689
  ],
  stock: [
    ['ORG', 'DAY2', 4, '-', 1, 6.5, 6, 5.52, 'S'], // Wh_Sale_Stk, Ac_Stock.cs:144
    ['999', 'N', 0, '+', 0, 3, 3, 3, 'P'], // :146
  ],
});
export const wholesaleSilverBody = () => ({
  coBook: 'WHS',
  vchDate: DAY2,
  acCode: 'WHOL1',
  itType: 'S',
  lines: [{ itCode: 'ORS', tagNo: 'N', pcs: 2, grossWt: 100, netWt: 100, touch: 80 }],
});
/** 100 g x 80 = 80 fine silver, left as fine. */
export const wholesaleSilverEntry = (): Entry => ({
  fine: [['WHOL1', 'SLVSALE', 'S', -80]], // 25, Ac_Ledr.cs:678
  stock: [['ORS', 'N', 0, '-', 2, 100, 100, 80, 'S']],
});
export const fineJvBody = (fine = 0.25) => ({
  coBook: 'FJV',
  vchDate: DAY2,
  metal: 'G',
  lines: [
    { crdr: 'CR', acCode: 'WHOL1', fine },
    { crdr: 'DR', acCode: 'SUPP1', fine },
  ],
});
/** Contra_Ledr 03/04 (Ac_Ledr.cs:844-848): '+' on the Cr row, '-' on the Dr row. */
export const fineJvEntry = (fine = 0.25): Entry => ({
  fine: [
    ['WHOL1', 'SUPP1', 'G', fine],
    ['SUPP1', 'WHOL1', 'G', -fine],
  ],
});
export const stockAdjustBody = () => ({
  coBook: 'SAJ',
  vchDate: DAY2,
  lines: [
    { itCode: 'ORG', itmSign: '-', pcs: 1, grossWt: 1, netWt: 1, touch: 92 },
    { itCode: '999', itmSign: '+', pcs: 1, grossWt: 0.5, netWt: 0.5, touch: 100 },
  ],
});
/** Tag_Can_Stk (Ac_Stock.cs:54): I for '+', O for '-'. */
export const stockAdjustEntry = (): Entry => ({
  stock: [
    ['ORG', 'N', 0, '-', 1, 1, 1, 0.92, 'O'],
    ['999', 'N', 0, '+', 1, 0.5, 0.5, 0.5, 'I'],
  ],
});
export const tagEntryBody = (tagNo = 'GEN1') => ({
  coBook: 'TGN',
  vchDate: DAY2,
  stockItCode: 'ORG',
  lines: [{ tagNo, itCode: 'ORG', pcs: 1, grossWt: 5, netWt: 5, touch: 92 }],
});
/** Only Tag Entry: the tag in, the same weight out of the loose stock (Ac_Stock.cs:30-32). */
export const tagEntryEntry = (serial: number, tagNo = 'GEN1'): Entry => ({
  stock: [
    ['ORG', tagNo, serial, '+', 1, 5, 5, 4.6, 'I'],
    ['ORG', 'N', 0, '-', 1, 5, 5, 4.6, 'O'],
  ],
});

export function wholesaleDay(shop: Shop, books: DayBooks): Step[] {
  const step = (
    name: string,
    url: string,
    body: () => Json,
    key: string,
    entry: () => Entry,
  ): Step => ({
    name,
    run: async () => {
      await shop.ok('POST', url, body());
      books.set(key, entry());
    },
  });
  return [
    step(
      'Wh Sales: a gold tag against fine gold, part of the fine cut into money, part cash',
      '/wholesale-sales',
      wholesaleGoldBody,
      'WHS/00001',
      wholesaleGoldEntry,
    ),
    step(
      'Wh Sales: silver left as fine',
      '/wholesale-sales',
      wholesaleSilverBody,
      'WHS/00002',
      wholesaleSilverEntry,
    ),
    step('Fine Jv between two parties', '/fine-jv', fineJvBody, 'FJV/00001', fineJvEntry),
    step(
      'Stock Adjust: one item out, one in',
      '/stock/stock-adjust',
      stockAdjustBody,
      'SAJ/00001',
      stockAdjustEntry,
    ),
    step(
      'Only Tag Entry: a tag made of loose stock',
      '/stock/tag-opening',
      tagEntryBody,
      'TGN/00001',
      () => tagEntryEntry(8),
    ),
  ];
}
