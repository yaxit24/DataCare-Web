import assert from 'node:assert/strict';
import { PARTIES } from '../fixtures/catalogue.mjs';
import {
  createIssue,
  createReturn,
  ISSUE_BOOK,
  karigarRows,
  RETURN_BOOK,
} from './approvalHelpers.mjs';
import { newRow } from './gridRows.mjs';
import { purchaseReturnSetup } from './purchaseReturn.mjs';

/**
 * B361 and B364 (docs/parity/functions/tag-opening.md TOP-026, TOP-041, TOP-050, TOP-052): a saved tag that is weighed again,
 * where its new weight goes from there, and the cursor after Ctrl+D. TR_TAG_OPBL.cs, seen at 1366x768.
 */
export function tagOpeningWeightCases(h) {
  const { C, openScreen, pick, grid, fillTag, save, reopen, removeVoucher, pad } = h;
  const { OPEN_BOOK, TAG_GEN_BOOK, GOLD } = h;
  const small = async (ctx) => {
    const session = await ctx.session();
    await session.page.setViewportSize({ width: 1366, height: 768 });
    return session;
  };
  const saved = async (page) => {
    const response = await save(page);
    const body = await response.json();
    assert.ok(response.ok(), JSON.stringify(body));
    return { ...body, vchNo: pad(body.vchNo) };
  };
  /** The tag's own row: gross, net, karigar net and karigar fine. */
  const tagRow = async (ctx, book, vchNo) =>
    (
      await ctx.rows(
        `SELECT "ITM_GWT"::float8 g,"ITM_NWT"::float8 n,"KR_NET_WT"::float8 k,"KR_FINE"::float8 f
           FROM "BAR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY "SR_NO"`,
        book,
        vchNo,
      )
    ).map((row) => [row.g, row.n, row.k, row.f]);
  const stockRows = async (ctx, book, vchNo) =>
    (
      await ctx.rows(
        `SELECT "ITM_SIGN" s,"TAG_NO" t,"ITM_GWT"::float8 g,"ITM_NWT"::float8 n,"KR_NWT"::float8 k,"KR_FINE"::float8 f
           FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3 ORDER BY "SR_NO"`,
        book,
        vchNo,
      )
    ).map((row) => [
      row.s,
      String(row.t).trim() === 'N' ? 'loose' : 'tag',
      row.g,
      row.n,
      row.k,
      row.f,
    ]);
  /** Weighs the saved tag again: 5 g becomes 6 g. */
  async function weighAgain(page, vchNo, options) {
    await reopen(page, vchNo, options);
    const gross = grid(page, 'grossWt', 1);
    await gross.fill('6');
    await gross.blur();
    assert.equal(await grid(page, 'netWt', 1).inputValue(), '6.000');
    return saved(page);
  }
  const remove = async (page, url, book) => {
    const read = await page.request.get(`/api${url}?coBook=${book}`);
    assert.equal(read.status(), 200, await read.text());
    const { version } = await read.json();
    const gone = await page.request.delete(
      `/api${url}?coBook=${book}&expectedVersion=${encodeURIComponent(version)}`,
    );
    assert.ok(gone.ok(), await gone.text());
  };

  return [
    C(
      'b361.weighed-again-to-approval-and-supplier',
      'T09',
      'mutation',
      'TR_TAG_OPBL.cs:6417-6432, :6605-6625: a new GrWt gives KrNwt = GrWt - KrOthWt and KrFine again; Ac_Stock.cs:28; TR_APR_ISU.cs:3955-3992; TR_KR_ISU.cs:3421-3423',
      async (ctx) => {
        const { page } = await small(ctx);
        await openScreen(page);
        await fillTag(page, 1, { gross: '5', net: '5', touch: '100' });
        const opening = await saved(page);
        const tag = opening.tagNos[0];
        let issue;
        let back;
        let returned;
        try {
          assert.deepEqual(await tagRow(ctx, OPEN_BOOK, opening.vchNo), [[5, 5, 5, 5]]);
          await weighAgain(page, opening.vchNo);
          // Without a karigar touch the tag's own fine is KR_FINE (TR_TAG_OPBL.cs:11010-11012): 6 x 100 / 100.
          const tagNow = await tagRow(ctx, OPEN_BOOK, opening.vchNo);
          assert.deepEqual(tagNow, [[6, 6, 6, 6]]);
          const stockNow = await stockRows(ctx, OPEN_BOOK, opening.vchNo);
          assert.deepEqual(stockNow, [['+', 'tag', 6, 6, 6, 6]]);

          // Out on approval and back: both rows carry the karigar weight of 6.
          issue = await createIssue(ctx, tag, 'weighed again', { page });
          assert.deepEqual(await karigarRows(ctx, ISSUE_BOOK, issue.voucherNo), [[6, 6, 6]]);
          back = await createReturn(ctx, issue, 'weighed again', { page });
          assert.deepEqual(await karigarRows(ctx, RETURN_BOOK, back.voucherNo), [[6, 6, 6]]);

          // Back to the supplier: the return's NetWt is the tag's KR_NET_WT.
          const { openReturn, pickSupplier, cell, save: saveReturn, BOOK } = purchaseReturnSetup;
          await openReturn(page);
          await pickSupplier(page, PARTIES.local.code);
          const box = cell(page, 0, 'TagNo');
          await box.fill(tag);
          await box.locator('xpath=..').getByText(tag, { exact: true }).first().click();
          await page.waitForFunction(
            () => document.querySelector('input[aria-label="NetWt line 1"]')?.value === '6.000',
          );
          await cell(page, 0, 'Rate').fill('5000');
          const response = await saveReturn(page);
          assert.equal(response.status(), 201, await response.text());
          returned = pad((await response.json()).vchNo);
          const supplier = await stockRows(ctx, BOOK, returned);
          assert.deepEqual(
            supplier.map(([sign, , gross, net, karigar]) => [sign, gross, net, karigar]),
            [['-', 6, 6, 6]],
          );
          await remove(page, `/purchase-returns/${returned}`, BOOK);
          returned = undefined;
          return {
            observation: `tag ${tag} weighed again 5 to 6 g: tag, stock, approval out and back and supplier return all carry 6 g`,
            expected: 'karigar net weight and fine 6 in every row',
            database: { tag: tagNow, stock: stockNow, supplier },
            downstream: { issue: issue.voucherNo, back: back.voucherNo },
          };
        } finally {
          const { BOOK } = purchaseReturnSetup;
          if (returned) await remove(page, `/purchase-returns/${returned}`, BOOK);
          if (back) await remove(page, `/tour/return/${back.voucherNo}`, RETURN_BOOK);
          if (issue) await remove(page, `/tour/${issue.voucherNo}`, ISSUE_BOOK);
          await removeVoucher(page, opening.vchNo);
        }
      },
    ),
    C(
      'b361.only-tag-entry-loose-row',
      'T09',
      'mutation',
      'TR_TAG_OPBL.cs:6417-6432 and Ac_Stock.cs:22-36: the loose stock goes out by the karigar weight of the tags as they are now',
      async (ctx) => {
        const { page } = await small(ctx);
        await openScreen(page, { tagGen: true });
        await pick(page, 'Stock Item Code', GOLD);
        await fillTag(page, 1, { gross: '5', net: '5', touch: '100' });
        await fillTag(page, 2, { gross: '2', net: '2', touch: '100' });
        const made = await saved(page);
        try {
          await weighAgain(page, made.vchNo, { tagGen: true });
          const tags = await tagRow(ctx, TAG_GEN_BOOK, made.vchNo);
          assert.deepEqual(tags, [
            [6, 6, 6, 6],
            [2, 2, 2, 2],
          ]);
          const posted = await stockRows(ctx, TAG_GEN_BOOK, made.vchNo);
          assert.deepEqual(posted, [
            ['-', 'loose', 8, 8, 8, 8],
            ['+', 'tag', 6, 6, 6, 6],
            ['+', 'tag', 2, 2, 2, 2],
          ]);
          return {
            observation: `5 to 6 g beside a tag of 2 g: loose out ${posted[0][4]}, tags in 6 and 2`,
            expected: 'loose stock out 8 g karigar weight',
            database: { tags, posted },
            downstream: { voucher: made.vchNo },
          };
        } finally {
          await removeVoucher(page, made.vchNo, { tagGen: true });
        }
      },
    ),
    C(
      'b364.cursor-after-row-removal',
      'T10',
      'mutation',
      'TR_TAG_OPBL.cs:7590-7618 (Ctrl+D leaves the cursor in the cell) and :5406-5448 (every row counts in the total line, also the empty next one)',
      async (ctx) => {
        const { page } = await small(ctx);
        await openScreen(page);
        for (const [at, weight] of ['1', '2', '3'].entries())
          await fillTag(page, at + 1, { gross: weight, net: weight, touch: '100' });
        const made = await saved(page);
        const focus = () =>
          page.evaluate(() => {
            const cell = document.activeElement?.closest('[data-grid-row]');
            return cell ? [cell.dataset.gridRow, cell.dataset.gridColumn].map(Number) : null;
          });
        try {
          await reopen(page, made.vchNo);
          // The middle row, then the last one: the cursor stays in its column.
          const seen = [];
          for (const row of [2, 2]) {
            await grid(page, 'pcs', row).focus();
            const before = await focus();
            const left = await page.getByTestId('tag-opening-grid').locator('tr').count();
            await grid(page, 'pcs', row).press('Control+d');
            await page.waitForFunction(
              (count) =>
                document.querySelectorAll('[data-testid="tag-opening-grid"] tr').length === count,
              left - 1,
            );
            seen.push([before, await focus()]);
          }
          const column = seen[0][0][1];
          assert.deepEqual(seen, [
            [
              [1, column],
              [1, column],
            ],
            [
              [1, column],
              [0, column],
            ],
          ]);
          assert.equal(await grid(page, 'grossWt', 1).inputValue(), '1.000');
          // A next row comes with one piece, and the total line counts it as the desktop's does.
          const pieces = async () => {
            const cells = page.getByTestId('tag-opening-totals').locator('td');
            return (await cells.allTextContents()).map((text) => text.trim());
          };
          const one = await pieces();
          await newRow(page);
          const two = await pieces();
          assert.ok(one.includes('1') && two.includes('2'), JSON.stringify({ one, two }));
          return {
            observation: `cursor after Ctrl+D: ${JSON.stringify(seen)}; pieces in the total line 1, then 2 with the next row`,
            expected: 'the same column of the row that moved up, or of the last row',
            database: { voucher: made.vchNo },
            downstream: { tags: made.tagNos },
          };
        } finally {
          await page.goto('about:blank');
          await removeVoucher(page, made.vchNo);
        }
      },
    ),
  ];
}
