import assert from 'node:assert/strict';
import { PARTIES } from '../fixtures/catalogue.mjs';

/**
 * G506 (WALK, 2 Jan 2027): Enter on a Sales settlement amount must not change the account it already holds.
 *
 * TR_SALE.cs:18678-18755: a non-zero Cheque (row 6), Card (row 7) or Scheme (row 11) amount goes to its account cell while
 * RowChang is false; the cell shows the account it holds and an empty one gets "." (:18741), so MS_HELP opens only when the
 * text is no account (:18384-18390). Taking an account sets RowChang (:18415, :18423); the next Enter on the amount uses
 * it up and goes to the next row (:18692, :18748). The web opened the help on every Enter of a non-zero amount, and Enter
 * in the help took its first row: a card payment walked by Enter went to BANK A/C.
 */
export function salesSettlementEnterCases({
  C,
  BOOK,
  LINE_A,
  openSales,
  pickParty,
  fillLine,
  save,
  field,
  loadVoucher,
}) {
  const SCHEME_A = 'G506SCA';
  const SCHEME_B = 'G506SCB';
  const BANK_B = 'G506BNK';
  const focused = (page) =>
    page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? '');
  const seedAccounts = async (ctx) => {
    for (const [code, name, group] of [
      [SCHEME_A, 'G506 A SCHEME', '04'],
      [SCHEME_B, 'G506 B SCHEME', '04'],
      [BANK_B, 'G506 B BANK', '22'],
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
      `SELECT "BANK_AC" bank,"CHQ_AMT"::float chq,"CARD_AC" card,"CARD_AMT"::float cardamt,"SCHM_AC" schm,
              "SCHM_AMT"::float schmamt
         FROM "SL_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2`,
      vchNo,
    );
  const legs = (ctx, vchNo) =>
    ctx.rows(
      `SELECT right(trim("LEDR_KEY"),2) k,"AC_CODE" ac,"LD_CODE" ld,"DR_AMT"::float dr,"CR_AMT"::float cr FROM "AC_DATA"
        WHERE tenant_id=$1 AND "CO_BOOK"='${BOOK}' AND "VCH_NO"=$2 ORDER BY "LEDR_KEY"`,
      vchNo,
    );

  return [
    C(
      'g506.card-account-taken-enter-goes-on',
      'T05',
      'mutation',
      'G506, TR_SALE.cs:18415, :18737-18755: after an account is taken in the Card A/c help (here its second row), Enter on the Card amount goes to the next row; the help does not open again and the account stays; the save writes it',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await openSales(page);
        await pickParty(page, PARTIES.local.code);
        await fillLine(page, 0, LINE_A);
        const card = page.getByLabel('Card ₹', { exact: true });
        await card.fill('1000');
        await card.press('Enter');
        const help = page.getByRole('dialog', { name: 'Card A/c help', exact: true });
        await help.waitFor({ timeout: 10000 });
        await page.waitForFunction(
          () => document.activeElement?.getAttribute('aria-label') === 'Help search',
        );
        await page.keyboard.press('ArrowDown');
        await page.keyboard.press('Enter');
        await help.waitFor({ state: 'hidden' });
        const account = page.getByRole('textbox', { name: 'Card A/c', exact: true });
        const chosen = await account.inputValue();
        assert.ok(chosen, 'an account was taken');
        // The help gives the cursor back to the account (TEXT_ENTRY_2.Focus, :18417); Enter there finds it and goes to the
        // amount, as the walk did (WALK G506: Card A/c -> Card ₹ -> help again -> BANK).
        await page.waitForFunction(
          () => document.activeElement?.getAttribute('aria-label') === 'Card A/c',
        );
        await page.keyboard.press('Enter');
        await page.waitForFunction(
          () => document.activeElement?.getAttribute('aria-label') === 'Card ₹',
        );
        assert.equal(await account.inputValue(), chosen, 'Enter on the account keeps it');
        await page.keyboard.press('Enter');
        await page.waitForTimeout(600);
        const after = {
          dialogs: await page.getByRole('dialog').count(),
          focus: await focused(page),
          account: await account.inputValue(),
        };
        assert.equal(after.dialogs, 0, 'no help opens again');
        assert.equal(after.account, chosen, 'the account stays');
        assert.ok(
          !['Card ₹', 'Card A/c', 'Help search'].includes(after.focus),
          `the cursor went on: ${after.focus}`,
        );
        await ctx.shot(page, 'sales-g506-card-enter-goes-on');
        const saved = await save(page);
        assert.equal(saved.status(), 201, await saved.text());
        const vchNo = String((await saved.json()).vchNo).padStart(5, '0');
        const [row] = await settlement(ctx, vchNo);
        assert.equal(row.card, chosen);
        assert.equal(row.cardamt, 1000);
        return {
          observation: `taken ${chosen}; after Enter ${JSON.stringify(after)}; saved ${vchNo} ${JSON.stringify(row)}`,
          expected: { account: chosen, dialogs: 0 },
          database: { row },
          downstream: { saved: vchNo },
        };
      },
    ),

    C(
      'g506.reopened-bill-enter-keeps-accounts',
      'T09',
      'mutation',
      'G506, TR_SALE.cs:18384-18423, :18735-18744: a saved bill whose Cheque, Card and Scheme accounts are each the SECOND of their help lists, reopened and walked by Enter through the whole totals to Save, keeps all three accounts and its ledger legs unchanged',
      async (ctx) => {
        await seedAccounts(ctx);
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await openSales(page);
        await pickParty(page, PARTIES.local.code);
        await fillLine(page, 0, LINE_A);
        const typeAccount = async (label, code) => {
          const box = page.getByRole('textbox', { name: label, exact: true });
          await box.fill(code);
          await box.press('Tab');
          await page.waitForTimeout(400);
          assert.equal(await box.inputValue(), code);
        };
        await page.getByLabel('Cheque ₹', { exact: true }).fill('500');
        await typeAccount('Cheque Bank A/c', BANK_B);
        await page.getByLabel('Card ₹', { exact: true }).fill('700');
        await typeAccount('Card A/c', 'CARD');
        await page.getByLabel('Scheme Amount', { exact: true }).fill('300');
        await typeAccount('Scheme A/c', SCHEME_B);
        const first = await save(page);
        assert.equal(first.status(), 201, await first.text());
        const vchNo = String((await first.json()).vchNo).padStart(5, '0');
        const before = { row: (await settlement(ctx, vchNo))[0], legs: await legs(ctx, vchNo) };
        assert.deepEqual(
          { bank: before.row.bank, card: before.row.card, schm: before.row.schm },
          { bank: BANK_B, card: 'CARD', schm: SCHEME_B },
        );

        await loadVoucher(page, vchNo);
        await page.getByLabel('Cheque ₹', { exact: true }).focus();
        const walked = [];
        const saveButton = page.locator('.voucher-actions [data-mnemonic="save"]');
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
              /\/api\/sales(\/|$)/.test(new URL(r.url()).pathname) &&
              ['POST', 'PUT'].includes(r.request().method()),
          ),
          page.keyboard.press('Enter'),
        ]);
        assert.ok(again.ok(), await again.text());
        const after = { row: (await settlement(ctx, vchNo))[0], legs: await legs(ctx, vchNo) };
        assert.deepEqual(after.row, before.row, 'the settlement accounts stay');
        assert.deepEqual(after.legs, before.legs, 'the ledger legs stay');
        return {
          observation: `walk ${walked.join(' > ')}; before ${JSON.stringify(before.row)}; after ${JSON.stringify(after.row)}`,
          expected: { bank: BANK_B, card: 'CARD', schm: SCHEME_B, legsUnchanged: true },
          database: { before, after },
          downstream: { vchNo },
        };
      },
    ),
  ];
}
