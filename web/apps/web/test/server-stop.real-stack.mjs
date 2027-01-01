/**
 * A server that stops in the middle of a save (docs/handbook/web/web-conditions.md).
 *
 *   node scripts/parity-test-env.mjs -- node apps/web/test/server-stop.real-stack.mjs
 *
 * The production server runs as its own process. In each round five vouchers of five menus are saved at the same
 * moment and the process is killed (SIGKILL, as a power cut) a little later than in the round before. Then:
 *   - before the restart, every voucher is in the books whole or not at all;
 *   - after the restart, the same five saves are sent again under their own keys, as the screen does: each one answers,
 *     none is written twice, and a save that had been answered keeps its number.
 * "Whole" is measured: a voucher's rows are compared with those of the same voucher saved in peace.
 * Three saves that are no voucher go with them: Update User Right, the values of Settings and its grid columns. Each round
 * turns all of it the other way; after the kill every row of a save stands the old way or every row the new way.
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ITEMS, PARTIES, USERS, seedCatalogue } from './features/fixtures/catalogue.mjs';
import { businessToday, fiscalYearStart } from './features/fixtures/businessClock.mjs';
import { realStackTarget } from './real-stack-target.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const apiRequire = createRequire(new URL('../../api/package.json', import.meta.url));
const { PrismaClient } = apiRequire('@datacare/db');
const { hashPassword } = await import('../../api/dist/modules/auth/password.js');
const { seedCompany } = await import('../../api/dist/modules/ops/seedCompany.js');

const TENANT = 'feature-e2e';
// The disposable local database and the API port, checked in one place (N49).
const { apiPort: PORT, apiOrigin: ORIGIN } = realStackTarget(root);
const ROUNDS = Number(process.env.SERVER_STOP_ROUNDS || 20);
const YEAR = `${fiscalYearStart()}-${fiscalYearStart() + 1}`;
const DATE = businessToday();
const password = `Stop-${randomBytes(12).toString('hex')}!`;
const secret = randomBytes(32).toString('hex');
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

const owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
const runtime = new PrismaClient();
const query = (sql, ...params) => owner.$queryRawUnsafe(sql, TENANT, ...params);

const line = { itCode: ITEMS.gold.code, pcs: 1, netWt: 1, touch: 100 };
const party = { vchDate: DATE, acCode: PARTIES.local.code, taxRatePct: 0, interState: false };
const MENUS = {
  Sales: {
    book: 'SL',
    url: '/sales',
    body: { ...party, lines: [{ ...line, grossWt: 1, rate: 100 }] },
  },
  Purchase: {
    book: 'PR',
    url: '/purchases',
    body: { ...party, lines: [{ ...line, metalAmount: 100 }] },
  },
  'Sales Order': {
    book: 'SOR',
    url: '/sales-orders',
    body: {
      vchDate: DATE,
      acCode: PARTIES.local.code,
      acName: PARTIES.local.name,
      taxRatePct: 0,
      advanceAmount: 150,
      lines: [
        {
          ...line,
          srNo: 1,
          designNo: 'STOP',
          designImageId: 'N',
          grossWt: 1,
          rate: 100,
          labourAmount: 0,
          labourRate: 0,
          labourPct: 0,
          components: [],
        },
      ],
    },
  },
  'Cash Payment': {
    book: 'PAY',
    url: '/payments',
    body: {
      vchDate: DATE,
      partyAc: PARTIES.local.code,
      partyName: PARTIES.local.name,
      amount: 187.25,
      mode: 'cash',
    },
  },
  'Contra Entry': {
    book: 'CON',
    url: '/contra',
    body: {
      vchDate: DATE,
      lines: [
        { crdr: 'DR', acCode: 'BANK', amount: 321.5 },
        { crdr: 'CR', acCode: 'CASH', amount: 321.5 },
      ],
    },
  },
};

let server;
let cookie = '';
async function start() {
  let log = '';
  server = spawn(process.execPath, [resolve(root, 'apps/api/dist/server.js')], {
    cwd: root,
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT: String(PORT),
      JWT_SECRET: secret,
      APP_TENANT_ID: TENANT,
      APP_EDITION: 'L',
      SEED_DEMO: '',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  server.stdout.on('data', (chunk) => (log += chunk));
  server.stderr.on('data', (chunk) => (log += chunk));
  const child = server;
  for (let attempt = 0; attempt < 150; attempt++) {
    assert.equal(child.exitCode, null, `the server did not start: ${log.slice(-2000)}`);
    if (
      await fetch(`${ORIGIN}/health`).then(
        () => true,
        () => false,
      )
    )
      return;
    await wait(200);
  }
  throw new Error(`the server did not answer: ${log.slice(-2000)}`);
}
async function openTransactions() {
  const [{ n }] = await owner.$queryRawUnsafe(
    `SELECT count(*)::int n FROM pg_stat_activity
      WHERE usename='app_user' AND datname=current_database() AND xact_start IS NOT NULL`,
  );
  return n;
}
async function kill() {
  // How many saves are at work in the database at this moment, so that the run can show it cut some of them.
  summary.openAtTheKill += await openTransactions();
  const gone = new Promise((done) => server.once('exit', done));
  server.kill('SIGKILL');
  await gone;
  // The database ends a dead client's transaction by itself; look at the books only after that.
  for (let attempt = 0; attempt < 100; attempt++) {
    if ((await openTransactions()) === 0) return;
    await wait(100);
  }
  throw new Error('a transaction of the stopped server is still open after 10 seconds');
}

/** Sends one save; `null` when the connection was cut before the whole answer came. */
async function save(menu, key) {
  const { book, url, body } = MENUS[menu];
  try {
    const response = await fetch(`${ORIGIN}${url}`, {
      method: 'POST',
      headers: { cookie, 'content-type': 'application/json', 'idempotency-key': key },
      body: JSON.stringify({ coBook: book, ...body }),
    });
    return { status: response.status, body: await response.text() };
  } catch {
    return null;
  }
}
const numberOf = (answer) => {
  const value = JSON.parse(answer.body);
  return String(value.vchNo ?? value.voucherNo).padStart(5, '0');
};

/** Every table with voucher rows, and the columns that name one voucher rather than say what is in it. */
const tables = (
  await owner.$queryRawUnsafe(
    `SELECT table_name t FROM information_schema.columns
      WHERE table_schema='public' AND column_name IN ('tenant_id','CO_BOOK','VCH_NO')
      GROUP BY table_name HAVING count(*)=3 ORDER BY 1`,
  )
).map((row) => row.t);
const OWN =
  /^(row_id|id|created_at|updated_at|VCH_NO|HD_VCH_NO|BILL_NO|LEDR_KEY|REF_KEY)$|TIME|KEY|_NO$/;
/** book/number -> the rows of the voucher per table, without its own number, keys and times. */
async function books() {
  const found = new Map();
  for (const table of tables) {
    const rows = await query(
      `SELECT "CO_BOOK" b,"VCH_NO" n,to_jsonb(t) r FROM "${table}" t
        WHERE tenant_id=$1 AND "VCH_NO" IS NOT NULL AND "CO_BOOK"=ANY($2::text[])`,
      Object.values(MENUS).map((m) => m.book),
    );
    for (const { b, n, r } of rows) {
      const voucher = `${String(b).trim()}/${String(n).trim()}`;
      const what = Object.fromEntries(Object.entries(r).filter(([column]) => !OWN.test(column)));
      const list = found.get(voucher) ?? [];
      list.push(`${table} ${JSON.stringify(what)}`);
      found.set(voucher, list.sort());
    }
  }
  return found;
}
const menuOf = (voucher) =>
  Object.keys(MENUS).find((menu) => MENUS[menu].book === voucher.split('/')[0]);

/** The saves that are no voucher: what is sent for one way or the other, and the rows it is about. */
const TURNS = {
  'Update User Right': {
    url: `/admin/users/${USERS.clerk.user}/menu-rights`,
    sql: `SELECT "LC_CODE","MAIN_MENU","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT" FROM "USER_SET"
           WHERE tenant_id=$1 AND upper(btrim("USER_NAME"))=upper('${USERS.clerk.user}')`,
  },
  'Settings, values': {
    url: '/shop-settings',
    sql: `SELECT "DUP_PRINT","RATE_MAST_OPEN","LEDR_BILL_COL" FROM "CO_SET" WHERE tenant_id=$1`,
  },
  'Settings, columns': {
    url: '/shop-settings/columns',
    sql: `SELECT "CO_CODE","BOOK_NAME","COL_NAME","YES_NO" FROM "COL_MAST" WHERE tenant_id=$1`,
  },
};
/** Hiding Touch changes what a sale saves, as on the desktop (SAL-066), so the grids of MENUS stay as they are. */
const GRIDS_AT_WORK = ['SALES', 'PURC_AC', 'SALE_ORDER'];
async function api(method, url, body) {
  const response = await fetch(`${ORIGIN}${url}`, {
    method,
    headers: { cookie, ...(body ? { 'content-type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await response.text();
  assert.equal(response.status, 200, `${method} ${url}: ${text}`);
  return JSON.parse(text);
}
/** `null` when the connection was cut before the whole answer came. */
const turn = (name, way) =>
  api('POST', TURNS[name].url, TURNS[name].ways[way]).catch((error) => {
    if (error instanceof assert.AssertionError) throw error;
    return null;
  });
const rowsOf = async (name) =>
  (await query(TURNS[name].sql)).map((row) => JSON.stringify(Object.values(row))).sort();

const summary = { rounds: 0, openAtTheKill: 0, answered: 0, savedButUnanswered: 0, notSaved: 0 };
summary.turns = { kept: 0, turned: 0 };
const started = Date.now();
try {
  await seedCatalogue({ owner, runtime, seedCompany, hashPassword }, { password });
  await start();
  const login = await fetch(`${ORIGIN}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      coCode: '01',
      lcCode: '01',
      coYear: YEAR,
      loginName: USERS.admin.user,
      password,
    }),
  });
  assert.equal(login.status, 200, await login.text());
  cookie = login.headers
    .getSetCookie()
    .map((part) => part.split(';', 1)[0])
    .join('; ');

  // The pattern: each voucher saved in peace, twice, so that what differs between two equal vouchers is known to be nothing.
  const pattern = {};
  const kept = new Map();
  for (const menu of Object.keys(MENUS))
    for (let time = 0; time < 2; time++) {
      const answer = await save(menu, randomUUID());
      assert.equal(answer?.status, 201, `${menu}: ${answer?.body}`);
      const voucher = `${MENUS[menu].book}/${numberOf(answer)}`;
      const rows = (await books()).get(voucher);
      assert.ok(rows?.length > 1, `${menu} ${voucher} has rows`);
      if (pattern[menu]) assert.deepEqual(rows, pattern[menu], `${menu}: two equal vouchers`);
      pattern[menu] = rows;
      kept.set(voucher, menu);
    }

  // Both ways of each save that is no voucher, and the rows they leave when nobody disturbs them.
  const { grids } = await api('GET', '/shop-settings');
  const rights = await api('GET', TURNS['Update User Right'].url);
  for (const way of [0, 1]) {
    const on = way === 1;
    const ways = {
      'Update User Right': {
        rights: rights.map(({ form }) => ({ form, view: true, edit: on, del: on, print: on })),
      },
      'Settings, values': {
        'CO_SET.DUP_PRINT': on ? 'Y' : 'N',
        'CO_SET.RATE_MAST_OPEN': on ? 'Y' : 'N',
        'CO_SET.LEDR_BILL_COL': on ? 'Y' : 'N',
      },
      'Settings, columns': {
        columns: grids
          .filter(({ book }) => !GRIDS_AT_WORK.includes(book))
          .flatMap(({ book, columns }) => columns.map(({ name }) => ({ book, name, shown: on }))),
      },
    };
    for (const name of Object.keys(TURNS)) {
      (TURNS[name].ways ??= [])[way] = ways[name];
      assert.ok(await turn(name, way), name);
      (TURNS[name].rows ??= [])[way] = await rowsOf(name);
    }
  }
  for (const [name, { rows }] of Object.entries(TURNS)) {
    assert.notDeepEqual(rows[0], rows[1], `${name}: the two ways differ`);
    assert.equal(rows[0].length, rows[1].length, `${name}: turning it makes no second row`);
  }
  let stands = 1;

  // How long five saves at once take; the kill moves from the first moment to just past the last answer.
  let span = 0;
  for (let time = 0; time < 3; time++) {
    const at = Date.now();
    const all = Object.keys(MENUS).map(async (menu) => {
      const answer = await save(menu, randomUUID());
      assert.equal(answer?.status, 201, `${menu}: ${answer?.body}`);
      kept.set(`${MENUS[menu].book}/${numberOf(answer)}`, menu);
    });
    stands = 1 - stands;
    const turns = Object.keys(TURNS).map((name) => turn(name, stands));
    await Promise.all([...all, ...turns]);
    span = Date.now() - at;
  }
  span = Math.round(span * 1.1);
  for (let round = 0; round < ROUNDS; round++) {
    const sent = Object.keys(MENUS).map((menu) => ({ menu, key: randomUUID() }));
    const answers = sent.map(({ menu, key }) => save(menu, key));
    const turns = Object.keys(TURNS).map((name) => turn(name, 1 - stands));
    await wait(Math.round((span * round) / (ROUNDS - 1)));
    // The last kill comes after an answer, also when the machine is slower now than when the span was measured.
    if (round === ROUNDS - 1) await Promise.race(answers);
    await kill();
    const first = await Promise.all(answers);
    const turned = await Promise.all(turns);
    for (const [i, [name, { rows }]] of Object.entries(TURNS).entries()) {
      const now = await rowsOf(name);
      const way = [0, 1].find((w) => JSON.stringify(rows[w]) === JSON.stringify(now));
      assert.notEqual(
        way,
        undefined,
        `round ${round}: ${name} stands half the old and half the new way`,
      );
      if (turned[i]) assert.equal(way, 1 - stands, `${name} was answered, so it is saved`);
      summary.turns[way === stands ? 'kept' : 'turned']++;
    }

    const after = await books();
    for (const [voucher, rows] of after)
      assert.deepEqual(rows, pattern[menuOf(voucher)], `round ${round}: ${voucher} is whole`);
    for (const voucher of kept.keys()) assert.ok(after.has(voucher), `${voucher} is still there`);
    const fresh = [...after.keys()].filter((voucher) => !kept.has(voucher));
    for (const [i, answer] of first.entries())
      if (answer) {
        assert.equal(answer.status, 201, `round ${round} ${sent[i].menu}: ${answer.body}`);
        const voucher = `${MENUS[sent[i].menu].book}/${numberOf(answer)}`;
        assert.ok(fresh.includes(voucher), `${voucher} was answered, so it is in the books`);
      }
    const answered = first.filter(Boolean).length;
    summary.answered += answered;
    summary.savedButUnanswered += fresh.length - answered;
    summary.notSaved += sent.length - fresh.length;

    await start();
    for (const [i, { menu, key }] of sent.entries()) {
      const again = await save(menu, key);
      assert.ok([200, 201].includes(again?.status), `round ${round} ${menu} again: ${again?.body}`);
      const voucher = `${MENUS[menu].book}/${numberOf(again)}`;
      if (first[i]) assert.equal(numberOf(again), numberOf(first[i]), `${menu} keeps its number`);
      else if (fresh.some((v) => menuOf(v) === menu))
        assert.ok(fresh.includes(voucher), `${menu}: the voucher already in the books is answered`);
      assert.ok(!kept.has(voucher), `${voucher} is a number of its own`);
      kept.set(voucher, menu);
    }
    stands = 1 - stands;
    for (const name of Object.keys(TURNS)) {
      assert.ok(await turn(name, stands), `${name} again`);
      assert.deepEqual(await rowsOf(name), TURNS[name].rows[stands], `${name} after the restart`);
    }
    const settled = await books();
    assert.deepEqual([...settled.keys()].sort(), [...kept.keys()].sort(), 'one voucher a save');
    for (const [voucher, rows] of settled)
      assert.deepEqual(rows, pattern[menuOf(voucher)], `round ${round}: ${voucher} after restart`);
    summary.rounds++;
  }
  // Numbers run on without a gap: a save that was cut off took none.
  for (const menu of Object.keys(MENUS)) {
    const numbers = [...kept.keys()]
      .filter((v) => menuOf(v) === menu)
      .map((v) => Number(v.split('/')[1]))
      .sort((a, b) => a - b);
    assert.equal(numbers.at(-1) - numbers[0], numbers.length - 1, `${menu}: numbers without a gap`);
  }
  assert.ok(summary.answered > 0, 'some saves were answered before the kill');
  assert.ok(summary.notSaved > 0, 'some saves were cut off');
  assert.ok(summary.openAtTheKill > 0, 'the kill came while the database was at work');
  assert.ok(summary.turns.kept > 0, 'some rights or Settings saves were cut off');
  assert.ok(summary.turns.turned > 0, 'some rights or Settings saves were through before the kill');
  const out = resolve(root, 'test-results/server-stop');
  mkdirSync(out, { recursive: true });
  writeFileSync(resolve(out, 'result.json'), JSON.stringify({ span, ...summary }, null, 2));
  console.log(
    `SERVER_STOP_PASSED ${JSON.stringify({ span, ...summary, ms: Date.now() - started })}`,
  );
} catch (error) {
  console.error('SERVER_STOP_FAILED', JSON.stringify(summary));
  console.error(error);
  process.exitCode = 1;
} finally {
  if (server && server.exitCode === null) server.kill('SIGKILL');
  await runtime.$disconnect();
  await owner.$disconnect();
}
