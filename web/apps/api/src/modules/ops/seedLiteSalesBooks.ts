import { type BookWorkflow, workflowPolicy } from '../shared/bookPolicy.js';
import { RETURN_BOOK_SLOTS, SALE_BOOK_SLOTS, addLateSlots } from './seedBookSlots.js';

/**
 * G201 (WP-C1G): the Lite desktop's Estimate (032) and Credit Note (346) books, for a company the web provisions.
 *
 * How the desktop gets its Sales-family books. It never seeds them in code. A new company deletes its own BOOK_DATA and
 * BOOK_DETL and copies every row of template company 01 (`NewCompParmCreat`, MS_YEAR.cs:1504, called at :1360; the copy
 * statements are :1563-1566, or :1524-1527 from a company the operator chose). The one book it adds by code is 346, in the
 * Old Field upgrade script an operator runs from Data Refresh against an old database (`btnFildUpdate2_Click`, MS_UPDATE.cs:23668:
 * 'Credit Note', 'CRNOT', in, type T, series 'CR', in use). The installer
 * template's enabled Sales-family books are 026 Gold Tax Invoice, 032 Estimate, 046 Sales Return, 346 Credit Note,
 * 020 Sales Order and 081 Order Cancel (`web/apps/api/test/fixtures/desktop-template/BOOK_DATA.json`); the web provisions one
 * book for each of those families (BOOKS in seedCompany.ts: SL, SRT, SOR, ORC) and, until G201, nothing for the two whose type
 * differs: an Estimate is type M, which writes no GST register row (Sales_GST, Ac_Tax.cs:92 `B.BOOK_TYPE = 'T'`), and a
 * Credit Note is type T, the book a Sales Return carries GST in (TR_SALE_RTN.cs:10017-10030; the Sales form opens it from
 * its credit-note grid, TR_SALE.cs:6541-6563).
 *
 * With more than one in-use book in a family the desktop's book help lists them by name (CurBookHelp, DC_Main.cs:1489-1545:
 * `CUR_USE = 'Y' ... MAIN_BOOK = <family> ORDER BY BOOK_NAME` at :1495; a single book is taken without asking, :1527). That list is
 * "Estimate, Gold Tax Invoice" on Sales and "Credit Note, Sales Return" on Sales Return. The web's `/context/books` does
 * the same, so the Sales and Sales Return screens now ask a new company's operator which book, as the desktop does.
 *
 * Every column is the installer template row's. The code is the desktop's (032, 346), so the company's numbering reads like
 * the desktop's where it has the desktop's book. The short names (MIXSL, CRNOT) are the VCH_TYPE of the vouchers written in
 * the book (`FormBookSname`). The web's own books keep the codes and short names their vouchers already carry; renaming
 * them is a decision for the lead (plan G201), not made here.
 *
 * Slots: the installer gives 032 the slots of 026 and 346 those of 046, so the new books take the layouts of the web books
 * of their families, SL for 032 (`SALE_BOOK_SLOTS`, slots 1 to 5, which the Sales writer resolves) and SRT for 346
 * (`RETURN_BOOK_SLOTS`, slots 1 to 4, which the Sales Return writer resolves; slot 4 since G370), named for the new book
 * and stamped with its type as MS_BOOK stamps every slot (MS_BOOK.cs:2628-2671). The installer's extra slots (032: labour
 * income 6, cash purchase 7, scheme bonus 8; 346: discount 5) are not read by a web writer of these families and are not
 * seeded.
 *
 * Existing companies. seedCompany only seeds an absent book, so provisioning again (Admin, Provision Company) adds these
 * books to a company that lacks them, and the migration 20261202140000_lite_estimate_credit_note_books does the same for every
 * company at deploy, by the same rules:
 *  - a location where the code is in use by any book, or where a book already has the name (any letter case: the Books
 *    master refuses a second book of one name), keeps what it has, so an operator's own estimate or credit note stands alone
 *    and a book retired with CUR_USE 'N' stays retired.
 * The two differ only where the operator has changed the sibling: the migration, which runs unattended on every company,
 * takes the company's own SL / SRT slots and data type (so the new book posts where its sibling posts and is seen by the same
 * users), and adds nothing where the web's sibling is not there or has no usable slot 1; provisioning writes the standard
 * layout, as it does for every book.
 */
interface LiteSalesBook {
  /** BOOK_DATA.CO_BOOK: the desktop's code. */
  book: string;
  name: string;
  /** BOOK_SNAME, the VCH_TYPE of the vouchers written in the book. */
  shortName: string;
  /** MAIN_BOOK and direction come from the workflow the book's writer resolves, so they cannot drift from it. */
  workflow: BookWorkflow;
  /** BOOK_TYPE: 'M' estimate, 'T' tax invoice. */
  bookType: string;
  /** BOOK_SR_NAME, the voucher series the GST register and e-invoice documents prefix. */
  vchSeries: string | null;
  /** BOOK_DATA.MENU_NAME, the rights form of a report zoom (RP_STOCK.cs:5242); MS_UPDATE.cs:8029, :8041. */
  menuName: string;
  slots: ReadonlyArray<{ srNo: number; acCode: string }>;
  /** Slots the book gained after its first release: provisioning again adds them where the book lacks them (G375). */
  lateSlots?: readonly number[];
}

export const LITE_SALES_BOOKS: readonly LiteSalesBook[] = [
  {
    book: '032',
    name: 'Estimate',
    shortName: 'MIXSL',
    workflow: 'SALES',
    bookType: 'M',
    vchSeries: null,
    menuName: 'Sales',
    slots: SALE_BOOK_SLOTS,
  },
  {
    book: '346',
    name: 'Credit Note',
    shortName: 'CRNOT',
    workflow: 'SALES RETURN',
    bookType: 'T',
    vchSeries: 'CR',
    menuName: 'Sales Return',
    slots: RETURN_BOOK_SLOTS,
    // G375: slot 4, the received kasar, came with G370 (migration 20270101063060_return_books_kasar_slot).
    lateSlots: [4],
  },
];

type Absent = (table: string, where: string, ...parameters: unknown[]) => Promise<boolean>;

/**
 * Adds the Estimate and the Credit Note to a company's location where it lacks them; returns how many books it added.
 * Every insert is guarded, so provisioning again adds only what is missing and never changes a book that is there.
 * The slot accounts are system accounts of the same provisioning run, so they exist.
 */
export async function seedLiteSalesBooks(
  tx: any,
  absent: Absent,
  tenantId: string,
  coCode: string,
  lcCode: string,
): Promise<number> {
  let created = 0;
  for (const b of LITE_SALES_BOOKS) {
    const family = workflowPolicy[b.workflow];
    const codeFree = await absent(
      'BOOK_DATA',
      '"CO_CODE"=$2 AND "LC_CODE"=$3 AND btrim("CO_BOOK")=$4',
      coCode,
      lcCode,
      b.book,
    );
    const nameFree = await absent(
      'BOOK_DATA',
      '"CO_CODE"=$2 AND "LC_CODE"=$3 AND upper(btrim("BOOK_NAME"))=$4',
      coCode,
      lcCode,
      b.name.toUpperCase(),
    );
    const insertSlot = (slot: { srNo: number; acCode: string }) =>
      tx.$executeRawUnsafe(
        `INSERT INTO "BOOK_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","SR_NO","BOOK_NAME","BOOK_SNAME","BOOK_TYPE",
           "ITM_TYPE","BOOK_INOUT","AC_CODE","AC_NAME","MAIN_BOOK","RESET_BOOK","DATA_TYPE")
         VALUES ($1::text,$2::text,$3,$4,$5,$6,$7,$8,'A',$9,$10::text,
                 coalesce((SELECT "AC_NAME" FROM "AC_MAST" WHERE tenant_id=$1::text AND "CO_CODE"=$2::text
                             AND "AC_CODE"=$10::text ORDER BY row_id LIMIT 1),''),$11,'N','A')`,
        tenantId,
        coCode,
        lcCode,
        b.book,
        slot.srNo,
        b.name,
        b.shortName,
        b.bookType,
        family.inout,
        slot.acCode,
        family.mainBook,
      );
    if (!codeFree) {
      // A book of this code and family is there (this seed's, the migration's or the desktop's own): only the slots it
      // gained later are added where it lacks them; every slot it has stays as it is (seedBookSlots.ts addLateSlots).
      if (b.lateSlots)
        await addLateSlots({
          absent,
          insertSlot,
          coCode,
          lcCode,
          book: b.book,
          mainBook: family.mainBook,
          slots: b.slots,
          lateSlots: b.lateSlots,
        });
      continue;
    }
    if (!nameFree) continue;
    await tx.$executeRawUnsafe(
      `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","BOOK_SNAME","CUR_USE","BOOK_INOUT",
         "MAIN_BOOK","ITM_TYPE","BOOK_TYPE","BOOK_SR_NAME","RESET_BOOK","DATA_TYPE","TRFR_BOOK","DATA_TRFR","MENU_NAME",
         "BOOK_TBL_NAME","BOOK_TBL_DETL","WITH_MOBILE_ENTRY")
       VALUES ($1,$2,$3,$4,$5,$6,'Y',$7,$8,'A',$9,$10,'N','A','N','N',$11,'SL_DATA','SL_DETL','N')`,
      tenantId,
      coCode,
      lcCode,
      b.book,
      b.name,
      b.shortName,
      family.inout,
      family.mainBook,
      b.bookType,
      b.vchSeries,
      b.menuName,
    );
    for (const slot of b.slots) await insertSlot(slot);
    created += 1;
  }
  return created;
}
