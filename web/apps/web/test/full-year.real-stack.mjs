/**
 * A full year of a busy shop: how long every Lite screen and report takes (docs/handbook/web/testing.md).
 *
 *   FEATURE_E2E_EDITION=L node scripts/parity-test-env.mjs -- node apps/web/test/full-year.real-stack.mjs
 *
 * One voucher of each kind is saved through the API and copied in the database over the year, with its own number, date,
 * party and tag. Then every Lite page is opened and its safe buttons are pressed (the surface crawler), every report it
 * asked for is asked again from the year's first day to its last, and saves are timed. At the end the year is lost and
 * restored twice (full-year-recovery.mjs). The times go to
 * test-results/full-year/result.json; the run fails on a server error or an answer over its limit.
 */
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  SECOND_TENANT,
  TENANT,
  authenticatedContext,
  startStack,
  stopStack,
  webRoot,
  wipeTenants,
} from './features/harness.mjs';
import { ITEMS, PARTIES, USERS, seedCatalogue } from './features/fixtures/catalogue.mjs';
import { businessToday, fiscalYearStart } from './features/fixtures/businessClock.mjs';
import { gstTimes, jitTimes } from './gst-times.mjs';
import { reportsAgree } from './full-year-agreement.mjs';
import { serverIsLost, shopIsSpoiled } from './full-year-recovery.mjs';
import { addMixedVouchers } from './full-year-vouchers.mjs';
import { crawlRoute, instrument, menuRoutes } from './features/surface/crawl.mjs';

const scale = Number(process.env.FULL_YEAR_SCALE || 1);
const LIMIT = Number(process.env.FULL_YEAR_LIMIT_MS || 5000);
/** A year on paper is hundreds of pages: a PDF of more than 1 MB may take this long, in whichever phase it is made. */
const PAPER_LIMIT = 60_000;
const limitOf = (url, size) =>
  size > 1024 * 1024 && /\/export\.pdf$|\/gst-report\/print$/.test(url.split('?')[0])
    ? PAPER_LIMIT
    : LIMIT;
const COUNTS = Object.fromEntries(
  Object.entries({
    tags: 30000,
    sales: 20000,
    purchases: 2000,
    orders: 3000,
    receipts: 10000,
    payments: 5000,
    contra: 500,
    parties: 2000,
  }).map(([name, n]) => [name, Math.max(2, Math.round(n * scale))]),
);
/** How many of each kind full-year-vouchers.mjs makes: enough for some in every month, in the small shop too. */
const MIXED = Math.max(40, COUNTS.contra);
const out = resolve(webRoot, 'test-results/full-year');
mkdirSync(out, { recursive: true });
const password = `Year-${randomBytes(12).toString('hex')}!`;
process.env.FEATURE_E2E_PASSWORD = password;
const START = `${fiscalYearStart()}-04-01`;
const TODAY = businessToday();
const log = (text) => console.log(`${new Date().toISOString().slice(11, 19)} ${text}`);

const stack = await startStack({ artifacts: out });
const { owner } = stack;
const times = [];
stack.app.server.on('request', (req, res) => {
  const at = performance.now();
  let size = 0;
  const end = res.end.bind(res);
  res.end = (chunk, ...rest) => {
    size += chunk?.length ?? 0;
    return end(chunk, ...rest);
  };
  res.on('finish', () =>
    times.push({
      method: req.method,
      url: req.url,
      status: res.statusCode,
      ms: Math.round(performance.now() - at),
      size,
      phase,
    }),
  );
});
let phase = 'setup';
let exitCode = 0;

async function columnsOf(table) {
  return owner.$queryRawUnsafe(
    `SELECT column_name c,data_type t,is_identity i,is_generated g,column_default d FROM information_schema.columns
      WHERE table_schema='public' AND table_name=$1 ORDER BY ordinal_position`,
    table,
  );
}
/**
 * Copies the rows of voucher `no` in `book` to the numbers after `last`. `links` names the columns that hold the number
 * of another voucher which was copied the same way (or 'own', the voucher's number again): copy g points at its copy g.
 * Each copy of the tag `tag` is a tag of its own, `tags` being its first letter and the serial it counts from.
 */
async function copyVoucher(
  book,
  no,
  count,
  { tag, tags = ['Y', 100000], links = {}, last = Number(no) } = {},
) {
  const [letter, serials] = tags;
  const tables = await owner.$queryRawUnsafe(
    `SELECT table_name t FROM information_schema.columns WHERE table_schema='public' AND column_name IN ('tenant_id','CO_BOOK','VCH_NO')
      GROUP BY 1 HAVING count(*)=3 ORDER BY 1`,
  );
  for (const { t } of tables) {
    const [{ n }] = await owner.$queryRawUnsafe(
      `SELECT count(*)::int n FROM "${t}" WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND "VCH_NO"=$3`,
      TENANT,
      book,
      no,
    );
    if (!n) continue;
    const cols = (await columnsOf(t)).filter(
      (c) => c.i !== 'YES' && c.g !== 'ALWAYS' && !(c.c === 'row_id' && c.d),
    );
    // The first copy on the year's first day, the last one no later than today.
    const day = `($5::date + (((g - 1) * ($6::date - $5::date + 1)) / $4::int))`;
    const nn = `lpad(($7::int + g)::text,5,'0')`;
    const value = ({ c, t: type }) => {
      if (c === 'VCH_NO') return nn;
      if (links[c] === 'own') return `CASE WHEN s."${c}"=s."VCH_NO" THEN ${nn} ELSE s."${c}" END`;
      if (links[c])
        return `CASE WHEN s."${c}"='${links[c]}' THEN lpad((${Number(links[c])} + g)::text,5,'0') ELSE s."${c}" END`;
      if (/KEY$/.test(c)) return `replace(s."${c}", s."VCH_NO", ${nn})`;
      if (c === 'BILL_NO' || c === 'HD_VCH_NO')
        return `CASE WHEN coalesce(s."${c}"::text,'')='' THEN s."${c}" ELSE lpad(($7::int + g)::text, length(s."${c}"::text), '0') END`;
      if (/DATE$/.test(c) && /date|timestamp/.test(type))
        return `CASE WHEN s."${c}" IS NULL THEN NULL ELSE ${day} END`;
      if (tag && c === 'TAG_NO')
        return `CASE WHEN s."TAG_NO"='${tag}' THEN '${letter}'||g ELSE s."TAG_NO" END`;
      if (tag && c === 'VCH_SRNO')
        return `CASE WHEN coalesce(s."VCH_SRNO"::text,'') IN ('','0') THEN s."VCH_SRNO" ELSE (${serials} + g)${/text|character/.test(type) ? '::text' : ''} END`;
      if (/text|character/.test(type))
        return `CASE WHEN s."${c}"='${PARTIES.local.code}' THEN 'P'||(g % ${COUNTS.parties}) ELSE s."${c}" END`;
      return `s."${c}"`;
    };
    const types = new Map(cols.map((c) => [c.c, c.t]));
    const cast = (c, e) =>
      (c === 'HD_VCH_NO' || c === 'BILL_NO') && !/text|character/.test(types.get(c))
        ? `s."${c}"`
        : e;
    await owner.$executeRawUnsafe(
      `INSERT INTO "${t}" (${cols.map((c) => `"${c.c}"`).join(',')})
       SELECT ${cols.map((c) => cast(c.c, value(c))).join(',')} FROM "${t}" s, generate_series(1,$4::int) g
        WHERE s.tenant_id=$1 AND s."CO_BOOK"=$2 AND s."VCH_NO"=$3 AND $5::date<=$6::date AND $7::int>0`,
      TENANT,
      book,
      no,
      count,
      START,
      TODAY,
      last,
    );
  }
}

try {
  await wipeTenants(owner, [TENANT, SECOND_TENANT]);
  await seedCatalogue(stack, { password });
  const context = await authenticatedContext(stack, { user: USERS.admin.user, password });
  const api = context.request;
  const send = async (url, data) => {
    const r = await api.post(`${stack.target.webOrigin}/api${url}`, {
      data,
      headers: { 'idempotency-key': randomUUID() },
    });
    assert.ok([200, 201].includes(r.status()), `${url}: ${r.status()} ${await r.text()}`);
    return r.json();
  };
  const post = async (url, data) => {
    const v = await send(url, data);
    return String(v.vchNo ?? v.voucherNo ?? '').padStart(5, '0');
  };
  const party = { vchDate: TODAY, acCode: PARTIES.local.code, taxRatePct: 0, interState: false };
  const cash = {
    vchDate: TODAY,
    partyAc: PARTIES.local.code,
    partyName: PARTIES.local.name,
    amount: 100,
    mode: 'cash',
  };
  const [{ b: tagBook }] = await owner.$queryRawUnsafe(
    `SELECT "CO_BOOK" b FROM "BOOK_DATA" WHERE tenant_id=$1 AND "MAIN_BOOK"='OPSTK' AND "CUR_USE"='Y' ORDER BY 1 LIMIT 1`,
    TENANT,
  );
  const tagBody = (tagNo) => ({
    coBook: tagBook,
    vchDate: TODAY,
    lines: [
      { tagNo, itCode: ITEMS.gold.code, pcs: 1, grossWt: 5.5, lessWt: 0.5, netWt: 5, touch: 92 },
    ],
  });
  const saleBody = (tagNo, vchSrno) => ({
    coBook: 'SL',
    ...party,
    lines: [
      {
        itCode: ITEMS.gold.code,
        tagNo,
        vchSrno,
        pcs: 1,
        grossWt: 5.5,
        netWt: 5,
        touch: 100,
        rate: 7000,
      },
    ],
    cashAmt: 1000,
  });
  const tagNo = 'YEAR1';
  const tv = await post('/stock/tag-opening', tagBody(tagNo));
  const [{ s: serial }] = await owner.$queryRawUnsafe(
    `SELECT "VCH_SRNO"::int s FROM "BAR_DETL" WHERE tenant_id=$1 AND "TAG_NO"=$2`,
    TENANT,
    tagNo,
  );
  // The stock of unsold tags first, then the sold ones (the sale marks its tag).
  log(`copying ${JSON.stringify(COUNTS)}`);
  await owner.$executeRawUnsafe(
    `INSERT INTO "AC_MAST" (${(await columnsOf('AC_MAST'))
      .filter((c) => !(c.c === 'row_id' && c.d))
      .map((c) => `"${c.c}"`)
      .join(',')})
     SELECT ${(await columnsOf('AC_MAST'))
       .filter((c) => !(c.c === 'row_id' && c.d))
       .map((c) =>
         c.c === 'AC_CODE' ? `'P'||g` : c.c === 'AC_NAME' ? `'PARTY '||g` : `s."${c.c}"`,
       )
       .join(',')}
       FROM "AC_MAST" s, generate_series(0,$2::int) g WHERE s.tenant_id=$1 AND s."AC_CODE"='${PARTIES.local.code}'`,
    TENANT,
    COUNTS.parties,
  );
  await copyVoucher(tagBook, tv, COUNTS.tags, { tag: tagNo });
  const sv = await post('/sales', saleBody(tagNo, serial));
  await copyVoucher('SL', sv, COUNTS.sales, { tag: tagNo });
  const line = { itCode: ITEMS.gold.code, pcs: 1, netWt: 1, touch: 100 };
  await copyVoucher(
    'PR',
    await post('/purchases', { coBook: 'PR', ...party, lines: [{ ...line, metalAmount: 7000 }] }),
    COUNTS.purchases,
  );
  await copyVoucher(
    'SOR',
    await post('/sales-orders', {
      coBook: 'SOR',
      vchDate: TODAY,
      acCode: PARTIES.local.code,
      acName: PARTIES.local.name,
      taxRatePct: 0,
      advanceAmount: 150,
      lines: [
        {
          ...line,
          srNo: 1,
          designNo: 'Y',
          designImageId: 'N',
          grossWt: 1,
          rate: 100,
          labourAmount: 0,
          labourRate: 0,
          labourPct: 0,
          components: [],
        },
      ],
    }),
    // The used and the cancelled orders of full-year-vouchers.mjs are among the year's orders (speed.md), not beside them.
    Math.max(2, COUNTS.orders - 2 * MIXED),
    { links: { ORD_NO: 'own' } },
  );
  await copyVoucher('PAY', await post('/payments', { coBook: 'PAY', ...cash }), COUNTS.payments);
  const [{ b: recBook }] = await owner.$queryRawUnsafe(
    `SELECT "CO_BOOK" b FROM "BOOK_DATA" WHERE tenant_id=$1 AND "MAIN_BOOK"='RECEIPT' AND "CUR_USE"='Y' ORDER BY ("CO_BOOK"='REC') DESC LIMIT 1`,
    TENANT,
  );
  await copyVoucher(
    recBook,
    await post('/receipts', { coBook: recBook, ...cash }),
    COUNTS.receipts,
  );
  await copyVoucher(
    'CON',
    await post('/contra', {
      coBook: 'CON',
      vchDate: TODAY,
      lines: [
        { crdr: 'DR', acCode: 'BANK', amount: 300 },
        { crdr: 'CR', acCode: 'CASH', amount: 300 },
      ],
    }),
    COUNTS.contra,
  );
  // The next vouchers are saved into the full year: without statistics on the copied rows a save takes over 30 seconds.
  await owner.$executeRawUnsafe('ANALYZE');
  await addMixedVouchers({
    ...{ owner, send, copyVoucher, tenant: TENANT, today: TODAY },
    count: MIXED,
  });
  await owner.$executeRawUnsafe('ANALYZE');
  const sizes = await owner.$queryRawUnsafe(
    `SELECT relname t,n_live_tup::int n FROM pg_stat_user_tables WHERE n_live_tup>1000 ORDER BY 2 DESC`,
  );
  log(`rows: ${sizes.map((s) => `${s.t} ${s.n}`).join(', ')}`);

  phase = 'save';
  await owner.$executeRawUnsafe(`SELECT 1`);
  for (let i = 0; i < 5; i++) {
    await post('/sales', saleBody(`Y${COUNTS.tags - i}`, 100000 + COUNTS.tags - i)).catch((e) => {
      log(e.message.slice(0, 300));
      exitCode = 1;
    });
    await post('/purchases', { coBook: 'PR', ...party, lines: [{ ...line, metalAmount: 7000 }] });
    await post('/receipts', { coBook: recBook, ...cash });
    await post('/stock/tag-opening', tagBody(`NEW${i}`));
  }
  phase = 'screens';
  const lite = readFileSync(resolve(webRoot, 'apps/web/lib/liteMenus.ts'), 'utf8');
  const pages = menuRoutes().filter((r) => lite.includes(`'${r.route.split('?')[0]}`));
  log(`${pages.length} Lite pages`);
  const screen = await context.newPage();
  const recorder = instrument(screen);
  for (const entry of process.env.FULL_YEAR_SKIP_PAGES ? [] : pages) {
    const from = times.length;
    // On a report every button is pressed (each tab is a question of its own); on an entry screen the main one.
    const sweep = entry.route.startsWith('/reports/') || entry.route === '/txn/stock';
    const record = await crawlRoute(screen, recorder, entry, { phase: 'safe', sweep });
    const slow = Math.max(0, ...times.slice(from).map((t) => t.ms));
    log(`${entry.route}: slowest answer ${slow} ms, page ${record.loadMs} ms`);
    for (const f of record.findings.filter((x) => x.severity !== 'low'))
      log(`  ${f.kind}: ${f.detail}`);
  }
  await screen.close();

  // What the operator waits for: the year's report on the screen, from the key press until the page is drawn and quiet.
  phase = 'year-on-screen';
  for (const entry of pages.filter((r) => r.route.startsWith('/reports/'))) {
    const page = await context.newPage();
    await page.goto(stack.target.webOrigin + entry.route);
    await page.waitForLoadState('networkidle');
    const dates = page.locator(
      'main input[type=date]:visible, main input[aria-label*="rom"]:visible',
    );
    const labels = await dates.evaluateAll((all) =>
      all.map(
        (x) =>
          `${x.type}:${x.getAttribute('aria-label') ?? x.labels?.[0]?.innerText ?? ''}=${x.value}`,
      ),
    );
    const first = dates.first();
    if (await first.count()) {
      await first
        .fill(
          (await first.getAttribute('type')) === 'date'
            ? START
            : START.split('-').reverse().join('/'),
        )
        .catch((e) => log(e.message.split('\n')[0]));
      await first.press('Tab');
    }
    const names = await page
      .locator('main button:visible')
      .evaluateAll((all) => all.map((b) => b.innerText.trim()));
    log(`${entry.route}: ${labels.join(' | ')} -- ${names.join(' | ')}`);
    const view = {
      'purchase-report': 'Purc Report',
      'account-ledger': 'Run',
      'gst-report': 'Gstr 1',
      'sales-report': 'Sales Report',
      'order-report': 'Order Report',
      'approval-report': 'Approval Isu',
      huid: 'Out Tag',
      'stock-report': 'Item',
      'tag-stock': 'Stock Tag',
    }[entry.route.split('/').pop()];
    let shown = null;
    const run = page.getByRole('button', { name: view ?? 'no view button', exact: true }).first();
    if (await run.count()) {
      let at = Date.now();
      const from = times.length;
      const answered = page.waitForResponse(
        (r) =>
          r.request().method() === 'GET' &&
          new URL(r.url()).pathname.includes('/reports/') &&
          !/defaults|options|sizes/.test(r.url()),
        { timeout: 60000 },
      );
      if (entry.route.endsWith('/gst-report'))
        await page
          .getByRole('combobox', { name: 'Section Type', exact: true })
          .selectOption({ index: 1 });
      await run.click();
      // The Sales report asks its questions first (RP_ALL.cs), each answered No: the plain list.
      for (let i = 0; i < 4; i += 1) {
        const no = page
          .locator('[role=dialog], [role=alertdialog]')
          .getByRole('button', { name: 'No', exact: true });
        if (
          !(await no.waitFor({ timeout: 400 }).then(
            () => true,
            () => false,
          ))
        )
          break;
        at = Date.now();
        await no.click();
      }
      const answer = await answered.catch(() => null);
      shown = answer;
      if (!answer) log('  no report was asked for');
      else await answer.finished();
      await page.waitForLoadState('networkidle', { timeout: 120000 });
      await page.evaluate(
        () => new Promise((done) => requestAnimationFrame(() => setTimeout(done, 0))),
      );
      const drawn = Date.now() - at;
      const typed = Date.now();
      await page.keyboard.press('ArrowDown');
      await page.evaluate(
        () => new Promise((done) => requestAnimationFrame(() => setTimeout(done, 0))),
      );
      const nodes = await page.evaluate(() => document.querySelectorAll('*').length);
      log(
        `  on screen after ${drawn} ms (server ${Math.max(0, ...times.slice(from).map((t) => t.ms))} ms), next key ${Date.now() - typed} ms, ${nodes} elements`,
      );
    }
    // How a long report looks in the middle of the list, for the eye.
    if (/sales-report|tag-stock|huid/.test(entry.route)) {
      const shot = (at) =>
        page.screenshot({ path: resolve(out, `${entry.route.split('/').pop()}-${at}.png`) });
      await shot('top');
      // The browser takes the page's new height a moment after the rows are drawn.
      await page.waitForTimeout(1000);
      await page.mouse.move(800, 700);
      await page.mouse.wheel(0, 60000);
      await page.waitForTimeout(300);
      await shot('middle');
    }
    // A long list draws only the rows in view (components/WindowedRows.tsx): scroll through all of it, every row must
    // come by once, and the last one must be reached.
    if (entry.route.endsWith('/tag-stock')) {
      const seen = await page.evaluate(async () => {
        const panel = document.querySelector('[data-testid=tag-stock-grid]');
        const tags = new Set();
        const jumps = [];
        for (let y = 0; ; y += 700) {
          panel.scrollTop = y;
          const from = performance.now();
          await new Promise((done) => requestAnimationFrame(() => setTimeout(done, 0)));
          jumps.push(performance.now() - from);
          for (const tr of panel.querySelectorAll('tbody tr:not([data-row-spacer])'))
            tags.add(tr.innerText);
          if (panel.scrollTop + panel.clientHeight >= panel.scrollHeight - 1) break;
        }
        return { rows: tags.size, slowest: Math.round(Math.max(...jumps)) };
      });
      const expected = (await shown.json()).rows.length;
      log(`  scrolled through: ${seen.rows} of ${expected} rows, slowest step ${seen.slowest} ms`);
      assert.equal(seen.rows, expected, 'every row of the long list is reached');
    }
    await page.close();
  }

  // The year on paper: the PDF of each report as it stood on the screen, and the three GST prints.
  phase = 'year-on-paper';
  const papers = times
    .filter((t) => t.phase === 'year-on-screen' && /^\/reports\/[a-z-]+\?/.test(t.url))
    .map((t) => t.url.replace('?', '/export.pdf?'));
  // Tag Stock prints from its own page, without a PDF; the GST report has its three prints instead.
  const printed = papers.filter((url) => !/tag-stock|gst-report/.test(url));
  const gst = times.find(
    (t) => t.phase === 'year-on-screen' && t.url.startsWith('/reports/gst-report/print?'),
  );
  assert(gst, 'the GST report was opened');
  for (const doc of ['gstr1', 'gstr2', 'gstr3'])
    printed.push(gst.url.replace(/doc=[^&]*/, `doc=${doc}`).replace('section=B2B', 'section=B2CS'));
  for (const url of new Set(printed)) {
    const c = await authenticatedContext(stack, { user: USERS.admin.user, password });
    const at = Date.now();
    const r = await c.request.get(`${stack.target.webOrigin}/api${url}`, { timeout: 180000 });
    const body = await r.body();
    const pages = body.toString('latin1').match(/\/Type \/Page\b/g)?.length ?? 0;
    log(
      `${url.slice(0, 90)}: ${r.status()} ${Date.now() - at} ms, ${pages} pages ${r.ok() ? '' : body.toString().slice(0, 160)}`,
    );
    if (r.ok() && pages) writeFileSync(resolve(out, `${url.split('/')[2]}-${pages}.pdf`), body);
    if (r.status() === 413 || r.status() === 422 || Date.now() - at > PAPER_LIMIT) exitCode = 1;
    await c.close();
  }

  phase = 'whole-year';
  const asked = new Set();
  for (const { method, url } of times.filter((x) => x.method === 'GET' && x.phase === 'screens')) {
    const u = new URL(url, 'http://x');
    let dated = false;
    for (const key of [...u.searchParams.keys()]) {
      if (/^(from|fromDate|dateFrom|startDate|start)$/i.test(key)) {
        u.searchParams.set(key, START);
        dated = true;
      }
      if (/^(to|toDate|dateTo|endDate|end|asOf|asOn|date|upto)$/i.test(key)) {
        u.searchParams.set(key, TODAY);
        dated = true;
      }
    }
    if (dated) asked.add(u.pathname + u.search);
  }
  log(`${asked.size} dated questions again for the whole year`);
  for (const url of asked) {
    const c = await authenticatedContext(stack, { user: USERS.admin.user, password });
    await c.request
      .get(`${stack.target.webOrigin}/api${url}`, { timeout: 120000 })
      .catch((e) => log(`${url}: ${e.message.split('\n')[0]}`));
    await c.close();
  }

  phase = 'agreement';
  await gstTimes({ owner, app: stack.runtime, tenant: TENANT, start: START, today: TODAY, log }).catch((e) =>
    console.error(e),
  );
  {
    const c = await authenticatedContext(stack, { user: USERS.admin.user, password });
    await jitTimes({
      ...{ owner, asked, log },
      get: async (url) =>
        (await c.request.get(`${stack.target.webOrigin}/api${url}`, { timeout: 120000 })).status(),
    }).catch((e) => console.error(e));
    await c.close();
  }
  log('the reports are compared with each other');
  try {
    await reportsAgree({
      ...{ request: api, send, start: START, today: TODAY, log },
      origin: stack.target.webOrigin,
      openYear: async (year) =>
        (await authenticatedContext(stack, { user: USERS.admin.user, password, year })).request,
    });
  } catch (error) {
    // The recovery part is a question of its own: it is asked too, and the run fails at the end.
    console.error(error);
    exitCode = 1;
  }

  phase = 'recovery';
  log('the server is lost');
  await serverIsLost(log);
  log('one shop spoils its data');
  const admin = await authenticatedContext(stack, { user: USERS.admin.user, password });
  await shopIsSpoiled({
    ...{ owner, password, log, tenant: TENANT },
    ...{ request: admin.request, origin: stack.target.webOrigin },
  });
  await admin.close();
} catch (error) {
  console.error(error);
  exitCode = 1;
}
const groups = new Map();
for (const t of times.filter((x) => !['setup', 'agreement', 'recovery'].includes(x.phase))) {
  const key = `${t.phase} ${t.method} ${t.url.split('?')[0].replace(/\/\d{3,}/g, '/:no')}`;
  const g = groups.get(key) ?? { key, n: 0, max: 0, bad: 0, size: 0 };
  g.n++;
  g.size = Math.max(g.size, t.size);
  if (t.ms > limitOf(t.url, t.size)) g.slow = t.url;
  if (t.ms > g.max) {
    g.max = t.ms;
    g.url = t.url;
  }
  if (t.status >= 500) {
    g.bad++;
    g.badUrl = t.url;
  }
  if (t.status >= 400) (g.refused ??= new Set()).add(t.status);
  groups.set(key, g);
}
const table = [...groups.values()].sort((a, b) => b.max - a.max);
writeFileSync(resolve(out, 'result.json'), JSON.stringify({ COUNTS, table }, null, 1));
console.log(
  `FULL_YEAR answers ${times.length}, over 1 s: ${table.filter((g) => g.max > 1000).length}, over the limit: ${table.filter((g) => g.slow).length}, server errors: ${table.filter((g) => g.bad).length}`,
);
for (const g of table.slice(0, 45))
  console.log(
    `  ${String(g.max).padStart(6)} ms ${String(Math.round(g.size / 1024)).padStart(6)} KB x${g.n} ${g.key}${g.bad ? `  5xx ${g.badUrl}` : ''}${g.refused ? ` refused ${[...g.refused]}` : ''}${g.slow ? '  TOO SLOW' : ''}`,
  );
if (table.some((g) => g.bad || g.slow)) exitCode = 1;
await stopStack(stack);
process.exit(exitCode);
