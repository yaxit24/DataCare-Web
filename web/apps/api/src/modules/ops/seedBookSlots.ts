/**
 * The BOOK_DETL slot layouts of the books company provisioning creates (`BOOKS` in seedCompany.ts), and the top-up of a
 * slot a book gained after its first release. Kept apart from seedCompany.ts, which is over the size limit.
 */

/**
 * O7 (owner decision, 31 Dec): the installer's gold sale and purchase accounts, which its BOOK_DETL names in every slot
 * the web's books filled with SALES and PURCHASE (BOOK_DETL.json SR_NO 1: 021/026/029/032/033/101, the Sales Return books
 * 046/047/346 -> 00003; 035/041/100, Purc Return 048, Tag Purchase 122 -> 00008; Wh Sales 034, Rate Cut 064 and Tour Sales
 * 520 SR_NO 1 / 2 -> 00003 / 00008; Tag Wt Change 095, Labour Work 088). A company provisioned from now on links its new
 * books to them (seedCompany.ts SYSTEM_ACCOUNTS creates both); a book a company already has keeps its links.
 */
export const GOLD_SALES = '00003';
export const GOLD_PURCHASE = '00008';

/**
 * BOOK_DETL of a purchase-family book (PURCHASE, TAG PURCHASE): 1 purchase, 2 cash, 3 round-off and 4 labour and
 * other charges. With CO_SET.PURC_WITH_LBR = 'N' the desktop posts a line's labour and other charges to slot 4
 * (Ac_Ledr.cs:419-421); without it the writer's fail-closed slot lookup refused every such purchase (G184).
 * Slot 5 is the template's discount account (MS_UPDATE.cs:25022 PURCHASE, :30221 TAG PURCHASE; N240, G252).
 */
export const PURCHASE_BOOK_SLOTS: Array<{ srNo: number; acCode: string }> = [
  { srNo: 1, acCode: GOLD_PURCHASE },
  { srNo: 2, acCode: 'CASH' },
  { srNo: 3, acCode: 'ROUNDOFF' },
  { srNo: 4, acCode: 'LBREXP' },
  { srNo: 5, acCode: 'DISCOUNT' },
];

/**
 * BOOK_DETL of a TR_WH_SALE book, in the desktop's slot order (Ac_Ledr.cs:613-778 joins `B.SR_NO = n`; the real
 * books 034/064 carry all twelve): 1 sale gold, 2 purchase gold, 3 cash, 4 kasar, 5 purchase kasar, 6 labour
 * income, 7 labour expense, 8 sale silver, 9 purchase silver, 10 interest, 11 other charges, 12 fine kasar.
 */
export const WHOLESALE_SLOTS: Array<{ srNo: number; acCode: string }> = [
  { srNo: 1, acCode: GOLD_SALES },
  { srNo: 2, acCode: GOLD_PURCHASE },
  { srNo: 3, acCode: 'CASH' },
  { srNo: 4, acCode: 'KASAR' },
  { srNo: 5, acCode: 'KASAR' },
  { srNo: 6, acCode: 'LBRINC' },
  { srNo: 7, acCode: 'LBREXP' },
  { srNo: 8, acCode: 'SLVSALE' },
  { srNo: 9, acCode: 'SLVPURC' },
  { srNo: 10, acCode: 'INTINC' },
  { srNo: 11, acCode: 'OTHCHRG' },
  { srNo: 12, acCode: 'FINEKSR' },
];

/**
 * N198 (G208): a sale book's BOOK_DETL slots — 1 sale, 2 cash, 3 kasar/round-off, 4 order advance (`sales.ts`). A sale
 * that adjusts an order advance resolves slot 4, so a book without it could not take an advance.
 */
export const SALE_BOOK_SLOTS: Array<{ srNo: number; acCode: string }> = [
  { srNo: 1, acCode: GOLD_SALES },
  { srNo: 2, acCode: 'CASH' },
  { srNo: 3, acCode: 'ROUNDOFF' },
  { srNo: 4, acCode: 'ORDADV' },
  // Sales_Ledr posts the bill discount pair 33/34 to slot 5 (Ac_Ledr.cs:155-157 `B.SR_NO = 5`).
  { srNo: 5, acCode: 'DISCOUNT' },
];

/**
 * G370 / G371 (decided by the Mac, 1 Jan 2027): BOOK_DETL of a Sales Return book (SRT, the desktop's 046; the Credit Note 346): 1 sale,
 * 2 cash, 3 round-off, 4 the received kasar. SaleReturn_Ledr posts a kasar the customer is let off on the receipt side of
 * an exchange as the pair 26 party Cr / 27 slot 4 Dr (Ac_Ledr.cs:1377-1379), and SaleReturn_RojMel writes the refund
 * kasar's day-book row 10 on slot 4 Cr (Ac_Rojmel.cs:606). The installer's 046 / 346 carry 00042 KASAR AVAK there
 * (BOOK_DETL.json); the web's write-off account is KASAR. Without it the receipt-side kasar was refused ("book SRT
 * account row 4 is missing") and row 10 was skipped. Migration 20270101063060_return_books_kasar_slot adds it to older
 * companies.
 */
export const RETURN_BOOK_SLOTS: Array<{ srNo: number; acCode: string }> = [
  { srNo: 1, acCode: GOLD_SALES },
  { srNo: 2, acCode: 'CASH' },
  { srNo: 3, acCode: 'ROUNDOFF' },
  { srNo: 4, acCode: 'KASAR' },
];

/**
 * B117: BOOK_DETL of a BANK REC / BANK PAY book as the desktop installer ships it (BOOK_IDTL SR_NO 1-3: 00075 BANK A/C,
 * the kasar account, 00048 BANK CHARGES A/C). Bank_Ledr settles every voucher to slot 1, posts the kasar legs to slot 2
 * and the bank-charges counter leg to slot 3 (Ac_Ledr.cs:587-609); Bank_Rojmel does the same for the day book
 * (Ac_Rojmel.cs:197-217). The operator re-points slot 1 to the company's own bank in Books.
 */
export const BANK_BOOK_SLOTS: Array<{ srNo: number; acCode: string }> = [
  { srNo: 1, acCode: 'BANK' },
  { srNo: 2, acCode: 'KASAR' },
  { srNo: 3, acCode: 'BANKCHRG' },
];

/**
 * A book this seed made before it had a slot (`lateSlots` of its `BOOKS` entry; BKR / BKP slot 3, B117) gets the slot when
 * the company is provisioned again. Only a book of the same code AND family (MAIN_BOOK) is touched, only a slot the book
 * lacks is inserted, and no slot the company already has, or has re-pointed to another account, is changed.
 */
export async function addLateSlots(input: {
  absent: (table: string, where: string, ...params: unknown[]) => Promise<boolean>;
  insertSlot: (slot: { srNo: number; acCode: string }) => Promise<unknown>;
  coCode: string;
  lcCode: string;
  book: string;
  mainBook: string;
  slots: ReadonlyArray<{ srNo: number; acCode: string }>;
  lateSlots: readonly number[];
}): Promise<void> {
  const { absent, coCode, lcCode, book } = input;
  const seededBook = !(await absent(
    'BOOK_DATA',
    '"CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_BOOK"=$4 AND btrim("MAIN_BOOK")=$5',
    coCode,
    lcCode,
    book,
    input.mainBook,
  ));
  if (!seededBook) return;
  for (const slot of input.slots.filter((s) => input.lateSlots.includes(s.srNo))) {
    const missing = await absent(
      'BOOK_DETL',
      '"CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_BOOK"=$4 AND coalesce("SR_NO",0)::numeric=$5::numeric',
      coCode,
      lcCode,
      book,
      slot.srNo,
    );
    if (missing) await input.insertSlot(slot);
  }
}
