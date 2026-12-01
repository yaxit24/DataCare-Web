/**
 * U26: which sidebar entries are active for the current address.
 *
 * Several menus share a path and differ by query (Cash Received `/txn/receipt`, Bank Received
 * `/txn/receipt?mode=BANK`). An entry fits when its path is the page's path and each of its query parameters has the
 * same value in the address; among the entries that fit, only those naming the most parameters are active. So the
 * bank page lights Bank Received alone, and the plain page Cash Received alone. Extra parameters the menu does not name
 * (a voucher number) do not matter.
 */
export function activeNavHrefs(
  pathname: string,
  search: string,
  hrefs: readonly string[],
): string[] {
  const current = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  let best = -1;
  let active: string[] = [];
  for (const href of new Set(hrefs)) {
    const at = href.indexOf('?');
    const path = at < 0 ? href : href.slice(0, at);
    if (path !== pathname) continue;
    const wanted = new URLSearchParams(at < 0 ? '' : href.slice(at + 1));
    let named = 0;
    let fits = true;
    wanted.forEach((value, key) => {
      named += 1;
      if (current.get(key) !== value) fits = false;
    });
    if (!fits) continue;
    if (named > best) {
      best = named;
      active = [href];
    } else if (named === best) active.push(href);
  }
  return active;
}
