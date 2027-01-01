import assert from 'node:assert/strict';
import { masterLettersCase } from './masterLetters.mjs';
import { FIXTURE_MANIFEST, USERS } from '../fixtures/catalogue.mjs';
import { tenantFingerprint, changedTables } from '../faults.mjs';
import { menuRowsInView, newUserPermissionCases } from './newUserPermissions.mjs';
import { userConditionCases } from './webConditionsNew.mjs';

/**
 * Feature: Company → User Create (desktop MS_USER, 5,312 lines; web /admin/users).
 *
 * Every expected value is the desktop's (MS_USER.cs): the texts "User Are Created." (:1942), "Please Enter User Name."
 * (:1965), "This User Name already Exist.Please Change User Name..." (:2141), "Password Not Match" (:2211), "Please Insert
 * Old Password" (:2235), "Old Password Doesn't Match" (:2241), "Please Select User For Delete.", "Are You Sure To Delete
 * This User now?", "Delete Success." (:2080-2088); the LOGIN_MAST row with the first letter of the user type and
 * MAIN_USER (:1981-1997); USER_SET for location '00' and the operator's location, all four rights 'Y' (:2012-2040); the
 * KeyPress, Enter and Esc keys (:1786-1810, :2153-2263); the Lite edition hiding the rights grid (:1489-1495).
 * Web decisions (document 12 §4): D34 password rule, D35 delete = deactivate with every session revoked, D36 Lite rights.
 * The company keeps an administrator (G178/N169).
 *
 * Users made by a case carry the case's own name (prefix Q) and are removed by that case, so a rerun starts clean.
 */
const as = (user, slot) => ({
  user,
  slot,
  get password() {
    return process.env.FEATURE_E2E_PASSWORD;
  },
});
const login = (user, password, slot = user) => ({ user, password, slot });

const C = (id, group, kind, source, run, extra = {}) => ({
  id: `users.${id}`,
  group,
  kind,
  source,
  applicable: true,
  requiredEvidence:
    kind === 'mutation'
      ? ['browser', 'expected', 'database', 'downstream']
      : kind === 'refusal'
        ? ['browser', 'expected', 'database']
        : ['browser', 'expected'],
  run,
  ...extra,
});

const T = Object.freeze({
  CREATED: 'User Are Created.',
  NAME_REQUIRED: 'Please Enter User Name.',
  NAME_EXISTS: 'This User Name already Exist.Please Change User Name...',
  PASSWORD_MISMATCH: 'Password Not Match',
  OLD_PASSWORD_REQUIRED: 'Please Insert Old Password',
  OLD_PASSWORD_WRONG: "Old Password Doesn't Match",
  SELECT_FOR_DELETE: 'Please Select User For Delete.',
  DELETE_CONFIRM: 'Are You Sure To Delete This User now?',
  DELETED: 'Delete Success.',
  NO_RIGHTS: 'You Have No Rights.....',
});

const isApi = (r, method, path) =>
  r.request().method() === method && new URL(r.url()).pathname === `/api${path}`;

async function openUsers(page) {
  const [response] = await Promise.all([
    page.waitForResponse((r) => isApi(r, 'GET', '/admin/users')),
    page.goto('/admin/users'),
  ]);
  await page.getByRole('heading', { name: 'User Create', exact: true }).waitFor();
  if (response.status() === 200)
    await page.waitForFunction(() => document.activeElement?.id === 'user-name');
  return response;
}
const box = (page, label) => page.getByLabel(label, { exact: true });
const shown = (page, text) => page.locator('main .msg', { hasText: text }).first().waitFor();
const msgText = async (page) =>
  (await page.locator('main .msg').first().innerText()).replace(/\s+/g, ' ').trim();
const focused = (page) => page.evaluate(() => document.activeElement?.id ?? '');

/** Type the name and leave the box (Tab), as an operator does. */
async function typeName(page, name) {
  await box(page, 'Create New User').fill(name);
  await box(page, 'Create New User').press('Tab');
}
async function fillPasswords(page, password, confirm = password) {
  await box(page, 'New Password').fill(password);
  await box(page, 'Confirm Password').fill(confirm);
  await box(page, 'Confirm Password').press('Tab');
}
/**
 * Press Save and return its POST. `waitForResponse` is registered before the click and matches the exact
 * endpoint and method this screen sends — add mode posts `/admin/users`, edit mode `/admin/users/<name>/update` —
 * so the wait can neither miss its own response nor settle on an unrelated one.
 */
async function save(page, path = '/admin/users') {
  const response = page.waitForResponse((r) => isApi(r, 'POST', path));
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  return response;
}
/** The whole add-mode flow through the screen. */
async function createThroughScreen(page, name, password, type = 'User') {
  await typeName(page, name);
  await fillPasswords(page, password);
  await box(page, 'User Type').selectOption(type);
  const response = await save(page);
  assert.equal(response.status(), 201, await response.text());
  await shown(page, T.CREATED);
}
/** Edit mode: pick the user in User Name (DISPLAY_DATA sets EntryMode 'E'), then type the name. */
async function pickAndType(page, name) {
  await box(page, 'User Name').selectOption(name);
  await typeName(page, name);
}

const loginRow = async (ctx, name) =>
  (
    await ctx.rows(
      `SELECT "row_id"::text "rowId","CO_CODE" co,"LOGIN_NAME" name,"LOGIN_PWD" pwd,"LOGIN_CATG" catg,
              "MAIN_USER" "mainUser","USER_UPDATE"||"USER_DELETE"||"USER_PRINT" flags,
              "PASSWORD_RESET_REQUIRED" reset,"LOGIN_ACTIVE" active,"DEACTIVATED_BY" "deactivatedBy",
              "PASSWORD_CHANGED_AT"::text "changedAt"
         FROM "LOGIN_MAST" WHERE tenant_id=$1 AND upper("LOGIN_NAME")=upper($2)`,
      name,
    )
  )[0];
const userSet = (ctx, name) =>
  ctx.rows(
    `SELECT "LC_CODE" lc, count(*)::int n,
            bool_and("FRM_VIEW"='Y' AND "FRM_EDIT"='Y' AND "FRM_DELETE"='Y' AND "FRM_PRINT"='Y') "allY"
       FROM "USER_SET" WHERE tenant_id=$1 AND "USER_NAME"=$2 GROUP BY "LC_CODE" ORDER BY "LC_CODE"`,
    name,
  );
const openSessions = async (ctx, name) =>
  (
    await ctx.rows(
      `SELECT count(*) FILTER (WHERE revoked_at IS NULL)::int open, count(*)::int n
         FROM auth_session WHERE tenant_id=$1 AND login_name=$2`,
      name,
    )
  )[0];
async function cleanup(ctx, ...names) {
  for (const [table, column] of [
    ['USER_SET', '"USER_NAME"'],
    ['auth_session', 'login_name'],
    ['LOGIN_MAST', '"LOGIN_NAME"'],
  ])
    await ctx.owner.$executeRawUnsafe(
      `DELETE FROM "${table}" WHERE tenant_id=$1 AND ${column} = ANY($2::text[])`,
      ctx.tenantId,
      names,
    );
}
async function withUsers(ctx, names, run) {
  await cleanup(ctx, ...names);
  try {
    return await run();
  } finally {
    await cleanup(ctx, ...names);
  }
}
/** Answer the next confirm() with `answer`, collecting its text (the harness default accepts every dialog). */
function answerDialogs(page, answer) {
  const questions = [];
  page.removeAllListeners('dialog');
  page.on('dialog', (dialog) => {
    questions.push(dialog.message());
    void (answer() ? dialog.accept() : dialog.dismiss());
  });
  return questions;
}
const catalogueSize = async () =>
  (await import('../../../../api/dist/modules/rbac/formCatalog.js')).FORM_CATALOG.length;

export const usersRights = {
  feature: 'users',
  title: 'Company → User Create (MS_USER)',
  defaultUser: as(USERS.admin.user),
  inputs: [
    'web/apps/web/app/(app)/admin/users/page.tsx',
    'web/apps/web/components/UserRightsGrid.tsx',
    'web/apps/web/components/MenuRightsGrid.tsx',
    'web/apps/web/lib/userCreate.ts',
    'web/apps/api/src/modules/rbac/menuRights.ts',
    'web/apps/api/src/modules/rbac/users.ts',
    'web/apps/api/src/modules/rbac/userMaster.ts',
    'web/apps/api/src/routes/userMaster.ts',
    'web/apps/api/src/modules/auth/password.ts',
    'web/packages/core/src/rightsChoices.ts',
    'web/apps/web/components/MenuRights.tsx',
    'web/apps/web/test/features/modules/usersRights.mjs',
    'web/apps/web/test/features/modules/newUserPermissions.mjs',
  ],
  fixtureManifest: FIXTURE_MANIFEST,
  settingsManifest: { companySettings: 'catalogue defaults; no setting is changed' },
  cases: [
    masterLettersCase(C, {
      source: 'MS_USER.cs:969-1022',
      open: openUsers,
      box: (page) => page.locator('#user-name'),
    }),
    C(
      'entry.desktop-form',
      'T01',
      'read-only',
      'MDI_FORM.cs:7451-7458 opens MS_USER from Company → User Create; the form (:1056-1298) has Create New User, Old Password, New Password, Confirm Password, User Type (User first, :1497-1500) in tab order 0-4, the User Name box of users, and Save, Print, Cancel, Delete, Exit; the cursor starts in the name (:1503)',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.goto('/dashboard');
        const company = page.locator('nav.sidebar > div', {
          has: page.locator('.group', { hasText: /^Company$/ }),
        });
        await Promise.all([
          page.waitForResponse((r) => isApi(r, 'GET', '/admin/users')),
          company.getByRole('link', { name: 'User Create', exact: true }).click(),
        ]);
        await page.getByRole('heading', { name: 'User Create', exact: true }).waitFor();
        await page.waitForFunction(() => document.activeElement?.id === 'user-name');
        const order = await page.evaluate(() =>
          Array.from(document.querySelectorAll('main label[for^="user-"]')).map((l) =>
            l.textContent?.trim(),
          ),
        );
        // O12 (owner decision, 1 Jan 2027): Permissions of a new user under User Type, in Lite.
        const lite = (process.env.FEATURE_E2E_EDITION?.trim().toUpperCase() || 'L') === 'L';
        assert.deepEqual(order.slice(0, lite ? 7 : 6), [
          'Create New User',
          'Old Password',
          'New Password',
          'Confirm Password',
          'User Type',
          ...(lite ? ['Permissions'] : []),
          'User Name',
        ]);
        assert.equal(await box(page, 'User Type').inputValue(), 'User');
        const buttons = (await page.locator('main .toolbar button').allInnerTexts()).map((t) =>
          t.trim(),
        );
        assert.deepEqual(buttons, ['Save', 'Print', 'Cancel', 'Delete', 'Exit']);
        const primaries = (await page.locator('main button.primary').allInnerTexts()).map((t) =>
          t.trim(),
        );
        assert.deepEqual(primaries, ['Save']);
        await ctx.shot(page, 'user-create');
        return {
          observation: `opened from Company → User Create; boxes ${order.slice(0, 5).join(', ')}; cursor in Create New User; type User`,
          expected: { order, type: 'User', buttons },
        };
      },
    ),
    C(
      'fields.typed-upper-and-admin-type',
      'T02',
      'mutation',
      "MS_USER_KeyPress upper-cases typed keys and refuses the apostrophe (:1786-1799); tUserName.MaxLength 15 (:1087); Save stores Strings.Mid(cboUserTyp.Text,1,1) = 'A' for Admin (:1981)",
      async (ctx) =>
        withUsers(ctx, ['QT02ADMIN'], async () => {
          const { page } = await ctx.session();
          await openUsers(page);
          await box(page, 'Create New User').fill("qt02'admin-and-more");
          const typed = await box(page, 'Create New User').inputValue();
          assert.equal(typed, 'QT02ADMIN-AND-M');
          await box(page, 'Create New User').fill('qt02admin');
          assert.equal(await box(page, 'Create New User').inputValue(), 'QT02ADMIN');
          await createThroughScreen(page, 'QT02ADMIN', 'moti-mahal-22', 'Admin');
          const row = await loginRow(ctx, 'QT02ADMIN');
          assert.equal(row.name, 'QT02ADMIN');
          assert.equal(row.catg, 'A');
          // Downstream: the new administrator opens an administrator screen.
          const admin = await ctx.session(login('QT02ADMIN', 'moti-mahal-22'));
          const response = await openUsers(admin.page);
          assert.equal(response.status(), 200);
          return {
            observation: `typed "qt02'admin-and-more" showed ${typed}; saved Admin as LOGIN_CATG ${row.catg}; the new admin opened User Create`,
            expected: { typed: 'QT02ADMIN-AND-M', catg: 'A' },
            database: { name: row.name, catg: row.catg },
            downstream: { adminListStatus: response.status() },
          };
        }),
    ),
    C(
      'password-rule.d34',
      'T03',
      'mutation',
      'D34 (document 12 §4): the desktop accepts any password (:1981); the web refuses fewer than 8 and more than 128 characters and writes nothing; one made from the user name is taken (owner, 1 Jan 2027)',
      async (ctx) =>
        withUsers(ctx, ['QT03NEW'], async () => {
          const { page } = await ctx.session();
          await openUsers(page);
          const refusals = [
            ['tulsiba', 'Password must have at least 8 characters.'],
            ['k'.repeat(129), 'Password may have at most 128 characters.'],
          ];
          const seen = [];
          for (const [password, text] of refusals) {
            await typeName(page, 'QT03NEW');
            await fillPasswords(page, password);
            const response = await save(page);
            assert.equal(response.status(), 400);
            await shown(page, text);
            seen.push(await msgText(page));
            assert.equal(await loginRow(ctx, 'QT03NEW'), undefined, `${password} wrote a row`);
          }
          // The user name and digits: no other rule in a shop of its own.
          await page.getByRole('button', { name: 'Cancel', exact: true }).click();
          // Cancel re-reads the user list and returns the caret to the name box (clear(), :2095-2117); the
          // caret arrives when that read answers. Wait for it before typing: Playwright's fill types into the
          // focused element between two protocol steps, so a list reply landing mid-typing could move the
          // caret under a keystroke already aimed at another box and the Save would then never post.
          await page.waitForFunction(() => document.activeElement?.id === 'user-name');
          await createThroughScreen(page, 'QT03NEW', 'qt03new1');
          const row = await loginRow(ctx, 'QT03NEW');
          assert.match(row.pwd, /^\$argon2id\$/);
          return {
            observation: `refused: ${seen.join(' | ')}; "qt03new1" accepted`,
            expected: refusals.map(([, text]) => text),
            database: { refusedRows: 0, acceptedRow: row.name },
            downstream: { hash: 'argon2id' },
          };
        }),
    ),
    C(
      'lookup.user-list-and-edit-mode',
      'T04',
      'read-only',
      "AddCboItem (:1507-1532): a blank entry, then the company's login names in name order; a deleted login (D35) is not listed; tUserName_LostFocus (:2478-2498) on an existing name selects its type, Admin for LOGIN_CATG 'A…'",
      async (ctx) =>
        withUsers(ctx, ['QT04GONE'], async () => {
          // A deleted login is a master row seeded as the desktop would leave it after Delete in the web (inactive).
          await ctx.owner.$executeRawUnsafe(
            `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","LOGIN_ACTIVE")
             VALUES ($1,'01','QT04GONE','x','U','N')`,
            ctx.tenantId,
          );
          const { page } = await ctx.session();
          await openUsers(page);
          const options = await box(page, 'User Name')
            .locator('option')
            .evaluateAll((o) => o.map((x) => x.textContent ?? ''));
          const expected = (
            await ctx.rows(
              `SELECT "LOGIN_NAME" n FROM "LOGIN_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LOGIN_ACTIVE"='Y' ORDER BY "LOGIN_NAME"`,
            )
          ).map((r) => r.n);
          assert.deepEqual(options, ['', ...expected]);
          assert.ok(!options.includes('QT04GONE'));
          await pickAndType(page, USERS.admin.user);
          assert.equal(await box(page, 'User Type').inputValue(), 'Admin');
          assert.equal(await page.locator('main .msg').count(), 0, 'no refusal in edit mode');
          return {
            observation: `User Name lists ['', ${expected.join(', ')}]; ${USERS.admin.user} selected Admin`,
            expected: { options: ['', ...expected], type: 'Admin' },
          };
        }),
    ),
    C(
      'rights-rows.seeded-all-y',
      'T05',
      'mutation',
      "Save of a new user inserts USER_SET for every menu with FRM_VIEW/EDIT/DELETE/PRINT 'Y', for LC_CODE '00' and the operator's location (:2012-2040, D36)",
      async (ctx) =>
        withUsers(ctx, ['QT05RIGHTS'], async () => {
          const { page } = await ctx.session();
          await openUsers(page);
          await createThroughScreen(page, 'QT05RIGHTS', 'chandi-bazar');
          const rows = await userSet(ctx, 'QT05RIGHTS');
          const n = await catalogueSize();
          assert.deepEqual(rows, [
            { lc: '00', n, allY: true },
            { lc: '01', n, allY: true },
          ]);
          return {
            observation: `USER_SET: ${rows.map((r) => `${r.lc}=${r.n} all Y`).join(', ')}`,
            expected: { '00': n, '01': n, allY: true },
            database: rows,
            downstream: { menus: n },
          };
        }),
    ),
    C(
      'required.blank-name',
      'T06',
      'refusal',
      'BtnSave_Click: a blank Create New User says "Please Enter User Name." and puts the cursor in the name (:1960-1970); nothing is written',
      async (ctx) => {
        const { page } = await ctx.session();
        await openUsers(page);
        const before = await tenantFingerprint(ctx);
        await fillPasswords(page, 'tulsibag');
        await page.getByRole('button', { name: 'Save', exact: true }).click();
        await shown(page, T.NAME_REQUIRED);
        await page.waitForFunction(() => document.activeElement?.id === 'user-name');
        const after = await tenantFingerprint(ctx);
        assert.deepEqual(changedTables(before, after), []);
        return {
          observation: `"${await msgText(page)}", cursor in the name, nothing written`,
          expected: { message: T.NAME_REQUIRED },
          database: { changedTables: [] },
        };
      },
    ),
    C(
      'required.duplicate-name',
      'T06',
      'refusal',
      'tUserName_Validating (:2131-2150): in add mode an existing name says "This User Name already Exist.Please Change User Name...", keeps the cursor and selects the text; the refusal also stops Save',
      async (ctx) => {
        const { page } = await ctx.session();
        await openUsers(page);
        const before = await tenantFingerprint(ctx);
        await typeName(page, USERS.clerk.user);
        await shown(page, T.NAME_EXISTS);
        await page.waitForFunction(() => document.activeElement?.id === 'user-name');
        const selected = await page.evaluate(() => {
          const el = document.activeElement;
          return el instanceof HTMLInputElement
            ? el.value.slice(el.selectionStart ?? 0, el.selectionEnd ?? 0)
            : '';
        });
        assert.equal(selected, USERS.clerk.user.toUpperCase());
        // The refusal keeps the cursor in the box (e.Cancel = true): moving on to New Password brings it back.
        await box(page, 'New Password').click();
        await shown(page, T.NAME_EXISTS);
        await page.waitForFunction(() => document.activeElement?.id === 'user-name');
        const saveResponses = [];
        const onResponse = (r) => {
          if (r.request().method() === 'POST' && isApi(r, 'POST', '/admin/users'))
            saveResponses.push(r);
        };
        page.on('response', onResponse);
        await page.getByRole('button', { name: 'Save', exact: true }).click();
        await shown(page, T.NAME_EXISTS);
        await page.waitForTimeout(300);
        page.off('response', onResponse);
        assert.equal(saveResponses.length, 0, 'Save sent nothing');
        assert.deepEqual(changedTables(before, await tenantFingerprint(ctx)), []);
        return {
          observation: `"${await msgText(page)}"; name selected; Save refused; nothing written`,
          expected: { message: T.NAME_EXISTS },
          database: { changedTables: [] },
        };
      },
    ),
    C(
      'required.confirm-mismatch',
      'T06',
      'refusal',
      'tConPasword_Validating (:2205-2220): leaving Confirm Password different from New Password says "Password Not Match", clears it and returns the cursor; nothing is written',
      async (ctx) =>
        withUsers(ctx, ['QT06CONF'], async () => {
          const { page } = await ctx.session();
          await openUsers(page);
          const before = await tenantFingerprint(ctx);
          await typeName(page, 'QT06CONF');
          await fillPasswords(page, 'tulsibag', 'tulsibah');
          await shown(page, T.PASSWORD_MISMATCH);
          await page.waitForFunction(() => document.activeElement?.id === 'user-confirmPassword');
          assert.equal(await box(page, 'Confirm Password').inputValue(), '');
          await page.getByRole('button', { name: 'Save', exact: true }).click();
          await shown(page, T.PASSWORD_MISMATCH);
          assert.deepEqual(changedTables(before, await tenantFingerprint(ctx)), []);
          return {
            observation: `"${await msgText(page)}"; Confirm cleared and focused; nothing written`,
            expected: { message: T.PASSWORD_MISMATCH },
            database: { changedTables: [] },
          };
        }),
    ),
    C(
      'create.write-set',
      'T07',
      'mutation',
      "Save in add mode (:1820-2065): LOGIN_MAST (CO_CODE '01', LOGIN_NAME, LOGIN_CATG 'U', MAIN_USER = operator), USER_SET; \"User Are Created.\"; the form is cleared (:2095-2117); web: the password is an Argon2id hash, the login is active",
      async (ctx) =>
        withUsers(ctx, ['QT07RAMESH'], async () => {
          const { page } = await ctx.session();
          await openUsers(page);
          const before = await tenantFingerprint(ctx);
          await createThroughScreen(page, 'QT07RAMESH', 'kesar-bagh-7');
          const after = await tenantFingerprint(ctx);
          assert.deepEqual(changedTables(before, after).sort(), ['LOGIN_MAST', 'USER_SET']);
          const row = await loginRow(ctx, 'QT07RAMESH');
          assert.equal(row.co, '01');
          assert.equal(row.catg, 'U');
          assert.equal(row.mainUser, USERS.admin.user);
          assert.equal(row.flags, 'YYY');
          assert.equal(row.reset, 'N');
          assert.equal(row.active, 'Y');
          assert.match(row.pwd, /^\$argon2id\$/);
          assert.equal(await box(page, 'Create New User').inputValue(), '');
          assert.equal(await box(page, 'User Type').inputValue(), 'User');
          const listed = await box(page, 'User Name')
            .locator('option')
            .evaluateAll((o) => o.map((x) => x.textContent));
          assert.ok(listed.includes('QT07RAMESH'));
          // Downstream: the new user signs in with the password typed.
          const user = await ctx.session(login('QT07RAMESH', 'kesar-bagh-7'));
          assert.match(new URL(user.page.url()).pathname, /^\/dashboard/);
          return {
            observation: `"User Are Created."; LOGIN_MAST co ${row.co} catg ${row.catg} main ${row.mainUser} active ${row.active}; form cleared; the user signed in`,
            expected: { catg: 'U', mainUser: USERS.admin.user, tables: ['LOGIN_MAST', 'USER_SET'] },
            database: { ...row, pwd: 'argon2id' },
            downstream: { signedIn: true, listed: true },
          };
        }),
    ),
    C(
      'unchanged.reopen-save',
      'T08',
      'mutation',
      'Edit mode Save of an existing user with the right old password and the same type answers "User Are Created." (:1942); web: a blank New Password keeps the password (the desktop would store a blank one), so the footprint is unchanged',
      async (ctx) =>
        withUsers(ctx, ['QT08SAME'], async () => {
          const { page } = await ctx.session();
          await openUsers(page);
          await createThroughScreen(page, 'QT08SAME', 'heera-moti-8');
          const before = await tenantFingerprint(ctx);
          await pickAndType(page, 'QT08SAME');
          await box(page, 'Old Password').fill('heera-moti-8');
          const response = await save(page, `/admin/users/QT08SAME/update`);
          assert.equal(response.status(), 200);
          await shown(page, T.CREATED);
          assert.deepEqual(changedTables(before, await tenantFingerprint(ctx)), []);
          return {
            observation: '"User Are Created." and every tenant table unchanged',
            expected: { message: T.CREATED, changedTables: [] },
            database: { changedTables: [] },
            downstream: { status: response.status() },
          };
        }),
    ),
    C(
      'edit.change-password',
      'T09',
      'mutation',
      'tOldPasword_Validating (:2222-2253): leaving Old Password blank says "Please Insert Old Password"; a different one "Old Password Doesn\'t Match" (web: at Save); the right one lets Save store the new password',
      async (ctx) =>
        withUsers(ctx, ['QT09EDIT'], async () => {
          const { page } = await ctx.session();
          await openUsers(page);
          await createThroughScreen(page, 'QT09EDIT', 'panna-gali-9');
          const first = await loginRow(ctx, 'QT09EDIT');
          await pickAndType(page, 'QT09EDIT');
          await box(page, 'Old Password').press('Tab');
          await shown(page, T.OLD_PASSWORD_REQUIRED);
          await page.waitForFunction(() => document.activeElement?.id === 'user-oldPassword');
          await box(page, 'Old Password').fill('panna-gali-0');
          await fillPasswords(page, 'zaveri-bazar-9');
          let response = await save(page, '/admin/users/QT09EDIT/update');
          assert.equal(response.status(), 400);
          await shown(page, T.OLD_PASSWORD_WRONG);
          assert.equal(
            (await loginRow(ctx, 'QT09EDIT')).pwd,
            first.pwd,
            'wrong old password changed nothing',
          );
          await box(page, 'Old Password').fill('panna-gali-9');
          await fillPasswords(page, 'zaveri-bazar-9');
          response = await save(page, '/admin/users/QT09EDIT/update');
          assert.equal(response.status(), 200, await response.text());
          await shown(page, T.CREATED);
          const after = await loginRow(ctx, 'QT09EDIT');
          assert.notEqual(after.pwd, first.pwd);
          assert.equal(after.rowId, first.rowId);
          const user = await ctx.session(login('QT09EDIT', 'zaveri-bazar-9'));
          assert.match(new URL(user.page.url()).pathname, /^\/dashboard/);
          return {
            observation: `blank → "${T.OLD_PASSWORD_REQUIRED}"; wrong → "${T.OLD_PASSWORD_WRONG}" (no change); right → "${T.CREATED}", new hash, signs in with the new password`,
            expected: [T.OLD_PASSWORD_REQUIRED, T.OLD_PASSWORD_WRONG, T.CREATED],
            database: { sameRow: true, hashChanged: true },
            downstream: { signedInWithNewPassword: true },
          };
        }),
    ),
    C(
      'delete.deactivate-and-revoke',
      'T10',
      'mutation',
      'BtnDelete_Click (:2067-2093): blank name → "Please Select User For Delete."; "Are You Sure To Delete This User now?" (No keeps the user); Yes → "Delete Success."; D35: the login is kept inactive, every session revoked, the deleted user\'s open screen is refused on its next request',
      async (ctx) =>
        withUsers(ctx, ['QT10GONE'], async () => {
          const { page } = await ctx.session();
          await openUsers(page);
          await createThroughScreen(page, 'QT10GONE', 'sona-chandi-10');
          const victim = await ctx.session(login('QT10GONE', 'sona-chandi-10'));
          assert.equal((await openSessions(ctx, 'QT10GONE')).open >= 1, true);

          await page.getByRole('button', { name: 'Delete', exact: true }).click();
          await shown(page, T.SELECT_FOR_DELETE);
          let accept = false;
          const questions = answerDialogs(page, () => accept);
          await pickAndType(page, 'QT10GONE');
          await page.getByRole('button', { name: 'Delete', exact: true }).click();
          await page.waitForTimeout(300);
          assert.equal((await loginRow(ctx, 'QT10GONE')).active, 'Y', 'No keeps the user');
          accept = true;
          const response = page.waitForResponse((r) => isApi(r, 'DELETE', '/admin/users/QT10GONE'));
          await page.getByRole('button', { name: 'Delete', exact: true }).click();
          assert.equal((await response).status(), 200);
          await shown(page, T.DELETED);
          assert.deepEqual(questions, [T.DELETE_CONFIRM, T.DELETE_CONFIRM]);

          const row = await loginRow(ctx, 'QT10GONE');
          assert.equal(row.active, 'N');
          assert.equal(row.deactivatedBy, USERS.admin.user);
          const sessions = await openSessions(ctx, 'QT10GONE');
          assert.equal(sessions.open, 0);
          const rights = await userSet(ctx, 'QT10GONE');
          assert.equal(rights.length, 2, 'USER_SET rows stay');
          const options = await box(page, 'User Name')
            .locator('option')
            .evaluateAll((o) => o.map((x) => x.textContent));
          assert.ok(!options.includes('QT10GONE'));
          // The deleted user's still-open browser: the next request is refused and the screen goes to the login.
          await victim.page.goto('/dashboard');
          await victim.page.waitForURL('**/login', { timeout: 20_000 });
          return {
            observation: `blank → "${T.SELECT_FOR_DELETE}"; No kept the user; Yes → "${T.DELETED}"; LOGIN_ACTIVE N, ${sessions.n} session(s) all revoked; the open session was sent to the login`,
            expected: {
              questions: [T.DELETE_CONFIRM, T.DELETE_CONFIRM],
              active: 'N',
              openSessions: 0,
            },
            database: {
              row: { active: row.active, deactivatedBy: row.deactivatedBy },
              sessions,
              rights,
            },
            downstream: { victimRedirectedToLogin: true, listed: false },
          };
        }),
    ),
    C(
      'delete.last-admin-refused',
      'T10',
      'refusal',
      'N169/G178: the company keeps an administrator; Delete of its only administrator is refused and nothing changes',
      async (ctx) => {
        const admins = await ctx.rows(
          `SELECT "LOGIN_NAME" n FROM "LOGIN_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LOGIN_ACTIVE"='Y' AND upper("LOGIN_CATG") LIKE 'A%'`,
        );
        assert.deepEqual(
          admins.map((r) => r.n),
          [USERS.admin.user],
          'precondition: the catalogue admin is the only administrator',
        );
        const { page } = await ctx.session();
        await openUsers(page);
        const before = await tenantFingerprint(ctx);
        await pickAndType(page, USERS.admin.user);
        const response = page.waitForResponse((r) => r.request().method() === 'DELETE');
        await page.getByRole('button', { name: 'Delete', exact: true }).click();
        assert.equal((await response).status(), 400);
        await shown(page, 'at least one administrator');
        assert.deepEqual(changedTables(before, await tenantFingerprint(ctx)), []);
        return {
          observation: `"${await msgText(page)}"; nothing changed`,
          expected: { status: 400, changedTables: [] },
          database: { changedTables: [] },
        };
      },
    ),
    C(
      'rights.clerk-refused',
      'T11',
      'refusal',
      'MDI_FORM.cs:7028-7050 refuses a screen without the View right with "You Have No Rights....."; the web keeps User Create to administrators (a USER login is refused by every route) and nothing is written',
      async (ctx) => {
        const { page } = await ctx.session(as(USERS.clerk.user));
        const before = await tenantFingerprint(ctx);
        const response = await openUsers(page);
        assert.equal(response.status(), 403);
        await shown(page, T.NO_RIGHTS);
        const statuses = await page.evaluate(async () => {
          const call = (method, url, body) =>
            fetch(url, {
              method,
              credentials: 'include',
              headers: body ? { 'content-type': 'application/json' } : {},
              body: body ? JSON.stringify(body) : undefined,
            }).then((r) => r.status);
          return [
            await call('POST', '/api/admin/users', {
              loginName: 'QT11X',
              password: 'kesarbagh',
              confirmPassword: 'kesarbagh',
              userType: 'Admin',
            }),
            await call('POST', '/api/admin/users/e2eadmin/update', {
              oldPassword: 'x',
              userType: 'User',
            }),
            await call('DELETE', '/api/admin/users/e2eadmin'),
          ];
        });
        assert.deepEqual(statuses, [403, 403, 403]);
        assert.deepEqual(changedTables(before, await tenantFingerprint(ctx)), []);
        return {
          observation: `the clerk saw "${T.NO_RIGHTS}"; create, edit and delete answered ${statuses.join('/')}`,
          expected: { list: 403, writes: [403, 403, 403] },
          database: { changedTables: [] },
        };
      },
    ),
    C(
      'rights.own-company-only',
      'T11',
      'mutation',
      'MDI_FORM.cs:7041 reads USER_SET by location and user in the one database of the open company; the web keeps every company in one table, so a login uses the rows of its own company',
      async (ctx) =>
        withUsers(ctx, ['QT11TWOCO'], async () => {
          const { page } = await ctx.session();
          const put = (co, menu, view) =>
            ctx.owner.$executeRawUnsafe(
              `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
               VALUES ($1,$2,'01','QT11TWOCO','Master',$3,$4,$4,$4,$4)`,
              ctx.tenantId,
              co,
              menu,
              view,
            );
          // The same name in company 02: no Address there, but Product.
          await put('02', 'Address', 'N');
          await put('02', 'Product', 'Y');
          await openUsers(page);
          await createThroughScreen(page, 'QT11TWOCO', 'do-dukaan-11');
          // In company 01 Product is closed to this user.
          await ctx.owner.$executeRawUnsafe(
            `UPDATE "USER_SET" SET "FRM_VIEW"='N' WHERE tenant_id=$1 AND "CO_CODE"='01' AND "USER_NAME"='QT11TWOCO'
                AND "SUB_MENU" IN ('Product','Products')`,
            ctx.tenantId,
          );
          const user = await ctx.session(login('QT11TWOCO', 'do-dukaan-11'));
          const opens = async (api, path) => {
            const [response] = await Promise.all([
              user.page.waitForResponse((r) => isApi(r, 'GET', api)),
              user.page.goto(path),
            ]);
            return response.status();
          };
          const address = await opens('/masters/address-master', '/masters/addresses');
          // O12: the typed address asks for the right before the screen opens; the API refuses for itself.
          await user.page.goto('/masters/products');
          await user.page.getByTestId('menu-refused').waitFor();
          const product = (await user.page.request.get('/api/masters/product-master')).status();
          assert.deepEqual({ address, product }, { address: 200, product: 403 });
          const kept = await ctx.rows(
            `SELECT "SUB_MENU" menu,"FRM_VIEW" v FROM "USER_SET"
              WHERE tenant_id=$1 AND "USER_NAME"='QT11TWOCO' AND "CO_CODE"='02' ORDER BY row_id`,
          );
          assert.deepEqual(kept, [
            { menu: 'Address', v: 'N' },
            { menu: 'Product', v: 'Y' },
          ]);
          return {
            observation: `in company 01 Address opened (${address}) and Product was refused (${product}), whatever company 02 allows`,
            expected: { address: 200, product: 403 },
            database: { company02: kept },
            downstream: { address, product },
          };
        }),
    ),
    C(
      'concurrency.same-name-two-admins',
      'T12',
      'mutation',
      'Two operators type the same new name: both pass the name check (it does not exist yet, :2131-2150); the first Save creates it, the second is refused with "This User Name already Exist.Please Change User Name..." and one login exists',
      async (ctx) =>
        withUsers(ctx, ['QT12SAME'], async () => {
          const a = await ctx.session();
          const b = await ctx.session(as(USERS.admin.user, `${USERS.admin.user}#2`));
          await openUsers(a.page);
          await openUsers(b.page);
          await typeName(a.page, 'QT12SAME');
          await typeName(b.page, 'QT12SAME');
          await fillPasswords(a.page, 'kundan-kari-12');
          await fillPasswords(b.page, 'meena-kari-12');
          const first = await save(a.page);
          assert.equal(first.status(), 201);
          const second = await save(b.page);
          assert.equal(second.status(), 409);
          await shown(b.page, T.NAME_EXISTS);
          const count = await ctx.rows(
            `SELECT count(*)::int n FROM "LOGIN_MAST" WHERE tenant_id=$1 AND upper("LOGIN_NAME")='QT12SAME'`,
          );
          assert.equal(count[0].n, 1);
          return {
            observation: `first Save 201, second 409 "${T.NAME_EXISTS}"; one LOGIN_MAST row`,
            expected: { statuses: [201, 409], rows: 1 },
            database: { rows: count[0].n },
            downstream: { secondMessage: T.NAME_EXISTS },
          };
        }),
    ),
    C(
      'retry.replayed-create',
      'T13',
      'mutation',
      'A Save whose answer was lost is sent again: the name now exists (:2131-2150), so the replay is refused and there is still one login and one set of rights',
      async (ctx) =>
        withUsers(ctx, ['QT13ONCE'], async () => {
          const { page } = await ctx.session();
          await openUsers(page);
          const sent = page.waitForRequest(
            (r) => r.method() === 'POST' && new URL(r.url()).pathname === '/api/admin/users',
          );
          await createThroughScreen(page, 'QT13ONCE', 'nath-bali-13');
          const body = (await sent).postData();
          const before = await tenantFingerprint(ctx);
          const replay = await page.evaluate(
            (payload) =>
              fetch('/api/admin/users', {
                method: 'POST',
                credentials: 'include',
                headers: { 'content-type': 'application/json' },
                body: payload,
              }).then(async (r) => ({ status: r.status, body: await r.json() })),
            body,
          );
          assert.equal(replay.status, 409);
          assert.equal(replay.body.message, T.NAME_EXISTS);
          assert.deepEqual(changedTables(before, await tenantFingerprint(ctx)), []);
          const n = await catalogueSize();
          assert.deepEqual(await userSet(ctx, 'QT13ONCE'), [
            { lc: '00', n, allY: true },
            { lc: '01', n, allY: true },
          ]);
          return {
            observation: `the replayed Save answered ${replay.status} "${replay.body.message}"; nothing changed`,
            expected: { status: 409, rows: 1 },
            database: { changedTables: [] },
            downstream: { userSetSets: 2 },
          };
        }),
    ),
    C(
      'rollback.user-set-fault',
      'T14',
      'mutation',
      'The desktop writes LOGIN_MAST and USER_SET one statement at a time (:1981-2040), so a failure leaves a login without rights; the web writes both in one transaction: a fault on USER_SET leaves every table as it was, then the same Save succeeds',
      async (ctx) =>
        withUsers(ctx, ['QT14FAULT'], async () => {
          const fn = 'wp06_user_set_fault';
          await ctx.owner.$executeRawUnsafe(
            `CREATE OR REPLACE FUNCTION ${fn}() RETURNS trigger LANGUAGE plpgsql AS $$
             BEGIN
               IF NEW.tenant_id = '${ctx.tenantId}' AND NEW."USER_NAME" = 'QT14FAULT' THEN
                 RAISE EXCEPTION 'wp06 injected USER_SET fault';
               END IF;
               RETURN NEW;
             END $$`,
          );
          await ctx.owner.$executeRawUnsafe(
            `CREATE TRIGGER ${fn} BEFORE INSERT ON "USER_SET" FOR EACH ROW EXECUTE FUNCTION ${fn}()`,
          );
          let faulted;
          try {
            const { page } = await ctx.session();
            await openUsers(page);
            const before = await tenantFingerprint(ctx);
            await typeName(page, 'QT14FAULT');
            await fillPasswords(page, 'jhumka-bali-14');
            faulted = await save(page);
            assert.ok(faulted.status() >= 400, `fault answered ${faulted.status()}`);
            assert.deepEqual(changedTables(before, await tenantFingerprint(ctx)), []);
            await ctx.owner.$executeRawUnsafe(`DROP TRIGGER IF EXISTS ${fn} ON "USER_SET"`);
            const again = await save(page);
            assert.equal(again.status(), 201);
            await shown(page, T.CREATED);
            assert.equal((await userSet(ctx, 'QT14FAULT')).length, 2);
            return {
              observation: `fault on USER_SET answered ${faulted.status()} and left every table unchanged; the same Save then created the user`,
              expected: { changedTablesOnFault: [], thenCreated: true },
              database: { changedTablesOnFault: [] },
              downstream: { userSetSets: 2 },
            };
          } finally {
            await ctx.owner.$executeRawUnsafe(`DROP TRIGGER IF EXISTS ${fn} ON "USER_SET"`);
            await ctx.owner.$executeRawUnsafe(`DROP FUNCTION IF EXISTS ${fn}()`);
          }
        }),
    ),
    C(
      'edition.lite-rights-admin-only',
      'T15',
      'read-only',
      "Owner addition of 31 Dec 2026 (O6): Lite's desktop hides the rights grid (MS_USER.cs:1486-1492); the web shows an administrator the picked user's rights, one row per Lite menu, with the other editions' columns SrNo, Main Menu, Sub Menu, View, Edit, Delete, Print (:1645-1672) and Update User Right (:1193); a user sees no grid and is offered Change Password",
      async (ctx) => {
        const { page } = await ctx.session();
        await openUsers(page);
        const lite = (process.env.FEATURE_E2E_EDITION?.trim().toUpperCase() || 'L') === 'L';
        const path = lite
          ? `/admin/users/${USERS.clerk.user}/menu-rights`
          : `/admin/users/${USERS.clerk.user}/form-rights`;
        await Promise.all([
          page.waitForResponse((r) => isApi(r, 'GET', path)),
          box(page, 'User Name').selectOption(USERS.clerk.user),
        ]);
        await page.getByRole('button', { name: 'Update User Right' }).waitFor();
        await page.getByRole('columnheader', { name: 'Sub Menu' }).waitFor();
        const partyRow = lite
          ? await page.getByRole('checkbox', { name: 'View Party', exact: true }).count()
          : 1;
        assert.equal(partyRow, 1);

        const clerk = await ctx.session(as(USERS.clerk.user));
        await clerk.page.goto('/admin/users');
        await clerk.page.getByRole('heading', { name: 'User Create', exact: true }).waitFor();
        await clerk.page.getByRole('link', { name: 'Change my password' }).waitFor();
        assert.equal(await clerk.page.getByTestId('user-rights-grid').count(), 0);
        assert.equal(
          await clerk.page.getByRole('button', { name: 'Update User Right' }).count(),
          0,
        );
        return {
          observation: `administrator: grid with Sub Menu and Update User Right (${lite ? 'per Lite menu' : 'desktop grid'}); user: no grid, Change my password offered`,
          expected: { adminGrid: 1, userGrid: 0 },
        };
      },
    ),
    C(
      'layout.rights-grid-fits-1366',
      'T15',
      'mutation',
      'Mac on #480 (31 Dec 2026, follow-up to O6): with a user picked the Lite rights grid has 49 rows; like the desktop DGV (MS_USER.cs:1645-1672) it scrolls inside its own box under a fixed header, the answer of Update User Right ("Data Are Update.", :2354) stands beside the button, and at 1366x768 the button, the answer and Save, Print, Cancel, Delete, Exit are on screen without scrolling the page. Update sends the rights unchanged, so they stay as they were',
      async (ctx) =>
        // Its own user: Update stores USER_SET rows (all N) for menus the user had none of, which a shared user such as
        // the clerk would carry into the master cases that follow (they add their own row, and the N row is read first).
        withUsers(ctx, ['QT21FIT'], async () => {
          if ((process.env.FEATURE_E2E_EDITION?.trim().toUpperCase() || 'L') !== 'L')
            return { observation: 'not Lite', expected: 'not applicable outside edition L' };
          const { page } = await ctx.session();
          await page.setViewportSize({ width: 1366, height: 768 });
          await openUsers(page);
          await createThroughScreen(page, 'QT21FIT', 'Kesar-Bagh-21');
          const path = '/admin/users/QT21FIT/menu-rights';
          const rights = async () => (await page.request.get(`/api${path}`)).json();
          await Promise.all([
            page.waitForResponse((r) => isApi(r, 'GET', path)),
            box(page, 'User Name').selectOption('QT21FIT'),
          ]);
          await page.getByRole('columnheader', { name: 'Sub Menu' }).waitFor();
          const before = await rights();
          const [saved] = await Promise.all([
            page.waitForResponse((r) => isApi(r, 'POST', path)),
            page.getByRole('button', { name: 'Update User Right' }).click(),
          ]);
          assert.equal(saved.status(), 200, await saved.text());
          const answer = page.getByTestId('user-rights-answer');
          await answer.filter({ hasText: 'Data Are Update.' }).waitFor();
          await ctx.shot(page, 'rights-grid-1366');

          const inside = (b) =>
            Boolean(b && b.x >= 0 && b.y >= 0 && b.x + b.width <= 1366 && b.y + b.height <= 768);
          const targets = {
            'Update User Right': page.getByRole('button', { name: 'Update User Right' }),
            answer,
            ...Object.fromEntries(
              ['Save', 'Print', 'Cancel', 'Delete', 'Exit'].map((name) => [
                name,
                page.getByRole('button', { name, exact: true }),
              ]),
            ),
          };
          const boxes = {};
          for (const [name, locator] of Object.entries(targets)) {
            boxes[name] = await locator.boundingBox();
            assert.ok(
              inside(boxes[name]),
              `${name} is inside 1366x768: ${JSON.stringify(boxes[name])}`,
            );
          }
          const updateBox = boxes['Update User Right'];
          assert.ok(
            Math.abs(
              boxes.answer.y + boxes.answer.height / 2 - (updateBox.y + updateBox.height / 2),
            ) < updateBox.height && boxes.answer.x > updateBox.x + updateBox.width,
            'the answer stands beside the button',
          );
          const scroll = await page.evaluate(() => ({
            document: document.scrollingElement?.scrollTop ?? 0,
            content: document.querySelector('main.content')?.scrollTop ?? 0,
          }));
          assert.deepEqual(scroll, { document: 0, content: 0 }, 'the page was not scrolled');

          // The rows scroll inside their own box; the header stays in view when they do.
          const grid = page.getByTestId('user-rights-scroll');
          const own = await grid.evaluate((el) => {
            const sticky = getComputedStyle(el.querySelector('thead th')).position;
            const sizes = { scrollHeight: el.scrollHeight, clientHeight: el.clientHeight };
            el.scrollTop = el.scrollHeight;
            return { sticky, ...sizes, scrolled: el.scrollTop };
          });
          assert.equal(own.sticky, 'sticky');
          assert.ok(own.scrollHeight > own.clientHeight, `the box scrolls: ${JSON.stringify(own)}`);
          assert.ok(own.scrolled > 0);
          const menusInView = await menuRowsInView(page);
          assert.ok(menusInView >= 10, `${menusInView} menus are in view (U469)`);
          const gridBox = await grid.boundingBox();
          const header = await page.getByRole('columnheader', { name: 'Sub Menu' }).boundingBox();
          assert.ok(
            header && Math.abs(header.y - gridBox.y) <= 2,
            `the header stays at the top of the box: ${JSON.stringify({ header, gridBox })}`,
          );
          assert.ok(inside(await targets.Exit.boundingBox()), 'Exit still in view');

          const after = await rights();
          assert.deepEqual(after, before, 'Update sent the rights unchanged');
          return {
            observation: `after Update at 1366x768 the button, "Data Are Update." beside it and Save … Exit are on screen, the page unscrolled; the grid box scrolls (${own.scrollHeight} > ${own.clientHeight} px) under a sticky header`,
            expected: { inViewport: Object.keys(targets), pageScrollTop: 0, headerSticky: true },
            database: { rightsUnchanged: before.length },
            downstream: { answer: 'Data Are Update.' },
          };
        }),
    ),
    C(
      'edition.lite-no-data-types',
      'T15',
      'read-only',
      'U278 (coordinator decision 21 Dec 2026; WIN2-QA-3 Q6B-06): the desktop User Create has no data-type controls (MS_USER.cs InitializeComponent :780-1298, NextDm the same), so a Lite tenant (FEATURE_E2E_EDITION=L) sees none; any other edition keeps the per-user data types (owner decision 2026-11-25)',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await openUsers(page);
        const lite = process.env.FEATURE_E2E_EDITION?.trim().toUpperCase() === 'L';
        const groups = await page.getByRole('group', { name: 'Data types' }).count();
        const defaults = await page.getByLabel('Default data type', { exact: true }).count();
        assert.deepEqual(
          { groups, defaults },
          lite ? { groups: 0, defaults: 0 } : { groups: 1, defaults: 1 },
        );
        return {
          observation: `edition ${lite ? 'L' : 'other'}: data-type group ${groups}, default box ${defaults}`,
          expected: lite ? 'no data-type controls' : 'data-type controls shown',
        };
      },
    ),
    ...newUserPermissionCases(C),
    ...userConditionCases(C),
    C(
      'history.moved-over-login-reset',
      'T15',
      'mutation',
      'D34: the desktop stores LOGIN_PWD as plain text (:1981); the web signs nobody in with one. An administrator resets the password, the first sign-in forces a change, and the change follows D34',
      async (ctx) =>
        withUsers(ctx, ['QT15OLD'], async () => {
          const temporary = 'kuch-naya-41';
          await ctx.owner.$executeRawUnsafe(
            `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","PASSWORD_RESET_REQUIRED")
             VALUES ($1,'01','QT15OLD','12345','U','N')`,
            ctx.tenantId,
          );
          const context = await ctx.stack.browser.newContext({
            baseURL: ctx.stack.target.webOrigin,
            viewport: { width: 1366, height: 768 },
          });
          try {
            const page = await context.newPage();
            const signIn = async (password) => {
              await page.goto('/login');
              await box(page, 'User').fill('QT15OLD');
              await box(page, 'Password').fill(password);
              const [answer] = await Promise.all([
                page.waitForResponse((r) => isApi(r, 'POST', '/auth/login')),
                page.getByRole('button', { name: 'Sign In', exact: true }).click(),
              ]);
              if (answer.status() !== 429) return answer.status();
              // The server limits sign-ins and says when to try again.
              await page.waitForTimeout((Number(answer.headers()['retry-after'] ?? 60) + 1) * 1000);
              return signIn(password);
            };
            assert.equal(await signIn('12345'), 401);
            assert.equal((await loginRow(ctx, 'QT15OLD')).pwd, '12345'); // nothing is upgraded

            const admin = await ctx.session();
            await openUsers(admin.page);
            await admin.page
              .getByRole('row', { name: /QT15OLD/ })
              .getByRole('button', { name: 'Reset password', exact: true })
              .click();
            await box(admin.page, 'Temporary password for QT15OLD').fill(temporary);
            const [reset] = await Promise.all([
              admin.page.waitForResponse((r) =>
                isApi(r, 'POST', '/admin/users/QT15OLD/password-reset'),
              ),
              admin.page
                .getByRole('button', { name: 'Reset and revoke sessions', exact: true })
                .click(),
            ]);
            assert.equal(reset.status(), 200, await reset.text());
            assert.equal(await signIn('12345'), 401);

            assert.equal(await signIn(temporary), 200);
            await page.waitForURL('**/password-change', { timeout: 20_000 });
            const migrated = await loginRow(ctx, 'QT15OLD');
            assert.match(migrated.pwd, /^\$argon2id\$/);
            assert.equal(migrated.reset, 'Y');
            const fields = page.locator('input[type=password]');
            await fields.nth(0).fill(temporary);
            await fields.nth(1).fill('qt15old');
            await fields.nth(2).fill('qt15old');
            await page.getByRole('button', { name: /change/i }).click();
            await page.getByText('Password must have at least 8 characters.').waitFor();
            // Made from the user name, which a shop of its own may choose (owner, 1 Jan 2027).
            await fields.nth(1).fill('qt15old99');
            await fields.nth(2).fill('qt15old99');
            await page.getByRole('button', { name: /change/i }).click();
            await page.waitForURL('**/select', { timeout: 20_000 });
            const changed = await loginRow(ctx, 'QT15OLD');
            assert.equal(changed.reset, 'N');
            return {
              observation:
                'plain-text login refused and left alone; reset by the administrator it signed in and was sent to Change Password; 7 characters were refused (D34), 8 and more accepted, also made from the user name',
              expected: { hashed: true, forcedChange: true, d34Refusal: 'min-8' },
              database: { resetAfterLogin: migrated.reset, resetAfterChange: changed.reset },
              downstream: { landedOn: '/select' },
            };
          } finally {
            await context.close();
          }
        }),
    ),
    C(
      'output.print-no-report',
      'T16',
      'read-only',
      'BtnPrint_Click (:1811-1818) only refuses a user without the Print right ("You Have No Print Rights....."); with the right it prints nothing: MS_USER has no report and no Crystal template exists for it',
      async (ctx) => {
        const s = await ctx.session();
        await openUsers(s.page);
        // Let the screen's own loads finish first, so a late one is not counted as sent by Print.
        await s.page.waitForLoadState('networkidle');
        const before = s.requests.length;
        await s.page.getByRole('button', { name: 'Print', exact: true }).click();
        await s.page.waitForTimeout(500);
        assert.equal(s.requests.length, before, 'Print sends no request');
        assert.equal(await s.page.locator('main .msg').count(), 0);
        return {
          observation: 'Print sent no request and showed nothing, as the desktop prints nothing',
          expected: { requests: 0, message: null },
        };
      },
    ),
    C(
      'keyboard.enter-walk-and-esc',
      'T17',
      'mutation',
      'Enter is Tab on every box (SendKeys {tab}, :2153-2203, :2256-2263), not on a blank name (:2199); Enter on User Type reaches Save (TabIndex 5); Esc closes the screen (:1801-1810)',
      async (ctx) =>
        withUsers(ctx, ['QT17KEYS'], async () => {
          const { page } = await ctx.session();
          await page.setViewportSize({ width: 1366, height: 768 });
          await openUsers(page);
          await page.keyboard.press('Enter');
          assert.equal(await focused(page), 'user-name', 'Enter on a blank name stays');
          await page.keyboard.type('qt17keys');
          await page.keyboard.press('Enter');
          assert.equal(await focused(page), 'user-oldPassword');
          await page.keyboard.press('Enter');
          assert.equal(await focused(page), 'user-newPassword');
          await page.keyboard.type('pagdi-wala-17');
          await page.keyboard.press('Enter');
          assert.equal(await focused(page), 'user-confirmPassword');
          await page.keyboard.type('pagdi-wala-17');
          await page.keyboard.press('Enter');
          assert.equal(await focused(page), 'user-userType');
          await page.keyboard.press('Enter');
          // O12: Permissions stands between User Type and Save in Lite.
          if ((process.env.FEATURE_E2E_EDITION?.trim().toUpperCase() || 'L') === 'L') {
            assert.equal(await focused(page), 'user-permissions');
            await page.keyboard.press('Enter');
          }
          assert.equal(await page.evaluate(() => document.activeElement?.textContent), 'Save');
          const response = page.waitForResponse((r) => isApi(r, 'POST', '/admin/users'));
          await page.keyboard.press('Enter');
          assert.equal((await response).status(), 201);
          await shown(page, T.CREATED);
          const row = await loginRow(ctx, 'QT17KEYS');
          assert.equal(row.name, 'QT17KEYS');
          await page.keyboard.press('Escape');
          await page.waitForURL((url) => !url.pathname.startsWith('/admin/users'));
          return {
            observation: `Enter walked name → old → new → confirm → type → Save; Enter saved ${row.name}; Esc left the screen for ${new URL(page.url()).pathname}`,
            expected: [
              'user-name',
              'user-oldPassword',
              'user-newPassword',
              'user-confirmPassword',
              'user-userType',
              'Save',
            ],
            database: { name: row.name },
            downstream: { left: new URL(page.url()).pathname },
          };
        }),
    ),
    C(
      'keyboard.reset-box-esc-returns',
      'T17',
      'read-only',
      'Z11 (B392), web addition (the temporary password replaces the desktop F1 in Old Password): Reset password puts the cursor in the temporary password box; Enter there on a blank box sends nothing; Esc closes the box, not User Create, and Close does the same, each with the cursor back on the Reset password button that opened it. Before, the box took no cursor, Esc left the whole screen and Close dropped the cursor',
      async (ctx) => {
        const { page } = await ctx.session();
        await page.setViewportSize({ width: 1366, height: 768 });
        await openUsers(page);
        const opener = page.getByRole('button', { name: 'Reset password', exact: true }).first();
        const sent = [];
        page.on('request', (r) => {
          if (r.url().includes('/password-reset')) sent.push(r.url());
        });
        const onOpener = () => opener.evaluate((el) => el === document.activeElement);
        await opener.focus();
        await page.keyboard.press('Enter');
        await page.waitForFunction(() => document.activeElement?.id === 'user-reset');
        await page.keyboard.press('Enter');
        const keptOpen = await page.locator('#user-reset').count();
        await page.keyboard.press('Escape');
        await page.locator('#user-reset').waitFor({ state: 'detached' });
        await page.waitForFunction(() => document.activeElement?.textContent === 'Reset password');
        const afterEsc = await onOpener();
        const onScreen = page.url().includes('/admin/users');
        await page.keyboard.press('Enter');
        await page.waitForFunction(() => document.activeElement?.id === 'user-reset');
        await page.getByRole('button', { name: 'Close', exact: true }).click();
        await page.locator('#user-reset').waitFor({ state: 'detached' });
        await page.waitForFunction(() => document.activeElement?.textContent === 'Reset password');
        const afterClose = await onOpener();
        const observation = `blank Enter kept the box ${keptOpen === 1}, sent ${sent.length}; Esc back on the button ${afterEsc}, still on User Create ${onScreen}; Close back on the button ${afterClose}`;
        const expected =
          'blank Enter kept the box true, sent 0; Esc back on the button true, still on User Create true; Close back on the button true';
        assert.equal(observation, expected);
        return { observation, expected };
      },
    ),
    C(
      'journey.delete-then-recreate',
      'T18',
      'mutation',
      'A created user works with the all-Y rights (:2012-2040); Delete (D35) ends their session; saving the name again creates it anew (the desktop re-inserts the deleted rows; the web reactivates the same login) with the new password',
      async (ctx) =>
        withUsers(ctx, ['QT18JOURNEY'], async () => {
          const { page } = await ctx.session();
          await openUsers(page);
          await createThroughScreen(page, 'QT18JOURNEY', 'mangal-sutra-18');
          const first = await loginRow(ctx, 'QT18JOURNEY');
          const user = await ctx.session(login('QT18JOURNEY', 'mangal-sutra-18'));
          const [opened] = await Promise.all([
            user.page.waitForResponse((r) => isApi(r, 'GET', '/masters/address-master')),
            user.page.goto('/masters/addresses'),
          ]);
          assert.equal(
            opened.status(),
            200,
            'the new user opens a master screen with the seeded rights',
          );

          await pickAndType(page, 'QT18JOURNEY');
          await page.getByRole('button', { name: 'Delete', exact: true }).click();
          await shown(page, T.DELETED);
          await user.page.goto('/dashboard');
          await user.page.waitForURL('**/login', { timeout: 20_000 });

          await createThroughScreen(page, 'QT18JOURNEY', 'nayi-shuruat-18');
          const again = await loginRow(ctx, 'QT18JOURNEY');
          assert.equal(again.rowId, first.rowId, 'the same login is reactivated');
          assert.equal(again.active, 'Y');
          const back = await ctx.session(login('QT18JOURNEY', 'nayi-shuruat-18', 'QT18JOURNEY#2'));
          assert.match(new URL(back.page.url()).pathname, /^\/dashboard/);
          return {
            observation:
              'created → worked on Address Master → deleted (session ended) → saved again → signed in with the new password',
            expected: { reactivatedSameRow: true, signedInAgain: true },
            database: { rowId: again.rowId, active: again.active },
            downstream: {
              addressMaster: opened.status(),
              afterDelete: '/login',
              afterRecreate: '/dashboard',
            },
          };
        }),
    ),
    C(
      'journey.second-user-walk',
      'T18',
      'mutation',
      'O6 (owner decision 31 Dec 2026): a second user made on User Create signs in typing small letters (the desktop login box capitalises, MS_LOGIN.cs:309-321; B374); the administrator takes away View of Tax and Print of Group in the rights per menu, and the API refuses them to that user (USER_SET read per screen, MS_USER.cs:1329-1333); the user changes his own password; the administrator resets it (a change is forced at sign-in); Delete ends the session',
      async (ctx) =>
        withUsers(ctx, ['QT20WALK'], async () => {
          // The rights per menu are the Lite screen's; the other editions keep the desktop grid (edition.lite-rights-admin-only).
          if ((process.env.FEATURE_E2E_EDITION?.trim().toUpperCase() || 'L') !== 'L')
            return { observation: 'not Lite', expected: 'not applicable outside edition L' };
          const { page } = await ctx.session();
          await openUsers(page);
          await createThroughScreen(page, 'QT20WALK', 'Kesar-Bagh-20');
          const user = await ctx.session(login('qt20walk', 'Kesar-Bagh-20', 'QT20WALK'));
          const status = async (path) => (await user.page.request.get(`/api${path}`)).status();
          assert.equal(await status('/masters/tax-master'), 200);

          await Promise.all([
            page.waitForResponse((r) => isApi(r, 'GET', '/admin/users/QT20WALK/menu-rights')),
            box(page, 'User Name').selectOption('QT20WALK'),
          ]);
          // Company / Settings (O1) is kept to administrators: it is in no rights catalogue, so it has no row and is
          // never sent (a save naming it is refused with invalid-form-rights).
          assert.equal(
            await page.getByRole('checkbox', { name: 'View Settings', exact: true }).count(),
            0,
          );
          await page.getByRole('checkbox', { name: 'View Tax', exact: true }).uncheck();
          await page.getByRole('checkbox', { name: 'Print Group', exact: true }).uncheck();
          const [saved] = await Promise.all([
            page.waitForResponse((r) => isApi(r, 'POST', '/admin/users/QT20WALK/menu-rights')),
            page.getByRole('button', { name: 'Update User Right' }).click(),
          ]);
          assert.equal(saved.status(), 200, await saved.text());
          await shown(page, 'Data Are Update.');
          const [tax] = await ctx.rows(
            `SELECT "FRM_VIEW" v FROM "USER_SET" WHERE tenant_id=$1 AND "USER_NAME"='QT20WALK' AND "SUB_MENU"='Taxes' AND "LC_CODE"='01'`,
          );
          assert.equal(tax?.v, 'N');
          const refused = {
            tax: await status('/masters/tax-master'),
            groupPrint: await status('/masters/group-master/print'),
            group: await status('/masters/group-master'),
          };
          assert.deepEqual(refused, { tax: 403, groupPrint: 403, group: 200 });

          await user.page.goto('/admin/users');
          await user.page.getByRole('link', { name: 'Change my password' }).click();
          await user.page.waitForURL('**/password-change');
          const fields = user.page.locator('input[type=password]');
          await fields.nth(0).fill('Kesar-Bagh-20');
          await fields.nth(1).fill('Nayi-Chabi-20');
          await fields.nth(2).fill('Nayi-Chabi-20');
          await user.page.getByRole('button', { name: 'Change Password' }).click();
          await user.page.waitForURL('**/select', { timeout: 20_000 });

          await openUsers(page);
          await page
            .getByRole('row', { name: /QT20WALK/ })
            .getByRole('button', { name: 'Reset password', exact: true })
            .click();
          await box(page, 'Temporary password for QT20WALK').fill('Kuch-Naya-20');
          const [reset] = await Promise.all([
            page.waitForResponse((r) => isApi(r, 'POST', '/admin/users/QT20WALK/password-reset')),
            page.getByRole('button', { name: 'Reset and revoke sessions', exact: true }).click(),
          ]);
          assert.equal(reset.status(), 200);
          const fresh = await ctx.stack.browser.newContext({ baseURL: ctx.stack.target.webOrigin });
          try {
            const p = await fresh.newPage();
            await p.goto('/login');
            await box(p, 'User').fill('qt20walk');
            await box(p, 'Password').fill('Kuch-Naya-20');
            await p.getByRole('button', { name: 'Sign In', exact: true }).click();
            await p.waitForURL('**/password-change', { timeout: 20_000 });
          } finally {
            await fresh.close();
          }

          await pickAndType(page, 'QT20WALK');
          await page.getByRole('button', { name: 'Delete', exact: true }).click();
          await shown(page, T.DELETED);
          const row = await loginRow(ctx, 'QT20WALK');
          assert.equal(row.active, 'N');
          return {
            observation:
              'created → signed in as qt20walk → Tax View and Group Print taken away (403, 403; Group 200) → own password changed → reset (change forced) → deleted',
            expected: { tax: 403, groupPrint: 403, group: 200, forcedChange: true, active: 'N' },
            database: { taxView: tax?.v, active: row.active },
            downstream: refused,
          };
        }),
    ),
    C(
      'data-type.user-controls',
      'T02',
      'mutation',
      'Owner decision 2026-11-25: User Create carries the data-type checkboxes (A, B, All) and a default; the row stores DATA_TYPE_ALLOW/DATA_TYPE_DEFAULT; an unticked default is moved to an allowed type',
      async (ctx) =>
        withUsers(ctx, ['QT19TYPES'], async () => {
          // U278: a Lite tenant has no data-type controls on User Create (edition.lite-no-data-types).
          if (process.env.FEATURE_E2E_EDITION?.trim().toUpperCase() === 'L')
            return {
              observation: 'Lite: no data-type controls',
              expected: 'not applicable to edition L',
            };
          const { page } = await ctx.session();
          await openUsers(page);
          const before = await tenantFingerprint(ctx);
          await typeName(page, 'QT19TYPES');
          await fillPasswords(page, 'mangal-sutra-19');
          await box(page, 'Allow All').uncheck();
          await box(page, 'Allow A').uncheck();
          assert.equal(await box(page, 'Default data type').inputValue(), 'B');
          const response = await save(page);
          assert.equal(response.status(), 201, await response.text());
          await shown(page, T.CREATED);
          const [row] = await ctx.rows(
            `SELECT "DATA_TYPE_ALLOW" allow,"DATA_TYPE_DEFAULT" def FROM "LOGIN_MAST" WHERE tenant_id=$1 AND "LOGIN_NAME"=$2`,
            'QT19TYPES',
          );
          assert.deepEqual(row, { allow: 'B', def: 'B' });
          return {
            observation: 'unticked A and All; saved a B-only user',
            expected: { allow: 'B', def: 'B' },
            database: row,
            downstream: { changed: changedTables(before, await tenantFingerprint(ctx)) },
          };
        }),
    ),
    C(
      'data-type.shell-switch',
      'T18',
      'mutation',
      'Owner decision 2026-11-25: Ctrl+B selects B, Ctrl+C selects All within the permission; the badge is red B / green All, is hidden for A, and the switch is audited; Ctrl+B is ignored while typing in a field',
      async (ctx) => {
        // Its own server session: a switch bumps the context epoch, which would stale the slot's shared saved login.
        const { page } = await ctx.session(as(USERS.admin.user, 'datatype-switch'));
        try {
          // A switch must never make the page spend its refresh token: the page's own in-flight requests answer
          // 401 once the epoch moves, and a refresh racing the reload revokes the session (login screen).
          const refreshes = [];
          page.on('request', (r) => {
            if (r.url().includes('/api/auth/refresh')) refreshes.push(r.url());
          });
          await page.goto('/dashboard');
          const badge = page.getByTestId('data-type-badge');
          await badge.filter({ hasText: /^All$/ }).waitFor();
          // The badge can render before the page's key handler is attached, so a press may be lost: press until the
          // switch request goes out. The page reloads after a switch, so wait on the badge text, not the load event.
          const pressUntilSwitch = async (key, type) => {
            for (let attempt = 0; attempt < 5; attempt += 1) {
              const sent = page
                .waitForRequest(
                  (r) =>
                    r.method() === 'POST' &&
                    r.url().includes('/auth/data-type') &&
                    (r.postData() ?? '').includes(`"type":"${type}"`),
                  { timeout: 3000 },
                )
                .then(() => true)
                .catch(() => false);
              await page.keyboard.press(key);
              if (await sent) return;
            }
            throw new Error(`${key} never sent the switch to data type ${type}`);
          };
          await pressUntilSwitch('Control+b', 'B');
          await badge.filter({ hasText: /^B$/ }).waitFor();
          const audit = await ctx.rows(
            `SELECT path FROM audit_log WHERE tenant_id=$1 AND action='DATA_TYPE' AND login_name=$2 ORDER BY id DESC LIMIT 1`,
            USERS.admin.user,
          );
          assert.equal(audit[0]?.path, '/auth/data-type/B');
          await pressUntilSwitch('Control+c', 'C');
          await badge.filter({ hasText: /^All$/ }).waitFor();
          await pressUntilSwitch('Control+a', 'A');
          await badge.waitFor({ state: 'detached' });
          // The Mac's Command key does the same.
          await pressUntilSwitch('Meta+b', 'B');
          await badge.filter({ hasText: /^B$/ }).waitFor();
          await pressUntilSwitch('Control+c', 'C');
          await badge.filter({ hasText: /^All$/ }).waitFor();
          assert.deepEqual(refreshes, [], 'a data-type switch triggered a token refresh');
          return {
            observation:
              'Ctrl+B showed the B badge and wrote an audit row; Ctrl+C returned to All; Ctrl+A to A',
            expected: { badge: ['B', 'All'] },
            database: { audit: audit[0] },
            downstream: {},
          };
        } finally {
          // A failed case must not leave the shared admin session on another data type.
          await ctx.owner.$executeRawUnsafe(
            `UPDATE auth_session SET revoked_at=clock_timestamp(),revoke_reason='test-cleanup' WHERE tenant_id=$1 AND session_id IN (SELECT session_id FROM auth_session WHERE tenant_id=$1 AND login_name=$2 AND data_type<>'C')`,
            ctx.tenantId,
            USERS.admin.user,
          );
        }
      },
    ),
    C(
      'data-type.flag-off',
      'T18',
      'refusal',
      'Owner decision 2026-11-25: with tenant_feature dataTypes off the session is All, the badge and the User Create checkboxes are hidden and /auth/data-type answers 404',
      async (ctx) => {
        await ctx.owner.$executeRawUnsafe(
          `INSERT INTO tenant_feature(tenant_id,feature,enabled) VALUES ($1,'dataTypes',false) ON CONFLICT (tenant_id,feature) DO UPDATE SET enabled=false`,
          ctx.tenantId,
        );
        try {
          const { page } = await ctx.session();
          await page.goto('/dashboard');
          await openUsers(page);
          assert.equal(await page.getByTestId('data-type-badge').count(), 0);
          assert.equal(await page.getByLabel('Allow B', { exact: true }).count(), 0);
          const status = await page.evaluate(
            async () =>
              (
                await fetch('/api/auth/data-type', {
                  method: 'POST',
                  headers: { 'content-type': 'application/json' },
                  body: JSON.stringify({ type: 'B' }),
                })
              ).status,
          );
          assert.equal(status, 404);
          return {
            observation: 'flag off: no badge, no checkboxes, switch refused',
            expected: { status: 404 },
            database: { feature: false },
          };
        } finally {
          await ctx.owner.$executeRawUnsafe(
            `DELETE FROM tenant_feature WHERE tenant_id=$1 AND feature='dataTypes'`,
            ctx.tenantId,
          );
        }
      },
    ),
  ],
};
