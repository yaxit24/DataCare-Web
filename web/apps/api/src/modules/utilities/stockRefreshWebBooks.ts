/**
 * The web's own book families, as the Stock check reads them next to the desktop's (findings Z21 G384 and G383; owner
 * decision of 1 Jan 2027, docs/handbook/web/desktop-adaptations.md "Book families the web names its own way").
 *
 * `stockRefreshSpecs.ts` and `stockRefreshDerivedSpecs.ts` keep the desktop's WHERE as the desktop writes it, and
 * `stockRefreshCoverage.test.ts` proves them against `Ac_Stock.cs`. The reader (`stockRefresh.ts`) widens them here, so
 * no company's data has to change:
 *
 * - G384: the web seeds a Tag Opening book TOP with MAIN_BOOK 'TAG OPENING' next to IOP 'OPSTK'. The desktop has only
 *   'OPSTK' (book 000), and Tag_Opbl_Stk and Dm_Tag_Detl read `MAIN_BOOK IN ('OPSTK', ...)` (Ac_Stock.cs:24-35, :743).
 *   Where the desktop asks for 'OPSTK', 'TAG OPENING' counts too.
 * - G383: Ord_Adj_Stk reads the BAR_CAN_DETL lines of an ORDER CANCEL book only when its BOOK_INOUT is 'I'
 *   (Ac_Stock.cs:616). The desktop's 081 is 'I', the web's ORC 'O'. ORDER CANCEL has one direction only, so the check
 *   takes the book whatever its BOOK_INOUT.
 */

/** The web's family names that count as a desktop family. */
const WEB_FAMILIES: Readonly<Record<string, readonly string[]>> = {
  OPSTK: ['TAG OPENING'],
};

/** The families whose books have one direction only: the desktop's BOOK_INOUT test does not apply to them. */
const ONE_DIRECTION: ReadonlySet<string> = new Set(['ORDER CANCEL']);

/** The desktop's MAIN_BOOK list with the web's names of the same families added. */
export function readerBooks(books: readonly string[]): string[] {
  return [...new Set(books.flatMap((b) => [b, ...(WEB_FAMILIES[b] ?? [])]))];
}

/** The desktop's BOOK_INOUT test, or none when every book of the statement is of a one-direction family. */
export function readerInout(
  books: readonly string[],
  inout: 'I' | 'O' | undefined,
): 'I' | 'O' | undefined {
  return books.length && books.every((b) => ONE_DIRECTION.has(b)) ? undefined : inout;
}
