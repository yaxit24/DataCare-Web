// Web driver (Playwright Chromium, 1366x768). Usage:
//   node web.mjs login                       log in (company 01, admin, password from secrets/web-login.txt) and save session
//   node web.mjs shot <route> <name>         open route with the saved session, screenshot -> evidence/web/<name>.png
// Testers: copy this file into your lane folder and extend it with per-scenario keyboard steps.
import { createRequire } from 'node:module';
import { readFileSync, mkdirSync } from 'node:fs';
const require = createRequire('C:/Users/DELL/datacare-web/web/apps/web/package.json');
const { chromium } = require('playwright');
const BASE = 'http://localhost:4001';
const LAB = 'C:/Users/DELL/datacare-lab';
const STATE = `${LAB}/secrets/web-session.json`;
const EV = `${LAB}/evidence/web`; mkdirSync(EV, { recursive: true });
const [cmd, a, b] = process.argv.slice(2);
const browser = await chromium.launch({ headless: process.env.HEADED !== '1' });
const vp = { viewport: { width: 1366, height: 768 } };
if (cmd === 'login') {
  const ctx = await browser.newContext(vp); const page = await ctx.newPage();
  await page.goto(`${BASE}/login`);
  await page.getByLabel('Company Code').fill('01');
  await page.getByLabel('User').fill('admin');
  await page.getByLabel('Password').fill(readFileSync(`${LAB}/secrets/web-login.txt`, 'utf8').trim());
  await page.keyboard.press('Enter');
  await page.waitForLoadState('networkidle'); await page.waitForTimeout(1500);
  if (page.url().includes('/select')) { await page.getByRole('button', { name: 'Open' }).click(); await page.waitForLoadState('networkidle'); await page.waitForTimeout(2000); }
  console.log('after login:', page.url());
  await page.screenshot({ path: `${EV}/00-after-login.png` });
  await ctx.storageState({ path: STATE });
} else if (cmd === 'shot') {
  const ctx = await browser.newContext({ ...vp, storageState: STATE }); const page = await ctx.newPage();
  const errors = []; page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  await page.goto(`${BASE}/${a.replace(/^\/+/, '')}`); await page.waitForLoadState('networkidle'); await page.waitForTimeout(1000);
  await page.screenshot({ path: `${EV}/${b}.png` });
  const focus = await page.evaluate(() => { const e = document.activeElement; return e ? `${e.tagName} ${e.getAttribute('aria-label') || e.getAttribute('name') || e.id || ''}` : null; });
  console.log(JSON.stringify({ url: page.url(), focus, overflowX: await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), consoleErrors: errors.slice(0, 5) }));
}
await browser.close();
