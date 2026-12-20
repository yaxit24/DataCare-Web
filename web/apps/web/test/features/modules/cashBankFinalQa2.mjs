import assert from 'node:assert/strict';
import { PARTIES } from '../fixtures/catalogue.mjs';
import { C, enter, openForm } from './cashBankSupport.mjs';

/**
 * Win(2) final QA part 2 (WIN2-QA-2 Q3-01, plan row U262): the multi-line Cash/Bank grid shows the picked party's balance
 * in the LOpAmt label under the grid. Part of the `cash-bank` feature, run with cashBank.mjs.
 *
 * Desktop: TEXT_ENTRY_KeyDown column 1 (TR_CASH.cs:2275-2289) runs MsAcBal(code, mVchDate + " " + mTime) after a pick and
 * writes "<abs> : Cr Amt" (Cr minus Dr above zero) or "<abs> : Dr Amt", ": Amt" for nothing owed. DC_Main.MsAcBal
 * (DC_Main.cs:1451-1475) sums AC_DATA.CR_AMT - DR_AMT of the company, location and year with ENTRY_TIME before that
 * moment (every row here was saved before the form opened). DISPLAY_DATA shows row 1's (:2786-2804) and CLEAR_DATA blanks it to ": Amt" (:2664). The expected figures below
 * are that SQL, read independently of the web.
 */
const balanceOf = async (ctx, code, cutoff) => {
  const [row] = await ctx.rows(
    `SELECT coalesce(sum(coalesce("CR_AMT",0) - coalesce("DR_AMT",0)),0)::float b FROM "AC_DATA"
      WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='01' AND "AC_CODE"=$2
        AND "CO_YEAR"=(SELECT "CO_YEAR" FROM "YEAR_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' ORDER BY "OP_DATE" DESC LIMIT 1)
        AND "ENTRY_TIME" < $3::timestamp`,
    code,
    cutoff,
  );
  return Math.round(Number(row.b) * 100) / 100;
};
const labelOf = (value) =>
  value > 0
    ? `${value.toFixed(2)} : Cr Amt`
    : value < 0
      ? `${Math.abs(value).toFixed(2)} : Dr Amt`
      : ': Amt';
const balanceLabel = (page) =>
  page.getByTestId('cash-grid-party-balance').getByLabel('Account balance', { exact: true });
/** Pick a party into a grid line; returns the cut-off the label's balance was read before (the response's asOf). */
async function pickLine(page, line, code) {
  const box = page.getByLabel(`Line ${line} party`, { exact: true });
  await box.fill(code);
  await box.locator('xpath=..').getByText(code, { exact: true }).first().waitFor();
  const [response] = await Promise.all([
    page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname === `/api/party/${code}/balance` &&
        new URL(r.url()).searchParams.has('asOf'),
    ),
    box.press('Enter'),
  ]);
  assert.equal(response.status(), 200, await response.text());
  return (await response.json()).asOf;
}
async function labelIs(page, text) {
  try {
    await page.waitForFunction(
      (want) =>
        document
          .querySelector('[data-testid="cash-grid-party-balance"] [aria-label="Account balance"]')
          ?.textContent?.trim() === want,
      text,
      { timeout: 8000 },
    );
  } catch (error) {
    throw new Error(
      `the label should read "${text}", it reads "${await balanceLabel(page).textContent()}"`,
      {
        cause: error,
      },
    );
  }
}

export const finalQa2Cases = [
  C(
    'u262.grid-party-balance-label',
    'T17',
    'read-only',
    'U262, TR_CASH.cs:2275-2289 and DC_Main.cs:1451-1475: in the multi-line grid a party pick shows its balance before the voucher time under the grid ("<abs> : Cr Amt" / ": Dr Amt" / ": Amt"); a second pick replaces it; moving between rows leaves it; Cancel (CLEAR_DATA, :2664) blanks it. Cash Received and Bank Payment. At 1366x768.',
    async (ctx) => {
      const { page } = await ctx.session();
      await page.setViewportSize({ width: 1366, height: 768 });
      // A receipt from the local party gives it a credit to show.
      await enter(page, {
        path: '/txn/receipt',
        party: PARTIES.local.code,
        amount: 777,
        label: 'Save',
      });
      const seen = {};
      for (const path of ['/txn/receipt', '/txn/payment?mode=BANK']) {
        await openForm(page, path);
        await page.getByRole('checkbox', { name: 'Multi-line' }).check();
        await page.getByLabel('Line 1 party', { exact: true }).waitFor();
        await labelIs(page, ': Amt');
        // The voucher's moment: other cases leave vouchers dated later in the year, which MsAcBal leaves out.
        const localCut = await pickLine(page, 1, PARTIES.local.code);
        const local = await balanceOf(ctx, PARTIES.local.code, localCut);
        assert.notEqual(local, 0, 'the local party has a balance to show');
        await labelIs(page, labelOf(local));
        const tone = await balanceLabel(page).getAttribute('data-tone');
        assert.equal(tone, local > 0 ? 'cr' : 'dr');
        // Row 2: the next pick replaces the label with its party's balance.
        if (!(await page.getByLabel('Line 2 party', { exact: true }).count()))
          await page.getByRole('button', { name: '+ Add line', exact: true }).click();
        const otherCut = await pickLine(page, 2, PARTIES.interState.code);
        const other = await balanceOf(ctx, PARTIES.interState.code, otherCut);
        await labelIs(page, labelOf(other));
        // The cursor back on row 1 leaves it: only a pick (or a reopen) writes LOpAmt.
        await page.getByLabel('Line 1 remark', { exact: true }).focus();
        await page.waitForTimeout(400);
        assert.equal((await balanceLabel(page).textContent()).trim(), labelOf(other));
        const box = await page.getByTestId('cash-grid-party-balance').boundingBox();
        assert.ok(box && box.y + box.height <= 768 + 400, 'the label sits under the grid');
        await ctx.shot(page, path.includes('BANK') ? 'bank-payment' : 'cash-received');
        seen[path] = { local: labelOf(local), other: labelOf(other) };
        await page.getByRole('button', { name: 'Cancel', exact: true }).click();
        await labelIs(page, ': Amt');
      }
      return {
        observation: `labels ${JSON.stringify(seen)}; ": Amt" after Cancel`,
        expected: 'MsAcBal of the picked party, before the voucher time, as the desktop label',
      };
    },
  ),
];
