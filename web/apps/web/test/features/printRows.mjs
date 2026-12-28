import assert from 'node:assert/strict';

/**
 * Reads a printed page of the API as HTML: the kind of each line, then its texts from left to right. A page drawn from a Crystal
 * layout has its texts in `<b>` at fixed places, one that is still a table in its cells.
 */
export const printRows = (html) =>
  [...html.matchAll(/<tr(?: class="np")? data-row="([a-z-]+)"[^>]*>(.*?)<\/tr>/gs)].map((m) => [
    m[1],
    ...[
      ...m[2].matchAll(
        m[2].includes('<div class="') ? /<b[^>]*>(.*?)<\/b>/gs : /<t[dh][^>]*>(.*?)<\/t[dh]>/gs,
      ),
    ].map((c) => c[1]),
  ]);

/** The lines of one kind, without the kind. */
export const printRowsOf = (html, kind) =>
  printRows(html)
    .filter((r) => r[0] === kind)
    .map((r) => r.slice(1));

/** The first field of that name on the page, undefined when it has none. */
export const printField = (html, col) =>
  html.match(new RegExp(`<b [^>]*data-col="${col}"[^>]*>(.*?)</b>`))?.[1];

/** The column headings of a page drawn from a layout. */
export const printHeads = (html) => {
  const head = /<thead>(.*?)<\/thead>/s.exec(html);
  assert.ok(head, 'the page has a heading');
  return [...head[1].matchAll(/<b class="i\d+"(?: style="[^"]*")?>(.*?)<\/b>/g)].map((m) => m[1]);
};
