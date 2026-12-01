import assert from 'node:assert/strict';
import { FIXTURE_MANIFEST, USERS } from '../fixtures/catalogue.mjs';

/**
 * Feature: the shared lookup and help pieces every screen uses (WP-X2, WP-X2F): the sidebar's active entry, the code
 * LookupPicker on a blank code and on F1, the MS_HELP dialog, and the party balance banner. Run at 1366x768, the desktop
 * reference size.
 *
 * Desktop rules used for the expected values:
 * - A help fills a box only from a pick: a typed code that is not found, blank included, opens MS_HELP
 *   (MS_ITEM.cs:3081-3110, TR_PURC.cs:14619-14628). An optional box moves on from a blank Enter (B32), as SendKeys {tab}
 *   does (UT_TAG_PRINT.cs:5477-5480), also outside a form (B127).
 * - F1 opens MS_HELP over the whole help query (TR_PURC.cs:14634-14657), headed by the aliases without their type letter
 *   (MS_HELP.cs:1269-1281); Left and Right clear the search text, which shows every row again with the first current
 *   (MSG_KeyDown :2162-2180, tSearchText_TextChanged :1354, :1844-1851); a pick fills the box and leaves the cursor in it
 *   (TR_PURC.cs:14686-14702); Esc closes without a pick (U125).
 * - The balance is written `0.00` with its side, a zero balance with none (LOpAmt, TR_SALE.cs:14469-14479), and it is
 *   the ledger's figure (DC_Main.MsAcBal, DC_Main.cs:1463-1486, AC_DATA alone): after a save that posts to the party,
 *   the banner shows the new figure (U30).
 * - The MDI menu marks the one form that is open (U26): two menus on one path differ by their query.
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
      `DELETE FROM "AC_MAST" WHERE tenant_id=$1 AND "AC_CODE" IN ($2,$3)`,
      HELP_A.code,
      HELP_Z.code,
    );
  await clean();
  for (const [party, city] of [
    [HELP_A, 'SURAT'],
    [HELP_Z, 'RAJKOT'],
  ])
    await exec(
      ctx,
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR","AC_MAIN_GR","AC_TYPE",
         "AC_GST_TYPE","AC_CITY","AC_MOBILE","MAIN_USER","DATA_TRFR","VISIT_TRAN")
       VALUES ($1,'01','01',$2,$3,'E1','A','A','L',$4,'9800000000','DESKUSER','N','AC')`,
      party.code,
      party.name,
      city,
    );
  try {
    return await run();
  } finally {
    await clean();
  }
}
const helpRows = (page) => page.locator('[data-testid="lookup-help"] tr');
const helpCount = (page, n) =>
  page.waitForFunction(
    (want) => document.querySelectorAll('[data-testid="lookup-help"] tr').length === want,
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
          await page.waitForFunction(
            (el) => el.dataset.lookupOpen === 'true',
            await picker.elementHandle(),
          );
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
      'help.f1-dialog',
      'T04',
      'read-only',
      'U125: F1 in a code box opens MS_HELP, a modal over the form, with every row of the help query (the party help, TR_PURC.cs:14634-14657: AcNameL 270, AcCodeL 80, CityL 160, MobileL 110 of the columns the lookup carries, ORDER BY AC_NAME); typing filters the current column by prefix (MS_HELP.cs:1778); Right clears the text and shows every row again with the first current (:2162-2180 with :1354, :1844-1851); Enter takes the current row into the box and leaves the cursor there (TR_PURC.cs:14686-14702); Esc closes without a pick (:2236)',
      async (ctx) =>
        withHelpParties(ctx, async () => {
          const expected = (
            await ctx.rows(
              `SELECT count(*)::int n FROM (SELECT DISTINCT "AC_CODE","AC_NAME","AC_GST_TYPE","AC_CITY","AC_MOBILE","AC_STATE"
                 FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01'
                  AND ("AC_CODE" IS NOT NULL OR "AC_NAME" IS NOT NULL)) t`,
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
          assert.deepEqual(headers, ['AcName', 'AcCode', 'City', 'Mobile']);
          const nameWidth = await dialog
            .locator('th')
            .first()
            .evaluate((th) => th.offsetWidth);
          assert.ok(nameWidth >= 250, `name column ${nameWidth}px (ColWidth 270)`);
          const all = await helpRows(page).count();
          assert.equal(all, expected, 'every account of the company, not the first 20 or 50');
          await page.keyboard.type('e2ex help');
          assert.equal(
            await page.getByLabel('Help search', { exact: true }).inputValue(),
            'E2EX HELP',
          );
          await helpCount(page, 2);
          const codes = await helpRows(page).evaluateAll((trs) => trs.map((tr) => tr.dataset.code));
          assert.deepEqual(
            codes,
            [HELP_A.code, HELP_Z.code],
            'the names that start with the text, by name',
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
              headers: ['AcName', 'AcCode', 'City', 'Mobile'],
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
