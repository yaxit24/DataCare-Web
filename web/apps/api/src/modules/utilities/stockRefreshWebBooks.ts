/**
 * The web's own book families, as the Stock check reads them next to the desktop's (finding Z21 G384; decided by the
 * Mac, 1 Jan 2027, docs/handbook/web/desktop-adaptations.md, section "Company template" (Z21)).
 *
 * `stockRefreshSpecs.ts` and `stockRefreshDerivedSpecs.ts` keep the desktop's WHERE as the desktop writes it, and
 * `stockRefreshCoverage.test.ts` proves them against `Ac_Stock.cs`. The reader (`stockRefresh.ts`) widens them here, so
 * no company's data has to change:
 *
 * - G384: the web seeds a Tag Opening book TOP with MAIN_BOOK 'TAG OPENING' next to IOP 'OPSTK'. The desktop has only
 *   'OPSTK' (book 000), and Tag_Opbl_Stk and Dm_Tag_Detl read `MAIN_BOOK IN ('OPSTK', ...)` (Ac_Stock.cs:24-35, :743).
 *   Where the desktop asks for 'OPSTK', 'TAG OPENING' counts too.
 */

/** The web's family names that count as a desktop family. */
const WEB_FAMILIES: Readonly<Record<string, readonly string[]>> = {
  OPSTK: ['TAG OPENING'],
};

/** The desktop's MAIN_BOOK list with the web's names of the same families added. */
export function readerBooks(books: readonly string[]): string[] {
  return [...new Set(books.flatMap((b) => [b, ...(WEB_FAMILIES[b] ?? [])]))];
}
