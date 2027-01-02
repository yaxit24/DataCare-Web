// The machine behind U498: a voucher entered while every look-up answers late is the voucher entered with quick answers.
//
// The first entry waits for the screen after every key that looks something up and writes down which keys it pressed. The
// next ones press exactly these keys at a typist's speed and look at nothing: with every answer 300 ms late, then 2 s,
// then in the reverse order of the questions. What the database holds must be the same each time, and nothing may have
// been asked twice to save it.
import assert from 'node:assert/strict';

/** Between two keys: about twelve a second. */
const KEY_MS = 80;
const isLookup = (request) =>
  request.method() === 'GET' && new URL(request.url()).pathname.startsWith('/api/');
const SCREEN_ITSELF = ['/api/me', '/api/context'];

/** When a held answer may go, for the `n`th question of a burst asked `askedAt` ms after its first. */
export const DELAYS = {
  '60 ms': () => 60,
  '120 ms': () => 120,
  '300 ms': () => 300,
  '2 s': () => 2000,
  // A burst is 1.2 s long; its last question is answered first and its first one last.
  reversed: (askedAt) => 2 * (1200 - askedAt) + 100,
};

/** Every look-up of the page answers late; the server is asked at once, so only the order of the answers changes. */
async function late(page, delayOf) {
  let burst = 0;
  const match = (url) =>
    url.pathname.startsWith('/api/') && !SCREEN_ITSELF.some((p) => url.pathname.startsWith(p));
  const handler = async (route) => {
    if (!isLookup(route.request())) return route.fallback();
    const now = Date.now();
    if (now - burst > 1200) burst = now;
    const wait = delayOf(now - burst);
    const [response] = await Promise.all([
      route.fetch().catch(() => null),
      new Promise((done) => setTimeout(done, wait)),
    ]);
    await (response ? route.fulfill({ response }) : route.abort()).catch(() => {});
  };
  await page.route(match, handler);
  return () => page.unroute(match, handler);
}

/** Resolves when the page has asked nothing for 300 ms and no answer is open. */
export function watchLookups(page) {
  const open = new Set();
  let last = Date.now();
  const begin = (request) => {
    if (!isLookup(request)) return;
    open.add(request);
    last = Date.now();
  };
  const end = (request) => {
    if (open.delete(request)) last = Date.now();
  };
  page.on('request', begin);
  page.on('requestfinished', end);
  page.on('requestfailed', end);
  /** `still`: how long nothing may have been asked. */
  return async function quiet(still = 300) {
    if (still >= 300) last = Math.max(last, Date.now() - 150); // the cursor moves a frame after the key
    for (let i = 0; i < 400; i++) {
      if (!open.size && Date.now() - last > still) return;
      await page.waitForTimeout(50);
    }
    throw new Error(`still open: ${[...open].map((r) => r.url()).join(', ')}`);
  };
}

/** Boxes that have no name of their own, as `{ name: selector }`. */
let unnamed = {};
const cursorIn = (page) =>
  page.evaluate((places) => {
    const at = document.activeElement;
    if (!at || at === document.body) return '';
    for (const [name, place] of Object.entries(places)) if (at.matches(place)) return name;
    const caption = at.closest('.field')?.querySelector('label')?.textContent;
    return at.getAttribute('aria-label') ?? caption ?? at.textContent?.trim() ?? '';
  }, unnamed);

/**
 * Enters one voucher with quick answers and writes the keys down. A part of the entry is either
 * - `{ click, text, key }`: a click on the box (without `click`, where the cursor is), its text instead of what stood there, and the key that leaves it; or
 * - `{ walk, until }`: Enter after Enter from where the cursor is; `walk` names the text of a box at its first visit (or `{ keys }` for
 *   keys by name, as an arrow on a list), and
 *   the walk ends with the cursor in box `until`.
 */
async function record(page, parts) {
  const quiet = watchLookups(page);
  await quiet();
  const steps = [];
  const went = [];
  const press = async (step) => {
    steps.push(step);
    went.push(await play(page, step, 10));
    await quiet();
  };
  for (const part of parts) {
    if (!part.walk) {
      await press({ key: 'Enter', ...part });
      continue;
    }
    const left = new Map(Object.entries(part.walk));
    for (let i = 0; (await cursorIn(page)) !== part.until; i++) {
      const at = await cursorIn(page);
      assert(
        i < 90,
        `the walk never came to "${part.until}": ${went.slice(-12).join(', ')}, ${at}`,
      );
      const own = left.get(at) ?? '';
      left.delete(at);
      await press({ ...(typeof own === 'string' ? { text: own } : own), key: 'Enter' });
    }
    assert.equal(left.size, 0, `never came to ${[...left.keys()].join(', ')}: ${went.join(', ')}`);
  }
  return { steps, went };
}

/** A box by its name, or by the caption beside it where it has none of its own; or a button. */
const boxNamed = (page, name) =>
  unnamed[name] ? page.locator(unnamed[name]).first() : byName(page, name);
const byName = (page, name) =>
  page
    .getByLabel(name, { exact: true })
    .or(
      page
        .locator('.field')
        .filter({
          has: page.locator('label', {
            hasText: new RegExp(`^${name.replace(/[+.()%/]/g, '\\$&')}$`),
          }),
        })
        .locator('input'),
    )
    .or(page.getByRole('button', { name, exact: true }))
    .first();

/** One step of the operator: a click or none, the text, the key. Gives the box it was done in. */
async function play(page, { click, text, keys = [], key }, delay) {
  if (click) {
    await boxNamed(page, click).click({ force: true });
    await page.keyboard.press('ControlOrMeta+a');
  }
  const at = await cursorIn(page);
  if (text) await page.keyboard.type(text, { delay });
  for (const each of keys) await page.keyboard.press(each, { delay: delay / 2 });
  if (key) await page.keyboard.press(key);
  return at;
}

/** The same keys and clicks at a typist's speed, whatever the screen has answered by then. */
async function blind(page, steps) {
  for (const step of steps) {
    await play(page, step, KEY_MS);
    await page.waitForTimeout(KEY_MS);
  }
}

/**
 * `open(ctx)`: the page with an empty form. `parts`: see `record`. `save(page)`: presses Save without waiting for anything
 * and gives the saved number. `read(ctx, no)`: what the database holds of it, without its number and time.
 * `remove(ctx, page, no)`: deletes it, so the next entry finds the same stock. `boxes`: see `unnamed`.
 */
export async function sameWithLateAnswers(
  ctx,
  { open, parts, save, read, remove, delays, boxes = {} },
) {
  unnamed = boxes;
  let recorded;
  const enter = async (how) => {
    const page = await open(ctx);
    let stop = () => {};
    if (how) {
      await watchLookups(page)();
      stop = await late(page, DELAYS[how]);
      await blind(page, recorded.steps);
    } else recorded = await record(page, parts);
    try {
      const no = await save(page).catch(async (error) => {
        const shown = await page
          .locator('.msg.err, [role="alert"], [role="dialog"], [role="alertdialog"]')
          .allInnerTexts();
        await ctx.shot(page, `late-answers-${how ?? 'quick'}`.replaceAll(' ', '-'));
        throw new Error(
          `${how ?? 'quick'}: not saved, cursor in "${await cursorIn(page)}", shown ${JSON.stringify(shown).slice(0, 400)}: ${error.message.split('\n')[0]}`,
        );
      });
      const rows = await read(ctx, no);
      await stop();
      await remove(ctx, page, no);
      return rows;
    } finally {
      await stop();
      await page.close();
    }
  };
  const quick = await enter(null);
  const wrong = [];
  const names = delays ?? Object.keys(DELAYS);
  for (const how of names) {
    try {
      const found = differences(quick, await enter(how));
      assert.equal(found.length, 0, found.join('; '));
    } catch (error) {
      wrong.push(`${how}: ${error.message.slice(0, 1500)}`);
    }
  }
  assert.equal(wrong.length, 0, wrong.join(' ### '));
  return { rows: quick, went: recorded.went, delays: names };
}

/** Each cell that is another one than after quick answers, in one line: the report shows no more of a failure. */
function differences(quick, slow) {
  const found = [];
  for (const table of Object.keys(quick)) {
    const [a, b] = [quick[table], slow[table]].map((rows) => rows.map((row) => JSON.parse(row)));
    if (a.length !== b.length) found.push(`${table}: ${a.length} rows, late ${b.length}`);
    a.forEach((row, i) => {
      for (const name of new Set([...Object.keys(row), ...Object.keys(b[i] ?? {})]))
        if (b[i] && JSON.stringify(row[name]) !== JSON.stringify(b[i][name]))
          found.push(`${table} row ${i + 1} ${name}: ${row[name]}, late ${b[i][name]}`);
    });
  }
  return found;
}

const LEFT_OUT = /^(VCH_NO|row_id|.*_TIME|.*_DT|id|version|created_at|updated_at|USR_.*)$/;
/** All rows of the voucher in `tables`, in a fixed order, without its number and the time it was saved at. */
export async function voucherRows(ctx, tables, book, no) {
  const found = {};
  for (const table of tables) {
    const rows = await ctx.rows(
      `SELECT to_jsonb(t) AS row FROM "${table}" t WHERE tenant_id=$1 AND "CO_BOOK"=$2 AND btrim("VCH_NO"::text)=$3`,
      book,
      no,
    );
    found[table] = rows
      .map(({ row }) =>
        Object.fromEntries(
          Object.entries(row)
            .filter(([name, value]) => !LEFT_OUT.test(name) && value !== null && value !== '')
            .sort(([a], [b]) => (a < b ? -1 : 1)),
        ),
      )
      .map((row) => JSON.stringify(row))
      .sort();
  }
  return found;
}
