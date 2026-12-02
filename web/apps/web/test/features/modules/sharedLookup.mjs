import assert from 'node:assert/strict';
import { FIXTURE_MANIFEST, PARTIES, USERS } from '../fixtures/catalogue.mjs';

/**
 * Feature: the shared lookup and help pieces every screen uses (WP-X2, WP-X2F): the sidebar's active entry, the code
 * LookupPicker on a blank code and on F1, the MS_HELP dialog, and the party balance banner. Run at 1366x768, the desktop
 * reference size.
 *
 * Desktop rules used for the expected values:
 * - A help fills a box only from a pick: a typed code that is not found, blank included, opens MS_HELP
 *   (MS_ITEM.cs:3081-3110, TR_PURC.cs:14619-14628). An optional box moves on from a blank Enter (B32), as SendKeys {tab}
 *   does (UT_TAG_PRINT.cs:5477-5480), also outside a form (B127).
 * - F1 opens MS_HELP over the whole help query (TR_PURC.cs:14632-14657: the party help's columns and location rule),
 *   headed by the aliases without their type letter (MS_HELP.cs:1269-1281); Left and Right clear the search text, which
 *   shows every row again with the first current (MSG_KeyDown :2162-2180, tSearchText_TextChanged :1354, :1844-1851); a
 *   pick fills the box and leaves the cursor in it (TR_PURC.cs:14686-14702); Esc closes without a pick (U125). The help
 *   is modal (ShowDialog): the form behind it takes no key and no click. A code that is not found opens the help
 *   (MS_STK_LIMIT.cs:1326-1337).
 * - The balance is written `0.00` with its side, a zero balance with none (LOpAmt, TR_SALE.cs:14469-14479), and it is
 *   the ledger's figure (DC_Main.MsAcBal, DC_Main.cs:1463-1486, AC_DATA alone): after a save that posts to the party,
 *   the banner shows the new figure (U30).
 * - The MDI menu marks the one form that is open (U26): two menus on one path differ by their query.
 * - A code box shows nothing when it takes the focus: tPrCode_KeyDown has an Enter branch only (MS_ITEM.cs:3081-3116) and
 *   the help opens on F1 or on a code that is not found (U200). A TextBox that takes the focus by keyboard or by a
 *   Focus() call has its whole text selected, so the next key typed replaces it (MS_PRODUCT.cs:2944-2948 opens the
 *   name with Focus() alone; TR_SALE.cs:17337, :17415 SelectAll the party code); a click puts the caret where the mouse
 *   is (U201).
 * Web rules that differ on purpose: the type-ahead list under a code box (desktop-adaptations.md, WP-X2).
 */
const as = (user, slot) => ({
  user,
  slot,
  get password() {
    return process.env.FEATURE_E2E_PASSWORD;
  },
});
const C = (id, group, kind, source, run, extra = {}) => ({
  id: `shared-lookup.${id}`,
  group,
  kind,
  source,
  applicable: true,
  requiredEvidence:
    kind === 'mutation'
      ? ['browser', 'expected', 'database', 'downstream']
      : kind === 'refusal'
        ? ['browser', 'expected', 'database']
        : kind === 'output'
          ? ['browser', 'expected', 'output']
          : ['browser', 'expected'],
  run,
  ...extra,
});
const notApplicable = (name, group, source, reason) => ({
  ...C(`${name}.not-applicable`, group, 'read-only', source, async () => ({})),
  applicable: false,
  reason,
});
const NO_RECORD =
  'The shared lookup, help, sidebar and banner own no record: they read and fill the boxes of the screen that hosts them, and that screen saves.';

const PARTY = { code: '199981', name: 'E2EX BALANCE PARTY' };
const HELP_A = { code: '199982', name: 'E2EX HELP ALPHA' };
const HELP_Z = { code: '199983', name: 'E2EX HELP ZETA' };
/** A code from 200 at another location: the party help of location 01 leaves it out (TR_PURC.cs:14638). */
const HELP_OTHER = { code: '199984', name: 'E2EX HELP AT 02' };
/** Every row of the desktop party help at location 01 with BRANCH_ALL_AC_SHOW 'N' (TR_PURC.cs:14636-14639). */
const partyHelpCount = async (ctx) =>
  (
    await ctx.rows(
      `SELECT count(*)::int n FROM "AC_MAST" a WHERE a.tenant_id=$1 AND a."CO_CODE"='01'
          AND CASE WHEN btrim(a."AC_CODE") ~ '^[0-9]+$'
                   THEN btrim(a."AC_CODE")::numeric < 100
                        OR (a."LC_CODE"='01' AND btrim(a."AC_CODE")::numeric >= 200)
                   ELSE a."LC_CODE"='01' END`,
    )
  )[0].n;
const allBranch = async (ctx) =>
  (
    await ctx.rows(
      `SELECT coalesce(max("BRANCH_ALL_AC_SHOW"),'') v FROM "CO_SET_NEW" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
    )
  )[0].v;
const waitFocusLabel = (page, label) =>
  page.waitForFunction(
    (want) => document.activeElement?.getAttribute('aria-label') === want,
    label,
  );
const exec = (ctx, sql, ...params) => ctx.owner.$executeRawUnsafe(sql, ctx.tenantId, ...params);
const path = (r) => new URL(r.url()).pathname;

async function cleanParty(ctx) {
  for (const table of ['AC_MAST', 'AC_MAST_SRNO', 'OP_DATA', 'AC_DATA'])
    await exec(ctx, `DELETE FROM "${table}" WHERE tenant_id=$1 AND "AC_CODE"=$2`, PARTY.code);
}
async function withParty(ctx, run) {
  await cleanParty(ctx);
  await exec(
    ctx,
    `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR","AC_MAIN_GR","AC_TYPE",
       "AC_GST_TYPE","MAIN_USER","DATA_TRFR","VISIT_TRAN")
     VALUES ($1,'01','01',$2,$3,'E1','A','A','L','DESKUSER','N','AC')`,
    PARTY.code,
    PARTY.name,
  );
  try {
    return await run();
  } finally {
    await cleanParty(ctx);
  }
}
async function withHelpParties(ctx, run) {
  const clean = () =>
    exec(
      ctx,
      `DELETE FROM "AC_MAST" WHERE tenant_id=$1 AND "AC_CODE" IN ($2,$3,$4)`,
      HELP_A.code,
      HELP_Z.code,
      HELP_OTHER.code,
    );
  await clean();
  for (const [party, city, lc] of [
    [HELP_A, 'SURAT', '01'],
    [HELP_Z, 'RAJKOT', '01'],
    [HELP_OTHER, 'SURAT', '02'],
  ])
    await exec(
      ctx,
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR","AC_MAIN_GR","AC_TYPE",
         "AC_GST_TYPE","AC_AREA","AC_ADD1","AC_CITY","AC_MOBILE","MAIN_USER","DATA_TRFR","VISIT_TRAN")
       VALUES ($1,'01',$5,$2,$3,'20','A','A','L','RING ROAD','12 MAIN ST',$4,'9800000000','DESKUSER','N','AC')`,
      party.code,
      party.name,
      city,
      lc,
    );
  try {
    return await run();
  } finally {
    await clean();
  }
}
/** The help's drawn rows (a large help draws the rows in view, between spacer rows) and its count of rows. */
const helpRows = (page) => page.locator('[data-testid="lookup-help"] tr[data-row]');
const helpCount = (page, n) =>
  page.waitForFunction(
    (want) => document.querySelector('[data-testid="lookup-help"]')?.dataset.rows === String(want),
    n,
  );
const ledger = async (ctx) =>
  (
    await ctx.rows(
      `SELECT coalesce(sum(coalesce("CR_AMT",0) - coalesce("DR_AMT",0)),0)::float8 cr
         FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "AC_CODE"=$2`,
      PARTY.code,
    )
  )[0].cr;

export const sharedLookup = {
  feature: 'shared-lookup',
  title: 'Shared lookup, help, sidebar and balance banner (WP-X2)',
  defaultUser: as(USERS.admin.user),
  inputs: [
    'web/apps/web/components/LookupPicker.tsx',
    'web/apps/web/lib/lookupEnter.ts',
    'web/apps/web/components/HelpDialog.tsx',
    'web/apps/web/lib/msHelp.ts',
    'web/apps/web/lib/lookupHelp.ts',
    'web/apps/api/src/modules/masters/lookup.ts',
    'web/apps/web/components/Shell.tsx',
    'web/apps/web/lib/navActive.ts',
    'web/apps/web/components/PartyBalance.tsx',
    'web/apps/web/lib/partyBalanceText.ts',
    'web/apps/web/lib/dataChanged.ts',
    'web/apps/web/lib/initialFocus.ts',
    'web/apps/web/lib/selectOnFocus.ts',
    'web/apps/web/components/KeyboardNav.tsx',
    'web/apps/web/lib/api.ts',
    'web/apps/web/test/features/modules/sharedLookup.mjs',
  ],
  fixtureManifest: FIXTURE_MANIFEST,
  settingsManifest: { companySettings: 'catalogue defaults' },
  cases: [
    C(
      'nav.one-active-entry',
      'T17',
      'read-only',
      'U26: the menu marks the one open form. Menus that share a path and differ by query (Cash Received /txn/receipt and Bank Received /txn/receipt?mode=BANK in the Lite sidebar, lib/liteMenus.ts:59; Tag Opening and Only Tag Entry /txn/tag-opening?mode=TAG%20GEN in every edition, lib/nav.ts:190-194) light only the entry whose query fits',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await page.goto('/dashboard');
        await page.locator('nav.sidebar a').first().waitFor();
        const hrefs = await page
          .locator('nav.sidebar a')
          .evaluateAll((links) => [...new Set(links.map((a) => a.getAttribute('href')))]);
        const byPath = new Map();
        for (const href of hrefs) {
          const p = href.split('?')[0];
          byPath.set(p, [...(byPath.get(p) ?? []), href]);
        }
        const shared = [...byPath.values()].filter((list) => list.length > 1).flat();
        assert.ok(
          shared.includes('/txn/tag-opening?mode=TAG%20GEN') ||
            shared.includes('/txn/receipt?mode=BANK'),
          `menus sharing a path: ${shared.join(', ')}`,
        );
        const seen = {};
        for (const href of shared) {
          await page.goto(href);
          await page.waitForFunction(
            (want) => document.querySelector('nav.sidebar a.active')?.getAttribute('href') === want,
            href,
          );
          const active = await page
            .locator('nav.sidebar a.active')
            .evaluateAll((links) => [...new Set(links.map((a) => a.getAttribute('href')))]);
          assert.deepEqual(active, [href], `on ${href}`);
          seen[href] = active;
        }
        return {
          observation: `one active entry on each of ${shared.length} shared-path menus`,
          expected: Object.fromEntries(shared.map((h) => [h, [h]])),
          actual: seen,
        };
      },
    ),
    C(
      'focus.after-sidebar-click',
      'T17',
      'read-only',
      'U112: the desktop opens a voucher form with the cursor in Voucher No (CurActCtrl = tVchNo, TR_CASH.cs:2601; TR_SALE.cs:13989); the MDI menu never keeps the focus. A sidebar click used to leave it on the link, so the shared initial focus (GlobalFormKeys) skipped the form',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await page.goto('/dashboard');
        const link = page.locator('nav.sidebar a[href="/txn/receipt"]').first();
        await link.waitFor();
        await link.click();
        await page.waitForURL('**/txn/receipt');
        await page.waitForFunction(
          () => document.activeElement?.getAttribute('aria-label') === 'Voucher No',
        );
        const inNav = await page.evaluate(() => !!document.activeElement?.closest('nav.sidebar'));
        assert.equal(inNav, false);
        return {
          observation: 'after the sidebar click the cursor is in Voucher No',
          expected: 'Voucher No focused',
        };
      },
    ),
    C(
      'balance.blank-enter-and-banner-after-save',
      'T04',
      'mutation',
      'B32: a blank Enter in an optional code box moves on and fills nothing (MS_HELP fills only from a pick). U30: the banner writes 0.00 with no side for a zero balance (LOpAmt, TR_SALE.cs:14469-14479) and reads the ledger again after a save that posts to the party: the opening of 0.20 Cr writes its AcOp_Ledr legs to AC_DATA (TR_AC_OPBL.cs, modules/finance/partyOpening.ts), and the banner then says 0.20 Cr without the party being chosen again',
      async (ctx) =>
        withParty(ctx, async () => {
          const { page } = await ctx.session();
          await page.setViewportSize({ width: 1366, height: 768 });
          await page.goto('/masters/opening-balance');
          const box = page.getByPlaceholder('search accounts… (F1)');
          await box.focus();
          const picker = box.locator('xpath=..');
          // U200: the box takes the focus with nothing open. A letter opens the type-ahead list; taking the letter back
          // leaves a list under a blank box, which a blank Enter never picks from (B32).
          await page.waitForTimeout(500);
          assert.equal(await picker.getAttribute('data-lookup-open'), null, 'no list on focus');
          await page.keyboard.type('e');
          await page.waitForFunction(
            (el) => el.dataset.lookupOpen === 'true',
            await picker.elementHandle(),
          );
          await page.keyboard.press('Backspace');
          await box.press('Enter');
          await page.waitForFunction(
            (el) => el.dataset.lookupOpen !== 'true',
            await picker.elementHandle(),
          );
          assert.equal(await box.inputValue(), '', 'a blank Enter picks nothing');
          assert.equal(await page.getByTestId('party-balance').count(), 0);
          // B127: the box is outside a form and the screen has no Enter handler: the box moves the cursor on itself.
          await page.waitForFunction(() => document.activeElement?.textContent?.trim() === 'Load');

          await box.focus();
          await page.keyboard.type(PARTY.code);
          await page.waitForFunction(
            ([el, code]) =>
              [...el.querySelectorAll('b')].some((b) => b.textContent.trim() === code),
            [await picker.elementHandle(), PARTY.code],
          );
          await Promise.all([
            page.waitForResponse((r) => path(r) === `/api/accounts/${PARTY.code}/opening`),
            box.press('Enter'),
          ]);
          const amount = page.getByTestId('party-balance-amount');
          await page.waitForFunction(
            () => document.querySelector('[data-testid="party-balance-amount"]')?.textContent,
          );
          const before = (await amount.innerText()).trim();
          assert.equal(before, '₹0.00', 'a zero balance has no side');

          const form = page.locator('form.panel');
          await form.locator('input').first().fill('0.20');
          await form.locator('select').first().selectOption('C');
          const [saved, reread] = await Promise.all([
            page.waitForResponse(
              (r) =>
                r.request().method() === 'POST' &&
                path(r) === `/api/accounts/${PARTY.code}/opening`,
            ),
            page.waitForResponse(
              (r) =>
                r.request().method() === 'GET' && path(r) === `/api/party/${PARTY.code}/balance`,
            ),
            form.getByRole('button', { name: /save/i }).click(),
          ]);
          assert.equal(saved.status(), 200, await saved.text());
          assert.equal(reread.status(), 200);
          await page.waitForFunction(
            () =>
              document.querySelector('[data-testid="party-balance-amount"]')?.textContent ===
              '₹0.20 Cr',
          );
          const cr = await ledger(ctx);
          assert.equal(Math.round(cr * 100) / 100, 0.2, 'the ledger holds 0.20 Cr');
          return {
            observation: `blank Enter kept the box blank and moved on to Load; banner ${before} before, ₹0.20 Cr after the save`,
            expected: {
              blankEnter: '',
              movedTo: 'Load',
              before: '₹0.00',
              after: '₹0.20 Cr',
              ledgerCr: 0.2,
            },
            database: { ledgerCr: cr },
            downstream: { banner: await amount.innerText() },
          };
        }),
    ),
    C(
      'lookup.nothing-opens-on-focus',
      'T17',
      'read-only',
      'U200: a code box opens nothing when it takes the focus, however the focus comes (a focus call, Shift+Tab, a click): the desktop cursor sits in the box and its help opens only on F1 or on Enter with a code that is not found (tPrCode_KeyDown, MS_ITEM.cs:3081-3116; tAcCode_KeyDown, TR_SALE.cs:17695-17732). The type-ahead list opens when a key is typed, Esc closes it, F1 opens MS_HELP; a code typed and followed by Enter at once is still looked up exactly although no list had arrived (G185)',
      async (ctx) =>
        withParty(ctx, async () => {
          const { page } = await ctx.session();
          await page.setViewportSize({ width: 1366, height: 768 });
          await page.goto('/masters/opening-balance');
          const box = page.getByPlaceholder('search accounts… (F1)');
          const picker = box.locator('xpath=..');
          const handle = await picker.elementHandle();
          const quiet = async (how) => {
            await page.waitForTimeout(500);
            assert.equal(
              await picker.getAttribute('data-lookup-open'),
              null,
              `no list after ${how}`,
            );
            assert.equal(await page.getByRole('dialog').count(), 0, `no help after ${how}`);
          };
          await box.focus();
          await quiet('a focus call');
          await page.keyboard.press('Tab');
          await page.waitForFunction(() => document.activeElement?.textContent?.trim() === 'Load');
          await page.keyboard.press('Shift+Tab');
          await page.waitForFunction(
            () => document.activeElement?.getAttribute('placeholder') === 'search accounts… (F1)',
          );
          await quiet('Shift+Tab');
          await page.keyboard.press('Tab');
          await page.waitForFunction(() => document.activeElement?.textContent?.trim() === 'Load');
          await box.click();
          await quiet('a click');
          // A key typed opens the list; Esc closes it.
          await page.keyboard.type('e2ex');
          await page.waitForFunction((el) => el.dataset.lookupOpen === 'true', handle);
          await page.keyboard.press('Escape');
          await page.waitForFunction((el) => el.dataset.lookupOpen !== 'true', handle);
          // F1 opens MS_HELP over the form; Esc closes it and the cursor stays in the box.
          await page.keyboard.press('F1');
          const dialog = page.getByRole('dialog', { name: 'Party help' });
          await dialog.waitFor();
          await page.keyboard.press('Escape');
          await dialog.waitFor({ state: 'detached' });
          // Esc before the list has arrived keeps it from opening for the text typed so far.
          await box.fill('');
          await page.keyboard.type('e2');
          await page.keyboard.press('Escape');
          await quiet('Esc before the list arrived');
          // The whole code and Enter at once, before any list: looked up exactly and loaded.
          await box.fill('');
          await page.keyboard.type(PARTY.code);
          const [loaded] = await Promise.all([
            page.waitForResponse((r) => path(r) === `/api/accounts/${PARTY.code}/opening`),
            page.keyboard.press('Enter'),
          ]);
          assert.equal(loaded.status(), 200);
          assert.equal(await box.inputValue(), PARTY.code);
          return {
            observation:
              'no list after a focus call, Shift+Tab or a click; a typed key opened the list, Esc closed it (or kept it from opening), F1 opened the help; the whole code and Enter at once loaded the party',
            expected: {
              listOnFocus: false,
              typedOpens: true,
              f1: 'Party help',
              enterAtOnce: PARTY.code,
            },
          };
        }),
    ),
    C(
      'focus.value-selected-on-focus',
      'T17',
      'read-only',
      "U201: a box that takes the focus by the page's focus call, Enter-advance or Tab has its whole value selected, so the next key replaces it: the Product master opens a name with Focus() alone (MS_PRODUCT.cs:2944-2948) and the operator's key replaces it (Win(2) lab C5-03: desktop `X`, web `C5 TESTS PRODX`), the Sales party box does SelectAll() itself (TR_SALE.cs:17337, :17415). A click puts the caret where the mouse is, as the desktop TextBox does; the help dialog's search box keeps the text typed in it",
      async (ctx) =>
        withParty(ctx, async () => {
          const { page } = await ctx.session();
          await page.setViewportSize({ width: 1366, height: 768 });
          await page.goto('/masters/opening-balance');
          const box = page.getByPlaceholder('search accounts… (F1)');
          const selection = (locator) =>
            locator.evaluate((el) => [el.selectionStart, el.selectionEnd, el.value.length]);
          await box.fill(PARTY.code);
          await box.press('Enter');
          const amount = page.locator('form.panel input').first();
          await amount.waitFor();
          // A picker the page gives the focus to: its code is selected and the typed code replaces it.
          await box.focus();
          assert.deepEqual(await selection(box), [0, PARTY.code.length, PARTY.code.length]);
          await page.keyboard.type('E2');
          assert.equal(await box.inputValue(), 'E2', 'the typed keys replaced the code');
          // A plain box: the amount (a figure the page loaded) is selected when the cursor comes to it.
          await amount.focus();
          const shown = await amount.inputValue();
          assert.ok(shown.length > 0, 'the loaded amount is shown');
          assert.deepEqual(await selection(amount), [0, shown.length, shown.length]);
          await page.keyboard.type('5');
          assert.equal(await amount.inputValue(), '5', 'the typed digit replaced the amount');
          // A click goes where the mouse is: the caret, no selection.
          await box.click({ position: { x: 6, y: 8 } });
          const [start, end] = await selection(box);
          assert.equal(start, end, 'a click leaves a caret, not a selection');
          // The help dialog's search box keeps what was typed in it: a click on a row gives it the focus back and
          // the next key goes on from the text.
          await box.press('F1');
          const dialog = page.getByRole('dialog', { name: 'Party help' });
          await dialog.waitFor();
          const search = page.getByLabel('Help search', { exact: true });
          await page.keyboard.type('e2ex');
          await helpRows(page).first().click();
          await waitFocusLabel(page, 'Help search');
          await page.keyboard.type('h');
          assert.equal(await search.inputValue(), 'E2EXH', 'the key went on from the text');
          await page.keyboard.press('Escape');
          await dialog.waitFor({ state: 'detached' });
          return {
            observation: `the picker's code, the loaded amount were selected on focus and the typed keys replaced them; a click left a caret [${start},${end}]; the help search kept its text`,
            expected: {
              picker: 'selected',
              plainBox: 'selected',
              click: 'caret',
              helpSearch: 'E2EXH',
            },
          };
        }),
    ),
    C(
      'help.f1-dialog',
      'T04',
      'read-only',
      "U125: F1 in a code box opens MS_HELP, a modal over the form, with every row of the help query: the party help (TR_PURC.cs:14632-14657) shows AcName 270, AcCode 80, Group 170 (the group's name), Area 180, Address 220, City 160 and Mobile 110, and at location 01 (BRANCH_ALL_AC_SHOW N) lists the company's codes below 100 and the location's codes from 200, by name; typing filters the current column by prefix (MS_HELP.cs:1778); Right clears the text and shows every row again with the first current (:2162-2180 with :1354, :1844-1851); Enter takes the current row into the box and leaves the cursor there (TR_PURC.cs:14686-14702); Esc closes without a pick (:2236)",
      async (ctx) =>
        withHelpParties(ctx, async () => {
          assert.equal(await allBranch(ctx), 'N', 'the fixture company shows the location rule');
          const expected = await partyHelpCount(ctx);
          const groupName = (
            await ctx.rows(
              `SELECT "AC_GR_NAME" n FROM "AC_GROUP" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "AC_GR"='20' ORDER BY row_id LIMIT 1`,
            )
          )[0].n;
          const { page } = await ctx.session();
          await page.setViewportSize({ width: 1366, height: 768 });
          await page.goto('/masters/opening-balance');
          const box = page.getByPlaceholder('search accounts… (F1)');
          await box.focus();
          await box.press('F1');
          const dialog = page.getByRole('dialog', { name: 'Party help' });
          await dialog.waitFor();
          await page.waitForFunction(
            () => document.activeElement?.getAttribute('aria-label') === 'Help search',
          );
          assert.equal(await dialog.getAttribute('aria-modal'), 'true');
          const frame = await dialog.boundingBox();
          assert.ok(
            frame.x >= 0 &&
              frame.y >= 0 &&
              frame.x + frame.width <= 1366 &&
              frame.y + frame.height <= 768,
            `dialog inside the window: ${JSON.stringify(frame)}`,
          );
          const headers = (await dialog.locator('th').allInnerTexts()).map((t) => t.trim());
          assert.deepEqual(headers, [
            'AcName',
            'AcCode',
            'Group',
            'Area',
            'Address',
            'City',
            'Mobile',
          ]);
          const nameWidth = await dialog
            .locator('th')
            .first()
            .evaluate((th) => th.offsetWidth);
          assert.ok(nameWidth >= 250, `name column ${nameWidth}px (ColWidth 270)`);
          const all = Number(await page.getByTestId('lookup-help').getAttribute('data-rows'));
          assert.equal(all, expected, 'every account of the help query, not the first 20 or 50');
          await page.keyboard.type('e2ex help');
          assert.equal(
            await page.getByLabel('Help search', { exact: true }).inputValue(),
            'E2EX HELP',
          );
          await helpCount(page, 2);
          const codes = await helpRows(page).evaluateAll((trs) => trs.map((tr) => tr.dataset.code));
          // 'E2EX HELP AT 02' starts with the text too: a code from 200 of location 02 is not in the help.
          assert.deepEqual(
            codes,
            [HELP_A.code, HELP_Z.code],
            'the names that start with the text, by name, without the other location',
          );
          const alpha = await helpRows(page).first().locator('td').allInnerTexts();
          assert.deepEqual(
            alpha.map((t) => t.trim()),
            [HELP_A.name, HELP_A.code, groupName, 'RING ROAD', '12 MAIN ST', 'SURAT', '9800000000'],
          );
          await page.keyboard.press('ArrowDown');
          assert.equal(await helpRows(page).nth(1).getAttribute('aria-selected'), 'true');
          await page.keyboard.press('ArrowRight');
          assert.equal(await page.getByLabel('Help search', { exact: true }).inputValue(), '');
          await helpCount(page, all);
          assert.equal(await helpRows(page).first().getAttribute('aria-selected'), 'true');
          assert.equal(
            (await dialog.locator('th[data-search-column]').innerText()).trim(),
            'AcCode',
          );
          await page.keyboard.press('ArrowLeft');
          assert.equal(
            (await dialog.locator('th[data-search-column]').innerText()).trim(),
            'AcName',
          );
          await page.keyboard.type('e2ex help z');
          await helpCount(page, 1);
          await page.keyboard.press('Enter');
          await dialog.waitFor({ state: 'detached' });
          assert.equal(await box.inputValue(), HELP_Z.code, 'the pick fills the box');
          await page.waitForFunction(
            () => document.activeElement?.getAttribute('placeholder') === 'search accounts… (F1)',
          );
          await page.keyboard.press('F1');
          await dialog.waitFor();
          await page.keyboard.press('Escape');
          await dialog.waitFor({ state: 'detached' });
          assert.equal(await box.inputValue(), HELP_Z.code, 'Esc picks nothing');
          await page.waitForFunction(
            () => document.activeElement?.getAttribute('placeholder') === 'search accounts… (F1)',
          );
          return {
            observation: `F1 opened the modal Party help with ${all} rows (${headers.join(',')}); 'E2EX HELP' kept ${codes.join(',')}; Right cleared it back to ${all} rows; Enter took ${HELP_Z.code} with the cursor in the box; Esc closed`,
            expected: {
              rows: expected,
              headers: ['AcName', 'AcCode', 'Group', 'Area', 'Address', 'City', 'Mobile'],
              leftOut: HELP_OTHER.code,
              filtered: [HELP_A.code, HELP_Z.code],
              picked: HELP_Z.code,
            },
          };
        }),
    ),
    C(
      'help.screen-f1-kept',
      'T04',
      'read-only',
      "A screen that takes F1 itself keeps it: in the Employee master's Account Code, F1 creates an account (MS_HELP's F1 sets MsCreat, MS_HELP.cs:2240-2253; MS_EMP.cs:1659-1665), so no help opens over the New Account dialog",
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await page.goto('/masters/employees');
        await page.getByLabel('Account Code', { exact: true }).focus();
        await page.keyboard.press('F1');
        await page.getByRole('dialog', { name: 'New Account' }).waitFor();
        await page.waitForTimeout(500);
        assert.equal(
          await page.locator('[data-testid="lookup-help"]').count(),
          0,
          'no help dialog',
        );
        return {
          observation: 'F1 in Account Code opened New Account and no help',
          expected: { dialog: 'New Account', help: 0 },
        };
      },
    ),
    C(
      'help.modal',
      'T04',
      'read-only',
      'U125: MS_HELP is modal (ShowDialog, TR_PURC.cs:14657; TR_CASH.cs:2249): while it is open the form behind it takes no key, so the Alt mnemonics of the form (Alt+S Save, Alt+D Delete) do nothing, Tab leaves the cursor in the help, a click beside it does nothing, and a focus moved by the page returns to the help; only a pick or Esc closes it',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await page.goto('/txn/receipt');
        const party = page.getByLabel('Party account', { exact: true });
        await party.waitFor();
        // A receipt ready to save: Alt+S would press Save Receipt (data-save-mnemonic) behind an open help.
        await party.fill(PARTIES.local.code);
        await party
          .locator('xpath=..')
          .getByText(PARTIES.local.code, { exact: true })
          .first()
          .waitFor();
        await party.press('Enter');
        await page.getByLabel('Amount', { exact: true }).fill('100');
        const writes = [];
        page.on('request', (r) => {
          if (r.method() !== 'GET' && new URL(r.url()).pathname.startsWith('/api/receipts'))
            writes.push(`${r.method()} ${new URL(r.url()).pathname}`);
        });
        // A probe where the shell's Alt mnemonics listen: the document's capture phase (GlobalFormKeys). It counts the
        // mnemonic keys (the bare Alt that comes first is no mnemonic and goes through).
        await page.evaluate(() => {
          window.__e2eAltKeys = 0;
          document.addEventListener(
            'keydown',
            (e) =>
              e.altKey &&
              ['KeyP', 'KeyS', 'KeyC', 'KeyD', 'KeyX'].includes(e.code) &&
              (window.__e2eAltKeys += 1),
            true,
          );
        });
        await party.focus();
        await party.press('F1');
        const dialog = page.getByRole('dialog', { name: 'Party account help' });
        await dialog.waitFor();
        await waitFocusLabel(page, 'Help search');
        for (const key of ['Alt+s', 'Alt+d']) await page.keyboard.press(key);
        await page.keyboard.press('Tab');
        await page.keyboard.press('Shift+Tab');
        await page.mouse.click(4, 4);
        await page.evaluate(() => document.querySelector('input[aria-label="Amount"]')?.focus());
        await page.waitForTimeout(400);
        assert.equal(await dialog.isVisible(), true, 'the help is still open');
        await waitFocusLabel(page, 'Help search');
        assert.equal(
          await page.evaluate(() => window.__e2eAltKeys),
          0,
          'no Alt key reached the form',
        );
        assert.deepEqual(writes, [], 'nothing was saved or deleted');
        await page.keyboard.press('Escape');
        await dialog.waitFor({ state: 'detached' });
        await waitFocusLabel(page, 'Party account');
        // With the help closed the probe hears a mnemonic (Alt+D: this form has no Delete mnemonic, nothing happens).
        await page.keyboard.press('Alt+d');
        assert.equal(await page.evaluate(() => window.__e2eAltKeys), 1, 'the probe hears Alt+D');
        assert.deepEqual(writes, []);
        return {
          observation:
            'Alt+S, Alt+D, Tab, Shift+Tab, a click beside the help and a page focus left the help open with the cursor in its search box; nothing was posted; Esc closed it',
          expected: { altKeysAtForm: 0, writes: [], open: true },
        };
      },
    ),
    C(
      'help.request-failure',
      'T04',
      'read-only',
      'U125: when the help rows cannot be read, the box says so in an alert under it instead of opening nothing; the next F1 that reads them opens the help and the alert goes',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await page.goto('/masters/opening-balance');
        const box = page.getByPlaceholder('search accounts… (F1)');
        const failing = (url) =>
          url.pathname === '/api/lookup/accounts' && url.searchParams.get('help') === 'Y';
        // A refused read (403): the harness takes a 5xx in the console for a page error, a 4xx is the case's answer.
        await page.route(failing, (route) =>
          route.fulfill({
            status: 403,
            contentType: 'application/json',
            body: JSON.stringify({ error: 'forbidden', message: 'E2E help failure' }),
          }),
        );
        await box.focus();
        await box.press('F1');
        const alert = page.getByTestId('lookup-help-error');
        await alert.waitFor();
        assert.equal(await alert.getAttribute('role'), 'alert');
        assert.equal(
          (await alert.innerText()).trim(),
          'The help could not be read: E2E help failure',
        );
        assert.equal(await page.getByRole('dialog').count(), 0);
        await page.unroute(failing);
        await box.press('F1');
        const dialog = page.getByRole('dialog', { name: 'Party help' });
        await dialog.waitFor();
        assert.equal(await alert.count(), 0, 'the alert goes once the help is read');
        await page.keyboard.press('Escape');
        await dialog.waitFor({ state: 'detached' });
        return {
          observation:
            'a failed help request showed the alert; the retry opened the help and cleared it',
          expected: { alert: 'The help could not be read: E2E help failure', retry: 'Party help' },
        };
      },
    ),
    C(
      'help.labour-code',
      'T04',
      'read-only',
      "U125: Item Stock Limits' Labour Code reads LBR_MAST: F1 shows LbrCode 90, Category 250 and LbrValue 110 by category and code, and a code that is not found opens the same help (MS_STK_LIMIT.cs:1324-1347), whose pick fills the cell",
      async (ctx) => {
        const codes = ['Q7', 'Q8'];
        const clean = () =>
          exec(ctx, `DELETE FROM "LBR_MAST" WHERE tenant_id=$1 AND "LBR_CODE" = ANY($2)`, codes);
        await clean();
        await exec(
          ctx,
          `INSERT INTO "LBR_MAST"(tenant_id,"CO_CODE","LBR_CODE","LBR_CATG","LBR_VAL")
           VALUES ($1,'01','Q8','E2EX RING',350),($1,'01','Q7','E2EX BANGLE',12.5)`,
        );
        try {
          const { page } = await ctx.session();
          await page.setViewportSize({ width: 1366, height: 768 });
          await page.goto('/masters/item-stock-limits');
          const box = page.getByPlaceholder('search labour… (F1)').first();
          await box.waitFor();
          await box.focus();
          await box.press('F1');
          const dialog = page.getByRole('dialog', { name: 'Labour help' });
          await dialog.waitFor();
          const headers = (await dialog.locator('th').allInnerTexts()).map((t) => t.trim());
          assert.deepEqual(headers, ['LbrCode', 'Category', 'LbrValue']);
          const ours = (
            await helpRows(page).evaluateAll((trs) =>
              trs.map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent.trim())),
            )
          ).filter((cells) => codes.includes(cells[0]));
          assert.deepEqual(ours, [
            ['Q7', 'E2EX BANGLE', '12.5'],
            ['Q8', 'E2EX RING', '350'],
          ]);
          await page.keyboard.press('Escape');
          await dialog.waitFor({ state: 'detached' });
          // A code that is not found opens the help (MS_STK_LIMIT.cs:1328-1337).
          const typed = page.waitForResponse(
            (r) =>
              new URL(r.url()).pathname === '/api/lookup/labour' &&
              new URL(r.url()).searchParams.get('q') === 'ZZ',
          );
          await box.fill('ZZ');
          await typed;
          await box.press('Enter');
          await dialog.waitFor();
          await page.keyboard.type('Q8');
          await helpCount(page, 1);
          await page.keyboard.press('Enter');
          await dialog.waitFor({ state: 'detached' });
          assert.equal(await box.inputValue(), 'Q8');
          return {
            observation: `F1 listed ${headers.join(',')} with Q7 before Q8 (by category); ZZ + Enter opened the help, whose pick filled Q8`,
            expected: { headers: ['LbrCode', 'Category', 'LbrValue'], picked: 'Q8' },
          };
        } finally {
          await clean();
        }
      },
    ),
    C(
      'help.large-query',
      'T04',
      'read-only',
      'U125: the help lists the whole query, however many rows it has (the desktop help has no row limit): with 400 more accounts the party help holds every row of the query, draws only the rows in view, and its search still finds the last account',
      async (ctx) => {
        const clean = () =>
          exec(ctx, `DELETE FROM "AC_MAST" WHERE tenant_id=$1 AND "AC_CODE" LIKE 'E2EW%'`);
        await clean();
        await exec(
          ctx,
          `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR")
           SELECT $1,'01','01','E2EW'||lpad(i::text,4,'0'),'E2EW PARTY '||lpad(i::text,4,'0'),'20'
             FROM generate_series(1,400) i`,
        );
        try {
          const expected = await partyHelpCount(ctx);
          const { page } = await ctx.session();
          await page.setViewportSize({ width: 1366, height: 768 });
          await page.goto('/masters/opening-balance');
          const box = page.getByPlaceholder('search accounts… (F1)');
          await box.focus();
          await box.press('F1');
          const dialog = page.getByRole('dialog', { name: 'Party help' });
          await dialog.waitFor();
          const body = page.getByTestId('lookup-help');
          assert.equal(Number(await body.getAttribute('data-rows')), expected);
          const drawn = await page.locator('[data-testid="lookup-help"] tr[data-row]').count();
          assert.ok(drawn < expected, `${drawn} rows drawn of ${expected}`);
          await page.keyboard.press('ArrowRight');
          await page.keyboard.type('E2EW04');
          await page.waitForFunction(
            () => document.querySelector('[data-testid="lookup-help"]')?.dataset.rows === '1',
          );
          assert.equal(
            await page
              .locator('[data-testid="lookup-help"] tr[data-row]')
              .getAttribute('data-code'),
            'E2EW0400',
          );
          await page.keyboard.press('Enter');
          await dialog.waitFor({ state: 'detached' });
          assert.equal(await box.inputValue(), 'E2EW0400');
          return {
            observation: `the help held ${expected} rows and drew ${drawn}; E2EW04 in AcCode found E2EW0400, which Enter took`,
            expected: { rows: expected, picked: 'E2EW0400' },
          };
        } finally {
          await clean();
        }
      },
    ),
    ...[
      [
        'entry',
        'T01',
        'The pieces have no menu or defaults of their own; each host screen opens them (party-master, item-master entry cases).',
      ],
      [
        'field',
        'T02',
        'They carry no field to the server; the host screen sends the code they fill.',
      ],
      [
        'formula',
        'T03',
        'No business arithmetic: the banner shows the server figure written 0.00 (unit test test/navActive.test.ts).',
      ],
      ['children', 'T05', 'No child rows.'],
      [
        'required',
        'T06',
        "The pieces refuse nothing: a blank mandatory code opens the help (item-master.lookup.blank-enter-opens-help) and the host screen's save refuses a missing code with its desktop text.",
      ],
      ['create', 'T07', NO_RECORD],
      ['reopen', 'T08', NO_RECORD],
      ['edit', 'T09', NO_RECORD],
      ['delete', 'T10', NO_RECORD],
      [
        'rights',
        'T11',
        "The lookups read through the host screen's routes and rights; nothing here grants or checks a right.",
      ],
      ['concurrency', 'T12', NO_RECORD],
      ['retry', 'T13', NO_RECORD],
      ['rollback', 'T14', NO_RECORD],
      [
        'history',
        'T15',
        'HELP_SERCH is read once per page load like every company setting (lib/companySettings.ts); its four modes are unit-tested in test/msHelp.test.ts.',
      ],
      [
        'output',
        'T16',
        'No report or print; the banner after a save is the downstream check of balance.blank-enter-and-banner-after-save.',
      ],
      [
        'journey',
        'T18',
        'The help and lookup are steps of every voucher journey of the host modules.',
      ],
    ].map(([name, group, reason]) =>
      notApplicable(
        name,
        group,
        'WP-X2 shared pieces (components/LookupPicker.tsx, HelpDialog.tsx, Shell.tsx, PartyBalance.tsx)',
        reason,
      ),
    ),
  ],
};
