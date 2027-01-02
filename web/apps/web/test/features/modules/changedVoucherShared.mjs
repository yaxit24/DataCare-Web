import { answered } from '../answered.mjs';
import assert from 'node:assert/strict';
import { ITEMS } from '../fixtures/catalogue.mjs';
import { changesOfScreen, SECOND_ITEMS } from './changedBoxes.mjs';
import { closePrintMenu } from './printMenu.mjs';

/**
 * E9: a changed voucher equals a fresh one (orchestration/PRACTICAL-TEST.md section 6; B365 was a cell kept from the first save).
 *
 * For one box at a time, on the real screen: voucher A is typed and saved, opened again, the box is changed and the voucher is
 * saved. Then the voucher is deleted and A is typed once more, with the same change made BEFORE its first save. The two
 * differ only by the save in between, so every row of every table must be the same. Columns that differ between two
 * equal fresh entries (clock, serial, version) are found by typing A twice; they are not a list somebody wrote.
 */
const TRACES =
  /^(DELETE_DATA|api_command_receipt|auth_.*|audit|outbox|idempotency|session|refresh|user_session|.*_log|.*_event.*)$/i;

/** Every row of every table of the shop: table -> rows. */
export async function shopRows(ctx) {
  const tables = await ctx.rows(
    `SELECT table_name AS name FROM information_schema.columns
      WHERE table_schema='public' AND column_name='tenant_id' AND $1::text IS NOT NULL ORDER BY table_name`,
  );
  const out = {};
  for (const { name } of tables) {
    if (TRACES.test(name)) continue;
    const rows = await ctx.rows(
      `SELECT to_jsonb(t) - 'tenant_id' AS row FROM "${name}" t WHERE tenant_id=$1`,
    );
    if (rows.length) out[name] = rows.map(({ row }) => row);
  }
  return out;
}

const key = (row) => JSON.stringify(row);
/** The rows of `after` that `before` did not have, sorted by their own serial numbers and then by their text. */
export function newRows(before, after) {
  const out = {};
  for (const [table, rows] of Object.entries(after)) {
    const left = new Map();
    for (const row of before[table] ?? []) left.set(key(row), (left.get(key(row)) ?? 0) + 1);
    const added = rows.filter((row) => {
      const n = left.get(key(row)) ?? 0;
      if (n) left.set(key(row), n - 1);
      return !n;
    });
    if (added.length) out[table] = added;
  }
  return out;
}

const order = (row) =>
  ['CO_BOOK', 'VCH_NO', 'SR_NO', 'ISR_NO', 'TR_TYPE', 'AC_CODE', 'CR_DR', 'TAX_TYPE']
    .map((c) => String(row[c] ?? '').padStart(8, '0'))
    .join('|');
/** The clock and the row number, in every table. */
const CLOCK = /^(VCH_TIME|ENTRY_TIME|row_id)$/;
const strip = (table, rows, volatile) =>
  rows
    .map((row) =>
      Object.fromEntries(
        Object.entries(row).filter(([c]) => !CLOCK.test(c) && !volatile.has(`${table}.${c}`)),
      ),
    )
    .sort((a, b) => order(a).localeCompare(order(b)) || key(a).localeCompare(key(b)));

/** What two entries of one voucher do not have in common: `TABLE.COLUMN` -> [first, second], and rows only one has. */
export function differences(first, second, volatile = new Set()) {
  const out = [];
  for (const table of new Set([...Object.keys(first), ...Object.keys(second)])) {
    const a = strip(table, first[table] ?? [], volatile);
    const b = strip(table, second[table] ?? [], volatile);
    if (a.length !== b.length) out.push({ at: table, first: a.length, second: b.length, a, b });
    else
      a.forEach((row, i) => {
        for (const c of Object.keys(row))
          if (key(row[c]) !== key(b[i][c]))
            out.push({ at: `${table}.${c}`, row: order(row), first: row[c], second: b[i][c] });
      });
  }
  return out;
}

/** A save the screen or the server refused, with what it said. */
class Refused extends Error {}

/** Saves with the screen's own button: the voucher number, or Refused. `api` is the pattern of the save's route. */
export async function saveScreen(page, api, press) {
  const said = [];
  const hear = (dialog) => said.push(dialog.message());
  page.on('dialog', hear);
  try {
    const sent = page
      .waitForResponse(
        (r) =>
          api.test(new URL(r.url()).pathname) && ['POST', 'PUT'].includes(r.request().method()),
        { timeout: 6000 },
      )
      .catch(() => null);
    await press(page).catch((error) => {
      throw error.name === 'TimeoutError' ? new Refused('not sent: the Save button is off') : error;
    });
    const answer = await sent;
    if (!answer) throw new Refused(`not sent: ${said.join(' / ') || (await alertOf(page))}`);
    const body = await answer.json();
    if (!answer.ok()) throw new Refused(`${answer.status()}: ${body.message ?? body.error}`);
    await closePrintMenu(page, answer);
    return String(body.vchNo ?? body.voucherNo).padStart(5, '0');
  } finally {
    page.off('dialog', hear);
  }
}
const alertOf = async (page) =>
  (await page.getByRole('alert').allTextContents()).join(' / ').trim() || 'nothing said';

/**
 * U491: the Book of a loaded voucher is locked, as the desktop opens one form for one book (CurBookHelp, DC_Main.cs:1541).
 * Sales Order, Tag Cancel and Stock Adjust clear the form on another book instead; a screen without the box has nothing to lock.
 */
async function bookLocked(page) {
  const path = new URL(page.url()).pathname;
  const book = page.getByRole('combobox', { name: 'Configured book', exact: true }).first();
  if (
    /(item|party)-opening|sales-order|tag-cancel|stock-adjust/.test(path) ||
    !(await book.count())
  )
    return;
  assert.equal(await book.isDisabled(), true, `the Book of a loaded voucher on ${path}`);
}

/**
 * Runs the comparison for every box of `changes`, or with `auto` for every box of the screen (changedBoxes.mjs).
 * `voucher`: { open(page), type(page), save(page) -> number, load(page, number), remove(page, number) }.
 * `later`: a second line, added when the voucher is opened again; the fresh one has it from the start.
 * `kept`: { 'TABLE.COLUMN': reason } where the desktop itself keeps the first value.
 * `keeps`: { 'box': desktop lines } where a change of a saved voucher works out otherwise on the desktop too; that the two
 * differ is then expected. `{ why, only }` expects it in the columns of the pattern `only` and nowhere else.
 * `without`: a pattern of changes the screen does not offer (an item of the other metal where the help shows one metal).
 * With `auto` an empty box is also filled in the first save and emptied in the second: the voucher then equals one that
 * never had it. All boxes of a screen take minutes, so CI runs those named in `ci`, and E9_FULL=1 runs every one.
 */
export async function changedEqualsFresh(
  ctx,
  page,
  voucher,
  changes,
  { kept = {}, keeps = {}, later, auto, without, ci = [] } = {},
) {
  // The first opening makes what the voucher needs (an order, an issue, a tag): not a row of the voucher.
  await voucher.open(page);
  const before = await shopRows(ctx);
  const enter = async (...steps) => {
    await voucher.open(page);
    await voucher.type(page);
    await answered(page);
    for (const step of steps) await step?.(page);
    return voucher.save(page);
  };
  const reopened = async (no, step) => {
    await voucher.open(page);
    await voucher.load(page, no);
    await bookLocked(page);
    await step(page);
    await voucher.save(page);
  };
  // Rows of before that are gone or read otherwise now (a tag that is sold) count too, under `gone TABLE`.
  const recorded = async () => {
    const now = await shopRows(ctx);
    const gone = Object.entries(newRows(now, before)).map(([t, rows]) => [`gone ${t}`, rows]);
    return { ...newRows(before, now), ...Object.fromEntries(gone) };
  };
  /** Deletes the voucher, unless its last save left nothing of it (a row without an amount: TR_CASH.cs:3014). */
  const drop = async (no, rows) => {
    const numbered = no !== 'undefined' && rows;
    const there = numbered && Object.values(rows).some((t) => t.some((row) => row.VCH_NO === no));
    if (!numbered || there) await voucher.remove(page, no);
  };
  const fresh = async (change) => {
    const no = await enter(later, change);
    const rows = await recorded();
    await drop(no, rows);
    return rows;
  };
  /** What a step ends in: its rows, or the words it was refused with. */
  const outcome = async (work) => {
    try {
      return { rows: await work() };
    } catch (error) {
      if (!(error instanceof Refused)) throw error;
      return { refused: error.message };
    }
  };
  const one = await fresh();
  const two = await fresh();
  const noise = differences(one, two);
  assert.ok(
    noise.every((d) => !('a' in d)),
    `two equal entries differ in their rows: ${JSON.stringify(noise.filter((d) => 'a' in d)).slice(0, 1900)}`,
  );
  const volatile = new Set([...noise.map((d) => d.at), ...Object.keys(kept)]);
  const steps = { ...changes };
  let left = [];
  if (auto) {
    await voucher.open(page);
    await voucher.type(page);
    await later?.(page);
    await answered(page); // a box that an answer fills can be emptied
    const found = await changesOfScreen(page, auto);
    Object.assign(steps, found.changes);
    for (const name of Object.keys(steps)) if (without?.test(name)) delete steps[name];
    left = found.left;
  }
  if (process.env.E9_SHOW) console.log(`the boxes: ${Object.keys(steps).join(' | ')}`);
  // E9_ONLY: names between `;`, or a pattern between slashes.
  const wanted = process.env.E9_ONLY;
  const only =
    (wanted?.startsWith('/')
      ? Object.keys(steps).filter((name) => new RegExp(wanted.slice(1, -1)).test(name))
      : wanted?.split(';')) ?? (auto && !process.env.E9_FULL ? ci : undefined);
  if (auto && !wanted)
    for (const name of only ?? []) assert.ok(steps[name], `the screen has no box "${name}"`);
  const asOnDesktop = [];
  const found = {};
  const idle = [];
  const refused = {};
  for (const [name, step] of Object.entries(steps)) {
    if (only && !only.includes(name)) continue;
    const { first, change } = typeof step === 'function' ? { change: step } : step;
    const newOne = (...typed) =>
      fresh(async (at) => {
        for (const box of typed) await box(at);
      });
    try {
      const saved = await outcome(async () => {
        const no = await enter(later ? undefined : first);
        if (later)
          await reopened(no, async (at) => {
            await later(at);
            await first?.(at);
          });
        return { no };
      });
      if (saved.refused) {
        refused[name] = saved.refused;
        continue;
      }
      const { no } = saved.rows;
      const changed = await outcome(async () => {
        await reopened(no, change);
        return recorded();
      });
      await drop(no, changed.rows);
      const again = first ? { rows: one } : await outcome(() => newOne(change));
      if (changed.refused || again.refused) {
        if (changed.refused === again.refused) refused[name] = again.refused;
        else if (keeps[name] && !changed.refused) asOnDesktop.push(name);
        else
          found[name] =
            `changed: ${changed.refused ?? 'saved'}; fresh: ${again.refused ?? 'saved'}`;
        continue;
      }
      if (!first && !differences(one, again.rows, volatile).length) idle.push(name);
      let wrong = differences(changed.rows, again.rows, volatile);
      // Filled and emptied before the first save, a box can leave figures worked out from it; that is no fault either.
      if (first && wrong.length)
        wrong = differences(changed.rows, await newOne(first, change), volatile);
      const { why = keeps[name], only: columns } = Object(keeps[name]);
      const elsewhere = columns ? wrong.filter(({ at }) => !columns.test(at)) : [];
      if (elsewhere.length) found[name] = elsewhere;
      else if (keeps[name] && wrong.length) asOnDesktop.push(name);
      else if (keeps[name]) found[name] = `the desktop keeps figures here (${why})`;
      else if (wrong.length) found[name] = wrong;
    } catch (error) {
      found[name] = `did not run: ${String(error?.message ?? error).slice(0, 600)}`;
      await ctx.shot(page, `stopped-${name.replace(/\W+/g, '-')}`).catch(() => {});
    } finally {
      // What a stopped or refused box left behind goes, so that the next box starts from the same shop.
      const rest = differences({}, await recorded(), volatile);
      if (rest.length) await voucher.clear?.(page, newRows(before, await shopRows(ctx)));
    }
  }
  const boxes = Object.keys(steps).filter((name) => !only || only.includes(name)).length;
  return {
    found,
    idle,
    refused,
    left,
    asOnDesktop,
    volatile: [...volatile].sort(),
    tables: Object.keys(one),
    boxes,
  };
}

/** The CO_SET figures of the installer (CO_SET.json), which the shared browser company leaves blank for its older cases. */
const INSTALLER = { TAX_ROF: 2, LBR_ROF: 0, ITM_RATE_ROF: 0, LBR_TYPE: 'G' };
export async function withInstallerSettings(ctx, run) {
  const names = Object.keys(INSTALLER);
  const [was] = await ctx.rows(
    `SELECT ${names.map((n) => `"${n}"`).join(',')} FROM "CO_SET" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
  );
  const write = (values) =>
    ctx.owner.$executeRawUnsafe(
      `UPDATE "CO_SET" SET "TAX_ROF"=$2::int,"LBR_ROF"=$3::int,"ITM_RATE_ROF"=$4::int,"LBR_TYPE"=$5
        WHERE tenant_id=$1 AND "CO_CODE"='01'`,
      ctx.tenantId,
      ...names.map((n) => values[n]),
    );
  const items = [ctx.tenantId, SECOND_ITEMS.map((item) => item.code)];
  // B434: the first gold item has a product and the second items have none, so a product code that stays behind is seen.
  const product = (code) =>
    ctx.owner.$executeRawUnsafe(
      `UPDATE "ITEM_MAST" SET "PR_CODE"=$3 WHERE tenant_id=$1 AND "IT_CODE"=$2`,
      ...[ctx.tenantId, ITEMS.gold.code, code],
    );
  const [{ code: productWas }] = await ctx.rows(
    `SELECT "PR_CODE" AS code FROM "ITEM_MAST" WHERE tenant_id=$1 AND "IT_CODE"='${ITEMS.gold.code}'`,
  );
  await write(INSTALLER);
  await product('GO');
  for (const item of SECOND_ITEMS)
    await ctx.owner.$executeRawUnsafe(
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE","UNIT_NAME","IT_TOUCH","IT_WEST","IT_LBR_RATE","HSN_CODE")
       VALUES ($1,'01',$2,$3,$4,$5,'GMS',$6::numeric,$7::numeric,$8::numeric,$9)`,
      ...[ctx.tenantId, item.code, item.name, item.type, item.group],
      ...[item.touch, item.wastage, item.labour, item.hsn],
    );
  try {
    return await run();
  } finally {
    await ctx.owner.$executeRawUnsafe(
      `DELETE FROM "ITEM_MAST" WHERE tenant_id=$1 AND "IT_CODE" = ANY($2::text[])`,
      ...items,
    );
    await product(productWas);
    await write(was);
  }
}
