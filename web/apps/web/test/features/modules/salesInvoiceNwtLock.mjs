import assert from 'node:assert/strict';
import { PARTIES, USERS } from '../fixtures/catalogue.mjs';
import { seedApprovalTag } from './approvalHelpers.mjs';

/**
 * B386, CO_SET_NEW.SL_NWT_LOCK on Sales (TR_SALE.cs:9261-9278, :9297-9306): under 'Y' GrWt, LsWt, NetWt, Mrp, LDisc% and
 * LDiscAmt are read-only on a row with a tag, for a user who is not an administrator (MCo_UserType != "A"). A loose
 * row stays open, and an administrator is not locked. Mrp, LDisc% and LDiscAmt are setup columns the installer
 * hides, so this case looks at the three weights; the six cells are covered by test/saleWeightLock.test.ts.
 * Screen only: the desktop's Save does not read the setting, so nothing is saved here.
 *
 * `h` carries the screen helpers of salesInvoice.mjs.
 */
export function salesInvoiceNwtLockCases(h) {
  const { C, LINE_A } = h;
  const as = (user, slot) => ({
    user,
    slot,
    get password() {
      return process.env.FEATURE_E2E_PASSWORD;
    },
  });
  const box = (page, name) => page.getByLabel(name, { exact: true });

  /** The setting through the Settings screen, as settingsEffects.mjs does it. */
  async function setLock(page, value) {
    await page.goto('/settings');
    await page.getByRole('heading', { name: 'Company Settings', exact: true }).waitFor();
    const control = page.locator('[id="CO_SET_NEW.SL_NWT_LOCK"]');
    const tabs = page.getByRole('tab');
    const n = await tabs.count();
    for (let i = 0; i < n && !(await control.count()); i++) await tabs.nth(i).click();
    assert(await control.count(), 'SL_NWT_LOCK is not on any Settings tab');
    if ((await control.inputValue()) === value) return;
    await control.selectOption(value);
    const [response] = await Promise.all([
      page.waitForResponse(
        (r) => new URL(r.url()).pathname === '/api/settings' && r.request().method() === 'POST',
      ),
      page.getByRole('button', { name: /^Save \d+ change\(s\)$/ }).click(),
    ]);
    assert.equal(response.status(), 200, `SL_NWT_LOCK=${value}: ${await response.text()}`);
  }

  const WEIGHTS = ['Gross', 'Ls Wt', 'Net Wt'];
  /** The read-only state of the three weights on a scanned tag row and on a loose row typed by hand. */
  async function look(page, tag) {
    await page.setViewportSize({ width: 1366, height: 768 });
    await h.openSales(page);
    await h.pickParty(page, PARTIES.local.code);
    const tagBox = box(page, 'Tag line 1');
    await tagBox.fill(tag);
    await tagBox.press('Enter');
    const item = box(page, 'Item line 1');
    for (let i = 0; i < 50 && (await item.inputValue()) !== LINE_A.item; i++)
      await page.waitForTimeout(100);
    assert.equal(await item.inputValue(), LINE_A.item, 'the tag filled the row');
    const readOnly = (name) => box(page, name).evaluate((el) => el.readOnly);
    const tagged = {};
    for (const w of WEIGHTS) tagged[w] = await readOnly(`${w} line 1`);
    // A loose row on a fresh bill: fillLine types Gross and Net Wt, which a locked cell would refuse.
    await h.openSales(page);
    await h.pickParty(page, PARTIES.local.code);
    await h.fillLine(page, 0, LINE_A);
    const loose = {};
    for (const w of WEIGHTS) loose[w] = await readOnly(`${w} line 1`);
    const looseNet = await box(page, 'Net Wt line 1').inputValue();
    return { tagged, loose, looseNet };
  }

  return [
    C(
      'b386.nwt-lock-tagged-rows-users',
      'T15',
      'read-only',
      'B386, SL_NWT_LOCK=Y (TR_SALE.cs:9261-9278, :9297-9306): a non-administrator cannot change GrWt, LsWt, NetWt of a tagged row but types NetWt on a loose row; an administrator changes all',
      async (ctx) => {
        const admin = (await ctx.session()).page;
        await setLock(admin, 'Y');
        try {
          const source = await seedApprovalTag(ctx, 'NWL');
          const clerk = await look((await ctx.session(as(USERS.clerk.user))).page, source.tag);
          const boss = await look(admin, source.tag);
          const all = (v) => Object.fromEntries(WEIGHTS.map((w) => [w, v]));
          assert.deepEqual(clerk.tagged, all(true), 'clerk, tagged row: locked');
          assert.deepEqual(clerk.loose, all(false), 'clerk, loose row: open');
          assert.equal(clerk.looseNet, LINE_A.net, 'clerk typed the loose Net Wt');
          assert.deepEqual(boss.tagged, all(false), 'administrator, tagged row: open');
          assert.deepEqual(boss.loose, all(false), 'administrator, loose row: open');
          await ctx.shot(admin, 'sales-nwt-lock-admin');
          return {
            observation: `clerk ${JSON.stringify(clerk)}; administrator ${JSON.stringify(boss)}`,
            expected: 'clerk: tagged weights read-only, loose open; administrator: all open',
          };
        } finally {
          await setLock(admin, 'N');
        }
      },
    ),
  ];
}
