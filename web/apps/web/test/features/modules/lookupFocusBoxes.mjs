import assert from 'node:assert/strict';

/**
 * Feature: the code box on its own (LookupPicker), on Party Opening, whose Party Code box takes its list
 * and its pick from the shared pieces alone (WP-X2F round 2: U200, U201 and the review findings of #404).
 *
 * Desktop rules used for the expected values:
 * - A code box shows nothing when it takes the focus; its help opens on F1 and on Enter with a code that is not
 *   found (`tPrCode_KeyDown`, MS_ITEM.cs:3081-3116; `tAcCode_KeyDown`, TR_SALE.cs:17695-17732).
 * - A TextBox that takes the focus by keyboard or by a Focus() call has its whole text selected, so the next key
 *   replaces it (MS_PRODUCT.cs:2944-2948 opens the name with Focus() alone; TR_SALE.cs:17337, :17415 SelectAll the
 *   party code); a click puts the caret where the mouse is.
 * - A typed code is looked up on Enter at once and synchronously (TR_TAG_OPBL.cs:8095-8157), and Esc closes the
 *   help (MS_HELP.cs:2230-2239). The web asks the server, so an answer that arrives after Esc is dropped.
 * Web rules that differ on purpose (desktop-adaptations.md, Lookup and help): the type-ahead list, the alert under
 * the box when a lookup cannot be read, and the help dialog's search box keeping its text on a click.
 */
const path = (r) => new URL(r.url()).pathname;
const isOpening = (r) => /^\/api\/(ac-opbl\/\d+|accounts\/\d+\/opening)$/.test(path(r));
const waitFocusLabel = (page, label) =>
  page.waitForFunction(
    (want) => document.activeElement?.getAttribute('aria-label') === want,
    label,
  );
const helpRows = (page) => page.locator('[data-testid="lookup-help"] tr[data-row]');
const selection = (locator) =>
  locator.evaluate((el) => [el.selectionStart, el.selectionEnd, el.value.length]);
const BOX = 'search accounts… (F1)';
/** The form opens with the cursor in Party Code (TR_AC_OPBL.cs:2248) and its contra opening worked out. */
async function openPartyOpening(page) {
  await page.goto('/txn/ac-opbl');
  await waitFocusLabel(page, 'Party Code');
  await page.waitForLoadState('networkidle');
}
/** With something typed Esc does not close the form (TR_AC_OPBL.cs:2918-2944). */
const typeAmount = (page, text) => page.getByLabel('Opening Amount', { exact: true }).fill(text);

/** The cases; `C` builds a case of the module and `withParty` runs one with its account in AC_MAST. */
export const boxCases = ({ C, withParty, PARTY }) => [
  C(
    'lookup.nothing-opens-on-focus',
    'T17',
    'read-only',
    'U200: a code box opens nothing when it takes the focus, however the focus comes (a focus call, Shift+Tab, a click): the desktop cursor sits in the box and its help opens only on F1 or on Enter with a code that is not found (tPrCode_KeyDown, MS_ITEM.cs:3081-3116; tAcCode_KeyDown, TR_SALE.cs:17695-17732). The type-ahead list opens when a key is typed, Esc closes it, F1 opens MS_HELP; a code typed and followed by Enter at once is still looked up exactly although no list had arrived (G185)',
    async (ctx) =>
      withParty(ctx, async () => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await openPartyOpening(page);
        const box = page.getByPlaceholder(BOX);
        const picker = box.locator('xpath=..');
        const handle = await picker.elementHandle();
        const quiet = async (how) => {
          await page.waitForTimeout(500);
          assert.equal(await picker.getAttribute('data-lookup-open'), null, `no list after ${how}`);
          assert.equal(await page.getByRole('dialog').count(), 0, `no help after ${how}`);
        };
        const left = () =>
          page.waitForFunction((el) => !el.contains(document.activeElement), handle);
        await box.focus();
        await quiet('a focus call');
        await page.keyboard.press('Tab');
        await left();
        await page.keyboard.press('Shift+Tab');
        await page.waitForFunction(
          () => document.activeElement?.getAttribute('placeholder') === 'search accounts… (F1)',
        );
        await quiet('Shift+Tab');
        await page.keyboard.press('Tab');
        await left();
        await box.click();
        await quiet('a click');
        // A key typed opens the list; Esc closes it.
        await page.keyboard.type('E2EF');
        await page.waitForFunction((el) => el.dataset.lookupOpen === 'true', handle);
        await page.keyboard.press('Escape');
        await page.waitForFunction((el) => el.dataset.lookupOpen !== 'true', handle);
        // F1 opens MS_HELP over the form; Esc closes it and the cursor stays in the box.
        await page.keyboard.press('F1');
        const dialog = page.getByRole('dialog', { name: 'Party Code help' });
        await dialog.waitFor();
        await page.keyboard.press('Escape');
        await dialog.waitFor({ state: 'detached' });
        // Esc before the list has arrived keeps it from opening for the text typed so far.
        await box.fill('');
        await typeAmount(page, '5');
        await box.focus();
        await page.keyboard.type('E2');
        await page.keyboard.press('Escape');
        await quiet('Esc before the list arrived');
        // The whole code and Enter at once, before any list: looked up exactly and loaded.
        await box.fill('');
        await page.keyboard.type(PARTY.code);
        const [loaded] = await Promise.all([
          page.waitForResponse((r) => path(r) === `/api/ac-opbl/${PARTY.code}`),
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
    "U201: a box that takes the focus by the page's focus call, Enter-advance or Tab has its whole value selected, so the next key replaces it: the Product master opens a name with Focus() alone (MS_PRODUCT.cs:2944-2948) and the operator's key replaces it (Win(2) lab C5-03: desktop `X`, web `C5 TESTS PRODX`), the Sales party box does SelectAll() itself (TR_SALE.cs:17337, :17415). A click puts the caret where the mouse is, as the desktop TextBox does. The help dialog's search box keeps the text typed in it (a web adaptation: the desktop's grid click only changes the search column, MS_HELP.cs:2394-2400)",
    async (ctx) =>
      withParty(ctx, async () => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await openPartyOpening(page);
        const box = page.getByPlaceholder(BOX);
        await box.fill(PARTY.code);
        await box.press('Enter');
        const amount = page.getByLabel('Opening Amount', { exact: true });
        await page.waitForFunction(() =>
          document
            .querySelector('[data-testid="party-opening-bills"], table.grid')
            ?.contains(document.activeElement),
        );
        // A picker the page gives the focus to: its code is selected and the typed code replaces it.
        await box.focus();
        assert.deepEqual(await selection(box), [0, PARTY.code.length, PARTY.code.length]);
        await page.keyboard.type('E2');
        assert.equal(await box.inputValue(), 'E2', 'the typed keys replaced the code');
        // A plain box: the amount, as the page wrote it when the cursor left, is selected when the cursor comes to it.
        await amount.fill('5');
        await box.focus();
        await amount.focus();
        const shown = await amount.inputValue();
        assert.ok(shown.length > 0, 'the amount is shown');
        assert.deepEqual(await selection(amount), [0, shown.length, shown.length]);
        await page.keyboard.type('7');
        assert.equal(await amount.inputValue(), '7', 'the typed digit replaced the amount');
        // A click goes where the mouse is: the caret, no selection.
        await box.click({ position: { x: 6, y: 8 } });
        const [start, end] = await selection(box);
        assert.equal(start, end, 'a click leaves a caret, not a selection');
        // The help dialog's search box keeps what was typed in it: a click on a row gives it the focus back and
        // the next key goes on from the text.
        await box.press('F1');
        const dialog = page.getByRole('dialog', { name: 'Party Code help' });
        await dialog.waitFor();
        const search = page.getByLabel('Help search', { exact: true });
        await page.keyboard.type('e2ef');
        await helpRows(page).first().click();
        await waitFocusLabel(page, 'Help search');
        await page.keyboard.type('h');
        assert.equal(await search.inputValue(), 'E2EFH', 'the key went on from the text');
        await page.keyboard.press('Escape');
        await dialog.waitFor({ state: 'detached' });
        return {
          observation: `the picker's code and the amount were selected on focus and the typed keys replaced them; a click left a caret [${start},${end}]; the help search kept its text`,
          expected: {
            picker: 'selected',
            plainBox: 'selected',
            click: 'caret',
            helpSearch: 'E2EFH',
          },
        };
      }),
  ),
  C(
    'lookup.escape-drops-a-lookup-on-its-way',
    'T04',
    'read-only',
    "Review of #404: Esc dismisses a lookup that is on its way as well as one that is open. The desktop's lookups are synchronous (TR_TAG_OPBL.cs:8095-8157, TR_SALE.cs:17699-17732) and Esc closes the help (MS_HELP.cs:2230-2239), so an Esc can never meet one; the web asks the server, and an answer that arrives after Esc, with the box still focused and its text unchanged, must open no list, pick no row, open no help and run no effect of the screen. Each answer is held past the 180 ms debounce, Esc is pressed, then the answer is let through; the same lookup without the Esc is the control",
    async (ctx) =>
      withParty(ctx, async () => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        const asked = [];
        const effects = [];
        page.on('request', (r) => {
          if (isOpening(r)) effects.push(path(r));
        });
        // The box alone: this older page has no Esc of its own, which closes a Lite form or goes to Save.
        await page.goto('/masters/opening-balance');
        const box = page.getByPlaceholder(BOX);
        const picker = box.locator('xpath=..');
        let release = () => {};
        let gate = Promise.resolve();
        const hold = () => {
          asked.length = 0;
          gate = new Promise((resolve) => (release = resolve));
        };
        const isLookup = (url) =>
          url.pathname === '/api/lookup/accounts' && !url.searchParams.has('help');
        await page.route(isLookup, async (route) => {
          asked.push(new URL(route.request().url()).searchParams.get('q'));
          await gate;
          await route.continue();
        });
        const onItsWay = async (code) => {
          for (let i = 0; i < 60 && !asked.includes(code); i++) await page.waitForTimeout(100);
          // The type-ahead's timer and Enter's exact lookup ask the same question, so either or both may be on the way.
          assert.ok(
            asked.length > 0 && asked.every((q) => q === code),
            `the lookup for ${code} is held on its way: ${JSON.stringify(asked)}`,
          );
        };
        const letIn = async () => {
          release();
          await page.waitForTimeout(900);
        };
        const nothingHappened = async (what) => {
          assert.equal(await picker.getAttribute('data-lookup-open'), null, `${what}: no list`);
          assert.equal(await page.getByRole('dialog').count(), 0, `${what}: no help`);
          assert.deepEqual(effects, [], `${what}: the screen did nothing with the answer`);
          assert.equal(
            await box.evaluate((el) => el === document.activeElement),
            true,
            `${what}: the cursor is still in the box`,
          );
        };
        hold();
        // The type-ahead's request, past the debounce, is dropped by Esc.
        await box.focus();
        await page.keyboard.type('e2ef');
        await onItsWay('e2ef');
        await page.keyboard.press('Escape');
        await letIn();
        await nothingHappened('type-ahead');
        // Enter's exact lookup of a code that exists: Esc drops it, so the row is not picked and the screen is not told.
        hold();
        await box.fill(PARTY.code);
        await box.press('Enter');
        await onItsWay(PARTY.code);
        await page.keyboard.press('Escape');
        await letIn();
        await nothingHappened('exact lookup');
        // Enter's exact lookup of a code that is not found: Esc drops it, so the help does not open.
        hold();
        await box.fill('ZZZ');
        await box.press('Enter');
        await onItsWay('ZZZ');
        await page.keyboard.press('Escape');
        await letIn();
        await nothingHappened('unknown code');
        // The control: the same exact lookup without Esc picks the row and the screen loads the party.
        hold();
        await box.fill(PARTY.code);
        await box.press('Enter');
        await onItsWay(PARTY.code);
        release();
        for (let i = 0; i < 100 && effects.length === 0; i++) await page.waitForTimeout(100);
        assert.deepEqual(
          effects,
          [`/api/accounts/${PARTY.code}/opening`],
          'without Esc the pick lands',
        );
        await page.unroute(isLookup);
        return {
          observation:
            'Esc after the request had started and with the box still focused: no list, no pick, no help and no load of the party for the type-ahead, the exact lookup and the unknown code; without Esc the same lookup loaded the party',
          expected: { dropped: ['e2ef', PARTY.code, 'ZZZ'], control: effects },
        };
      }),
  ),
  C(
    'lookup.failed-lookup-on-party-opening',
    'T04',
    'read-only',
    'Review of #404, on a required box of a Lite screen (tAcCode, TR_AC_OPBL.cs:2959-3032): a typed code that Enter looks up and the server cannot answer is reported in an alert under the box, picks nothing and keeps the code; the next Enter asks again and loads the party',
    async (ctx) =>
      withParty(ctx, async () => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        const effects = [];
        const lookups = [];
        page.on('request', (r) => {
          if (isOpening(r)) effects.push(path(r));
        });
        await openPartyOpening(page);
        const box = page.getByPlaceholder(BOX);
        // A refused read (403): the harness takes a 5xx in the console for a page error, a 4xx is the case's answer.
        const failing = (url) =>
          url.pathname === '/api/lookup/accounts' &&
          !url.searchParams.has('help') &&
          url.searchParams.get('q') === PARTY.code;
        const refuse = (route) => {
          lookups.push(route.request().url());
          return route.fulfill({
            status: 403,
            contentType: 'application/json',
            body: JSON.stringify({ error: 'forbidden', message: 'E2E lookup failure' }),
          });
        };
        await page.route(failing, refuse);
        const alert = page.getByTestId('lookup-help-error');
        await box.fill(PARTY.code);
        await box.press('Enter');
        await alert.waitFor();
        assert.equal(await alert.getAttribute('role'), 'alert');
        assert.equal(
          (await alert.innerText()).trim(),
          'The code could not be looked up: E2E lookup failure',
        );
        assert.deepEqual(effects, [], 'a refused lookup picks nothing');
        assert.equal(await page.getByRole('dialog').count(), 0, 'and opens no help');
        assert.equal(await box.inputValue(), PARTY.code, 'the typed code stays');
        // The next Enter asks again, and the answer that comes this time is taken.
        await page.unroute(failing, refuse);
        const [loaded] = await Promise.all([
          page.waitForResponse((r) => isOpening(r)),
          box.press('Enter'),
        ]);
        assert.equal(loaded.status(), 200);
        assert.equal(await alert.count(), 0, 'the alert goes once the lookup is read');
        assert.equal(await box.inputValue(), PARTY.code);
        await ctx.shot(page, 'party-opening-after-a-failed-lookup');
        return {
          observation:
            'a refused lookup on Enter showed "The code could not be looked up: E2E lookup failure" and picked nothing; the next Enter asked again and loaded the party',
          expected: { alert: 'The code could not be looked up: E2E lookup failure', retried: true },
        };
      }),
  ),
  C(
    'lookup.failed-lookup-is-reported',
    'T04',
    'read-only',
    'Review of #404: a typed code that Enter looks up and the server cannot answer is reported in an alert under the box (the desktop reads synchronously and a failed read raises where the key was pressed, DC_Main.cs:1232-1240; the web has a network between, so it says so under the box), is asked again by the next Enter, and stops being asked once Esc dismisses it or the text changes: the box does not keep taking Enter on an asynchronous path nobody can see',
    async (ctx) =>
      withParty(ctx, async () => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        const effects = [];
        const lookups = [];
        page.on('request', (r) => {
          if (isOpening(r)) effects.push(path(r));
        });
        await page.goto('/masters/opening-balance');
        const box = page.getByPlaceholder(BOX);
        // A refused read (403): the harness takes a 5xx in the console for a page error, a 4xx is the case's answer.
        const failing = (url) =>
          url.pathname === '/api/lookup/accounts' &&
          !url.searchParams.has('help') &&
          url.searchParams.get('q') === PARTY.code;
        const refuse = (route) => {
          lookups.push(route.request().url());
          return route.fulfill({
            status: 403,
            contentType: 'application/json',
            body: JSON.stringify({ error: 'forbidden', message: 'E2E lookup failure' }),
          });
        };
        await page.route(failing, refuse);
        const alert = page.getByTestId('lookup-help-error');
        await box.fill(PARTY.code);
        await box.press('Enter');
        await alert.waitFor();
        assert.equal(await alert.getAttribute('role'), 'alert');
        assert.equal(
          (await alert.innerText()).trim(),
          'The code could not be looked up: E2E lookup failure',
        );
        assert.deepEqual(effects, [], 'a refused lookup picks nothing');
        assert.equal(await page.getByRole('dialog').count(), 0, 'and opens no help');
        assert.equal(await box.inputValue(), PARTY.code, 'the typed code stays');
        // The next Enter asks again, and the answer that comes this time is taken.
        await page.unroute(failing, refuse);
        const [loaded] = await Promise.all([
          page.waitForResponse((r) => isOpening(r)),
          box.press('Enter'),
        ]);
        assert.equal(loaded.status(), 200);
        assert.equal(await alert.count(), 0, 'the alert goes once the lookup is read');
        // Refused again: Esc dismisses the alert and the box stops asking on Enter.
        await box.fill('');
        await page.route(failing, refuse);
        await box.fill(PARTY.code);
        await box.press('Enter');
        await alert.waitFor();
        const refused = lookups.length;
        await page.keyboard.press('Escape');
        await alert.waitFor({ state: 'detached' });
        await box.press('Enter');
        await page.waitForTimeout(600);
        assert.equal(lookups.length, refused, 'Enter after Esc asks nothing');
        assert.equal(await alert.count(), 0, 'and shows nothing');
        await page.unroute(failing, refuse);
        return {
          observation:
            'a refused lookup on Enter showed "The code could not be looked up: E2E lookup failure" and picked nothing; the next Enter asked again and loaded the party; after a second refusal Esc dismissed the alert and Enter asked nothing more',
          expected: { alert: 'The code could not be looked up: E2E lookup failure', retried: true },
        };
      }),
  ),
];
