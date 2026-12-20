import assert from 'node:assert/strict';
import { FIXTURE_MANIFEST, ITEMS, PARTIES, USERS } from '../fixtures/catalogue.mjs';
import { zoomFromLedger } from './accountLedgerShared.mjs';
import {
  as,
  BOOK,
  C,
  dropBook,
  outOfScope,
  openScreen,
  provisionBook,
  saveVoucher,
  setHallmarkPurchase,
  voucherRows,
} from './oldItemSalesSupport.mjs';

/**
 * Feature: ExtraTran → Old Item Sales (desktop TR_PURC on an OLD ITEM SALES book, MDI_FORM.cs:7866; web
 * /txn/old-item-sales, the KarigarForm). The e2e company has no OLD ITEM SALES book (seedCompany provisions none,
 * the desktop template has 060-062), so each case provisions one (book OIS, MAIN_BOOK 'OLD ITEM SALES', KR_DATA) and
 * removes it with its vouchers afterwards.
 *
 * Expected values come from the desktop source:
 * - TR_PURC.cs:12891: an OLD ITEM SALES voucher with no party fine and no item amount asks "You Want Save Whout
 *   Party fine Value or item Amount Value" (Yes/No); Yes saves, No returns (BtnSave re-enabled), nothing is written.
 * - TR_PURC_HM.cs:7769-7771: when MsPurcWithHmTax = 'Y' the book opens the hallmark form (MDI_FORM.cs:7866), which
 *   refuses "Please Insert Party fine Value or item Amount Valeu and try...." (the desktop's spelling).
 * - RP_LEDR.cs:10903-10909: the Ledger Report's double click on an OLD ITEM SALES row opens TR_PURC on the voucher.
 */
export const oldItemSales = {
  feature: 'old-item-sales',
  title: 'ExtraTran → Old Item Sales (TR_PURC, OLD ITEM SALES)',
  defaultUser: as(USERS.admin.user),
  inputs: [
    'web/apps/web/app/(app)/txn/old-item-sales/page.tsx',
    'web/apps/web/components/KarigarForm.tsx',
    'web/apps/api/src/modules/manufacturing/oldItemSaleGuard.ts',
    'web/apps/api/src/modules/manufacturing/karigar.ts',
    'web/apps/api/src/modules/reports/ledgerZoom.ts',
    'web/apps/web/test/features/fixtures/catalogue.mjs',
    'web/apps/web/test/features/modules/oldItemSales.mjs',
    'web/apps/web/test/features/modules/oldItemSalesSupport.mjs',
  ],
  fixtureManifest: FIXTURE_MANIFEST,
  settingsManifest: {
    MsPurcWithHmTax:
      "the hallmark case sets CO_SET_NEW.PURC_WITH_HMTAX = 'Y' (MDI_FORM.cs:7866 opens TR_PURC_HM) and restores it",
    companySettings: 'catalogue defaults otherwise',
  },
  cases: [
    C(
      'save.no-party-fine-yes',
      'T03',
      'mutation',
      'TR_PURC.cs:12891: party fine 0 and no item amount asks "You Want Save Whout Party fine Value or item Amount Value"; Yes saves the voucher',
      async (ctx) => {
        await provisionBook(ctx);
        try {
          const { page } = await ctx.session();
          await openScreen(page);
          const asked = [];
          const saved = await saveVoucher(ctx, page, { partyFine: '0', answer: true, asked });
          assert.equal(saved.status, 201, saved.text);
          assert.deepEqual(asked, ['You Want Save Whout Party fine Value or item Amount Value']);
          await page.getByText(/Saved — Voucher #/).waitFor();
          const rows = await voucherRows(ctx);
          assert.equal(rows.headers, 1);
          assert.equal(rows.lines, 1);
          assert.equal(rows.partyFine, 0);
          await ctx.shot(page, 'old-item-sales-saved-after-yes');
          return {
            observation: `asked ${JSON.stringify(asked)}; Yes saved voucher ${saved.vchNo} (${JSON.stringify(rows)})`,
            expected: { asked: 1, headers: 1, lines: 1, partyFine: 0 },
            database: rows,
            downstream: { ledgerLegs: rows.ledger },
          };
        } finally {
          await dropBook(ctx);
        }
      },
    ),
    C(
      'save.no-party-fine-no',
      'T03',
      'refusal',
      'TR_PURC.cs:12891: answering No returns with Save enabled again; nothing is written and no message follows',
      async (ctx) => {
        await provisionBook(ctx);
        try {
          const { page } = await ctx.session();
          await openScreen(page);
          const asked = [];
          const saved = await saveVoucher(ctx, page, { partyFine: '0', answer: false, asked });
          assert.equal(saved.status, 400, saved.text);
          assert.deepEqual(asked, ['You Want Save Whout Party fine Value or item Amount Value']);
          await page.getByRole('button', { name: 'Save', exact: true }).waitFor();
          assert.equal(
            await page.getByRole('button', { name: 'Save', exact: true }).isEnabled(),
            true,
            'Save is enabled again',
          );
          assert.equal(await page.locator('.msg.err').count(), 0, 'the desktop says nothing on No');
          assert.equal(await page.getByText(/Saved — Voucher #/).count(), 0);
          const rows = await voucherRows(ctx);
          assert.deepEqual(rows, { headers: 0, lines: 0, ledger: 0, partyFine: null });
          return {
            observation: `asked ${JSON.stringify(asked)}; No kept the screen, nothing saved (${JSON.stringify(rows)})`,
            expected: { asked: 1, headers: 0, message: 'none' },
            database: rows,
          };
        } finally {
          await dropBook(ctx);
        }
      },
    ),
    C(
      'save.hallmark-refusal',
      'T03',
      'refusal',
      "TR_PURC_HM.cs:7769-7771: with MsPurcWithHmTax = 'Y' the book opens the hallmark form, which refuses a voucher with no party fine and no item amount (no question)",
      async (ctx) => {
        await provisionBook(ctx);
        try {
          await setHallmarkPurchase(ctx, 'Y');
          const { page } = await ctx.session();
          await openScreen(page);
          const asked = [];
          const saved = await saveVoucher(ctx, page, { partyFine: '0', answer: true, asked });
          assert.equal(saved.status, 400, saved.text);
          assert.deepEqual(asked, [], 'the hallmark form asks nothing');
          await page
            .locator('.msg.err')
            .filter({ hasText: 'Please Insert Party fine Value or item Amount Valeu and try....' })
            .waitFor();
          const rows = await voucherRows(ctx);
          assert.deepEqual(rows, { headers: 0, lines: 0, ledger: 0, partyFine: null });
          await ctx.shot(page, 'old-item-sales-hallmark-refusal');
          return {
            observation: `refused with the TR_PURC_HM text, no question asked, nothing saved (${JSON.stringify(rows)})`,
            expected: {
              message: 'Please Insert Party fine Value or item Amount Valeu and try....',
              headers: 0,
            },
            database: rows,
          };
        } finally {
          await setHallmarkPurchase(ctx, 'N');
          await dropBook(ctx);
        }
      },
    ),
    C(
      'zoom.ledger-opens-old-item-sales',
      'T05',
      'read-only',
      'RP_LEDR.cs:10903 OLD ITEM SALES -> TR_PURC: the Ledger Detail row of the voucher opens Old Item Sales on it (the book switched to OIS and the voucher loaded)',
      async (ctx) => {
        await provisionBook(ctx);
        try {
          const { page } = await ctx.session();
          await page.setViewportSize({ width: 1366, height: 768 });
          await openScreen(page);
          const saved = await saveVoucher(ctx, page, { partyFine: '2.5', answer: true, asked: [] });
          assert.equal(saved.status, 201, saved.text);
          const url = await zoomFromLedger(ctx, page, {
            account: PARTIES.local.code,
            book: BOOK,
            vchNo: saved.vchNo,
          });
          assert.equal(url.pathname, '/txn/old-item-sales');
          assert.equal(url.searchParams.get('vchNo'), saved.vchNo);
          assert.equal(url.searchParams.get('coBook'), BOOK);
          await page
            .getByRole('button', { name: `Update #${saved.vchNo}`, exact: true })
            .waitFor({ timeout: 15_000 });
          const shown = {
            book: await page
              .getByRole('combobox', { name: 'Configured book', exact: true })
              .inputValue(),
            karigar: await page.getByPlaceholder('search accounts… (F1)').first().inputValue(),
            partyFine: await page
              .locator('.field', { has: page.getByText('Party Fine', { exact: true }) })
              .locator('input')
              .inputValue(),
            item: await page.getByPlaceholder('search items… (F1)').first().inputValue(),
          };
          assert.deepEqual(shown, {
            book: BOOK,
            karigar: PARTIES.local.code,
            partyFine: '2.5',
            item: ITEMS.gold.code,
          });
          await ctx.shot(page, 'zoom-old-item-sales-1366x768');
          return {
            observation: `Ledger row ${BOOK} ${saved.vchNo} opened ${url.pathname}${url.search}: ${JSON.stringify(shown)}`,
            expected: { path: '/txn/old-item-sales', ...shown },
          };
        } finally {
          await dropBook(ctx);
        }
      },
    ),
    C(
      'u31.operator-wording-row-fields',
      'T01',
      'read-only',
      'U31: the item row opens its extra boxes under "Row 1, more fields", with no "desktop fields" developer wording on the Old Item Sales screen',
      async (ctx) => {
        await provisionBook(ctx);
        try {
          const { page } = await ctx.session();
          await page.setViewportSize({ width: 1366, height: 768 });
          await openScreen(page);
          await page.getByText('Row 1, more fields', { exact: true }).waitFor();
          const text = await page.locator('main').innerText();
          assert.ok(!text.includes('desktop fields'), 'no "desktop fields" on the screen');
          await ctx.shot(page, 'old-item-sales-operator-wording');
          return {
            observation: 'Row 1, more fields shown; no "desktop fields" wording',
            expected: 'operator captions only',
          };
        } finally {
          await dropBook(ctx);
        }
      },
    ),
    ...outOfScope(),
  ],
};
