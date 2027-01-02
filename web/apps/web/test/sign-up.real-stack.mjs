/**
 * A shop makes itself (Phase B, S2; APP_MODE=saas, SIGNUP_MODE=open).
 *
 *   node scripts/parity-test-env.mjs -- node apps/web/test/sign-up.real-stack.mjs
 *
 * Somebody opens the public page, creates a shop, enters the rate of the day and saves the first bill, without anybody
 * preparing anything. A mistake on the page is named at its box and keeps what was typed; a second shop with the same user
 * name is offered a free one and sees nothing of the first.
 */
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { businessTimeZone } from './features/fixtures/businessClock.mjs';
import { assertPortsFree, realStackTarget } from './real-stack-target.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const artifacts = resolve(root, 'test-results/sign-up-real-stack');
rmSync(artifacts, { recursive: true, force: true });
mkdirSync(artifacts, { recursive: true });
const apiRequire = createRequire(new URL('../../api/package.json', import.meta.url));
const { PrismaClient } = apiRequire('@datacare/db');
const { buildApp } = await import('../../api/dist/app.js');
const IS_WIN = process.platform === 'win32';
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

const target = realStackTarget(root);
const env = { ...process.env, APP_MODE: 'saas', SIGNUP_MODE: 'open', API_ORIGIN: target.apiOrigin };
process.env.APP_MODE = 'saas'; // the password rule of the API in this process
const owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
const runtime = new PrismaClient();
await assertPortsFree(target);
const app = await buildApp({
  prisma: runtime,
  secret: randomBytes(32).toString('hex'),
  mode: 'saas',
  signUp: 'open',
  allowTenantHeader: false,
});
await app.listen({ port: target.apiPort, host: '127.0.0.1' });
let log = '';
const web = spawn(
  'pnpm',
  // prettier-ignore
  ['--filter', '@datacare/web', 'exec', 'next', 'start', '-p', String(target.webPort), '-H', '127.0.0.1'],
  { cwd: root, env, detached: !IS_WIN, shell: IS_WIN, stdio: ['ignore', 'pipe', 'pipe'] },
);
web.stdout.on('data', (chunk) => (log += chunk));
web.stderr.on('data', (chunk) => (log += chunk));
const stopWeb = () => {
  if (IS_WIN) spawnSync('taskkill', ['/pid', String(web.pid), '/t', '/f']);
  else process.kill(-web.pid);
};

let browser;
let last;
try {
  let ready = false;
  for (let attempt = 0; attempt < 120 && !ready; attempt++) {
    assert.equal(web.exitCode, null, `Next exited: ${log}`);
    ready = await fetch(`${target.webOrigin}/login`).then(
      (answer) => answer.ok,
      () => false,
    );
    if (!ready) await wait(250);
  }
  assert(ready, 'Next did not answer');
  browser = await chromium.launch({ headless: true });
  const open = async (size = { width: 1366, height: 768 }) => {
    const context = await browser.newContext({
      baseURL: target.webOrigin,
      viewport: size,
      timezoneId: businessTimeZone(),
    });
    const page = await context.newPage();
    last = page;
    page.on('dialog', (dialog) => void dialog.accept());
    return page;
  };
  const shot = (page, name) =>
    page.screenshot({ path: resolve(artifacts, `${name}.png`), fullPage: true });
  const box = (page, name) => page.locator(`#signup-${name}`);
  const send = (page) => page.getByRole('button', { name: 'Create the shop' }).click();
  const fill = async (page, shop, user) => {
    await box(page, 'shopName').fill(shop);
    await page.waitForFunction(
      () => document.querySelector('#signup-stateCode').options.length > 30,
    );
    await box(page, 'stateCode').selectOption('27');
    await box(page, 'loginName').fill(user);
    await box(page, 'password').fill('amber-Ring-42');
    await box(page, 'mobile').fill('98250 12345');
    await box(page, 'terms').check();
  };

  // --- an answer without the years and states is one that did not come
  const empty = await open();
  await empty.route('**/api/signup', (route) => route.fulfill({ json: { mode: 'open' } }));
  await empty.goto('/signup');
  await empty
    .getByText('The page could not be loaded. Please open it again.', { exact: true })
    .waitFor();
  assert.ok(await empty.getByRole('button', { name: 'Create the shop' }).isDisabled());
  await empty.close();

  // --- from the public page to the shop
  const page = await open();
  await page.goto('/');
  await page.getByRole('link', { name: 'Create your shop' }).first().click();
  await page.waitForURL('**/signup');
  await page.waitForFunction(
    () => document.querySelector('#signup-stateCode')?.options.length > 30,
  );
  await shot(page, '1-page');
  await send(page);
  assert.equal(await page.getByRole('alert').first().innerText(), 'Enter the name of your shop.');
  assert.equal(await page.evaluate(() => document.activeElement.name), 'shopName');

  // The password can be looked at; the button sends nothing and leaves what was typed.
  await box(page, 'password').fill('amber-Ring');
  await page.keyboard.press('Tab');
  const look = page.getByRole('button', { name: 'Show password' });
  for (const [type, pressed] of [
    ['text', 'true'],
    ['password', 'false'],
  ]) {
    await page.keyboard.press('Space');
    assert.equal(await box(page, 'password').getAttribute('type'), type);
    assert.equal(await look.getAttribute('aria-pressed'), pressed);
  }
  assert.equal(await box(page, 'password').inputValue(), 'amber-Ring');

  await fill(page, 'Lotus Jewels', 'lotus');
  await box(page, 'gstin').fill('24AAPFU0939F1ZV');
  await send(page);
  await page.getByText('This GSTIN is not right.', { exact: false }).waitFor();
  assert.equal(await page.evaluate(() => document.activeElement.name), 'gstin');
  await shot(page, '2-mistake');
  assert.equal(await box(page, 'shopName').inputValue(), 'Lotus Jewels', 'what was typed stays');
  await box(page, 'gstin').fill('27aapfu0939f1zv');
  await send(page);
  await page.getByRole('heading', { name: 'Lotus Jewels is ready' }).waitFor();
  await shot(page, '3-ready');
  // G503 (WALK): "Add your address" opens the shop's own company, not a new one.
  assert.equal(
    await page.getByRole('link', { name: 'Add your address' }).getAttribute('href'),
    '/masters/companies?open=current',
  );

  // --- the rate of the day, then the first bill
  await page.getByRole('link', { name: 'Enter today’s rate' }).click();
  await page.waitForURL('**/txn/daily-rate**');
  await page.getByRole('heading', { name: 'Rate Master' }).waitFor();
  await page.waitForLoadState('networkidle');
  const gold = page.getByLabel('Gold Rate 10gm');
  await gold.fill('60000');
  await gold.press('Enter');
  const silver = page.getByLabel('Silver Rate 1Kg');
  await silver.fill('72000');
  await silver.press('Enter');
  await page.waitForTimeout(500);
  await shot(page, '4-rate');
  const [rate] = await Promise.all([
    page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname.startsWith('/api/daily-rate') && r.request().method() !== 'GET',
    ),
    page.getByRole('button', { name: 'Save', exact: true }).click(),
  ]);
  assert.ok(rate.ok(), await rate.text());
  await page.goto('/txn/sales');
  await page.getByRole('heading', { name: 'Sales', exact: true }).waitFor();
  // Two books for sales, Estimate and Sales: the program asks which one.
  await page.getByRole('dialog').getByText('Sales', { exact: true }).dblclick();
  await page.waitForFunction(
    () => document.querySelector('select[aria-label="Configured book"]')?.value === 'SL',
  );
  await page.waitForFunction(
    () => (document.querySelector('select[aria-label="Tax"]')?.options.length ?? 0) > 1,
  );
  await page.waitForLoadState('networkidle');
  await shot(page, '5-sales');
  const cell = (column) =>
    page.locator(`[data-grid-row="0"][data-grid-column="${column}"] input`).first();
  // Typed as at the counter: the item brings its rate from the rate of the day.
  await cell(0).fill('999');
  await cell(0).press('Enter');
  await page.waitForFunction(
    () =>
      Number(document.querySelector('[data-grid-row="0"][data-grid-column="6"] input')?.value) > 0,
  );
  const ofTheDay = Number(await cell(6).inputValue());
  assert.ok([6000, 60000].includes(ofTheDay), `the rate of the day, not ${ofTheDay}`);
  for (const [column, value] of [
    [2, '1'],
    [3, '2'],
    [4, '2'],
  ])
    await cell(column).fill(value);
  const [saved] = await Promise.all([
    page.waitForResponse(
      (r) => new URL(r.url()).pathname === '/api/sales' && r.request().method() === 'POST',
    ),
    page.getByRole('button', { name: 'Save', exact: true }).click(),
  ]);
  assert.ok(saved.ok(), await saved.text());
  await shot(page, '6-saved');
  const [{ tenant }] = await owner.$queryRawUnsafe(
    `SELECT tenant_id AS tenant FROM platform.login WHERE login='lotus'`,
  );
  const [books] = await owner.$queryRawUnsafe(
    `SELECT sum(coalesce("DR_AMT",0))::float AS dr,sum(coalesce("CR_AMT",0))::float AS cr FROM "AC_DATA" WHERE tenant_id=$1`,
    tenant,
  );
  assert.ok(books.dr >= 12000 && Math.abs(books.dr - books.cr) < 0.005, JSON.stringify(books));

  // --- a second shop on a phone: the name is taken, a free one is offered, and nothing of the first shop is seen
  const phone = await open({ width: 390, height: 844 });
  await phone.goto('/signup');
  await fill(phone, 'Kesar Gold', 'LOTUS');
  await send(phone);
  const taken = phone.getByText(/is already taken\. \w+ is free\./);
  await taken.waitFor();
  const free = /taken\. (\w+) is free/.exec(await taken.innerText())[1];
  await shot(phone, '7-phone-taken');
  assert.equal(
    await phone.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
    0,
    'the page fits a phone',
  );
  await box(phone, 'loginName').fill(free);
  await send(phone);
  await phone.getByRole('heading', { name: 'Kesar Gold is ready' }).waitFor();
  const companies = await (await phone.request.get('/api/context/companies')).json();
  assert.deepEqual(
    companies.map((company) => company.CO_NAME),
    ['KESAR GOLD'],
  );

  // --- S6: a shop set to another state by hand. One line says it, and nothing else of the shop is open but the backup
  const setState = (state) =>
    owner.$executeRawUnsafe(`UPDATE platform.shop SET status=$2 WHERE tenant_id=$1`, tenant, state);
  const line = page.getByTestId('shop-state');
  await page.goto('/dashboard');
  await page.locator('nav.sidebar a').first().waitFor();
  assert.equal(await line.count(), 0, 'no line in a shop where everything is open');
  await setState('read_only');
  await page.reload();
  await line.getByText('can only be read now').waitFor();
  assert.ok((await page.locator('nav.sidebar a').count()) > 20, 'the whole menu');
  await shot(page, '8-read-only');
  await setState('suspended');
  await page.reload();
  await line.getByText('This shop is paused').waitFor();
  assert.deepEqual(await page.locator('nav.sidebar a').allInnerTexts(), ['Data Backup']);
  await shot(page, '9-paused');
  await page.goto('/txn/sales');
  await line.waitFor();
  assert.equal(await page.locator('main.content form, main.content table').count(), 0);
  await line.getByRole('link', { name: 'Data Backup' }).click();
  await page.waitForURL('**/backup');
  const asked = await page.request.get('/api/backup?coCode=01');
  assert.equal(asked.status(), 200, 'the backup of a paused shop');
  await page
    .getByRole('button', { name: /select|browse|\.\.\./i })
    .first()
    .waitFor();
  await shot(page, '10-paused-backup');
  await setState('active');
  await page.goto('/dashboard');
  await page.locator('nav.sidebar a').nth(20).waitFor();
  assert.equal(await line.count(), 0);
  console.log('SIGN_UP_REAL_STACK: PASS');
} catch (error) {
  await last
    ?.screenshot({ path: resolve(artifacts, 'failed.png'), fullPage: true })
    .catch(() => {});
  throw error;
} finally {
  await browser?.close();
  stopWeb();
  await app.close();
  await runtime.$disconnect();
  await owner.$disconnect();
}
