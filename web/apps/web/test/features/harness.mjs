import assert from 'node:assert/strict';
import { trackLookups } from './answered.mjs';
import { createHash, randomBytes } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { assertPortsFree, realStackTarget } from '../real-stack-target.mjs';
import { IS_WIN, PYTHON, killTree } from '../../../../scripts/proc.mjs';
import { businessTimeZone, businessToday } from './fixtures/businessClock.mjs';
import { assertionCalls, countAssertions, weakness } from './caseChecks.mjs';

/**
 * Feature E2E harness (docs/handbook/web/testing.md §4a).
 *
 * One process boots the real stack once — disposable PostgreSQL from scripts/parity-test-env.mjs, the real
 * Fastify app in-process as the non-owner `app_user` under forced RLS, and the production Next build — and then
 * runs every case of every selected feature module through Chromium. No request is intercepted or mocked; the
 * harness counts route registrations and fails the run if any appear.
 *
 * A case is one row of a module's frozen matrix (.kiro/skills/datacare-feature-browser-validation evidence
 * contract). Each case gets a fresh browser context (its own session cookie), its own screenshots, a log of the
 * API requests the page made, and the console/page errors. The case function returns evidence objects (the
 * independently computed expectation, the database observation, the downstream observation, any output bytes),
 * which the harness writes and hashes. A thrown assertion is a failed case; the run continues to the next case.
 */

const here = dirname(fileURLToPath(import.meta.url));
export const webRoot = resolve(here, '../../../..');
const repoRoot = resolve(webRoot, '..');
const apiRequire = createRequire(new URL('../../../api/package.json', import.meta.url));
const { PrismaClient } = apiRequire('@datacare/db');

export const TENANT = 'feature-e2e';
export const SECOND_TENANT = 'feature-e2e-sentinel';

const sha256 = (data) => createHash('sha256').update(data).digest('hex');
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
/**
 * The longest one case may take; the longest in CI takes under three minutes. Without a limit a step that waits for ever
 * ended in a cancelled job that did not say where it stood. Every box of a voucher screen (E9_FULL) takes longer.
 */
const CASE_LIMIT_MS = process.env.E9_FULL ? 0 : 6 * 60 * 1000;
/** `work`, or a failure after `ms`; 0 is no limit. */
export async function within(ms, work, message) {
  if (!ms) return work;
  let timer;
  const late = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  });
  try {
    return await Promise.race([work, late]);
  } finally {
    clearTimeout(timer);
  }
}

/** SHA-256 of the exact source bytes a run depends on, so a run record names the inputs it tested. */
function inputsHash(files) {
  const hash = createHash('sha256');
  for (const file of files.sort()) {
    hash.update(file);
    hash.update(readFileSync(resolve(repoRoot, file)));
  }
  return hash.digest('hex');
}

function gitHead() {
  const out = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: repoRoot, encoding: 'utf8' });
  const sha = out.stdout.trim().toLowerCase();
  assert.match(sha, /^[0-9a-f]{40}$/, 'feature E2E needs a git checkout to name its candidate');
  return sha;
}

function dirtyPatchHash() {
  const out = spawnSync('git', ['diff', 'HEAD'], { cwd: repoRoot, encoding: 'utf8' });
  return out.stdout ? sha256(out.stdout) : null;
}

/**
 * The cases' clock (fixtures/businessClock.mjs) must be the API's: the same zone, and the same day at the instants
 * around midnight in India and at the turn of the fiscal year, so a case's "today" is the day the API and the browser
 * see. The API in this process reads the same environment.
 */
function assertCasesReadTheApiClock(api) {
  assert.equal(businessTimeZone(), api.businessTimeZone(), 'the cases read the API business zone');
  for (const instant of [
    '2026-12-01T18:29:59.999Z',
    '2026-12-01T18:52:00.000Z',
    '2027-03-31T18:30:00.000Z',
    '2027-04-01T05:00:00.000Z',
  ])
    assert.equal(
      businessToday(new Date(instant)),
      api.businessToday(new Date(instant)),
      `the cases and the API agree on the business day at ${instant}`,
    );
}

/** What reached the API: the last requests, when each came and how it ended, for a browser that waits without an answer. */
function watchServer(server) {
  const served = [];
  server.on('request', (req, res) => {
    const entry = { method: req.method, path: req.url.split('?')[0], at: Date.now(), end: 'open' };
    served.push(entry);
    if (served.length > 200) served.shift();
    res.on('finish', () => (entry.end = `${res.statusCode} after ${Date.now() - entry.at} ms`));
    res.on('close', () => {
      if (entry.end === 'open') entry.end = `closed unanswered after ${Date.now() - entry.at} ms`;
    });
  });
  return served;
}

/** Start the stack. Returns the handles every module and case uses. */
export async function startStack({ artifacts }) {
  mkdirSync(artifacts, { recursive: true });
  const target = realStackTarget(webRoot);
  const owner = new PrismaClient({
    datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } },
  });
  const runtime = new PrismaClient();
  const role = await runtime.$queryRawUnsafe(
    `SELECT rolsuper,rolbypassrls FROM pg_roles WHERE rolname=current_user`,
  );
  assert.deepEqual(role, [{ rolsuper: false, rolbypassrls: false }], 'runtime must be app_user');

  const { buildApp } = await import('../../../api/dist/app.js');
  const { hashPassword } = await import('../../../api/dist/modules/auth/password.js');
  const { seedCompany } = await import('../../../api/dist/modules/ops/seedCompany.js');
  assertCasesReadTheApiClock(await import('../../../api/dist/modules/shared/businessClock.js'));

  // U01: FEATURE_E2E_EDITION=L runs the stack as a Lite tenant (sidebar = the 49 Lite menus; routes of a higher edition
  // are refused, as in production). Unset = no edition gate, every edition's suites run (the default for CI).
  const editionCode = process.env.FEATURE_E2E_EDITION?.trim().toUpperCase();
  if (editionCode && !'LBSUPAE'.includes(editionCode)) {
    throw new Error(`FEATURE_E2E_EDITION must be one of L, B, S, U, P, A, E (got ${editionCode})`);
  }
  const app = await buildApp({
    ...(editionCode ? { edition: { code: editionCode, beta: false } } : {}),
    // As a shop of the service: every Lite screen must do with the forms of the Lite menus.
    menusOnly: editionCode === 'L',
    prisma: runtime,
    secret: randomBytes(32).toString('hex'),
    secureCookies: false,
    defaultTenantId: TENANT,
    allowTenantHeader: false,
  });
  await assertPortsFree(target);
  const served = watchServer(app.server);
  await app.listen({ port: target.apiPort, host: '127.0.0.1' });

  let serverLog = '';
  const server = spawn(
    'pnpm',
    [
      '--filter',
      '@datacare/web',
      'exec',
      'next',
      'start',
      '-p',
      String(target.webPort),
      '-H',
      '127.0.0.1',
    ],
    {
      cwd: webRoot,
      env: { ...process.env, API_ORIGIN: target.apiOrigin },
      detached: !IS_WIN,
      shell: IS_WIN,
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  server.stdout.on('data', (chunk) => (serverLog += chunk));
  server.stderr.on('data', (chunk) => (serverLog += chunk));
  let ready = false;
  for (let attempt = 0; attempt < 120 && !ready; attempt++) {
    if (server.exitCode != null) throw new Error(`Next exited: ${serverLog}`);
    try {
      ready = (await fetch(`${target.webOrigin}/login`)).ok;
    } catch {
      /* not listening yet */
    }
    if (!ready) await wait(250);
  }
  assert(ready, 'Next startup timed out');

  const browser = await chromium.launch({ headless: true });
  // The browser runs in the business time zone, as the shop's PC does, so a screen's "today" (lib/localDate.ts) is the
  // API's business day (shared/businessClock.ts, B37/B41), whatever zone this machine is in; the processes keep TZ=UTC
  // (parity-test-env.mjs), as a production server does. Following the process zone instead dated the screens'
  // vouchers on the UTC day, a day before the API's own defaults from 00:00 to 05:30 IST (CI on 2 Dec 2026, 00:22
  // IST). The cases read the same day from fixtures/businessClock.mjs. A caller's own timezoneId still wins.
  const browserTimeZone = businessTimeZone();
  const newContext = browser.newContext.bind(browser);
  // U498: FEATURE_E2E_LATE_MS makes every answer to a GET that late in every case (a run by hand; CI leaves it off).
  const lateMs = Number(process.env.FEATURE_E2E_LATE_MS ?? 0);
  browser.newContext = async (options = {}) => {
    const context = await newContext({ timezoneId: browserTimeZone, ...options });
    trackLookups(context);
    if (lateMs)
      await context.route(
        (url) => url.pathname.startsWith('/api/'),
        async (route) => {
          if (route.request().method() === 'GET')
            await new Promise((done) => setTimeout(done, lateMs));
          await route.fallback().catch(() => {});
        },
      );
    return context;
  };
  return {
    target,
    owner,
    runtime,
    app,
    server,
    served,
    browser,
    artifacts,
    hashPassword,
    seedCompany,
    candidate: gitHead(),
    dirtyPatch: dirtyPatchHash(),
  };
}

export async function stopStack(stack) {
  await stack?.browser?.close().catch(() => {});
  if (stack?.server?.pid) {
    killTree(stack.server);
  }
  await stack?.app?.close().catch(() => {});
  await stack?.runtime?.$disconnect().catch(() => {});
  await stack?.owner?.$disconnect().catch(() => {});
}

/** Delete every tenant-scoped row of the given tenants (fixture reset between modules). */
export async function wipeTenants(owner, tenants) {
  const tables = await owner.$queryRawUnsafe(
    `SELECT DISTINCT table_name FROM information_schema.columns
      WHERE table_schema='public' AND column_name='tenant_id'`,
  );
  for (const { table_name } of tables)
    await owner.$executeRawUnsafe(
      `DELETE FROM "${table_name}" WHERE tenant_id = ANY($1::text[])`,
      tenants,
    );
}

/**
 * Saved authenticated browser state, one per login slot.
 *
 * `/auth/login` is limited to 10 per minute (app.ts:500), which is a security control and stays on. A case
 * therefore does not log in on its own: the first case that needs a slot performs one real login through the
 * login and Open Company screens, and every later context for that slot starts from the cookies it produced.
 * A slot is `user` or `user#n`; two slots for the same user are two independent server sessions, which the
 * two-operator (T12) cases need.
 */
const savedLogins = new Map();
/**
 * Refresh tokens rotate and are single-use: replaying one revokes the session (session.ts 'refresh-reused').
 * A saved state is therefore only reused while its access cookie (15 min, app.ts:115) is comfortably valid, so
 * no case ever needs to refresh. After 10 minutes the slot logs in again. A run can still exceed the 10/minute
 * limit (the usersRights cases sign in often on purpose), so the helper waits out a 429 as a person would.
 */
const SAVED_LOGIN_MAX_AGE_MS = 10 * 60 * 1000;

async function savedLogin(stack, { user, password, slot, location, year }) {
  // A session that opens the company in another financial year is its own login: the year is part of the key.
  const key = `${slot ?? (location ? `${user}@${location}` : user)}${year ? `@year:${year}` : ''}`;
  const saved = savedLogins.get(key);
  if (saved && Date.now() - saved.at < SAVED_LOGIN_MAX_AGE_MS) return saved.state;
  const context = await stack.browser.newContext({ baseURL: stack.target.webOrigin });
  const page = await context.newPage();
  const requests = [];
  page.on('response', (response) => {
    const url = new URL(response.url());
    if (url.pathname.startsWith('/api/'))
      requests.push({
        method: response.request().method(),
        path: url.pathname,
        status: response.status(),
      });
  });
  try {
    await page.goto('/login');
    await page.getByLabel('User', { exact: true }).fill(user);
    await page.getByLabel('Password', { exact: true }).fill(password);
    // The server limits sign-ins and states when to try again (retry-after). The helper obeys it, at most twice,
    // as a person would; this is not a retry around a flaky product. Anything else behaves as before.
    for (let attempt = 0; ; attempt++) {
      const loginResponse = page
        .waitForResponse(
          (response) =>
            response.request().method() === 'POST' &&
            new URL(response.url()).pathname === '/api/auth/login',
          { timeout: 20_000 },
        )
        .catch(() => null);
      await page.getByRole('button', { name: 'Sign In', exact: true }).click();
      const response = await loginResponse;
      if (response?.status() !== 429 || attempt >= 2) break;
      const retryAfter = Number.parseInt(response.headers()['retry-after'] ?? '', 10);
      const waitSeconds = Number.isFinite(retryAfter) ? Math.min(retryAfter + 1, 75) : 61;
      await new Promise((resolve) => setTimeout(resolve, waitSeconds * 1000));
      await page.getByLabel('User', { exact: true }).fill(user);
      await page.getByLabel('Password', { exact: true }).fill(password);
    }
    await page
      .getByRole('heading', { name: 'Open Company', exact: true })
      .waitFor({ timeout: 20_000 });
    // A session at another location signs in through the real Open Company selector, never by editing a request.
    if (location) {
      await page.locator('#context-location').selectOption(location);
      assert.equal(await page.locator('#context-location').inputValue(), location);
    }
    // Likewise a session that works in another financial year picks it on the real Open Company screen
    // (select/page.tsx #context-year, the desktop's year selector), never by editing a request.
    if (year) {
      await page.locator('#context-year').selectOption(year);
      assert.equal(await page.locator('#context-year').inputValue(), year);
    }
    await page.getByRole('button', { name: 'Open', exact: true }).click();
    await page.waitForURL('**/dashboard', { timeout: 20_000 });
  } catch (error) {
    const message = await page
      .locator('[role=alert], .msg.err')
      .allInnerTexts()
      .catch(() => []);
    await context.close();
    throw new Error(
      `login as ${user} stalled: ${String(error?.message ?? error).split('\n')[0]}; ` +
        `api ${JSON.stringify(requests.slice(-8))}; screen ${JSON.stringify(message)}`,
    );
  }
  const state = await context.storageState();
  await context.close();
  savedLogins.set(key, { state, at: Date.now() });
  return state;
}

/** Forget saved logins, e.g. after the fixture data (and its users) were reseeded. */
export function resetSavedLogins() {
  savedLogins.clear();
}

/**
 * A long-lived authenticated context for one crawler worker. Each worker uses its own login slot, so its refresh
 * token is never shared with another context (refresh tokens are single-use).
 */
export async function authenticatedContext(stack, credentials) {
  const storageState = await savedLogin(stack, credentials);
  return stack.browser.newContext({
    baseURL: stack.target.webOrigin,
    viewport: { width: 1600, height: 1000 },
    storageState,
    acceptDownloads: true,
  });
}

/**
 * A new, isolated browser context for one case, authenticated as `user` (see savedLogin). Every request the
 * page makes to /api is recorded; console errors and page errors are collected.
 */
export async function openSession(stack, credentials) {
  const storageState = await savedLogin(stack, credentials);
  const context = await stack.browser.newContext({
    baseURL: stack.target.webOrigin,
    viewport: { width: 1600, height: 1000 },
    storageState,
  });
  let interceptions = 0;
  for (const holder of [context]) {
    for (const method of ['route', 'routeFromHAR']) {
      const original = holder[method]?.bind(holder);
      if (!original) continue;
      holder[method] = async (...args) => {
        interceptions += 1;
        return original(...args);
      };
    }
  }
  const page = await context.newPage();
  const requests = [];
  const consoleErrors = [];
  const open = new Map();
  const sent = [];
  page.on('request', (request) => {
    // Another page is asked for: nobody waits for the answers of the one that is left.
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) open.clear();
    const path = new URL(request.url()).pathname;
    if (!path.startsWith('/api/')) return;
    open.set(request, Date.now());
    if (request.method() !== 'GET') sent.push({ method: request.method(), path, at: Date.now() });
  });
  page.on('requestfailed', (request) => {
    open.delete(request);
    if (new URL(request.url()).pathname.startsWith('/api/'))
      sent.push({ method: 'FAILED', path: request.failure()?.errorText ?? '', at: Date.now() });
  });
  page.on('response', (response) => {
    open.delete(response.request());
    const url = new URL(response.url());
    if (!url.pathname.startsWith('/api/')) return;
    requests.push({
      method: response.request().method(),
      path: url.pathname,
      query: url.search,
      status: response.status(),
    });
  });
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    const text = message.text();
    // Chrome logs every non-2xx fetch as "Failed to load resource". A refusal case expects a 4xx, and the
    // response itself is recorded in `requests`; only script errors and 5xx answers count as page errors.
    if (/^Failed to load resource: the server responded with a status of 4\d\d/.test(text)) return;
    consoleErrors.push(text);
  });
  page.on('pageerror', (error) => consoleErrors.push(`pageerror: ${error.message}`));
  page.on('dialog', (dialog) => void dialog.accept());

  // The saved session must still be authenticated: the dashboard renders, not the login screen.
  await page.goto('/dashboard');
  if (new URL(page.url()).pathname.startsWith('/login'))
    throw new Error(`saved session for ${credentials.user} is no longer authenticated`);
  return {
    context,
    page,
    requests,
    sent,
    waiting: () =>
      [...open].map(
        ([r, at]) => `${r.method()} ${new URL(r.url()).pathname} for ${Date.now() - at} ms`,
      ),
    consoleErrors,
    interceptions: () => interceptions,
    close: () => context.close(),
  };
}

/** The lines of the feature modules a failure came through: a timeout's message does not say which step waited. */
const placeOf = (error) =>
  [...String(error?.stack ?? '').matchAll(/features\/(modules\/[\w.-]+\.mjs:\d+)/g)]
    .slice(0, 3)
    .map((found) => found[1])
    .join(' < ');

/** What a page shows when its case fails: the open windows, where the cursor is, and the requests without an answer. */
const pageState = async (session) => {
  const seen = await session.page.evaluate(() => {
    const at = document.activeElement;
    const nameOf = (el) => el?.getAttribute?.('aria-label') || el?.id || el?.tagName || 'none';
    const windows = [...document.querySelectorAll('[role="dialog"]')].map(nameOf);
    return `cursor ${nameOf(at)}; windows ${windows.join(', ') || 'none'}`;
  });
  const last = session.requests.slice(-3).map((r) => `${r.method} ${r.path} ${r.status}`);
  return `${seen}; unanswered ${session.waiting().join(', ') || 'none'}; last ${last.join(', ')}`;
};

/**
 * A step that waited in vain for an answer: did the request leave the browser, did it reach the API and how did it end
 * there, and does the database wait for a lock. Sales Return's Save went unanswered once (1 Jan 2027) and left no trace.
 */
const unanswered = async (stack, session) => {
  const now = Date.now();
  const ago = (at) => `${((now - at) / 1000).toFixed(1)} s ago`;
  const left = session.sent.slice(-4).map((r) => `${r.method} ${r.path} ${ago(r.at)}`);
  const came = stack.served
    .filter((r) => r.method !== 'GET' || r.end === 'open')
    .slice(-4)
    .map((r) => `${r.method} ${r.path} ${ago(r.at)}: ${r.end}`);
  const busy = await stack.owner.$queryRawUnsafe(
    `SELECT state,coalesce(wait_event_type||'/'||wait_event,'no wait') AS waits,
            round(extract(epoch FROM clock_timestamp()-xact_start)*1000)::int AS ms,
            cardinality(pg_blocking_pids(pid)) AS blockers,left(regexp_replace(query,'\\s+',' ','g'),90) AS query
       FROM pg_stat_activity
      WHERE datname=current_database() AND pid<>pg_backend_pid() AND xact_start IS NOT NULL
      ORDER BY xact_start LIMIT 5`,
  );
  const database = busy.map(
    (b) => `${b.state} ${b.ms} ms, ${b.waits}, blocked by ${b.blockers}: ${b.query}`,
  );
  return [
    `left the browser: ${left.join(', ') || 'no writing request'}`,
    `reached the API: ${came.join(', ') || 'none'}`,
    `open transactions: ${database.join(' | ') || 'none'}`,
  ].join('; ');
};

/** Run every case of a module; never stop on a failed case. */
export async function runModule(stack, module, { onlyCases } = {}) {
  const moduleDir = resolve(stack.artifacts, module.feature);
  mkdirSync(moduleDir, { recursive: true });
  const matrix = {
    feature: module.feature,
    candidate: stack.candidate,
    inputsHash: inputsHash(module.inputs),
    fixtureHash: sha256(JSON.stringify(module.fixtureManifest)),
    settingsHash: sha256(JSON.stringify(module.settingsManifest)),
    cases: module.cases.map(
      ({ id, group, source, applicable, reason, kind, requiredEvidence }) => ({
        id,
        group,
        source,
        applicable,
        ...(reason ? { reason } : {}),
        kind,
        requiredEvidence,
      }),
    ),
  };
  const matrixBytes = `${JSON.stringify(matrix, null, 2)}\n`;
  writeFileSync(resolve(moduleDir, 'matrix.json'), matrixBytes);

  const startedAt = new Date().toISOString();
  const results = [];
  let interceptions = 0;
  const weak = [];
  countAssertions();
  for (const testCase of module.cases) {
    if (!testCase.applicable) {
      results.push({ id: testCase.id, status: 'not-applicable', observation: testCase.reason });
      continue;
    }
    if (onlyCases && !onlyCases.has(testCase.id)) {
      results.push({
        id: testCase.id,
        status: 'untested',
        observation: 'not selected in this run (FEATURE_E2E_CASES filter)',
        desktopStatus: 'not-run',
      });
      continue;
    }
    if (testCase.blocked) {
      results.push({
        id: testCase.id,
        status: 'blocked',
        observation: testCase.blocked,
        desktopStatus: 'not-run',
      });
      continue;
    }
    const caseDir = resolve(moduleDir, testCase.id);
    mkdirSync(caseDir, { recursive: true });
    const sessions = [];
    const shots = [];
    const ctx = {
      stack,
      owner: stack.owner,
      tenantId: TENANT,
      module,
      /** Log in a new independent session (own browser context and cookie). */
      session: async (credentials = module.defaultUser) => {
        const s = await openSession(stack, credentials);
        sessions.push(s);
        return s;
      },
      /** Full-page screenshot into this case's evidence directory. */
      shot: async (page, name) => {
        const path = resolve(caseDir, `${String(shots.length + 1).padStart(2, '0')}-${name}.png`);
        await page.screenshot({ path, fullPage: true });
        shots.push(relative(caseDir, path));
      },
      rows: (sql, ...params) => stack.owner.$queryRawUnsafe(sql, TENANT, ...params),
    };
    const begun = Date.now();
    let outcome;
    const assertedBefore = assertionCalls();
    try {
      const evidence = await within(
        CASE_LIMIT_MS,
        testCase.run(ctx),
        `the case did not end within ${CASE_LIMIT_MS / 60_000} minutes`,
      );
      assert(evidence && typeof evidence === 'object', `${testCase.id}: case must return evidence`);
      assert(evidence.observation, `${testCase.id}: case must report its observation`);
      const why = weakness(evidence, assertionCalls() - assertedBefore);
      if (why) weak.push(`${testCase.id}: ${why}`);
      for (const s of sessions)
        assert.deepEqual(s.consoleErrors, [], `${testCase.id}: browser console errors`);
      outcome = { status: 'passed', ...evidence };
    } catch (error) {
      const page = sessions.at(-1)?.page;
      const state = page
        ? await within(10_000, pageState(sessions.at(-1)), '').catch(
            () => 'the page does not answer',
          )
        : '';
      const trace =
        page && /timeout|timed out|did not end/i.test(String(error?.message))
          ? await within(10_000, unanswered(stack, sessions.at(-1)), 'no answer').catch(
              (e) => `not known: ${e.message}`,
            )
          : '';
      if (page) await ctx.shot(page, 'failure').catch(() => {});
      // A failed case must still prove itself (evidence contract): the independent expectation, and what the
      // database and downstream state actually are after the failed attempt.
      const observed = testCase.observe
        ? await testCase.observe(ctx).catch((e) => ({ observeError: String(e?.message ?? e) }))
        : {};
      outcome = {
        status: 'failed',
        observation: `FAILED: ${String(error?.message ?? error).slice(0, 2000)}`,
        where: placeOf(error),
        state,
        trace,
        expected: testCase.expected ?? { note: 'see the case source and assertions' },
        database: observed,
        downstream: observed,
        output:
          testCase.kind === 'output' ? Buffer.from(String(error?.message ?? error)) : undefined,
      };
    }
    for (const s of sessions) {
      interceptions += s.interceptions();
      await within(30_000, s.close(), 'the session does not close').catch(() => {});
    }
    const browserArtifact = {
      screenshots: shots,
      requests: sessions.map((s) => s.requests),
      consoleErrors: sessions.map((s) => s.consoleErrors),
      durationMs: Date.now() - begun,
    };
    const evidenceFiles = {};
    const write = (kind, value) => {
      if (value === undefined) return;
      const bytes = Buffer.isBuffer(value)
        ? value
        : Buffer.from(`${JSON.stringify(value, null, 2)}\n`);
      const name = Buffer.isBuffer(value) ? `${kind}.bin` : `${kind}.json`;
      writeFileSync(resolve(caseDir, name), bytes);
      evidenceFiles[kind] = {
        path: relative(moduleDir, resolve(caseDir, name)),
        sha256: sha256(bytes),
      };
    };
    write('browser', browserArtifact);
    write('expected', outcome.expected ?? testCase.expected);
    write('database', outcome.database);
    write('downstream', outcome.downstream);
    write('output', outcome.output);
    results.push({
      id: testCase.id,
      status: outcome.status,
      observation: outcome.observation,
      driver: 'browser',
      desktopStatus: 'not-run',
      evidence: evidenceFiles,
    });
    console.log(`  ${outcome.status === 'passed' ? 'PASS' : 'FAIL'} ${testCase.id}`);
    if (outcome.status !== 'passed') console.log(`       ${outcome.observation.split('\n')[0]}`);
    if (outcome.where) console.log(`       at ${outcome.where}`);
    if (outcome.state) console.log(`       page: ${outcome.state}`);
    if (outcome.trace) console.log(`       no answer: ${outcome.trace}`);
  }
  // A module's own data goes when the module is over, whichever of its cases ran.
  let finishProblem = null;
  if (module.finish)
    try {
      await module.finish({
        stack,
        owner: stack.owner,
        tenantId: TENANT,
        rows: (sql, ...params) => stack.owner.$queryRawUnsafe(sql, TENANT, ...params),
      });
    } catch (error) {
      finishProblem = String(error?.message ?? error);
    }
  const run = {
    feature: module.feature,
    candidate: matrix.candidate,
    inputsHash: matrix.inputsHash,
    fixtureHash: matrix.fixtureHash,
    settingsHash: matrix.settingsHash,
    matrixSha256: sha256(matrixBytes),
    dirtyPatchSha256: stack.dirtyPatch,
    startedAt,
    finishedAt: new Date().toISOString(),
    businessResponseMocks: 0,
    requestInterceptions: interceptions,
    cases: results,
  };
  writeFileSync(resolve(moduleDir, 'run.json'), `${JSON.stringify(run, null, 2)}\n`);
  assert.equal(interceptions, 0, `${module.feature}: request interception is not allowed`);
  return { matrix, run, moduleDir, weak, finishProblem };
}

/** The contract's own validator, so the suite cannot drift from it. */
export function validateBundle(moduleDir) {
  const out = spawnSync(
    PYTHON,
    [
      resolve(
        repoRoot,
        '.kiro/skills/datacare-feature-browser-validation/scripts/validate_evidence.py',
      ),
      resolve(moduleDir, 'matrix.json'),
      resolve(moduleDir, 'run.json'),
      '--evidence-root',
      moduleDir,
    ],
    { encoding: 'utf8' },
  );
  let summary;
  try {
    summary = JSON.parse(out.stdout);
  } catch {
    throw new Error(`validator output unreadable: ${out.stdout}${out.stderr}`);
  }
  return { exitCode: out.status, summary };
}

/**
 * Compare a module's failures with the checked-in known-defect baseline.
 *
 * The baseline only shrinks: a new failure fails CI, and so does a baseline entry whose case now passes (it has
 * to be removed in the same change that fixed it). A blocked case must say why in the matrix, and stays in the
 * denominator of every reported percentage.
 */
export function compareBaseline(feature, run, baseline) {
  const known = new Map((baseline[feature] ?? []).map((entry) => [entry.case, entry]));
  const failed = run.cases.filter((c) => c.status === 'failed').map((c) => c.id);
  const newFailures = failed.filter((id) => !known.has(id));
  const fixed = [...known.keys()].filter(
    (id) => run.cases.find((c) => c.id === id)?.status === 'passed',
  );
  const missing = [...known.keys()].filter((id) => !run.cases.some((c) => c.id === id));
  return { failed, newFailures, fixed, missing };
}

/**
 * Esc with no focused control (GB-02, the G239 pattern). The desktop forms set KeyPreview, so their KeyDown sees Esc
 * wherever the focus is. A browser can leave the focus on no control at all (a click on the page background). This
 * blurs every control, proves the focus is on the page body, proves a key aimed at the header's Company box (the MDI
 * parent, not the form) is not the screen's, then presses Esc on the body and waits until the page has left `path`.
 */
export async function escLeavesWithNoFocus(page, { heading, path }) {
  const onScreen = () => new URL(page.url()).pathname.startsWith(path);
  const blur = async () => {
    await page.getByRole('heading', { name: heading, exact: true }).click();
    await page.evaluate(() => {
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    });
    assert.equal(
      await page.evaluate(() => document.activeElement === document.body),
      true,
      'no control has the focus',
    );
  };
  await blur();
  await page.getByLabel('Company', { exact: true }).focus();
  await page.keyboard.press('Escape');
  await wait(750);
  assert.equal(onScreen(), true, `Esc on the header Company box must leave ${heading} open`);
  await blur();
  await Promise.all([
    page.waitForURL((url) => !url.pathname.startsWith(path), { timeout: 10_000 }),
    page.keyboard.press('Escape'),
  ]);
  return { focusOnBody: true, leftTo: new URL(page.url()).pathname };
}

/**
 * The header's "Financial year" switch, as an operator uses it (Shell.tsx switchContext): choose the year, accept the
 * "Changing company, branch or year closes this page" confirmation, the page posts /context/select and reloads.
 * The session's server-side context moves to the new year, so the saved login of that slot is spent: a case that
 * switches the year uses a slot of its own and never shares it.
 */
export async function switchYear(page, year) {
  const select = page.getByLabel('Financial year', { exact: true });
  await select.waitFor();
  assert.notEqual(await select.inputValue(), year, `the session is already in ${year}`);
  await Promise.all([
    page.waitForResponse(
      (r) => r.request().method() === 'POST' && new URL(r.url()).pathname === '/api/context/select',
    ),
    page.waitForEvent('load'),
    select.selectOption(year),
  ]);
  const shown = page.getByLabel('Financial year', { exact: true });
  await shown.waitFor();
  assert.equal(await shown.inputValue(), year, 'the header shows the new year');
  const me = await (await page.request.get('/api/me')).json();
  assert.equal(me.coYear, year, 'the server session is in the new year');
}

/**
 * Remove every row a financial year holds for one tenant, in every table that has a CO_YEAR column except YEAR_MAST.
 * For a year a case created itself (a Transfer Year seeded in YEAR_MAST), so nothing it posted there leaks into the
 * modules that run afterwards in the shared CI database.
 */
export async function purgeYear(owner, tenantId, year) {
  const tables = await owner.$queryRawUnsafe(
    `SELECT DISTINCT c.table_name FROM information_schema.columns c
      WHERE c.table_schema='public' AND c.column_name='CO_YEAR' AND c.table_name<>'YEAR_MAST'
        AND EXISTS (SELECT 1 FROM information_schema.columns t
                     WHERE t.table_schema='public' AND t.table_name=c.table_name AND t.column_name='tenant_id')`,
  );
  for (const { table_name } of tables)
    await owner.$executeRawUnsafe(
      `DELETE FROM "${table_name}" WHERE tenant_id=$1 AND "CO_YEAR"=$2`,
      tenantId,
      year,
    );
}

/**
 * Test-only barrier on a lock the application itself takes. The test holds the same transaction-level advisory lock
 * from a separate owner connection, so the requests under test queue behind it, and `release()` lets them all go at
 * once. Nothing in the application changes and production has no such switch: the lock key is the one the writer
 * already uses (balanceTransfer.ts lockTx, dataRepair.ts applyRepair).
 *
 * @param {object} owner  the owner Prisma client (ctx.owner)
 * @param {'hashtext'|'hashtextextended'} hash  the hash function the writer applies to its key
 * @param {string} key  the writer's lock key text
 */
export async function holdAdvisoryLock(owner, hash, key) {
  assert(hash === 'hashtext' || hash === 'hashtextextended', 'unknown lock hash');
  let release;
  const gate = new Promise((resolveGate) => (release = resolveGate));
  let acquired;
  const held = new Promise((resolveHeld) => (acquired = resolveHeld));
  const done = owner.$transaction(
    async (tx) => {
      await tx.$executeRawUnsafe(
        hash === 'hashtext'
          ? 'SELECT pg_advisory_xact_lock(hashtext($1))'
          : 'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
        key,
      );
      acquired();
      await gate;
    },
    { timeout: 120_000, maxWait: 20_000 },
  );
  // A transaction that cannot start must fail the case, not hang it.
  await Promise.race([held, done]);
  return {
    release: async () => {
      release();
      await done;
    },
  };
}

/**
 * The header's Company switch (Shell.tsx switchContext with the company defaults): choose the company, accept the
 * confirmation, wait for /context/select and the reload. The session's server-side context moves to that company, so
 * a case that switches uses a login slot of its own.
 */
export async function switchCompany(page, coCode) {
  const select = page.getByLabel('Company', { exact: true });
  await select.waitFor();
  assert.notEqual(await select.inputValue(), coCode, `the session is already in company ${coCode}`);
  await Promise.all([
    page.waitForResponse(
      (r) => r.request().method() === 'POST' && new URL(r.url()).pathname === '/api/context/select',
    ),
    page.waitForEvent('load'),
    select.selectOption(coCode),
  ]);
  await page.getByLabel('Company', { exact: true }).waitFor();
  const me = await (await page.request.get('/api/me')).json();
  assert.equal(me.coCode, coCode, 'the server session is in the new company');
}

/** Remove every row one company holds for one tenant, in every table that has tenant_id and CO_CODE. */
export async function purgeCompany(owner, tenantId, coCode) {
  const tables = await owner.$queryRawUnsafe(
    `SELECT c.table_name FROM information_schema.columns c
      WHERE c.table_schema='public' AND c.column_name='CO_CODE'
        AND EXISTS (SELECT 1 FROM information_schema.columns t
                     WHERE t.table_schema='public' AND t.table_name=c.table_name AND t.column_name='tenant_id')
      GROUP BY c.table_name`,
  );
  for (const { table_name } of tables)
    await owner.$executeRawUnsafe(
      `DELETE FROM "${table_name}" WHERE tenant_id=$1 AND "CO_CODE"=$2`,
      tenantId,
      coCode,
    );
}
