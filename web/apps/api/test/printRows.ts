/**
 * The lines of a printed page: the kind of each line, then its texts from left to right. A page of reports/crystalPage.ts has
 * them in `<b>`, one that is still a table in its cells.
 */
export const printRows = (html: string): string[][] =>
  [...html.matchAll(/<tr(?: class="np")? data-row="([a-z-]+)"[^>]*>(.*?)<\/tr>/gs)].map((m) => [
    m[1]!,
    ...[
      ...m[2]!.matchAll(
        m[2]!.includes('<div class="') ? /<b[^>]*>(.*?)<\/b>/gs : /<t[dh][^>]*>(.*?)<\/t[dh]>/gs,
      ),
    ].map((c) => c[1]!),
  ]);

/** The lines of one kind, without the kind. */
export const printRowsOf = (html: string, kind: string): string[][] =>
  printRows(html)
    .filter((r) => r[0] === kind)
    .map((r) => r.slice(1));

/** The column headings of the page. */
export const printHeads = (html: string): string[] =>
  [
    ...html
      .split('</thead>')[0]!
      .split('<thead>')[1]!
      .matchAll(/<b class="i\d+"(?: style="[^"]*")?>(.*?)<\/b>/g),
  ].map((m) => m[1]!);

/** The lines of one kind in one half (Jma, Udr) of a page of two halves. */
export const halfRowsOf = (html: string, half: 'Jma' | 'Udr', kind: string): string[][] =>
  [
    ...html.matchAll(
      new RegExp(`<div data-half="${half}" data-row="${kind}" [^>]*>(.*?)</div>`, 'gs'),
    ),
  ].map((m) => [...m[1]!.matchAll(/<b [^>]*>(.*?)<\/b>/gs)].map((c) => c[1]!));

/** The first field of that name on the page, undefined when the page has none. */
export const printField = (html: string, col: string): string | undefined =>
  html.match(new RegExp(`<b [^>]*data-col="${col}"[^>]*>(.*?)</b>`))?.[1];
