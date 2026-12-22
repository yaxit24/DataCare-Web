import assert from 'node:assert/strict';

/**
 * Company → Company, the list keys and the checks at the box (WP-FX11): Up and Down go to the list, F1 there to the search
 * box (MS_COMPANY.cs:6270-6320); a used code or name is said on leaving the box (:5877-5897, :6604-6624); an unknown state
 * code opens the State, Code, Short list (:7062-7080); Delete without a company (:6120-6123); after a save the form is empty
 * for a new company (:6063-6072, CLEAR_DATA :5633-5704).
 */
const C = (id, group, kind, source, run) => ({
  id: `company-master.${id}`,
  group,
  kind,
  source,
  applicable: true,
  requiredEvidence:
    kind === 'mutation'
      ? ['browser', 'expected', 'database', 'downstream']
      : ['browser', 'expected', 'database'],
  run,
});
const OTHER = { code: '77', name: 'BOX E2E COMPANY' };
const T = 'feature-e2e';
const identity = (ctx) =>
  ctx.rows(`SELECT to_jsonb(c) row FROM "CO_MAST" c WHERE tenant_id=$1 ORDER BY "CO_CODE"`);
const value = (page, name) => page.getByLabel(name, { exact: true }).inputValue();
const focusIs = (page, id) =>
  page.waitForFunction((want) => document.activeElement?.id === want, id);
const said = (page, text) => page.getByRole('status').filter({ hasText: text }).waitFor();

async function openForm(page) {
  await page.goto('/masters/companies');
  await page.waitForFunction(() =>
    /^\d+$/.test(document.querySelector('#company-code')?.value ?? ''),
  );
}
async function openFirst(page) {
  await page.getByTestId('company-list').locator('tr[data-code="01"]').click();
  await page.waitForFunction(() => document.querySelector('#company-code')?.value === '01');
}
/** A second company and two states, removed again whatever happens. */
async function withRows(ctx, run) {
  try {
    await ctx.owner.$executeRawUnsafe(
      `INSERT INTO "CO_MAST"(tenant_id,"CO_CODE","CO_NAME") VALUES ($1,$2,$3)`,
      T,
      OTHER.code,
      OTHER.name,
    );
    await ctx.owner.$executeRawUnsafe(
      `INSERT INTO "STATE_MAST"(tenant_id,"STATE_CODE","STATE_NAME","STATE_SHORT") VALUES ($1,'Z1','ZETA E2E STATE','ZE'),($1,'Z2','ALPHA E2E STATE','AL')`,
      T,
    );
    return await run();
  } finally {
    await ctx.owner.$executeRawUnsafe(
      `DELETE FROM "STATE_MAST" WHERE tenant_id=$1 AND "STATE_CODE" IN ('Z1','Z2')`,
      T,
    );
    await ctx.owner.$executeRawUnsafe(
      `DELETE FROM "CO_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2`,
      T,
      OTHER.code,
    );
  }
}

export const companyBoxCases = [
  C(
    'keys.list-and-search',
    'T17',
    'read-only',
    'MS_COMPANY.cs:6317-6320 Up and Down focus the list; :6278-6298 F1 there goes to the search box, Enter opens',
    async (ctx) =>
      withRows(ctx, async () => {
        const before = await identity(ctx);
        const { page } = await ctx.session();
        await openForm(page);
        await page.locator('#company-CO_ADD1').focus();
        await page.keyboard.press('ArrowDown');
        const row = () => page.evaluate(() => document.activeElement?.getAttribute('data-code'));
        assert.equal(await row(), '01');
        await page.keyboard.press('ArrowDown');
        assert.equal(await row(), OTHER.code);
        await page.keyboard.press('F1');
        await focusIs(page, 'company-search');
        await page.keyboard.type('BOX');
        assert.equal(await page.getByTestId('company-list').locator('tbody tr').count(), 1);
        await page.keyboard.press('ArrowUp');
        assert.equal(await row(), OTHER.code);
        await page.keyboard.press('Backspace');
        assert.equal(await page.locator('#company-search').inputValue(), 'BO');
        await page.keyboard.press('Enter');
        await page.waitForFunction(() => document.querySelector('#company-code')?.value === '77');
        assert.equal(await value(page, 'Co Name'), OTHER.name);
        const database = await identity(ctx);
        assert.deepEqual(database, before);
        return {
          observation: 'Down 01, Down 77, F1 to the search box, Enter opened 77',
          expected: 'the desktop keys of the list',
          database,
        };
      }),
  ),
  C(
    'box.used-code-and-name',
    'T06',
    'refusal',
    'MS_COMPANY.cs:5877-5897 a used company code and :6604-6624 a used company name are said at the box',
    async (ctx) =>
      withRows(ctx, async () => {
        const before = await identity(ctx);
        const { page } = await ctx.session();
        await openForm(page);
        await page.locator('#company-code').fill(OTHER.code);
        await page.locator('#company-code').press('Enter');
        const code = `This Company Code already Exist in  '${OTHER.name}'  Company Name...Please Change Company Code...`;
        await said(page, code);
        await focusIs(page, 'company-code');
        await page.getByRole('button', { name: 'Cancel', exact: true }).click();
        await focusIs(page, 'company-CO_NAME');
        await openFirst(page);
        await page.getByRole('button', { name: 'Edit', exact: true }).click();
        await page.locator('#company-CO_NAME').fill(OTHER.name.toLowerCase());
        await page.locator('#company-CO_NAME').press('Enter');
        const name = `This Company Name already Exist in  '${OTHER.code}'  Company Code...Please Change Company Name...`;
        await said(page, name);
        await focusIs(page, 'company-CO_NAME');
        const database = await identity(ctx);
        assert.deepEqual(database, before);
        return { observation: `${code} / ${name}`, expected: 'both at the box', database };
      }),
  ),
  C(
    'lookup.state-list',
    'T04',
    'read-only',
    'MS_COMPANY.cs:7062-7080 Enter on an unknown state code opens State, Code, Short by name; the pick fills code and state and stays in the code box',
    async (ctx) =>
      withRows(ctx, async () => {
        const before = await identity(ctx);
        const { page } = await ctx.session();
        await openForm(page);
        await page.locator('#company-CO_STATE_CODE').fill('99');
        await page.locator('#company-CO_STATE_CODE').press('Enter');
        const help = page.getByRole('dialog', { name: 'State help' });
        await help.waitFor();
        const heads = (await help.locator('th').allInnerTexts()).map((t) => t.trim());
        assert.deepEqual(heads, ['State', 'Code', 'Short']);
        await page.keyboard.type('ZETA E2E');
        await page.keyboard.press('Enter');
        await focusIs(page, 'company-CO_STATE_CODE');
        assert.equal(await value(page, 'State Code'), 'Z1');
        assert.equal(await value(page, 'State'), 'ZETA E2E STATE');
        const database = await identity(ctx);
        assert.deepEqual(database, before);
        return { observation: heads.join(', '), expected: 'State, Code, Short', database };
      }),
  ),
  C(
    'delete.none-chosen',
    'T10',
    'refusal',
    'MS_COMPANY.cs:6120-6123 Delete with no company chosen: "Please Select Company Code For Delete."',
    async (ctx) => {
      const before = await identity(ctx);
      const { page } = await ctx.session();
      await openForm(page);
      await page.getByRole('button', { name: 'Delete', exact: true }).click();
      await said(page, 'Please Select Company Code For Delete.');
      const database = await identity(ctx);
      assert.deepEqual(database, before);
      return { observation: 'refused', expected: 'nothing deleted', database };
    },
  ),
  C(
    'save.clears-for-a-new-company',
    'T07',
    'mutation',
    'MS_COMPANY.cs:6063-6072 CLEAR_DATA after the save: an empty form with the next code, the cursor in Co Name (:5704)',
    async (ctx) => {
      const before = await identity(ctx);
      const { page } = await ctx.session();
      await openForm(page);
      const next = await page.locator('#company-code').inputValue();
      await openFirst(page);
      await page.getByRole('button', { name: 'Edit', exact: true }).click();
      await page.getByRole('button', { name: 'Save', exact: true }).click();
      await said(page, 'Data Are Saved.');
      await focusIs(page, 'company-CO_NAME');
      assert.equal(await page.locator('#company-code').inputValue(), next);
      assert.equal(await value(page, 'Co Name'), '');
      const database = await identity(ctx);
      assert.deepEqual(
        database.map((r) => [r.row.CO_CODE, r.row.CO_NAME]),
        before.map((r) => [r.row.CO_CODE, r.row.CO_NAME]),
      );
      // The empty form is a new one: the saved company opens again with what it had.
      await openFirst(page);
      const reopened = await value(page, 'Co Name');
      assert.equal(reopened, before.find((r) => r.row.CO_CODE === '01').row.CO_NAME);
      return {
        observation: `empty form, code ${next}`,
        expected: 'a new company',
        database,
        downstream: { reopened },
      };
    },
  ),
];
