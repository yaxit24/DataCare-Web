import assert from 'node:assert/strict';

/**
 * U126: every printed grid row of an RP_ALL report renders as a table row, and each cell sits under its own column
 * header (a row of kind "row" once took the global `.row` flexbox and wrapped its cells out from under the headers).
 * Checks the first `limit` body rows of the first `table.grid` on the page.
 */
export async function assertGridAligned(page, limit = 40) {
  const report = await page
    .locator('table.grid')
    .first()
    .evaluate((table, max) => {
      const heads = [...table.querySelectorAll('thead tr:last-child th')].map((th) => {
        const r = th.getBoundingClientRect();
        return { left: Math.round(r.left), width: Math.round(r.width) };
      });
      const rows = [...table.querySelectorAll('tbody tr')].slice(0, max).map((tr) => ({
        display: getComputedStyle(tr).display,
        wraps: [...tr.children].some((td) => getComputedStyle(td).whiteSpace !== 'nowrap'),
        cells: [...tr.children].map((td) => ({
          left: Math.round(td.getBoundingClientRect().left),
          span: Number(td.getAttribute('colspan') ?? 1),
        })),
      }));
      return { heads, rows };
    }, limit);
  assert.ok(report.rows.length > 0, 'the grid has rows');
  for (const [i, row] of report.rows.entries()) {
    assert.equal(row.display, 'table-row', `row ${i} renders as a table row`);
    assert.equal(row.wraps, false, `row ${i} cells do not wrap`);
    let col = 0;
    for (const cell of row.cells) {
      const head = report.heads[col];
      assert.ok(head, `row ${i} has no more cells than headers`);
      assert.ok(Math.abs(cell.left - head.left) <= 1, `row ${i} cell ${col} sits under its header`);
      col += cell.span;
    }
  }
  return { rows: report.rows.length, columns: report.heads.length };
}
