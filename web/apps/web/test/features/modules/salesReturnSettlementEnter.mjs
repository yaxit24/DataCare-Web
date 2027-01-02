import assert from 'node:assert/strict';
import { PARTIES } from '../fixtures/catalogue.mjs';
import { EMPLOYEE, ensureApprovalFixture } from './approvalHelpers.mjs';

/**
 * G506 on Sales Return (asked for in the review of #816, 2 Jan 2027): a saved return whose Cheque and Card accounts are
 * each the SECOND row of their help, reopened and walked by Enter to Save, keeps both accounts and its ledger legs.
 *
 * TR_SALE_RTN.cs:16011-16213: a non-zero Cheque or Card amount goes to its account; only an empty one gets "." and opens
 * MS_HELP (:16151); an account already there is found and kept, and once taken the next Enter on the amount goes on
 * (RowChang, :16039, :16062, :16157, :16213). Before G506 the web opened the help on every Enter and its first row
 * replaced the account.
 *
 * `s` carries the Sales Return screen helpers of salesReturn.mjs.
 */
export function salesReturnSettlementEnterCases(s) {
  const { C, BOOK, LINE_R, openReturn, openSaved, pickParty, fillLine, saveReturn } = s;
  const focused = (page) =>
    page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? '');
  const seedAccounts = async (ctx) => {
    // A second row in each help list: the bank help lists groups 02, 22, 03, 23; the card help 19, 22, 23 (:16011-16035).
    for (const [code, name, group] of [
      ['G506RBA', 'G506 A RETURN BANK', '22'],
      ['G506RBB', 'G506 B RETURN BANK', '22'],
      ['G506RCA', 'G506 A RETURN CARD', '19'],
      ['G506RCB', 'G506 B RETURN CARD', '19'],
    ])
      await ctx.owner.$executeRawUnsafe(
        `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR")
         SELECT $1::text,'01','01',$2::text,$3::text,$4::text
          WHERE NOT EXISTS (SELECT 1 FROM "AC_MAST" WHERE tenant_id=$1::text AND "AC_CODE"=$2::text)`,
        ctx.tenantId,
        code,
        name,
        group,
      );
  };
  const settlement = (ctx, vchNo) =>
    ctx.rows(
      `SELECT "BANK_AC" bank,"CARD_AC" card,coalesce("RTN_CHQ_AMT",0)::float rtn_chq,coalesce("CHQ_AMT",0)::float chq,
              coalesce("RTN_CARD_AMT",0)::float rtn_card,coalesce("CARD_AMT",0)::float card_amt
         FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
      vchNo,
    );
  const legs = (ctx, vchNo) =>
    ctx.rows(
      `SELECT trim("LEDR_KEY") k,"AC_CODE" ac,"LD_CODE" ld,"DR_AMT"::float dr,"CR_AMT"::float cr FROM "AC_DATA"
        WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "LEDR_KEY"`,
      vchNo,
    );
  /** The amount, Enter, the help, its second row by ArrowDown and Enter; returns the account taken. */
  const secondAccount = async (page, amountLabel, value, accountLabel) => {
    const amount = page.getByLabel(amountLabel, { exact: true });
    await amount.fill(value);
    await amount.press('Enter');
    const help = page.getByRole('dialog', { name: `${accountLabel} help`, exact: true });
    await help.waitFor({ timeout: 10000 });
    await page.waitForFunction(
      () => document.activeElement?.getAttribute('aria-label') === 'Help search',
    );
    await help.locator('tbody tr[data-row]').nth(1).waitFor();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await help.waitFor({ state: 'hidden' });
    const account = page.getByRole('textbox', { name: accountLabel, exact: true });
    const chosen = await account.inputValue();
    assert.ok(chosen, `an account was taken in the ${accountLabel} help`);
    return chosen;
  };

  return [
    C(
      'g506.reopened-return-enter-keeps-accounts',
      'T09',
      'mutation',
      'G506 (review of #816), TR_SALE_RTN.cs:16011-16213: a saved return whose Cheque and Card accounts are each the SECOND row of their help, reopened and walked by Enter to Save, keeps both accounts and its ledger legs unchanged',
      async (ctx) => {
        await seedAccounts(ctx);
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await openReturn(page);
        await pickParty(page, PARTIES.local.code);
        await fillLine(page, 0, LINE_R);
        const bank = await secondAccount(page, 'Cheque Amt', '500', 'Bank A/c');
        const card = await secondAccount(page, 'Card Amt', '700', 'Card A/c');
        // An employee on the voucher, so Enter on it on the reopened return finds it and goes on (TR_SALE_RTN.cs:15750).
        await ensureApprovalFixture(ctx);
        const employee = page.getByRole('textbox', { name: 'Employee', exact: true });
        await employee.fill(EMPLOYEE);
        await employee.press('Tab');
        await page.waitForTimeout(400);
        assert.equal(await employee.inputValue(), EMPLOYEE);
        const first = await saveReturn(page);
        assert.equal(first.status(), 201, await first.text());
        const vchNo = String((await first.json()).vchNo).padStart(5, '0');
        const before = { row: (await settlement(ctx, vchNo))[0], legs: await legs(ctx, vchNo) };
        assert.deepEqual({ bank: before.row.bank, card: before.row.card }, { bank, card });

        await openSaved(page, vchNo);
        await page.getByLabel('Cheque Amt', { exact: true }).focus();
        const saveButton = page.locator('.voucher-actions [data-mnemonic="save"]');
        const walked = [];
        for (let i = 0; i < 40; i++) {
          if (await saveButton.evaluate((b) => b === document.activeElement)) break;
          assert.equal(
            await page.getByRole('dialog').count(),
            0,
            `no help opens (at ${walked.at(-1)})`,
          );
          walked.push(await focused(page));
          await page.keyboard.press('Enter');
          await page.waitForTimeout(350);
        }
        assert.ok(
          await saveButton.evaluate((b) => b === document.activeElement),
          `Enter reached Save: ${walked.join(' > ')}`,
        );
        const [again] = await Promise.all([
          page.waitForResponse(
            (r) =>
              /^\/api\/sales-returns(\/\d+)?$/.test(new URL(r.url()).pathname) &&
              ['POST', 'PUT'].includes(r.request().method()),
          ),
          page.keyboard.press('Enter'),
        ]);
        assert.ok(again.ok(), await again.text());
        const after = { row: (await settlement(ctx, vchNo))[0], legs: await legs(ctx, vchNo) };
        assert.deepEqual(after.row, before.row, 'the settlement accounts stay');
        assert.deepEqual(after.legs, before.legs, 'the ledger legs stay');
        await ctx.shot(page, 'sales-return-g506-reopened-enter');
        return {
          observation: `walk ${walked.join(' > ')}; before ${JSON.stringify(before.row)}; after ${JSON.stringify(after.row)}`,
          expected: { bank, card, legsUnchanged: true },
          database: { before, after },
          downstream: { vchNo },
        };
      },
    ),
  ];
}
