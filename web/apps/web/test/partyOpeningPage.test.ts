import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const path = (file: string) => join(__dirname, '..', 'app/(app)/txn/ac-opbl', file);
const read = (file: string) => readFileSync(path(file), 'utf8');
/** The count `wc -l` gives: the newline that ends the file is not a line. */
const lines = (text: string) => text.split('\n').length - (text.endsWith('\n') ? 1 : 0);

/**
 * Size and structure of the Party Opening screen (engineering-standards §9: a page is at most 600 lines and a file that is
 * already over the limit may not grow). The page was 636 lines before WP-M1F; the bill-wise grid, its cells and its keys
 * live in BillGrid.tsx, the bill rows' model in bills.ts.
 */
describe('Party Opening page: split into the page, the bill grid and the bill rows model', () => {
  it('keeps the page under the 600-line limit', () => {
    expect(lines(read('page.tsx'))).toBeLessThanOrEqual(600);
  });
  it('renders the bill table in BillGrid.tsx, not in the page', () => {
    expect(existsSync(path('BillGrid.tsx'))).toBe(true);
    expect(existsSync(path('bills.ts'))).toBe(true);
    const page = read('page.tsx');
    expect(page).toContain("from './BillGrid'");
    // The opening list on the right is a table of the page's own; the bill grid's rows, cells and keys are not.
    for (const part of [
      'data-grid-column',
      'billGridKeyDown',
      'BILL_COLUMNS.map(',
      'Bill-wise opening',
    ])
      expect(page).not.toContain(part);
    const grid = read('BillGrid.tsx');
    expect(grid).toContain('<table');
    expect(grid).toContain('data-grid-column={ci}');
    expect(lines(grid)).toBeLessThanOrEqual(600);
  });
  it('leaves Esc to the screen, and says so where the grid hook is given its no-op', () => {
    const grid = read('BillGrid.tsx');
    expect(grid).toMatch(/onEscape: \(\) => \{\}, \/\/ .*billGridKeyDown/);
  });
});
