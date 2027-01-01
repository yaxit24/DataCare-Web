import assert from 'node:assert/strict';
import { hold } from './holdAnswers.mjs';
import { fillVoucherNo } from './voucherBox.mjs';

/**
 * B397: a new voucher's tax follows the book ON THE SCREEN. Up in the voucher number box steps to the book's next
 * number and clears the form (tVchNo_KeyDown and CLEAR_DATA: TR_PURC.cs:14407-14432, :12017-12058; TR_SALE.cs:17193-17222,
 * :14168-14184), which proposes the tax of the form's own book. The web's clear ran after the `/vouchers/neighbour`
 * await from the render the key was pressed in, so a book chosen meanwhile got the OLD book's tax. This case holds that
 * answer, chooses a non-tax copy of the book, lets the answer go, and reads the tax row: it must stay blank.
 */

/** A copy of `book` as `code` with BOOK_TYPE `type`; the returned function removes it. */
export async function copyBook(ctx, book, code, type) {
  const exec = (sql) => ctx.owner.$executeRawUnsafe(sql, ctx.tenantId);
  await exec(
    `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","BOOK_SNAME","MAIN_BOOK",
       "BOOK_INOUT","CUR_USE","BOOK_TBL_NAME","BOOK_TBL_DETL","DATA_TYPE","BOOK_TYPE","ITM_TYPE")
     SELECT tenant_id,"CO_CODE","LC_CODE",'${code}','B397 ${code}','${code}',"MAIN_BOOK","BOOK_INOUT",'Y',
            "BOOK_TBL_NAME","BOOK_TBL_DETL","DATA_TYPE",${type === null ? 'NULL' : `'${type}'`},"ITM_TYPE"
       FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "CO_BOOK"='${book}'
        AND NOT EXISTS (SELECT 1 FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${code}')`,
  );
  await exec(
    `INSERT INTO "BOOK_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","SR_NO","AC_CODE","MAIN_BOOK","BOOK_INOUT")
     SELECT tenant_id,"CO_CODE","LC_CODE",'${code}',"SR_NO","AC_CODE","MAIN_BOOK","BOOK_INOUT"
       FROM "BOOK_DETL" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "CO_BOOK"='${book}'
        AND NOT EXISTS (SELECT 1 FROM "BOOK_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='${code}')`,
  );
  return async () => {
    for (const table of ['BOOK_DETL', 'BOOK_DATA'])
      await exec(`DELETE FROM "${table}" WHERE tenant_id=$1 AND "CO_BOOK"='${code}'`);
  };
}

/**
 * The case. `open(page)` opens the screen on `book` and returns its book box; `taxCode(page)` reads the tax row's code;
 * `choose(page, books, code)` picks a book and waits for what the screen reads for it (the Sales tax list).
 */
export const neighbourTaxRaceCase = (
  C,
  {
    id,
    source,
    book,
    nonTax,
    type,
    taxed,
    open,
    taxCode,
    choose = (page, books, code) => books.selectOption(code),
  },
) =>
  C(id, 'T05', 'read-only', source, async (ctx) => {
    const drop = await copyBook(ctx, book, nonTax, type);
    try {
      const { page } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      const books = await open(page);
      const codeIs = async (want, when) => {
        let found = await taxCode(page);
        for (let i = 0; i < 30 && found !== want; i++) {
          await page.waitForTimeout(100);
          found = await taxCode(page);
        }
        assert.equal(found, want, `tax code ${when}: expected "${want}", found "${found}"`);
        return found;
      };
      const onBook = await codeIs(taxed, `on ${book}`);
      const number = page.getByLabel('Voucher No', { exact: true });
      let next = '';
      for (let i = 0; i < 50 && !(next = await number.inputValue()); i++)
        await page.waitForTimeout(100);
      assert.ok(next, 'Voucher No shows the next number');
      // One below the next number: Up reaches the next number, so the answer is "new" (list.ts neighbourVoucher).
      await fillVoucherNo(page, String(Math.max(Number(next) - 1, 0)).padStart(5, '0'));
      const held = await hold(page, (url) => url.pathname === '/api/vouchers/neighbour');
      let whileHeld;
      let afterRelease;
      try {
        await number.press('ArrowUp');
        await held.asked;
        await choose(page, books, nonTax);
        whileHeld = await codeIs('', `on ${nonTax} while the neighbour answer is held`);
        await held.release();
        await page.waitForTimeout(300);
        afterRelease = await codeIs('', `on ${nonTax} after the late clear`);
      } finally {
        await held.stop();
      }
      assert.equal(await books.inputValue(), nonTax, `${nonTax} stays the book on the screen`);
      await choose(page, books, book);
      const back = await codeIs(taxed, `back on ${book}`);
      return {
        observation: `${book} proposed "${onBook}"; Up held, ${nonTax} chosen: "${whileHeld}" while held, "${afterRelease}" after the late clear; ${book} again "${back}"`,
        expected: { onBook: taxed, nonTax: '', back: taxed },
        output: { onBook, whileHeld, afterRelease, back },
      };
    } finally {
      await drop();
    }
  });
