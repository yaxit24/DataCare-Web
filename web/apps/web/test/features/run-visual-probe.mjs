/**
 * Visual probe (orchestration/LITE-FINISH-PLAN.md §12): opens each of the 49 Lite menus (lib/liteMenus.ts) at the
 * desktop's 1366x768 as the seeded admin and records load time, console/page errors, failed API calls, horizontal
 * overflow, controls past the right edge and the initially focused element, with a screenshot per screen.
 *
 *   env PROBE_OUT=<dir outside the repo> PARITY_TEST_PORT=.. PARITY_TEST_PROJECT=.. PARITY_API_PORT=.. PARITY_WEB_PORT=.. \
 *     node scripts/parity-test-env.mjs -- node apps/web/test/features/run-visual-probe.mjs
 *
 * Writes PROBE_OUT/probe.json and PNGs. It reports; it does not fail. Build the web app for PARITY_API_PORT first.
 */
import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  SECOND_TENANT,
  TENANT,
  resetSavedLogins,
  startStack,
  stopStack,
  wipeTenants,
  authenticatedContext,
} from './harness.mjs';
import { seedCatalogue, USERS } from './fixtures/catalogue.mjs';
const liteSrc = readFileSync(new URL('../../lib/liteMenus.ts', import.meta.url), 'utf8');
const menuRoutes = () =>
  [...liteSrc.matchAll(/\['([^']+)', '([^']+)', '([^']+)', '[^']+'\]/g)].map((m) => ({
    group: m[1],
    label: m[2],
    route: m[3],
  }));

// U01: the probe is a Lite pass; set FEATURE_E2E_EDITION to probe another edition.
process.env.FEATURE_E2E_EDITION ??= 'L';
const out = process.env.PROBE_OUT;
mkdirSync(out, { recursive: true });
const password = `Prb-${randomBytes(12).toString('hex')}!`;
process.env.FEATURE_E2E_PASSWORD = password;
let stack;
const rows = [];
try {
  stack = await startStack({ artifacts: out });
  await wipeTenants(stack.owner, [TENANT, SECOND_TENANT]);
  await seedCatalogue(stack, { password });
  resetSavedLogins();
  const ctx = await authenticatedContext(stack, { user: USERS.admin.user, password });
  await ctx.close();
  const base = await authenticatedContext(stack, { user: USERS.admin.user, password });
  const state = await base.storageState();
  await base.close();
  // U01: a Lite tenant's sidebar holds exactly the Lite menus. One of them, Data Import, is listed only after Ctrl+O, as
  // on the desktop (NavItem.hiddenUntilCtrlO, U276): one less before it, all of them after it.
  {
    const context = await stack.browser.newContext({
      baseURL: stack.target.webOrigin,
      viewport: { width: 1366, height: 768 },
      storageState: state,
    });
    const page = await context.newPage();
    await page.goto('/', { waitUntil: 'networkidle', timeout: 30000 }).catch(() => {});
    const sidebar = page.locator('nav.sidebar a');
    const all = menuRoutes().length;
    const links = await sidebar.count();
    const expected = all - (liteSrc.match(/hiddenUntilCtrlO: true/g) ?? []).length;
    await page.keyboard.press('Control+o');
    await sidebar
      .nth(all - 1)
      .waitFor({ timeout: 5000 })
      .catch(() => {});
    const afterCtrlO = await sidebar.count();
    const right = links === expected && afterCtrlO === all;
    console.log(
      `SIDEBAR_LINKS ${links} expected ${expected}, after Ctrl+O ${afterCtrlO} expected ${all}${right ? '' : ' MISMATCH'}`,
    );
    writeFileSync(
      resolve(out, 'sidebar.json'),
      JSON.stringify({ links, expected, afterCtrlO, all }),
    );
    await context.close();
  }
  for (const [i, m] of menuRoutes().entries()) {
    const context = await stack.browser.newContext({
      baseURL: stack.target.webOrigin,
      viewport: { width: 1366, height: 768 },
      storageState: state,
    });
    const page = await context.newPage();
    const errors = [],
      failed = [];
    page.on('pageerror', (e) => errors.push('pageerror: ' + String(e.message).slice(0, 200)));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text().slice(0, 200));
    });
    page.on('response', (r) => {
      const u = new URL(r.url());
      if (u.pathname.startsWith('/api') && r.status() >= 400)
        failed.push(`${r.request().method()} ${u.pathname} ${r.status()}`);
    });
    const t0 = Date.now();
    let loadMs = null,
      note = '';
    try {
      await page.goto(m.route, { waitUntil: 'networkidle', timeout: 30000 });
      loadMs = Date.now() - t0;
      await page.waitForTimeout(300);
    } catch (e) {
      note = 'load: ' + String(e.message).slice(0, 120);
    }
    const probe = await page
      .evaluate(() => {
        const de = document.documentElement;
        const main = document.querySelector('main') || document.body;
        const vw = window.innerWidth;
        const ctrls = [...main.querySelectorAll('input,select,textarea,button')].filter(
          (el) => el.offsetParent !== null,
        );
        const clipped = ctrls.filter((el) => {
          const r = el.getBoundingClientRect();
          return r.right > vw + 1 || r.left < -1;
        }).length;
        const heading = (main.querySelector('h1,h2')?.textContent || '').trim().slice(0, 60);
        const active = document.activeElement;
        const content = document.querySelector('main.content') || main;
        const saves = [...main.querySelectorAll('button')]
          .filter((b) => b.offsetParent !== null || getComputedStyle(b).position === 'fixed')
          .map((b) => (b.textContent || '').trim())
          .filter((t) => /^(Save|Update|Load Opening)/.test(t));
        return {
          vScroll: Math.max(0, content.scrollHeight - content.clientHeight),
          saves,
          mnemonics: [...main.querySelectorAll('[data-mnemonic]')].map((b) =>
            b.getAttribute('data-mnemonic'),
          ),
          hOverflow: Math.max(0, de.scrollWidth - vw),
          pageHeight: de.scrollHeight,
          controls: ctrls.length,
          clipped,
          heading,
          focus:
            active && active !== document.body
              ? `${active.tagName.toLowerCase()}${active.getAttribute('name') ? '[' + active.getAttribute('name') + ']' : ''}`
              : 'body',
          path: location.pathname,
          bodyText: (main.innerText || '').trim().length,
        };
      })
      .catch((e) => ({ error: String(e.message).slice(0, 100) }));
    const shot = `${String(i).padStart(2, '0')}-${m.route.replace(/[^a-z0-9]+/gi, '_')}.png`;
    await page.screenshot({ path: resolve(out, shot), fullPage: false }).catch(() => {});
    rows.push({
      route: m.route,
      label: m.label,
      group: m.group,
      loadMs,
      note,
      errors: [...new Set(errors)],
      failed: [...new Set(failed)],
      ...probe,
      shot,
    });
    await context.close();
  }
  writeFileSync(resolve(out, 'probe.json'), JSON.stringify(rows, null, 1));
  console.log('PROBE_DONE ' + rows.length);
} finally {
  if (stack) await wipeTenants(stack.owner, [TENANT, SECOND_TENANT]).catch(() => {});
  await stopStack(stack);
}
process.exit(0);
