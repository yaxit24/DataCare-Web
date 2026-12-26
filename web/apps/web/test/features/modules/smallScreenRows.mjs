import assert from 'node:assert/strict';
import { fiscalYearStart } from '../fixtures/businessClock.mjs';
import { pickHelpRow, readHelp } from './codeHelpShared.mjs';

/**
 * Rows of the function ledger (docs/parity/functions) that a few small screens share: the Exit button, the book box and
 * its help, the names beside the codes, the keys of Year Create. Each group belongs to the feature of its screen and is
 * run with that module; `C` is the module's case builder.
 */
const box = (page, name) => page.getByLabel(name, { exact: true });
const focusedId = (page) => page.evaluate(() => document.activeElement?.id ?? '');

/** Exit closes the form: back to the screen it was opened from, nothing sent and nothing asked. */
export const exitCase = (C, { source, path, heading }) =>
  C('rows.exit-closes', 'T17', 'read-only', source, async (ctx) => {
    const { page } = await ctx.session();
    await page.goto('/dashboard');
    await page.goto(path);
    await page.getByRole('heading', { name: heading, exact: true }).waitFor();
    await page.waitForLoadState('networkidle');
    const writes = [];
    page.on('request', (r) => r.method() !== 'GET' && writes.push(`${r.method()} ${r.url()}`));
    await page.getByRole('button', { name: 'Exit', exact: true }).click();
    await page.waitForURL('**/dashboard');
    assert.deepEqual(writes, []);
    return { observation: `Exit left ${heading} for the screen before it`, expected: 'closed' };
  });

export const yearCreateRowCases = (C) => [
  C(
    'rows.partial-dates-enter-and-escape',
    'T17',
    'read-only',
    'MS_YEAR.cs:1096-1138: Enter completes a partial date (DC_Main.cs:1561-1683) and goes on; :1083: Enter on an empty year code stays; :951-958: Esc closes the form (YCR-006, YCR-008)',
    async (ctx) => {
      const { page } = await ctx.session();
      await page.goto('/dashboard');
      await page.goto('/masters/year-create');
      const code = box(page, 'Create New Year');
      const opening = box(page, 'Opening Date');
      const closing = box(page, 'Closing Date');
      const id = (locator) => locator.getAttribute('id');
      await page.waitForFunction(
        (at) => /^\d{4}-\d{4}$/.test(document.getElementById(at)?.value ?? ''),
        await id(code),
      );
      await code.fill('');
      await code.press('Enter');
      assert.equal(await focusedId(page), await id(code), 'an empty year code keeps the cursor');
      await code.fill('2044-2045');
      await code.press('Enter');
      assert.equal(await focusedId(page), await id(opening));
      const year = fiscalYearStart();
      await opening.fill('15/05');
      await opening.press('Enter');
      assert.equal(await opening.inputValue(), `15/05/${year}`);
      assert.equal(await focusedId(page), await id(closing));
      await closing.fill('14/02');
      await closing.press('Enter');
      assert.equal(await closing.inputValue(), `14/02/${year + 1}`);
      assert.equal(
        await page.evaluate(() => document.activeElement?.textContent?.trim()),
        'Create Year',
      );
      await page.keyboard.press('Escape');
      await page.waitForURL('**/dashboard');
      return {
        observation: 'the dates were completed, the cursor went on, Esc closed the form',
        expected: [`15/05/${year}`, `14/02/${year + 1}`],
      };
    },
  ),
];

/** The location's books by name, as the desktop's help lists them. */
const booksOf = (ctx) =>
  ctx.rows(
    `SELECT btrim("CO_BOOK") code,btrim("BOOK_NAME") name FROM "BOOK_DATA"
      WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='01' ORDER BY "BOOK_NAME","CO_BOOK"`,
  );

export const gstReportRowCases = (C) => [
  C(
    'rows.names-beside-the-codes',
    'T02',
    'read-only',
    'RP_GST.cs:1783-1822, :1829-1890: a known book or party code shows its name beside it, an unknown one opens the help whose pick fills both (RGS-007)',
    async (ctx) => {
      const { page } = await ctx.session();
      await page.goto('/reports/gst-report');
      const books = await booksOf(ctx);
      const book = books.find((b) => books.filter((o) => o.name === b.name).length === 1);
      const [party] = await ctx.rows(
        `SELECT btrim("AC_CODE") code,btrim("AC_NAME") name FROM "AC_MAST"
          WHERE tenant_id=$1 AND "CO_CODE"='01' AND btrim("AC_CODE")='CASH'`,
      );
      const field = (name) => box(page, name).locator('xpath=ancestor::div[@class="field"][1]');
      await box(page, 'Book').fill('ZZQ');
      await box(page, 'Book').press('Enter');
      await pickHelpRow(page, book.code);
      await field('Book').getByText(book.name, { exact: true }).waitFor();
      assert.equal(await box(page, 'Book').inputValue(), book.code);
      await box(page, 'Party Code').fill(party.code);
      await box(page, 'Party Code').press('Enter');
      await field('Party Code').getByText(party.name, { exact: true }).waitFor();
      await ctx.shot(page, 'names');
      await page.getByRole('button', { name: 'Cancel', exact: true }).click();
      await page.waitForFunction(() => document.querySelector('[aria-label="Book"]')?.value === '');
      assert.equal(await field('Book').getByText(book.name, { exact: true }).count(), 0);
      assert.equal(await field('Party Code').getByText(party.name, { exact: true }).count(), 0);
      return { observation: 'both names shown, both gone after Cancel', expected: { book, party } };
    },
  ),
];

export const tagStockRowCases = (C) => [
  C(
    'rows.book-help',
    'T17',
    'read-only',
    "RP_TAG.cs:9701-9734: Enter on an unknown book opens the help of the location's books by name, and its pick fills the box (RTG-006)",
    async (ctx) => {
      const { page } = await ctx.session();
      await page.goto('/reports/tag-stock');
      await page.getByRole('heading', { name: 'Tag Stock', exact: true }).waitFor();
      await page.waitForLoadState('networkidle');
      const books = await booksOf(ctx);
      const book = box(page, 'Book');
      await book.fill('ZZQ');
      await book.press('Enter');
      const help = await readHelp(page);
      assert.equal(help.rows, books.length);
      await book.fill('ZZQ');
      await book.press('Enter');
      await pickHelpRow(page, books[0].code);
      await page.waitForFunction(
        (code) => document.querySelector('[aria-label="Book"]')?.value === code,
        books[0].code,
      );
      return { observation: `${help.rows} books; ${books[0].code} taken`, expected: books[0] };
    },
  ),
];
