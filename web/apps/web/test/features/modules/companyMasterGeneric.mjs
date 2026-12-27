import assert from 'node:assert/strict';
import { TENANT } from '../harness.mjs';

/**
 * The generic master screen (app/(app)/masters/[name]/page.tsx) over the /masters/:name routes: it sends the master's own
 * columns only, shows a saved credential as saved without its value, and keeps it when the box is left blank.
 */
const C = (id, group, source, run) => ({
  id: `company-master.${id}`,
  group,
  kind: 'mutation',
  source,
  applicable: true,
  requiredEvidence: ['browser', 'expected', 'database', 'downstream'],
  run,
});

/**
 * Every master the generic screen writes. Financial Years and Locations are saved by their own screens or keyed by the
 * session's own year or location, so they are not created here; Metal Rates is created only (its key is a date).
 */
const MASTERS = [
  'accounts',
  'customers',
  'designs',
  'diamonds',
  'models',
  'states',
  'points',
  'labour',
  'touch',
  'messages',
  'conversions',
  'mfg',
  'gold-rate',
  'schemes',
  'counters',
  'item-weights',
  'print-formats',
  'einvoice-gsp',
  'franchise-accounts',
  'ac-groups',
  'trade',
  'item-cities',
  'rates',
];
const SCOPE = new Set(['CO_CODE', 'LC_CODE']);
const escaped = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const isMaster = (response, method, name) =>
  response.request().method() === method &&
  new URL(response.url()).pathname === `/api/masters/${name}`;

async function openMaster(page, name) {
  // Leave the last screen first: its list reload after a save has the same address, and its body goes with the page.
  await page.goto('about:blank');
  const [meta, list] = await Promise.all([
    page.waitForResponse((r) => new URL(r.url()).pathname === `/api/masters/${name}/meta`),
    page.waitForResponse((r) => isMaster(r, 'GET', name)),
    page.goto(`/masters/${name}`),
  ]);
  assert.equal(meta.status(), 200, name);
  assert.equal(list.status(), 200, name);
  const body = await meta.json();
  await page.locator('h1', { hasText: body.table }).waitFor();
  return { meta: body, listText: await list.text() };
}

/** Fill one box of the open New or Edit panel, opening its tab first. */
async function fill(page, field, value) {
  const form = page.locator('form.panel');
  const tab = form.getByRole('button', {
    name: new RegExp(`^${escaped(field.group ?? 'Other')} \\(\\d+\\)$`),
  });
  if (await tab.count()) await tab.click();
  const label = new RegExp(`^${escaped(field.label ?? field.col)}( \\*| \\(key\\))?$`);
  const box = form
    .locator('.field')
    .filter({ has: page.locator(':scope > label', { hasText: label }) })
    .locator('input, select')
    .first();
  if (await box.evaluate((el) => el.tagName === 'SELECT')) {
    const option = await box.locator('option').nth(1).getAttribute('value');
    await box.selectOption(option);
    return option;
  }
  await box.fill(value);
  return value;
}

/** Save or Update: the write is accepted, the panel closes and the list is read again. */
const press = async (page, button, method, name, status) => {
  const [response] = await Promise.all([
    page.waitForResponse((r) => isMaster(r, method, name)),
    page.locator('form.panel').getByRole('button', { name: button, exact: true }).click(),
  ]);
  assert.equal(response.status(), status, `${name}: ${await response.text()}`);
  await page.locator('form.panel').waitFor({ state: 'detached' });
  await says(page, name, button === 'Save' ? 'Record created' : 'Record updated');
};
/** What the screen says stays after the list was read again. */
const says = async (page, name, text) => {
  await page.waitForLoadState('networkidle');
  assert.equal((await page.locator('.msg').allInnerTexts()).join('|'), text, name);
};

export const companyGenericMasterCases = [
  C(
    'generic-masters.create-and-edit',
    'T07',
    'Web master screen over /masters/:name: New posts the form fields, Edit the form fields and keys; both are accepted as they are',
    async (ctx) => {
      const { page } = await ctx.session();
      const created = [];
      const saved = {};
      try {
        for (const name of MASTERS) {
          const { meta } = await openMaster(page, name);
          const fields = meta.formFields ?? meta.requiredColumns.map((col) => ({ col }));
          await page.getByRole('button', { name: '+ New', exact: true }).click();
          const keys = {};
          for (const col of new Set([...meta.keyColumns, ...meta.requiredColumns])) {
            const field = fields.find((f) => f.col === col);
            if (SCOPE.has(col) || !field) continue;
            const value =
              field.type === 'date' || col === 'VCH_DATE'
                ? '2001-01-01'
                : col === 'SR_NO'
                  ? '97'
                  : meta.table === 'MSG_MAST'
                    ? 'Q'
                    : name === 'customers'
                      ? 'Q8'
                      : 'Q7';
            const typed = await fill(page, field, value);
            if (meta.keyColumns.includes(col)) keys[col] = typed;
          }
          created.push({ table: meta.table, keys });
          await press(page, 'Save', 'POST', name, 201);
          const editable = fields.some(
            (f) => !meta.keyColumns.includes(f.col) && f.col !== 'MAIN_USER' && !SCOPE.has(f.col),
          );
          if (name === 'rates' || !editable) {
            saved[name] = 'created';
            continue;
          }
          let row = page.locator('table.grid tbody tr');
          for (const value of Object.values(keys))
            row = row.filter({ has: page.locator('td', { hasText: new RegExp(`^${value}$`) }) });
          await row.first().getByRole('button', { name: 'Edit', exact: true }).click();
          await press(page, 'Update', 'PUT', name, 200);
          saved[name] = 'created and edited';
        }
        const database = {};
        for (const { table, keys } of created) {
          const columns = Object.keys(keys);
          const [{ n }] = await ctx.rows(
            `SELECT count(*)::int n FROM "${table}" WHERE tenant_id=$1${columns
              .map((c, i) => ` AND "${c}"::text LIKE $${i + 2}||'%'`)
              .join('')}`,
            ...Object.values(keys),
          );
          assert.equal(n, 1, table);
          database[table] = n;
        }
        return {
          observation: `${Object.keys(saved).length} master screens saved a record`,
          expected: saved,
          database,
          downstream: { reread: 'each list showed its new record, which was then edited' },
        };
      } finally {
        for (const { table, keys } of created) {
          const columns = Object.keys(keys);
          if (!columns.length && table !== 'E_MAST') continue;
          await ctx.owner.$executeRawUnsafe(
            `DELETE FROM "${table}" WHERE tenant_id=$1${columns
              .map((c, i) => ` AND "${c}"::text LIKE $${i + 2}||'%'`)
              .join('')}`,
            TENANT,
            ...Object.values(keys),
          );
        }
      }
    },
  ),
  C(
    'generic-masters.credential-write-only',
    'T09',
    'Web rule for a stored credential (D37): the screen says one is saved, never its value; a blank box keeps it, a typed one replaces it',
    async (ctx) => {
      const { page } = await ctx.session();
      const stored = async () =>
        (
          await ctx.rows(
            `SELECT "API_KEY" key,"GOLD_CONV"::float conv FROM "DG_GOLD_MAST" WHERE tenant_id=$1 AND "COUNTRY_CODE"='QK'`,
          )
        )[0];
      try {
        await ctx.owner.$executeRawUnsafe(
          `INSERT INTO "DG_GOLD_MAST"(tenant_id,"CO_CODE","COUNTRY_CODE","GOLD_CONV","API_KEY") VALUES ($1,'01','QK',1,'E2E-STORED')`,
          TENANT,
        );
        const { meta, listText } = await openMaster(page, 'gold-rate');
        assert.equal(listText.includes('E2E-STORED'), false);
        const edit = async (values) => {
          await page
            .locator('table.grid tbody tr')
            .filter({ has: page.locator('td', { hasText: /^QK$/ }) })
            .getByRole('button', { name: 'Edit', exact: true })
            .click();
          let box;
          for (const [col, value] of Object.entries(values)) {
            await fill(
              page,
              meta.formFields.find((f) => f.col === col),
              value,
            );
            box = page.locator('form.panel input[type="password"]');
          }
          const seen = {
            boxes: await box.count(),
            hint: await box.getAttribute('placeholder'),
          };
          await press(page, 'Update', 'PUT', 'gold-rate', 200);
          return seen;
        };
        const seen = await edit({ GOLD_CONV: '2' });
        assert.deepEqual(seen, { boxes: 1, hint: 'Saved — leave blank to keep' });
        const kept = await stored();
        assert.deepEqual(kept, { key: 'E2E-STORED', conv: 2 });
        // The list reads the row again after the save; an Edit before that would open the earlier Gold Conv.
        await page
          .locator('table.grid tbody tr')
          .filter({ has: page.locator('td', { hasText: /^QK$/ }) })
          .filter({ has: page.locator('td', { hasText: /^2(\.0+)?$/ }) })
          .waitFor();
        await edit({ API_KEY: 'E2E-REPLACED' });
        const replaced = await stored();
        assert.deepEqual(replaced, { key: 'E2E-REPLACED', conv: 2 });
        await openMaster(page, 'gold-rate');
        assert.equal((await page.locator('main').innerText()).includes('E2E-REPLACED'), false);
        // The page answers the harness's dialog with Yes; the message of a delete stays too.
        const [removed] = await Promise.all([
          page.waitForResponse((r) => isMaster(r, 'DELETE', 'gold-rate')),
          page
            .locator('table.grid tbody tr')
            .filter({ has: page.locator('td', { hasText: /^QK$/ }) })
            .getByRole('button', { name: /^(Delete|Del|×)$/ })
            .click(),
        ]);
        assert.equal(removed.status(), 200, await removed.text());
        await says(page, 'gold-rate', 'Deleted');
        return {
          observation: `the Api Key box was empty with "${seen.hint}"; a blank save kept the key, a typed one replaced it`,
          expected: seen,
          database: { keptOnBlank: true, replacedWhenTyped: true },
          downstream: { reopened: 'the list shows no key' },
        };
      } finally {
        await ctx.owner.$executeRawUnsafe(
          `DELETE FROM "DG_GOLD_MAST" WHERE tenant_id=$1 AND "COUNTRY_CODE"='QK'`,
          TENANT,
        );
      }
    },
  ),
  {
    ...C(
      'generic-masters.refused-value-in-plain-words',
      'T09',
      'Web rule: a value the database does not take is refused with what to correct, and the entry stays on the screen',
      async (ctx) => {
        const { page } = await ctx.session();
        const { meta } = await openMaster(page, 'gold-rate');
        await page.getByRole('button', { name: '+ New', exact: true }).click();
        const code = 'QK-LONGER-THAN-THE-COLUMN-HOLDS-'.repeat(8);
        for (const col of new Set([...meta.keyColumns, ...meta.requiredColumns])) {
          const field = meta.formFields.find((f) => f.col === col);
          if (field && !SCOPE.has(col)) await fill(page, field, code);
        }
        const [response] = await Promise.all([
          page.waitForResponse((r) => isMaster(r, 'POST', 'gold-rate')),
          page.locator('form.panel').getByRole('button', { name: 'Save', exact: true }).click(),
        ]);
        const answer = await response.json();
        assert.equal(response.status(), 400, JSON.stringify(answer));
        assert.match(answer.detail, /^A value is too long for its field.* Nothing was saved\.$/);
        assert.equal(answer.message, answer.detail);
        await page.getByText(answer.detail, { exact: true }).waitFor();
        assert.equal(await page.locator('form.panel').isVisible(), true);
        const [{ n }] = await ctx.rows(
          `SELECT count(*)::int n FROM "DG_GOLD_MAST" WHERE tenant_id=$1 AND "COUNTRY_CODE" LIKE 'QK%'`,
        );
        assert.equal(n, 0);
        return {
          observation: `the screen says "${answer.detail}" and keeps the entry`,
          expected: { status: 400, saved: 0 },
          database: { saved: n },
        };
      },
    ),
    kind: 'refusal',
    requiredEvidence: ['browser', 'expected', 'database'],
  },
];
