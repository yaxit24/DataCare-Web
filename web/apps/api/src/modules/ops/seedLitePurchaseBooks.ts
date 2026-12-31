import { workflowPolicy } from '../shared/bookPolicy.js';
import { GOLD_PURCHASE, PURCHASE_BOOK_SLOTS } from './seedBookSlots.js';

/**
 * WP-FX15: the Lite desktop's Purchase and Purchase Rtn books that a web company did not have.
 *
 * A new desktop company copies every book of the installer's template company (MS_YEAR.cs:1504, :1563-1566). Of its books of
 * the 49 Lite menus the web gave each family at least one, but not these (test/fixtures/desktop-template/BOOK_DATA.json):
 *  - 035 Gold Purchase, 036 Silver purchase, 037 Old Gold Purchase, 038 Old Silver Purchase and 039 Other Purchase: the
 *    purchase books without tax (type F), in use;
 *  - 049 Purches Return Silver: the silver return book without tax, in use beside 048 (the web's PRT);
 *  - 348 Debit Note: the purchase return with GST (type T, Purc_Rtn_GST, Ac_Tax.cs:229-246). The template has it out of use
 *    (CUR_USE 'N', MS_UPDATE.cs:27493), and so has the web: the operator puts it in use in Books, as on the desktop.
 * With more than one book in use the desktop's book help asks which (DC_Main.cs:1489-1545); so do the web's screens.
 *
 * Code, name, short name, type, item type and series are the template row's (038's trailing blank left out). Slot 1 is the
 * template's purchase account in its web role; the other slots are those of the web books of the family, PR and PRT, which
 * the writers read. The template's 348 has no slots at all, so a debit note there posts without its account side; the web's
 * has PRT's (desktop-adaptations.md, "Purchase books of the Lite template").
 *
 * An existing company gets them, and 041-044 where it lacks those, from migration
 * 20261222170000_lite_purchase_books, by the rules of seedLiteSalesBooks.ts: a code or a name already in use stands alone.
 */
interface LitePurchaseBook {
  book: string;
  name: string;
  shortName: string;
  workflow: 'PURCHASE' | 'PURCHASE RETURN';
  itmType: 'G' | 'S' | 'A';
  bookType: 'F' | 'T';
  series?: string;
  inUse: 'Y' | 'N';
  /** The web role of the template's slot 1 account. */
  acCode: string;
}

export const LITE_PURCHASE_BOOKS: readonly LitePurchaseBook[] = (
  [
    ['035', 'Gold Purchase', 'FGPR', 'PURCHASE', 'G', 'F', 'Y', GOLD_PURCHASE, 'P1'],
    ['036', 'Silver purchase', 'FSPR', 'PURCHASE', 'S', 'F', 'Y', 'SLVPURC'],
    ['037', 'Old Gold Purchase', 'FOGPR', 'PURCHASE', 'G', 'F', 'Y', 'OLDGOLD'],
    ['038', 'Old Silver Purchase', 'FOSPR', 'PURCHASE', 'S', 'F', 'Y', 'OLDSLVPR'],
    ['039', 'Other Purchase', 'FOPR', 'PURCHASE', 'A', 'F', 'Y', 'OTHPURC'],
    ['049', 'Purches Return Silver', 'SPRTN', 'PURCHASE RETURN', 'S', 'F', 'Y', 'OLDSLVPR'],
    ['348', 'Debit Note', 'DRNOT', 'PURCHASE RETURN', 'A', 'T', 'N', GOLD_PURCHASE],
  ] as const
).map(([book, name, shortName, workflow, itmType, bookType, inUse, acCode, series]) => ({
  ...{ book, name, shortName, workflow, itmType, bookType, inUse, acCode, series },
}));

/** BOOK_DETL of the web's Purchase Return book PRT after slot 1: 2 cash, 3 kasar (Ac_Ledr.cs:536-546). */
const RETURN_SLOTS = [
  { srNo: 2, acCode: 'CASH' },
  { srNo: 3, acCode: 'ROUNDOFF' },
];

type Absent = (table: string, where: string, ...parameters: unknown[]) => Promise<boolean>;

/** Adds the books a location lacks and returns how many; a book that is there, by code or by name, is never changed. */
export async function seedLitePurchaseBooks(
  tx: any,
  absent: Absent,
  tenantId: string,
  coCode: string,
  lcCode: string,
): Promise<number> {
  let created = 0;
  for (const b of LITE_PURCHASE_BOOKS) {
    const family = workflowPolicy[b.workflow];
    const free = await absent(
      'BOOK_DATA',
      '"CO_CODE"=$2 AND "LC_CODE"=$3 AND (btrim("CO_BOOK")=$4 OR upper(btrim("BOOK_NAME"))=$5)',
      coCode,
      lcCode,
      b.book,
      b.name.toUpperCase(),
    );
    if (!free) continue;
    const shared = [tenantId, coCode, lcCode, b.book, b.name, b.shortName];
    const kind = [family.inout, family.mainBook, b.itmType, b.bookType];
    await tx.$executeRawUnsafe(
      `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","BOOK_SNAME","BOOK_INOUT","MAIN_BOOK",
         "ITM_TYPE","BOOK_TYPE","CUR_USE","BOOK_SR_NAME","MENU_NAME","RESET_BOOK","DATA_TYPE","TRFR_BOOK","DATA_TRFR",
         "BOOK_TBL_NAME","BOOK_TBL_DETL","WITH_MOBILE_ENTRY")
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'N','A','N','N','PR_DATA','PR_DETL','N')`,
      ...shared,
      ...kind,
      b.inUse,
      b.series ?? null,
      b.workflow === 'PURCHASE' ? 'Purchase' : 'Purchase Rtn',
    );
    const rest =
      b.workflow === 'PURCHASE' ? PURCHASE_BOOK_SLOTS.filter((s) => s.srNo !== 1) : RETURN_SLOTS;
    for (const slot of [{ srNo: 1, acCode: b.acCode }, ...rest])
      await tx.$executeRawUnsafe(
        `INSERT INTO "BOOK_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","BOOK_SNAME","BOOK_INOUT","MAIN_BOOK",
           "ITM_TYPE","BOOK_TYPE","SR_NO","AC_CODE","AC_NAME","RESET_BOOK","DATA_TYPE")
         VALUES ($1::text,$2::text,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::text,
                 coalesce((SELECT "AC_NAME" FROM "AC_MAST" WHERE tenant_id=$1::text AND "CO_CODE"=$2::text
                             AND "AC_CODE"=$12::text ORDER BY row_id LIMIT 1),''),'N','A')`,
        ...shared,
        ...kind,
        slot.srNo,
        slot.acCode,
      );
    created += 1;
  }
  return created;
}
