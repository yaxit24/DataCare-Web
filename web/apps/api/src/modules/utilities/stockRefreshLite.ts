/**
 * The voucher types the Lite edition makes, from the desktop's own dispatch (WP-D3F, G109).
 *
 * The Lite edition shows the 49 `MENU_DATA` rows of type `L` (`MDI_FORM.cs:11236-11330`, the rows are in
 * `docs/handbook/menu-editions.json`). A menu that writes stock opens its form through `CurBookHelp(<MAIN_BOOK>)` in
 * `MDI_FORM.cs`, which offers exactly the books of that `MAIN_BOOK` (`DC_Main.cs:1489-1500`). So the books a Lite company
 * can hold stock vouchers in are the `MAIN_BOOK` values below, and the Item Opening rows, which take no book. Data Import
 * (Lite Soft) and Balance TrFr write the same Item Opening rows and tags of book `000` (`UT_IMPORT.cs:5098`), so they add
 * no voucher type of their own.
 *
 * `stockRefreshCoverage.test.ts` reads `MDI_FORM.cs` and the menu list and proves every row: the menu is a Lite menu,
 * its `case` sits at the cited line and the first book help of that case names the `MAIN_BOOK`. Nothing here reads the
 * database.
 */
export interface LiteStockMenu {
  /** The Lite menu caption (`MENU_DATA.SM_NAME`). */
  menu: string;
  /** `MDI_FORM.cs` line of the menu's `case "<menu>":`. */
  dispatch: number;
  /** The `MAIN_BOOK` its book help opens; null for Item Opening, which takes no book. */
  mainBook: string | null;
}

export const LITE_STOCK_MENUS: readonly LiteStockMenu[] = [
  { menu: 'Item Opening', dispatch: 7690, mainBook: null },
  { menu: 'Tag Opening', dispatch: 7700, mainBook: 'OPSTK' },
  { menu: 'Purchase', dispatch: 7865, mainBook: 'PURCHASE' },
  { menu: 'Purchase Rtn', dispatch: 7893, mainBook: 'PURC RETURN' },
  { menu: 'Sales', dispatch: 7918, mainBook: 'SALES' },
  { menu: 'Sales Return', dispatch: 7966, mainBook: 'SALES RETURNE' },
  { menu: 'Sales Order', dispatch: 7992, mainBook: 'SALES ORDER' },
  { menu: 'Wh Sales', dispatch: 8040, mainBook: 'WH SALES' },
  { menu: 'Approval Isu', dispatch: 8300, mainBook: 'APR ISU' },
  { menu: 'Approval Rtn', dispatch: 8312, mainBook: 'APR RTN' },
  { menu: 'Only Tag Entry', dispatch: 8574, mainBook: 'TAG GEN' },
  { menu: 'Tag Cancel', dispatch: 8585, mainBook: 'TAG CANCEL' },
  { menu: 'Stock Adjust', dispatch: 8616, mainBook: 'STOCK ADJUST' },
  { menu: 'Order Cancel', dispatch: 8628, mainBook: 'ORDER CANCEL' },
];

/** The `MAIN_BOOK` values a Lite company can hold stock vouchers in. */
export const LITE_MAIN_BOOKS: ReadonlySet<string> = new Set(
  LITE_STOCK_MENUS.flatMap((m) => (m.mainBook ? [m.mainBook] : [])),
);

/** The source table of the one Lite voucher type that takes no book: the Item Opening lines. */
export const LITE_BOOKLESS_TABLES: ReadonlySet<string> = new Set(['ITM_OPBL']);

/**
 * Restricts statements to the books a Lite menu opens: each keeps only its Lite books, and one that reads only other
 * books is left out (it is named as not checked in `stockRefreshCoverage.ts`). A statement that selects no book stays.
 */
export function liteOnly<T extends { books?: readonly string[] }>(statements: readonly T[]): T[] {
  return statements.flatMap((s) => {
    if (!s.books) return [s];
    const books = s.books.filter((b) => LITE_MAIN_BOOKS.has(b));
    return books.length ? [{ ...s, books }] : [];
  });
}
