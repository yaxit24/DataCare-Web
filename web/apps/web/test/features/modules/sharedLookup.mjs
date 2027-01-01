import { newAccountCase } from './formHelpCases.mjs';
import { forget, userWithChoice } from './newUserPermissions.mjs';
import assert from 'node:assert/strict';
import { FIXTURE_MANIFEST, ITEMS, PARTIES, USERS } from '../fixtures/catalogue.mjs';

/**
 * Feature: the shared lookup and help pieces every screen uses (WP-X2, WP-X2F): the sidebar's active entry, the code
 * LookupPicker on a blank code and on F1, the MS_HELP dialog, and the party balance banner. Run at 1366x768, the desktop
 * reference size.
 *
 * Desktop rules used for the expected values:
 * - A help fills a box only from a pick: a typed code that is not found, blank included, opens MS_HELP
 *   (MS_ITEM.cs:3081-3110, TR_PURC.cs:14619-14628). An optional box moves on from a blank Enter (B32), as SendKeys {tab}
 *   does (UT_TAG_PRINT.cs:5477-5480), also outside a form (B127).
 * - Typed text wins over the cursor's hand-back after Esc closes a help: LookupPicker's deferred second hand-back
 *   re-selects only an unchanged box, so a key typed in between is never overwritten. Covered by
 *   lookup-focus.sales.party-typed-over-the-default (lookupFocusScreens.mjs), which types in the same task as the
 *   hand-back and fails deterministically on the old picker.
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
    'web/apps/web/lib/api.ts',
    'web/apps/web/test/features/modules/sharedLookup.mjs',
    'web/apps/web/app/(app)/txn/purchase/page.tsx',
  ],
  fixtureManifest: FIXTURE_MANIFEST,
  settingsManifest: { companySettings: 'catalogue defaults' },
  cases: [
    C(
      'list.over-the-grid-box',
      'T17',
      'read-only',
      'U02 (WP-L1): the desktop item grid is a fixed control with its own scroll (TR_PURC.cs:4452 MSG 1158x108) and its help opens as a window over the form, never cut off by the grid. The web grid sits in a box of that height, so the type-ahead list under an Item cell opens over the box (fixed) instead of inside it',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await page.goto('/txn/purchase');
        const cell = page
          .locator('[data-testid="purchase-line-grid"] tbody tr')
          .first()
          .locator('td input')
          .first(); // behind the row number (U485); the second box is the item's name (TR_PURC.cs:6596-6599)
        await cell.waitFor();
        await cell.click();
        await cell.pressSequentially(ITEMS.gold.code.slice(0, 3));
        const list = page.locator('[data-lookup-open="true"] > div').first();
        await list.waitFor();
        const facts = await list.evaluate((element) => {
          const boxElement = element.closest('.desk-items');
          const r = element.getBoundingClientRect();
          const probe = document.elementFromPoint(r.left + 10, Math.min(r.bottom, innerHeight) - 4);
          return {
            position: getComputedStyle(element).position,
            // An absolute list inside the box would add to its scroll area and be cut off at its edge.
            boxScrolls: boxElement.scrollHeight > boxElement.clientHeight + 1,
            top: r.top,
            reachable: element.contains(probe),
          };
        });
        const at = await cell.boundingBox();
        const underCell = Math.abs(facts.top - (at.y + at.height)) <= 1;
        const observation = `list ${facts.position}, grid box scrolls for it ${facts.boxScrolls}, under the cell ${underCell}, last row reachable ${facts.reachable}`;
        const expected =
          'list fixed, grid box scrolls for it false, under the cell true, last row reachable true';
        assert.equal(observation, expected);
        return { observation, expected };
      },
    ),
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
      'help.opening-text-and-approval-tag-path',
      'T17',
      'read-only',
      'U135 / U225: MS_HELP opens with DC_Main.MsMobileLen in its search box (MS_HELP.cs:972-979; the Sales Party Name mobile search, TR_SALE.cs:19484-19532) and F1 in it is MsCreat (:2240-2253); the Approval Isu TagNo help (TR_APR_ISU.cs:4953-4966) keeps the tag help columns TagNo, DesignNo, ItName, ItCode, GrWt, NetWt, Mrp',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await page.goto('/txn/sales');
        await page.getByRole('heading', { name: 'Sales', exact: true }).waitFor();
        const name = page
          .locator('.field')
          .filter({ has: page.locator('label', { hasText: /^Customer Name$/ }) })
          .locator('input')
          .first();
        await name.waitFor();
        await name.fill('');
        await name.focus();
        await page.keyboard.type('98');
        const dialog = page.getByRole('dialog', { name: 'Address help' });
        await dialog.waitFor();
        const opening = await dialog.getByLabel('Help search', { exact: true }).inputValue();
        await page.keyboard.press('Escape');
        await dialog.waitFor({ state: 'detached' });
        await page.goto('/txn/tour');
        const tag = page.getByLabel('TagNo line 1', { exact: true });
        await tag.waitFor();
        await tag.focus();
        await tag.press('Enter');
        // The list has no row, so no height, when no module before this one made a tag: the headings are what is checked.
        await page.getByTestId('lookup-help').waitFor({ state: 'attached', timeout: 8000 });
        const heads = await page.locator('[role="dialog"] thead th').allTextContents();
        await page.keyboard.press('Escape');
        assert.equal(opening, '98');
        assert.deepEqual(heads, ['TagNo', 'DesignNo', 'ItName', 'ItCode', 'GrWt', 'NetWt', 'Mrp']);
        return {
          observation: `Sales walk-in '98' -> help search ${opening}; Approval TagNo help ${heads.join(', ')}`,
          expected: { opening: '98', heads: 'TagNo..Mrp' },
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
      'focus.read-only-vch-no-tag-cancel',
      'T17',
      'read-only',
      'U249: Tag Cancel opens with the cursor in Vch No (TR_TAG_CAN.cs:4649, :4735 tVchNo), a read-only box (:1509, :4676) that F1, Up/Down and Enter work from; a screen-named first box (data-initial-focus) takes the focus even when read-only',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await page.goto('/txn/tag-cancel');
        await page.waitForFunction(() => document.activeElement?.id === 'tag-cancel-vch-no', null, {
          timeout: 8000,
        });
        const box = await page.evaluate(() => ({
          readOnly: document.activeElement.readOnly,
          selected: document.activeElement.selectionEnd - document.activeElement.selectionStart,
          length: document.activeElement.value.length,
        }));
        assert.equal(box.selected, box.length, 'the box text is selected');
        return {
          observation: 'Tag Cancel opened in Vch No',
          expected: 'tag-cancel-vch-no focused and selected',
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
          ctx.shopOfItsOwn(); // Opening Balance (/masters/opening-balance) is no Lite menu
          const { page } = await ctx.session();
          await page.setViewportSize({ width: 1366, height: 768 });
          await page.goto('/masters/opening-balance');
          const box = page.getByPlaceholder('search accounts… (F1)');
          await box.fill('e'); // U200: a letter opens the list, the focus alone does not (lookup-focus module)
          const picker = box.locator('xpath=..');
          await picker.locator('b').first().waitFor();
          await box.fill(''); // the list stays under a blank box: a blank Enter picks nothing from it (B32)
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
      'enter.exact-code-before-containing-code',
      'T17',
      'read-only',
      'B140: Enter on a typed code takes the code that was typed. The desktop looks `AC_CODE = <typed>` up exactly (TR_PURC.cs:14628-14630; TR_SALE.cs:17699-17701) and lists other rows only when nothing matches. 199981 and 1199981 both match the typed 199981 and 1199981 sorts first by code: the exact code now leads the list and Enter takes it; a row the operator moved to with the arrows is still the one picked',
      async (ctx) =>
        withParty(ctx, async () => {
          const containing = `1${PARTY.code}`;
          const clean = () =>
            exec(ctx, `DELETE FROM "AC_MAST" WHERE tenant_id=$1 AND "AC_CODE"=$2`, containing);
          await clean();
          await exec(
            ctx,
            `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR","AC_MAIN_GR","AC_TYPE",
               "AC_GST_TYPE","MAIN_USER","DATA_TRFR","VISIT_TRAN")
             VALUES ($1,'01','01',$2,'E2EX CONTAINING CODE','E1','A','A','L','DESKUSER','N','AC')`,
            containing,
          );
          try {
            const { page } = await ctx.session();
            await page.setViewportSize({ width: 1366, height: 768 });
            await page.goto('/masters/opening-balance');
            const box = page.getByPlaceholder('search accounts… (F1)');
            const picker = box.locator('xpath=..');
            const typeCode = async () => {
              await box.focus();
              await box.fill('');
              await page.keyboard.type(PARTY.code);
              // The list is for the typed text once every row holds it (the list opened on focus lists others).
              await page.waitForFunction(
                ([el, code]) => {
                  const codes = [...el.querySelectorAll('b')].map((b) => b.textContent.trim());
                  return codes.length >= 2 && codes.every((c) => c.includes(code));
                },
                [await picker.elementHandle(), PARTY.code],
              );
            };
            await typeCode();
            const listed = await picker.locator('b').allInnerTexts();
            assert.deepEqual(
              listed.map((code) => code.trim()).slice(0, 2),
              [PARTY.code, containing],
              'the typed code leads the list, the code that contains it follows',
            );
            const [taken] = await Promise.all([
              page.waitForRequest(
                (r) => path(r).startsWith('/api/accounts/') && path(r).endsWith('/opening'),
              ),
              box.press('Enter'),
            ]);
            assert.equal(path(taken), `/api/accounts/${PARTY.code}/opening`);
            assert.equal(await box.inputValue(), PARTY.code);

            // The operator moves down to the second row: that row, not the typed code, is picked.
            await typeCode();
            await box.press('ArrowDown');
            const [moved] = await Promise.all([
              page.waitForRequest(
                (r) => path(r).startsWith('/api/accounts/') && path(r).endsWith('/opening'),
              ),
              box.press('Enter'),
            ]);
            assert.equal(path(moved), `/api/accounts/${containing}/opening`);
            assert.equal(await box.inputValue(), containing);

            // B273: a piece of the codes is no code itself. Enter takes none of the listed rows; it opens the help.
            const piece = PARTY.code.slice(1);
            await box.focus();
            await box.fill('');
            await page.keyboard.type(piece);
            await picker.locator('b').first().waitFor();
            await box.press('Enter');
            await page.getByRole('dialog').waitFor();
            assert.equal(await box.inputValue(), piece, 'no account was taken');
            await page.keyboard.press('Escape');
            await page.getByRole('dialog').waitFor({ state: 'detached' });
            return {
              observation: `typing ${PARTY.code} listed ${listed.slice(0, 2).join(', ')}; Enter took ${PARTY.code}, and ArrowDown then Enter took ${containing}`,
              expected: {
                list: [PARTY.code, containing],
                enter: PARTY.code,
                afterArrowDown: containing,
              },
              actual: { list: listed.slice(0, 2).map((c) => c.trim()), enter: PARTY.code },
            };
          } finally {
            await clean();
          }
        }),
    ),
    C(
      'enter.blank-employee-opens-help',
      'T17',
      'read-only',
      "B141: a code box whose desktop KeyDown handler looks `<KEY> = <typed>` up and opens the help when it finds none, with no blank guard, opens that help on a blank Enter: the Employee box of every Lite voucher form (tEmpCode_KeyDown: TR_CASH.cs:3599, TR_CONTRA.cs:3366, TR_SL_ORD_ADJ.cs:4098, TR_SALE_RTN.cs:15750, TR_KR_ISU.cs:5992, TR_PURC.cs:14801, TR_TAG_OPBL.cs:12437, TR_TAG_CAN.cs:5879, TR_SALE.cs:17877, TR_WH_SALE.cs:14753, TR_APR_ISU.cs:7467), the Sales Return party, Purchase Rtn supplier, Wh Sales party and Approval Isu/Rtn party (tAcCode_KeyDown: TR_SALE_RTN.cs:15651, TR_KR_ISU.cs:5863, TR_WH_SALE.cs:14559, TR_APR_ISU.cs:7355), the Party Opening party (TR_AC_OPBL.cs:2959), the Tag Opening stock item (TR_TAG_OPBL.cs:12375), the Group, Employee, Tax and Auto Item masters' account, trade-type and group boxes (MS_GROUP.cs:2195, :2233, :2271; MS_EMP.cs:1631; MS_TAX.cs:2026; MS_AUTO_ITEM.cs:3241), the Ledger Report Account (RP_LEDR.cs:8069) and the Tag Stock Product and Group (RP_TAG.cs:9582, :9544). Esc closes the help and leaves the cursor in the box",
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        const employees = (p) => p.getByPlaceholder('search employees… (F1)', { exact: true });
        const accounts = (p) => p.getByPlaceholder('search accounts… (F1)', { exact: true });
        const label = (name) => (p) => p.getByLabel(name, { exact: true });
        // [route, name of the box, how to find it]
        const screens = [
          ['/txn/receipt', 'Employee', employees],
          ['/txn/payment', 'Employee', employees],
          ['/txn/contra', 'Employee', label('Employee')],
          ['/txn/fine-jv', 'Employee', label('Employee')],
          ['/txn/order-cancel', 'Employee', label('Employee')],
          ['/txn/tag-opening', 'Employee Code', label('Employee Code')],
          ['/txn/tag-opening?mode=TAG%20GEN', 'Stock Item Code', label('Stock Item Code')],
          ['/txn/tag-cancel', 'Employee', label('Employee')],
          ['/txn/stock-adjust', 'Employee', label('Employee')],
          ['/txn/sale-return', 'Employee', label('Employee')],
          // The first account box: the totals of the return have the cheque and the card account too.
          ['/txn/sale-return', 'Party', (p) => accounts(p).first()],
          ['/txn/purchase', 'Employee', label('Employee')],
          ['/txn/purchase-return', 'Employee', label('Employee')],
          ['/txn/purchase-return', 'Supplier', label('Supplier account')],
          ['/txn/sales', 'Employee', label('Employee')],
          ['/txn/wholesale-sale', 'Party', label('Party')],
          ['/txn/wholesale-sale', 'Employee', label('Employee')],
          ['/txn/tour', 'Party Code', label('Party Code')],
          ['/txn/tour', 'Employee Code', label('Employee Code')],
          ['/txn/tour-return', 'Party Code', label('Party Code')],
          ['/txn/tour-return', 'Employee Code', label('Employee Code')],
          ['/txn/ac-opbl', 'Party Code', label('Party Code')],
          ['/masters/groups', 'Trade Type', label('Trade Type')],
          ['/masters/groups', 'Sales Ac', label('Sales Ac')],
          ['/masters/groups', 'Purchase Ac', label('Purchase Ac')],
          ['/masters/employees', 'Account Code', label('Account Code')],
          ['/masters/taxes', 'Ac Code', label('Ac Code')],
          ['/masters/auto-item', 'Group Code', label('Group Code')],
          ['/reports/account-ledger', 'Account', label('Account')],
          ['/reports/tag-stock', 'Product', label('Product')],
          ['/reports/tag-stock', 'Group', label('Group')],
        ];
        const opened = [];
        const failures = [];
        for (const [route, name, find] of screens) {
          // One failing box must not hide the others: each is tried, and the ones that fail are named together.
          try {
            // Settled first: a master page focuses its code box when its list has loaded, which would take the cursor
            // from a box focused too early.
            await page.goto(route, { waitUntil: 'networkidle' });
            const box = find(page);
            await box.waitFor({ timeout: 15000 });
            // A new voucher may open with a default code (Wh Sales Employee 001, WP-T4G): the operator clears it first.
            const cleared = (await box.inputValue()) !== '';
            await box.fill('');
            await box.focus();
            assert.equal(await box.inputValue(), '', 'the box is blank');
            // The desktop opens the help on Enter in the box, never on the box taking the cursor (Contra: after Esc the cursor
            // lands in Employee, TR_CONTRA.cs:2978-2991, and the help comes only with Enter, :3366).
            await page.waitForTimeout(400);
            assert.equal(
              await page
                .locator(
                  cleared
                    ? '[data-testid="lookup-help"]'
                    : '[data-lookup-open="true"], [data-testid="lookup-help"]',
                )
                .count(),
              0,
              'taking the focus opens no help (and no list, unless the operator just cleared a default code)',
            );
            await box.press('Enter');
            const help = page.getByTestId('lookup-help');
            await help.waitFor({ timeout: 8000 });
            await page.keyboard.press('Escape');
            await help.waitFor({ state: 'detached', timeout: 8000 });
            await page.waitForFunction(
              (el) => document.activeElement === el,
              await box.elementHandle(),
              { timeout: 8000 },
            );
            assert.equal(await box.inputValue(), '', 'Esc fills nothing');
            opened.push(`${route} ${name}`);
          } catch (error) {
            failures.push(`${route} ${name}: ${String(error.message).split('\n')[0]}`);
          }
        }
        assert.equal(
          failures.length,
          0,
          `Enter on a blank code must open the help on every listed box; failing: ${failures.join(' | ')}`,
        );
        return {
          observation: `Enter on a blank code opened the help on ${opened.join(', ')}; Esc kept the cursor in the box`,
          expected: { helpOnBlankEnter: screens.map(([route, name]) => `${route} ${name}`) },
        };
      },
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
      'help.sales-party-help',
      'T04',
      'read-only',
      "B142: F1 in the Sales Party Code box opens TR_SALE's own party help (TR_SALE.cs:17695-17740, :17717-17730): AcName 270, AcCode 80, Group 170, Area 150, Address 220, City 140, Mobile 110 and PanNo 110 (the six columns between Mobile and PanNo have width 0), and outside the Standard edition (MsSoftType S) `AND A.AC_GR <> '15'` leaves out the loans-and-advances accounts of the location (:17705, :17709, :17713); the Purchase help keeps Area 180, City 160 and has no PanNo (TR_PURC.cs:14632-14657)",
      async (ctx) =>
        withHelpParties(ctx, async () => {
          const LOAN = { code: '199985', name: 'E2EX HELP LOAN' };
          const clean = () =>
            exec(ctx, `DELETE FROM "AC_MAST" WHERE tenant_id=$1 AND "AC_CODE"=$2`, LOAN.code);
          await clean();
          // A group-15 account at location 01 with a code from 200 (the help of that location lists it for Purchase), and a PAN on the
          // alpha party.
          await exec(
            ctx,
            `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR","AC_MAIN_GR","AC_TYPE",
               "AC_GST_TYPE","AC_AREA","AC_ADD1","AC_CITY","AC_MOBILE","MAIN_USER","DATA_TRFR","VISIT_TRAN")
             VALUES ($1,'01','01',$2,$3,'15','A','A','L','RING ROAD','12 MAIN ST','SURAT','9800000000','DESKUSER','N','AC')`,
            LOAN.code,
            LOAN.name,
          );
          await exec(
            ctx,
            `UPDATE "AC_MAST" SET "AC_PANNO"='ABCDE1234F' WHERE tenant_id=$1 AND "AC_CODE"=$2`,
            HELP_A.code,
          );
          try {
            assert.equal(await allBranch(ctx), 'N', 'the fixture company shows the location rule');
            // The help query of location 01 without the loans: the company's codes below 100 keep every group (the first SELECT
            // of the UNION), the location's accounts from 200 and its text codes drop group 15.
            const expectedSale = (
              await ctx.rows(
                `SELECT count(*)::int n FROM "AC_MAST" a WHERE a.tenant_id=$1 AND a."CO_CODE"='01'
                   AND CASE WHEN btrim(a."AC_CODE") ~ '^[0-9]+$'
                            THEN btrim(a."AC_CODE")::numeric < 100
                                 OR (a."LC_CODE"='01' AND a."AC_GR" <> '15' AND btrim(a."AC_CODE")::numeric >= 200)
                            ELSE a."LC_CODE"='01' AND a."AC_GR" <> '15' END`,
              )
            )[0].n;
            const expectedPurchase = await partyHelpCount(ctx);
            assert.ok(
              expectedPurchase - expectedSale >= 1,
              `the test loan account is in the Purchase help only (${expectedPurchase} against ${expectedSale})`,
            );
            const { page } = await ctx.session();
            await page.setViewportSize({ width: 1366, height: 768 });
            const widthsOf = (dialog) =>
              dialog
                .locator('th')
                .evaluateAll((ths) =>
                  ths.map((th) => Math.round(th.getBoundingClientRect().width)),
                );
            const headersOf = async (dialog) =>
              (await dialog.locator('th').allInnerTexts()).map((t) => t.trim());
            const partyBox = () =>
              page
                .locator('.field', { hasText: 'Party Code' })
                .first()
                .getByPlaceholder('search accounts… (F1)');
            const open = async (route) => {
              await page.goto(route);
              const box =
                route === '/txn/sales'
                  ? partyBox()
                  : page.getByPlaceholder('search accounts… (F1)');
              await box.waitFor();
              await box.focus();
              await box.press('F1');
              const dialog = page.getByRole('dialog', { name: 'Party help' });
              await dialog.waitFor();
              return dialog;
            };

            const purchase = await open('/masters/opening-balance');
            const purchaseHeaders = await headersOf(purchase);
            const purchaseWidths = await widthsOf(purchase);
            const purchaseRows = Number(
              await page.getByTestId('lookup-help').getAttribute('data-rows'),
            );
            assert.equal(
              purchaseRows,
              expectedPurchase,
              'the Purchase-shaped help lists every group',
            );
            await page.keyboard.press('Escape');

            const dialog = await open('/txn/sales');
            const headers = await headersOf(dialog);
            assert.deepEqual(headers, [
              'AcName',
              'AcCode',
              'Group',
              'Area',
              'Address',
              'City',
              'Mobile',
              'PanNo',
            ]);
            assert.deepEqual(
              purchaseHeaders,
              ['AcName', 'AcCode', 'Group', 'Area', 'Address', 'City', 'Mobile'],
              'the Purchase help has no PanNo',
            );
            const widths = await widthsOf(dialog);
            assert.equal(widths[3], purchaseWidths[3] - 30, `Area 150 against 180: ${widths}`);
            assert.equal(widths[5], purchaseWidths[5] - 20, `City 140 against 160: ${widths}`);
            assert.equal(widths[7], widths[6], 'PanNo 110 is as wide as Mobile 110');
            const all = Number(await page.getByTestId('lookup-help').getAttribute('data-rows'));
            assert.equal(
              all,
              expectedSale,
              'every account of the Sales help query, without group 15 at the location',
            );
            await page.keyboard.type('e2ex help');
            await helpCount(page, 2);
            const codes = await helpRows(page).evaluateAll((trs) =>
              trs.map((tr) => tr.dataset.code),
            );
            assert.deepEqual(
              codes,
              [HELP_A.code, HELP_Z.code],
              'the loan account of group 15 is not in the Sales help, nor is the other location',
            );
            const alpha = (await helpRows(page).first().locator('td').allInnerTexts()).map((t) =>
              t.trim(),
            );
            assert.equal(alpha[0], HELP_A.name);
            assert.equal(alpha[7], 'ABCDE1234F', 'PanNo is the last column');
            // A typed code is not the help: the exact code of the group-15 account is still found (TR_SALE.cs:17699-17701).
            await page.keyboard.press('Escape');
            const typedLookup = page.waitForResponse(
              (r) => path(r) === '/api/lookup/accounts' && r.url().includes(`q=${LOAN.code}`),
            );
            await partyBox().fill(LOAN.code);
            const answer = await (await typedLookup).json();
            assert.ok(
              answer.some((row) => row.code === LOAN.code),
              'the type-ahead still finds the group-15 account by its code',
            );
            return {
              observation: `F1 on the Sales Party box listed ${all} accounts with ${headers.join(',')}, Area ${widths[3]}px and City ${widths[5]}px against the Purchase help's ${purchaseWidths[3]} and ${purchaseWidths[5]}; the loans account of group 15 (${LOAN.code}) was left out (${purchaseRows} rows in the Purchase help), PanNo showed ABCDE1234F, and the typed code still found it`,
              expected: {
                rows: expectedSale,
                purchaseRows: expectedPurchase,
                headers: [
                  'AcName',
                  'AcCode',
                  'Group',
                  'Area',
                  'Address',
                  'City',
                  'Mobile',
                  'PanNo',
                ],
                leftOut: LOAN.code,
                panNo: 'ABCDE1234F',
              },
            };
          } finally {
            await clean();
          }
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
        // The employee list answers after the page is usable; its first load used to put the cursor back in the name
        // box and take it from a field reached meanwhile, so F1 went to the search box (a CI-only flake). Hold the
        // answer so the field is always reached first: the load must leave the cursor where the operator put it.
        const listUrl = /\/masters\/employee-master(\?.*)?$/;
        await page.route(listUrl, async (route) => {
          await new Promise((resolve) => setTimeout(resolve, 1500));
          await route.continue();
        });
        await page.goto('/masters/employees');
        const account = page.getByLabel('Account Code', { exact: true });
        await account.focus();
        await page.waitForResponse((r) => listUrl.test(r.url()) && r.ok());
        await page.unroute(listUrl);
        await page.waitForTimeout(300);
        assert.equal(
          await account.evaluate((el) => el === document.activeElement),
          true,
          'the list load leaves the cursor in Account Code',
        );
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
        const party = page.getByLabel('Line 1 party', { exact: true });
        await party.waitFor();
        // A receipt ready to save: Alt+S would press Save Receipt (data-save-mnemonic) behind an open help.
        await party.fill(PARTIES.local.code);
        await party
          .locator('xpath=..')
          .getByText(PARTIES.local.code, { exact: true })
          .first()
          .waitFor();
        await party.press('Enter');
        await page.getByLabel('Line 1 amount', { exact: true }).fill('100');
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
        const dialog = page.getByRole('dialog', { name: 'Line 1 party help' });
        await dialog.waitFor();
        await waitFocusLabel(page, 'Help search');
        for (const key of ['Alt+s', 'Alt+d']) await page.keyboard.press(key);
        await page.keyboard.press('Tab');
        await page.keyboard.press('Shift+Tab');
        await page.mouse.click(4, 4);
        await page.evaluate(() =>
          document.querySelector('input[aria-label="Line 1 amount"]')?.focus(),
        );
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
        await waitFocusLabel(page, 'Line 1 party');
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
      'help.keys-while-page-holds-cursor',
      'T04',
      'read-only',
      'B395: MS_HELP is modal (ShowDialog, TR_PURC.cs:14657), so every key typed while it is open is its own: tSearchText takes the letters (MS_HELP.cs:1354) and Enter takes the found row (HelpClose, :2196-2222). A cursor the page took from the open help (here: no box has it, as when the focused box leaves the page) loses no key: the text goes into the search box and Enter picks the row',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await page.goto('/txn/receipt');
        const party = page.getByLabel('Line 1 party', { exact: true });
        await party.waitFor();
        await party.focus();
        await party.press('F1');
        const dialog = page.getByRole('dialog', { name: 'Line 1 party help' });
        await dialog.waitFor();
        await waitFocusLabel(page, 'Help search');
        // The page takes the cursor and no box gets it: no focus event, so nothing brings it back on its own.
        await page.evaluate(() => /** @type {HTMLElement} */ (document.activeElement)?.blur());
        await page.waitForTimeout(300);
        const holder = await page.evaluate(() => document.activeElement?.tagName);
        assert.equal(holder, 'BODY', 'the cursor is outside the help');
        await page.keyboard.type(PARTIES.local.name.toLowerCase());
        const search = page.getByLabel('Help search', { exact: true });
        assert.equal(await search.inputValue(), PARTIES.local.name, 'no key was lost');
        await waitFocusLabel(page, 'Help search');
        await page.keyboard.press('Enter');
        await dialog.waitFor({ state: 'detached' });
        const picked = await party.inputValue();
        assert.equal(picked, PARTIES.local.code, 'Enter picked the row the text found');
        return {
          observation: `with the cursor on the page behind the open help, typing "${PARTIES.local.name.toLowerCase()}" filled its search box and Enter put ${picked} in the party box`,
          expected: { holder: 'BODY', search: PARTIES.local.name, picked: PARTIES.local.code },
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
            ['Q7', 'E2EX BANGLE', '12.50'],
            ['Q8', 'E2EX RING', '350.00'],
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
      'help.screen-source-with-query',
      'T04',
      'read-only',
      "WP-M2G (U227): a screen's own help source may carry its scope and a filter in the query (Tag Opening's item cell asks /stock/tag-opening/items?...&itType=G): F1 shows the item help's columns, ItemName 300, ItCode 100, Group 250 (TR_TAG_OPBL.cs:8101-8118, TR_PURC.cs:10463-10471), every row of the Item Type with its group's name, and Esc leaves the cursor in the box",
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await page.goto('/txn/tag-opening');
        const box = page.getByLabel('Item code row 1', { exact: true });
        await box.waitFor();
        await box.focus();
        const asked = page.waitForResponse((r) => {
          const url = new URL(r.url());
          return (
            url.pathname === '/api/stock/tag-opening/items' && url.searchParams.get('help') === 'Y'
          );
        });
        await box.press('F1');
        const response = await asked;
        assert.equal(new URL(response.url()).searchParams.get('itType'), 'G');
        const dialog = page.getByRole('dialog', { name: 'Item code row 1 help' });
        await dialog.waitFor();
        const headers = (await dialog.locator('th').allInnerTexts()).map((t) => t.trim());
        assert.deepEqual(headers, ['ItemName', 'ItCode', 'Group']);
        const [group] = await ctx.rows(
          `SELECT "GR_NAME" name FROM "GROUP_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "GR_CODE"=$2`,
          ITEMS.gold.group,
        );
        const row = await helpRows(page)
          .filter({ has: page.locator(`td:text-is("${ITEMS.gold.code}")`) })
          .evaluateAll((trs) =>
            trs.map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent.trim())),
          );
        assert.deepEqual(row, [[ITEMS.gold.name, ITEMS.gold.code, group.name]]);
        // The same screen's help holds the gold items only: the Item Type combo is Gold.
        const codes = await helpRows(page).evaluateAll((trs) =>
          trs.map((tr) => tr.getAttribute('data-code')),
        );
        assert.ok(!codes.includes(ITEMS.silver.code), 'no silver item in the Gold help');
        await page.keyboard.press('Escape');
        await dialog.waitFor({ state: 'detached' });
        assert.equal(
          await page.evaluate(() => document.activeElement?.getAttribute('aria-label')),
          'Item code row 1',
        );
        return {
          observation: `F1 on the Tag Opening item cell: ${headers.join(',')}, ${codes.length} gold items, ${ITEMS.gold.code} in group ${group.name}`,
          expected: { headers: ['ItemName', 'ItCode', 'Group'], group: group.name },
        };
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
    C(
      'help.opens-on-signal',
      'T04',
      'read-only',
      'U247, TR_SALE.cs:18618-18650: a screen that moves the cursor into a lookup box and raises its open-help signal gets the help at once, as F1 would: Enter on a non-zero Sales Card amount opens the Card A/c help; a blank amount opens none',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await page.goto('/txn/sales');
        const card = page.getByLabel('Card ₹', { exact: true });
        await card.waitFor();
        await card.press('Enter');
        await page.waitForTimeout(500);
        assert.equal(await page.getByRole('dialog').count(), 0, 'a blank amount opens no help');
        await card.fill('500');
        await card.press('Enter');
        const dialog = page.getByRole('dialog');
        await dialog.waitFor({ timeout: 10000 });
        const focused = await page.evaluate(() =>
          document.activeElement?.getAttribute('aria-label'),
        );
        await page.keyboard.press('Escape');
        await dialog.waitFor({ state: 'hidden' });
        return {
          observation: `blank Card amount: no help; 500: the help opened (cursor in ${focused})`,
          expected: { helpOnNonZeroAmount: true },
        };
      },
    ),
    C(
      'help.settlement-account-columns',
      'T04',
      'read-only',
      'B246, TR_SALE.cs:18624-18641: the Sales Card A/c and Cheque bank help are MS_HELP over AcNameL 400, AcCodeL 100, GrNameL 250, so the grid heads AcName / AcCode / GrName and the card help lists CARD A/C (SUNDRY D/R - CARDS) beside BANK A/C (BANK CURRENT A/C)',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await page.goto('/txn/sales');
        const shown = {};
        for (const [kind, label] of [
          ['card', 'Card ₹'],
          ['bank', 'Cheque ₹'],
        ]) {
          const box = page.getByLabel(label, { exact: true });
          await box.waitFor();
          await box.fill('500');
          await box.press('Enter');
          const dialog = page.getByRole('dialog');
          await dialog.waitFor({ timeout: 10000 });
          const headers = (await dialog.locator('thead th').allInnerTexts()).map((t) => t.trim());
          const rows = (await dialog.locator('tbody tr').allInnerTexts()).map((t) =>
            t.replace(/\s+/g, ' ').trim(),
          );
          shown[kind] = { headers, rows };
          await page.keyboard.press('Escape');
          await dialog.waitFor({ state: 'hidden' });
          await box.fill('');
        }
        for (const kind of ['card', 'bank'])
          assert.deepEqual(shown[kind].headers, ['AcName', 'AcCode', 'GrName'], kind);
        assert.ok(
          shown.card.rows.includes('CARD A/C CARD SUNDRY D/R - CARDS'),
          'card help lists CARD A/C',
        );
        assert.ok(
          shown.card.rows.includes('BANK A/C BANK BANK CURRENT A/C'),
          'card help lists BANK A/C',
        );
        assert.ok(
          !shown.bank.rows.some((r) => r.startsWith('CARD A/C')),
          'the cheque help (groups 02/22/03/23) has no card account',
        );
        return {
          observation: `card ${JSON.stringify(shown.card)}; cheque ${JSON.stringify(shown.bank)}`,
          expected: { headers: ['AcName', 'AcCode', 'GrName'], card: ['BANK A/C', 'CARD A/C'] },
        };
      },
    ),
    C(
      'lookup.bank-help-of-wh-sales-lists-bank-groups',
      'T17',
      'read-only',
      'WHS-237: F1 on the Bank A/c of the Wh Sales settlement lists the accounts of groups 02, 22, 03 and 23 only, name first and the group name last (TR_WH_SALE.cs:15077-15086)',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await page.goto('/txn/wholesale-sale');
        const box = page.getByLabel('Bank A/c', { exact: true });
        await box.click();
        await box.press('F1');
        const help = page.getByTestId('lookup-help');
        await help.waitFor();
        const [{ n }] = await ctx.rows(
          `SELECT count(*)::int n FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND btrim("AC_GR") IN ('02','22','03','23')`,
        );
        assert(n > 0, 'the company has bank accounts');
        await helpCount(page, n);
        const titles = (
          await page.getByRole('dialog').getByRole('columnheader').allTextContents()
        ).map((h) => h.replace(/[^A-Za-z]/g, ''));
        // The group name stands last (:15074).
        assert.deepEqual(titles, ['AcName', 'AcCode', 'GrName']);
        return { observation: `${n} accounts: ${titles.join(',')}`, expected: { rows: n } };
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
    C(
      'help.sales-order-settlement-accounts',
      'T17',
      'read-only',
      'NextDm TR_SALE_ORD.cs:10930-10966: the order cheque account help lists groups 02, 22, 03, 23 and the card account help 19, 22, 23, with the columns AcName, AcCode, GrName; the balance strip of the party is under the customer (:10480-10491)',
      async (ctx) => {
        const ACCOUNTS = [
          ['199971', 'E2EX CHEQUE ONLY', '02'],
          ['199972', 'E2EX CARD ONLY', '19'],
          ['199973', 'E2EX BOTH', '22'],
          ['199974', 'E2EX NEITHER', '20'],
        ];
        const clean = () =>
          exec(
            ctx,
            `DELETE FROM "AC_MAST" WHERE tenant_id=$1 AND "AC_CODE" IN ('199971','199972','199973','199974')`,
          );
        await clean();
        for (const [code, name, group] of ACCOUNTS)
          await exec(
            ctx,
            `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR","AC_MAIN_GR","AC_TYPE",
               "MAIN_USER","DATA_TRFR","VISIT_TRAN") VALUES ($1,'01','01',$2,$3,$4,'A','A','DESKUSER','N','AC')`,
            code,
            name,
            group,
          );
        try {
          const { page } = await ctx.session();
          await page.setViewportSize({ width: 1366, height: 768 });
          await page.goto('/txn/sales-order');
          const party = page.getByLabel('Customer account', { exact: true });
          await party.fill(PARTIES.local.code);
          await party
            .locator('xpath=..')
            .getByText(PARTIES.local.code, { exact: true })
            .first()
            .waitFor();
          await party.press('Enter');
          await page.getByLabel('Closing balance', { exact: true }).waitFor();
          await page.getByText('Order details', { exact: true }).click();
          const listOf = async (name) => {
            await page.getByLabel(name, { exact: true }).press('F1');
            await page.locator('[data-testid="lookup-help"]').waitFor();
            const headers = (
              await page.getByRole('dialog').locator('thead th').allInnerTexts()
            ).map((text) => text.trim());
            const rows = await helpRows(page).allInnerTexts();
            await page.keyboard.press('Escape');
            await page.locator('[data-testid="lookup-help"]').waitFor({ state: 'detached' });
            const codes = ACCOUNTS.filter(([code]) => rows.some((row) => row.includes(code)));
            return { headers, codes: codes.map(([, title]) => title) };
          };
          const cheque = await listOf('Bank A/c');
          const card = await listOf('Card A/c');
          assert.deepEqual(cheque.codes, ['E2EX CHEQUE ONLY', 'E2EX BOTH']);
          assert.deepEqual(card.codes, ['E2EX CARD ONLY', 'E2EX BOTH']);
          assert.equal(cheque.headers.length, 3, cheque.headers.join(' '));
          return {
            observation: `cheque ${cheque.codes.join(', ')}; card ${card.codes.join(', ')}; columns ${cheque.headers.join(', ')}`,
            expected: 'groups 02 22 03 23 and 19 22 23',
          };
        } finally {
          await clean();
        }
      },
    ),
    C(
      'help.counter-columns',
      'T04',
      'read-only',
      'TR_SALE_RTN.cs:4186-4190: the Counter cell of a voucher opens Counter and Code over the counters of the location',
      async (ctx) => {
        const { page } = await ctx.session();
        const [{ n }] = await ctx.rows(
          `SELECT count(*)::int n FROM "TABLE_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='01'`,
        );
        await page.goto('/txn/sale-return');
        await page.getByLabel('Counter row 1', { exact: true }).press('F1');
        await page.locator('[data-testid="lookup-help"]').waitFor();
        const heads = await page.getByRole('dialog').locator('thead th').allInnerTexts();
        assert.deepEqual(
          heads.map((text) => text.trim()),
          ['Counter', 'Code'],
        );
        assert.equal(await helpRows(page).count(), n);
        return { observation: `${heads.join(', ')}: ${n} rows`, expected: ['Counter', 'Code'] };
      },
    ),
    newAccountCase(C),
    C(
      'rights.keys-and-start-page',
      'T11',
      'mutation',
      'O12, MDI_FORM.cs:7028-7050, :12458-12530: a shortcut key asks for the View right as the menu does and says "You Have No Rights....."; the start page offers only what the user may open',
      async (ctx) => {
        const name = 'QT12KEYS';
        await forget(ctx, name, [], []);
        try {
          const { page, requests } = await userWithChoice(ctx, name, 'Purchase');
          await page.goto('/dashboard');
          await page.locator('nav a').first().waitFor();
          await page.waitForLoadState('networkidle');
          const mine = await page
            .locator('nav a')
            .evaluateAll((all) => all.map((a) => a.getAttribute('href')));
          const offered = await page
            .locator('main a')
            .evaluateAll((all) => all.map((a) => a.getAttribute('href')));
          assert.deepEqual(
            offered.filter((href) => !mine.includes(href)),
            [],
            'the start page offers a menu the user may not open',
          );
          assert.deepEqual(
            requests.filter((r) => r.status === 403).map((r) => r.path),
            [],
            'the start page asks for a figure the user may not see',
          );
          const keys = {};
          for (const key of [
            ...['F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'F12'],
            ...['Control+F1', 'Control+F8', 'Control+F9', 'Control+F11'],
          ]) {
            await page.goto('/dashboard');
            await page.locator('nav a').first().waitFor();
            await page.waitForLoadState('networkidle');
            await page.keyboard.press(key);
            await page.waitForURL((url) => url.pathname !== '/dashboard');
            const { pathname, search } = new URL(page.url());
            const allowed = mine.includes(
              pathname + (search.includes('mode=BANK') ? '?mode=BANK' : ''),
            );
            if (allowed) await page.locator('main h1').first().waitFor();
            else
              await page
                .getByTestId('menu-refused')
                .filter({ hasText: 'You Have No Rights.....' })
                .waitFor();
            keys[key] = `${pathname}${search} ${allowed ? 'opened' : 'refused'}`;
          }
          const results = Object.values(keys);
          assert.ok(
            results.some((r) => r.endsWith('opened')) && results.some((r) => r.endsWith('refused')),
          );
          return {
            observation: `keys of a user with the Purchase choice: ${JSON.stringify(keys)}`,
            expected: { offeredOnTheStartPage: offered },
            database: {
              rights: await ctx.rows(
                `SELECT "SUB_MENU" menu FROM "USER_SET" WHERE tenant_id=$1 AND "USER_NAME"=$2 AND "LC_CODE"='01' AND "FRM_VIEW"='Y' ORDER BY 1`,
                name,
              ),
            },
            downstream: { keys },
          };
        } finally {
          await forget(ctx, name, [], []);
        }
      },
    ),
    C(
      'sidebar.groups-fold',
      'T17',
      'read-only',
      'Owner decision, 31 Dec: a group of the menu folds by its heading, the others stay, and the browser keeps it so after a reload',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.goto('/txn/sales');
        const heading = page.locator('nav').getByRole('button', { name: 'Master', exact: true });
        const inside = page.locator('nav a[href="/masters/party"]');
        const outside = page.locator('nav a[href="/txn/sales"]');
        const master = heading.locator('xpath=..').locator('a');
        await heading.waitFor();
        const entries = await master.count();
        assert.ok(entries > 0, 'Master shows its entries');
        const folded = async () => {
          for (let i = 0; i < 50 && (await master.count()) > 0; i++) await page.waitForTimeout(100);
          assert.equal(await master.count(), 0, 'Master is folded');
          assert.equal(await inside.count(), 0);
          assert.equal(await outside.count(), 1, 'Transaction stays open');
          assert.equal(await heading.getAttribute('aria-expanded'), 'false');
        };
        await heading.click();
        await folded();
        await page.reload();
        await heading.waitFor();
        await folded();
        await ctx.shot(page, 'sidebar-folded');
        await heading.click();
        assert.equal(await master.count(), entries);
        return {
          observation: `Master folded, stayed folded after a reload, and opened again with ${entries} entries`,
          expected: { entries },
        };
      },
    ),
  ],
};
