/**
 * Which sidebar entry is the open screen (U26).
 *
 * Two menus can open the same page with different query parameters: Cash Received is `/txn/receipt` and Bank
 * Received `/txn/receipt?mode=BANK` (liteMenus.ts). Matching on the path alone lit both. An entry is active when its
 * path is the current path and every query parameter it names has the current value; of the entries that match, only
 * the most specific (the most parameters) is active, so `/txn/receipt?mode=BANK` lights Bank Received alone and
 * `/txn/receipt` Cash Received alone.
 */
function parts(href: string): { path: string; params: URLSearchParams } {
  const at = href.indexOf('?');
  return at < 0
    ? { path: href, params: new URLSearchParams() }
    : { path: href.slice(0, at), params: new URLSearchParams(href.slice(at + 1)) };
}

/** How many of the entry's parameters the current address carries, or -1 when the entry does not match it. */
function matchScore(href: string, pathname: string, search: URLSearchParams): number {
  const { path, params } = parts(href);
  if (path !== pathname) return -1;
  let score = 0;
  for (const [key, value] of params) {
    if (search.get(key) !== value) return -1;
    score += 1;
  }
  return score;
}

/** The href of the active entry among `hrefs` for the current address, or null when none matches. */
export function activeNavHref(
  hrefs: readonly string[],
  pathname: string,
  search: string | URLSearchParams,
): string | null {
  const current = typeof search === 'string' ? new URLSearchParams(search) : search;
  let best: string | null = null;
  let bestScore = -1;
  for (const href of hrefs) {
    const score = matchScore(href, pathname, current);
    if (score > bestScore) {
      best = href;
      bestScore = score;
    }
  }
  return best;
}
