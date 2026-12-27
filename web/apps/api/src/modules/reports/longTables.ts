/**
 * A year's report is one table of tens of thousands of rows, and Chromium's print of one such table grows much faster
 * than its length: 5,000 rows take a second, 20,000 up to 39, and 40,000 fail. Cut into tables of ROWS_PER_TABLE rows,
 * each with the same heading and column widths, the time grows with the rows (40,000 in about 12 seconds) and the pages
 * stay the same, but for one more heading line where a piece starts.
 */
export const ROWS_PER_TABLE = 1_000;

const PX: Record<string, number> = { px: 1, mm: 96 / 25.4, cm: 96 / 2.54, in: 96, pt: 96 / 72 };

/** The room between the side margins of an A4 page in CSS pixels, so the column widths are measured as they print. */
export function printWidth(html: string): number {
  // A document may carry more than one rule: the paper in one, the page number in another.
  const rule = [...html.matchAll(/@page\s*\{([^}]*)\}/gi)].map((m) => m[1]).join(';');
  const paper = /size:[^;]*landscape/i.test(rule) ? 1123 : 794;
  const margins = (/margin:\s*([^;]+)/i.exec(rule)?.[1] ?? '0').trim().split(/\s+/);
  const side = (value: string | undefined) => {
    const [, n, unit] = /^([\d.]+)(px|mm|cm|in|pt)?$/i.exec(value ?? '') ?? [];
    return n ? Number(n) * (PX[(unit ?? 'px').toLowerCase()] ?? 1) : 0;
  };
  const right = margins[1] ?? margins[0];
  return Math.floor(paper - side(right) - side(margins[3] ?? right));
}

/** Runs in the page, as text: the API is compiled without the browser's types. No document script runs there. */
const SPLIT = `((size) => {
  let made = 0;
  for (const table of [...document.querySelectorAll('table')]) {
    const bodies = [...table.tBodies];
    const rows = bodies.reduce((n, body) => n + body.rows.length, 0);
    if (rows <= size || table.querySelector('[rowspan]') || table.parentElement.closest('table:not(.sheet)')) continue;
    // Every piece gets the widths the whole table has.
    let widest = null;
    for (const row of table.rows)
      if (![...row.cells].some((c) => c.colSpan > 1) && (!widest || row.cells.length > widest.cells.length)) widest = row;
    if (!widest) continue;
    const whole = table.getBoundingClientRect().width;
    const room = table.parentElement.getBoundingClientRect().width;
    const group = document.createElement('colgroup');
    for (const cell of widest.cells) {
      const col = document.createElement('col');
      col.style.width = (100 * cell.getBoundingClientRect().width) / whole + '%';
      group.append(col);
    }
    for (const old of [...table.children].filter((c) => c.tagName === 'COLGROUP')) old.remove();
    table.style.tableLayout = 'fixed';
    table.style.width = Math.min(100, (100 * whole) / room) + '%';
    const piece = () => {
      const part = table.cloneNode(false);
      part.removeAttribute('id');
      part.style.marginTop = '0';
      part.style.marginBottom = '0';
      part.append(group.cloneNode(true));
      if (table.tHead) part.append(table.tHead.cloneNode(true));
      return part;
    };
    const pieces = [];
    let part = null;
    let left = 0;
    for (const body of bodies) {
      const all = [...body.rows];
      for (let i = 0; i < all.length; ) {
        if (!left) {
          part = piece();
          pieces.push(part);
          left = size;
        }
        const target = body.cloneNode(false);
        const take = all.slice(i, i + left);
        target.append(...take);
        part.append(target);
        i += take.length;
        left -= take.length;
      }
    }
    pieces[0].style.marginTop = table.style.marginTop;
    pieces[pieces.length - 1].style.marginBottom = table.style.marginBottom;
    if (table.caption) pieces[0].prepend(table.caption);
    if (table.tFoot) pieces[pieces.length - 1].append(table.tFoot);
    table.replaceWith(...pieces);
    made += pieces.length;
  }
  return made;
})`;

/** Cut the long tables of a loaded page; answers how many pieces were made. */
export async function splitLongTables(page: any, html: string): Promise<number> {
  // A short document is printed untouched.
  if ((html.match(/<tr[\s>]/gi)?.length ?? 0) <= ROWS_PER_TABLE) return 0;
  await page.setViewportSize({ width: printWidth(html), height: 900 });
  await page.emulateMedia({ media: 'print' });
  return page.evaluate(`${SPLIT}(${ROWS_PER_TABLE})`);
}
