import assert from 'node:assert/strict';
import { FIXTURE_MANIFEST, USERS } from '../fixtures/catalogue.mjs';
import { boxCases } from './lookupFocusBoxes.mjs';
import { screenCases } from './lookupFocusScreens.mjs';

/**
 * Feature: the code box's list and the value a focused box selects (WP-X2F round 2: U200, U201 and the review of
 * #404). The cases live apart from sharedLookup.mjs, itemMaster.mjs, productMaster.mjs and salesInvoice.mjs, whose size
 * may not grow (engineering-standards §9): the box itself on the Opening Balance screen in lookupFocusBoxes.mjs, the
 * screens the Win(2) lab named in lookupFocusScreens.mjs.
 *
 * Desktop rules used for the expected values:
 * - A code box shows nothing when it takes the focus: `tPrCode_KeyDown` has an Enter branch only (MS_ITEM.cs:3081-3116)
 *   and the help opens on F1 or on a code that is not found (`tAcCode_KeyDown`, TR_SALE.cs:17695-17732).
 * - A TextBox that takes the focus by keyboard or by a Focus() call has its whole text selected (MS_PRODUCT.cs:2944-2948
 *   opens the name with Focus() alone; TR_SALE.cs:17337, :17415 SelectAll the party code); a click puts the caret where
 *   the mouse is.
 * - A typed code is looked up on Enter at once (TR_TAG_OPBL.cs:8095-8157) and Esc closes the help (MS_HELP.cs:2230-2239).
 * Web rules that differ on purpose: the type-ahead list under a code box, the alert when a lookup cannot be read, and
 * the Esc that drops a lookup on its way (desktop-adaptations.md, Lookup and help).
 */
const as = (user, slot) => ({
  user,
  slot,
  get password() {
    return process.env.FEATURE_E2E_PASSWORD;
  },
});
const C = (id, group, kind, source, run, extra = {}) => ({
  id: `lookup-focus.${id}`,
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
const notApplicable = (name, group, reason) => ({
  ...C(
    `${name}.not-applicable`,
    group,
    'read-only',
    'WP-X2F round 2 shared pieces',
    async () => ({}),
  ),
  applicable: false,
  reason,
});
const NO_RECORD =
  'The code box and the focus rules own no record: they read and fill the boxes of the screen that hosts them, and that screen saves.';

/** The account the Opening Balance cases look up, in AC_MAST only. */
const PARTY = { code: '199991', name: 'E2EF FOCUS PARTY' };
const exec = (ctx, sql, ...params) => ctx.owner.$executeRawUnsafe(sql, ctx.tenantId, ...params);
async function cleanParty(ctx) {
  for (const table of ['AC_MAST', 'AC_MAST_SRNO', 'OP_DATA', 'AC_DATA'])
    await exec(ctx, `DELETE FROM "${table}" WHERE tenant_id=$1 AND "AC_CODE"=$2`, PARTY.code);
}
async function withParty(ctx, run) {
  ctx.shopOfItsOwn(); // Opening Balance (/masters/opening-balance) is no Lite menu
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

export const lookupFocus = {
  feature: 'lookup-focus',
  title: 'Lookup list and selection on focus (WP-X2F round 2)',
  defaultUser: as(USERS.admin.user),
  inputs: [
    'web/apps/web/components/LookupPicker.tsx',
    'web/apps/web/lib/lookupEnter.ts',
    'web/apps/web/components/HelpDialog.tsx',
    'web/apps/web/lib/selectOnFocus.ts',
    'web/apps/web/components/KeyboardNav.tsx',
    'web/apps/web/app/(app)/masters/opening-balance/page.tsx',
    'web/apps/web/app/(app)/masters/items/page.tsx',
    'web/apps/web/app/(app)/masters/products/page.tsx',
    'web/apps/web/app/(app)/txn/sales/page.tsx',
    'web/apps/web/app/(app)/txn/tag-opening/page.tsx',
    'web/apps/web/test/features/modules/lookupFocus.mjs',
    'web/apps/web/test/features/modules/lookupFocusBoxes.mjs',
    'web/apps/web/test/features/modules/lookupFocusScreens.mjs',
  ],
  fixtureManifest: FIXTURE_MANIFEST,
  settingsManifest: { companySettings: 'catalogue defaults; no setting is changed' },
  cases: [
    C(
      'focus.first-click-in-a-grid-cell-selects',
      'T17',
      'read-only',
      'MSG_ClickEvent, TR_SALE.cs:9118-9141: the first click on a grid cell selects its text, so typing replaces it; a click inside the open cell sets the caret, and so does a click in a header box',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.goto('/txn/sales');
        const cell = page.getByLabel('Net Wt line 1', { exact: true });
        const header = page
          .locator('.field')
          .filter({ has: page.locator('label', { hasText: /^Vch Desc$/ }) })
          .locator('input')
          .first();
        await cell.fill('12.5');
        await header.fill('counter sale');
        const marked = (box) =>
          box.evaluate((el) => el.value.slice(el.selectionStart, el.selectionEnd));
        const seen = [];
        await cell.click();
        seen.push(await marked(cell));
        await cell.click();
        seen.push(await marked(cell));
        await header.click();
        seen.push(await marked(header));
        await cell.click();
        await page.keyboard.type('9');
        seen.push(await cell.inputValue());
        assert.deepEqual(seen, ['12.5', '', '', '9']);
        return { observation: JSON.stringify(seen), expected: { typed: '9' } };
      },
    ),
    C(
      'keyboard.enter-in-a-list-goes-on',
      'T04',
      'read-only',
      'The desktop goes to the next box on Enter ({TAB}); the browser would submit the form from a list, which saved a half-typed voucher',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.goto('/txn/sale-return');
        const list = page.getByRole('combobox', { name: 'Configured book', exact: true }).nth(1);
        await list.waitFor();
        // The form puts the cursor in Vch No when it has opened, with the next number in it.
        const active = () =>
          page.evaluate(() => document.activeElement?.getAttribute('aria-label'));
        const number = page.locator('#sale-return-vch-no');
        for (let i = 0; i < 50; i += 1) {
          if ((await active()) === 'Vch No' && (await number.inputValue())) break;
          await page.waitForTimeout(100);
        }
        assert.equal(await active(), 'Vch No');
        const sent = [];
        page.on('request', (r) => {
          if (r.method() === 'POST') sent.push(new URL(r.url()).pathname);
        });
        await list.focus();
        assert.equal(await active(), 'Configured book');
        await page.keyboard.press('Enter');
        const at = await active();
        await page.waitForTimeout(300);
        assert.equal(at, 'Orig Bill No');
        assert.deepEqual(sent, [], 'nothing is saved');
        assert.equal(await page.getByText('Please Insert', { exact: false }).count(), 0);
        return { observation: `Enter went to ${at}, no save`, expected: { at: 'Orig Bill No' } };
      },
    ),
    ...boxCases({ C, withParty, PARTY }),
    ...screenCases({ C }),
    ...[
      [
        'entry',
        'T01',
        'The pieces have no menu or defaults of their own; each host screen opens them.',
      ],
      [
        'field',
        'T02',
        'They carry no field to the server; the host screen sends the code they fill.',
      ],
      ['formula', 'T03', 'No business arithmetic.'],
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
      [
        'retry',
        'T13',
        'A lookup that failed is asked again by the next Enter: lookup.failed-lookup-is-reported.',
      ],
      ['rollback', 'T14', NO_RECORD],
      ['history', 'T15', NO_RECORD],
      ['output', 'T16', 'No report or print.'],
      [
        'journey',
        'T18',
        'The lookup and the focus rules are steps of every voucher journey of the host modules.',
      ],
    ].map(([name, group, reason]) => notApplicable(name, group, reason)),
  ],
};
