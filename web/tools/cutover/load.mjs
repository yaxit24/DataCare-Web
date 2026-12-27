#!/usr/bin/env node
/**
 * `cutover load` (WP-53 slice S4): loads one checked extraction into a trial tenant of the web database, and `clear` takes a
 * trial away again. Section 6 of orchestration/work/WP-53/cutover-design.md.
 *
 *   node tools/cutover/load.mjs load --from=<folder written by extract> --tenant=trial-<name> [--accept-rounding]
 *   node tools/cutover/load.mjs open --tenant=trial-<name> --co=<code> --login=<administrator> --password-file=<new file>
 *   node tools/cutover/load.mjs clear --tenant=trial-<name>
 *
 *  - Trials only: the tenant's name begins with "trial-" and the database is on this machine. Loading a live shop stays
 *    blocked (production-cutover-load in packages/core/containment.mjs); there is no switch for it here.
 *  - One transaction. It counts the rows of everybody else before and after; a difference takes everything back.
 *  - After the commit the runtime role, which sees one tenant only, counts again.
 *  - `open` gives the administrator a one-time password, written to the file and never printed, and every login its rights.
 *  - Every load and clearing is a row of data_repair_run.
 */
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadKnowledge } from './inventory.mjs';
import { InventoryError } from './safe-output.mjs';
import { openExtract, prepare } from './transform.mjs';

const ROWS_PER_INSERT = 1_000;
const LIMIT_MS = 30 * 60_000;
const OPERATION = 'cutover-load';
/** Web-only columns whose default is wrong for an imported row: nobody has a password yet. */
const FIXED = { LOGIN_MAST: { PASSWORD_RESET_REQUIRED: 'Y' } };
/** Kept when a trial is cleared: the record of what was done. */
const RECORDS = ['data_repair_run', 'audit_log', 'company_backup_run', 'company_reset_archive'];

export const quote = (name) => {
  if (!/^\w+$/.test(name)) throw new InventoryError('unexpected');
  return `"${name}"`;
};

export function assertTrial(tenant, url) {
  let host;
  try {
    host = new URL(url).hostname;
  } catch {
    throw new InventoryError('target-not-named');
  }
  if (
    !['127.0.0.1', 'localhost', '[::1]'].includes(host) ||
    !/^trial-[a-z0-9-]{1,18}$/.test(tenant)
  )
    throw new InventoryError('target-not-a-trial');
}

export async function assertRoles(owner, app) {
  const sees = async (client) =>
    (
      await client.$queryRawUnsafe(
        'SELECT (rolsuper OR rolbypassrls) AS all FROM pg_roles WHERE rolname=current_user',
      )
    )[0]?.all;
  if ((await sees(owner)) !== true || (await sees(app)) !== false)
    throw new InventoryError('target-role');
}

/** Runs `work` in one transaction that sees every tenant and one state of the database from beginning to end. */
export const asOwner = (owner, work) =>
  owner.$transaction(
    async (tx) => {
      await tx.$executeRawUnsafe('SET LOCAL row_security = off');
      await tx.$executeRawUnsafe(`SET LOCAL statement_timeout = ${LIMIT_MS}`);
      return work(tx);
    },
    { isolationLevel: 'RepeatableRead', maxWait: 10_000, timeout: LIMIT_MS },
  );

export const asTenant = (app, tenant, work) =>
  app.$transaction(
    async (tx) => {
      await tx.$executeRawUnsafe("SELECT set_config('app.tenant_id', $1, true)", tenant);
      return work(tx);
    },
    { maxWait: 10_000, timeout: LIMIT_MS },
  );

/** The rows outside this company: how many, and a sum over what is in them (not every table has a `row_id`). */
async function othersOf(tx, tables, tenant, coCode) {
  const seen = {};
  for (const { table, scoped } of tables) {
    const own = scoped
      ? 'tenant_id=$1 AND "CO_CODE" IS NOT DISTINCT FROM $2'
      : 'tenant_id=$1 AND $2::text IS NOT NULL';
    const [row] = await tx.$queryRawUnsafe(
      `SELECT count(*)::text AS n, coalesce(sum(hashtextextended(t::text,0)),0)::text AS content
         FROM ${quote(table)} t WHERE NOT (${own})`,
      ...[tenant, coCode],
    );
    seen[table] = `${row.n}/${row.content}`;
  }
  return JSON.stringify(seen);
}

const typesOf = async (tx, table) =>
  new Map(
    (
      await tx.$queryRawUnsafe(
        `SELECT attname AS name, format_type(atttypid, atttypmod) AS type FROM pg_attribute
          WHERE attrelid = to_regclass($1) AND attnum > 0 AND NOT attisdropped`,
        `public.${quote(table)}`,
      )
    ).map(({ name, type }) => [name, type]),
  );

/** Inserts text rows; Postgres reads each value with the column's own type, so nothing becomes a JavaScript number. */
export async function insertRows(tx, { table, like = table, columns, rows, tenant, keys, fixed }) {
  const types = await typesOf(tx, like);
  const names = [...columns, ...Object.keys(fixed)];
  if (names.some((name) => !types.has(name))) throw new InventoryError('load-failed', { table });
  // A table without a company (states, countries) belongs to the whole tenant: another company may have brought it.
  const only = keys
    ? ` WHERE NOT EXISTS (SELECT 1 FROM ${quote(table)} o WHERE o.tenant_id=$1::varchar AND ${keys
        .map((key) => `o.${quote(key)} IS NOT DISTINCT FROM x.${quote(key)}`)
        .join(' AND ')})`
    : '';
  const statement = `INSERT INTO ${quote(table)} (tenant_id, ${names.map(quote).join(', ')})
    SELECT $1::varchar, ${names.map((name) => `x.${quote(name)}`).join(', ')}
      FROM json_to_recordset($2::json) AS x(${names.map((name) => `${quote(name)} ${types.get(name)}`).join(', ')})${only}`;
  let inserted = 0;
  let batch = [];
  const flush = async () => {
    if (batch.length)
      inserted += await tx.$executeRawUnsafe(statement, tenant, JSON.stringify(batch));
    batch = [];
  };
  for (const row of rows) {
    batch.push({ ...row, ...fixed });
    if (batch.length === ROWS_PER_INSERT) await flush();
  }
  await flush();
  return inserted;
}

const record = (tx, { tenant, coCode, hash, counts, operator, reason }) =>
  tx.$executeRawUnsafe(
    `INSERT INTO "data_repair_run"
       (tenant_id,operation_id,co_code,state,preview_hash,counts,applied_counts,operator,reason,applied_at)
     VALUES ($1,$2,$3,'applied',$4,$5::jsonb,$5::jsonb,$6,$7,now())`,
    ...[tenant, OPERATION, coCode, hash, JSON.stringify(counts), operator, reason],
  );

/** Loads one extraction. `owner` and `app` are database clients of the two roles. */
export async function loadTrial({ owner, app, from, tenant, acceptRounding = false, knowledge }) {
  const known = knowledge ?? loadKnowledge();
  const extract = openExtract(from);
  const prepared = prepare(extract, known, { acceptRounding });
  if (!prepared.report.ready) throw new InventoryError('extraction-not-ready');
  await assertRoles(owner, app);
  const { coCode } = extract;
  const tables = Object.keys(extract.tables).map((table) => ({
    table,
    scoped: prepared.columns(table).includes('CO_CODE'),
  }));
  const source = createHash('sha256')
    .update(readFileSync(resolve(from, 'extract.json')))
    .digest('hex');
  let current;
  const loaded = {};
  try {
    await asOwner(owner, async (tx) => {
      for (const { table, scoped } of tables) {
        if (!scoped) continue;
        const [{ taken }] = await tx.$queryRawUnsafe(
          `SELECT EXISTS (SELECT 1 FROM ${quote(table)} WHERE tenant_id=$1 AND "CO_CODE"=$2) AS taken`,
          ...[tenant, coCode],
        );
        if (taken) throw new InventoryError('target-not-empty', { table });
      }
      const before = await othersOf(tx, tables, tenant, coCode);
      for (const { table, scoped } of tables) {
        current = table;
        const entry = known.entries.get(table);
        loaded[table] = await insertRows(tx, {
          ...{ table, tenant, columns: prepared.columns(table), rows: prepared.rows(table) },
          keys: scoped ? null : entry.keys.length ? entry.keys : prepared.columns(table),
          fixed: FIXED[table] ?? {},
        });
        if (scoped && loaded[table] !== extract.tables[table].rows)
          throw new InventoryError('load-count-differs', { table });
      }
      if ((await othersOf(tx, tables, tenant, coCode)) !== before)
        throw new InventoryError('load-touched-others');
      const [{ n }] = await tx.$queryRawUnsafe(
        'SELECT count(*)::int AS n FROM "data_repair_run" WHERE tenant_id=$1 AND operation_id=$2',
        ...[tenant, OPERATION],
      );
      // The run log takes one applied run per hash; the same extraction may be loaded again after a clearing.
      const hash = createHash('sha256').update(`${source}:${n}`).digest('hex');
      await record(tx, {
        ...{ tenant, coCode, hash, counts: loaded, operator: 'cutover tool' },
        reason: `trial load of extraction ${source}${acceptRounding ? ', rounding accepted' : ''}`,
      });
    });
  } catch (error) {
    if (error instanceof InventoryError) throw error;
    // The driver's message can quote a value of the row, so only the table and the kind of error are told.
    const state = error?.meta?.driverAdapterError?.cause?.originalCode;
    throw new InventoryError('load-failed', { table: current, state });
  }
  await asTenant(app, tenant, async (tx) => {
    for (const { table, scoped } of tables) {
      if (!scoped) continue;
      const [{ n }] = await tx.$queryRawUnsafe(
        `SELECT count(*)::int AS n FROM ${quote(table)} WHERE "CO_CODE"=$1`,
        coCode,
      );
      if (n !== extract.tables[table].rows)
        throw new InventoryError('load-count-differs', { table });
    }
  });
  const rows = Object.values(loaded).reduce((sum, n) => sum + n, 0);
  return { tenant, tables: tables.length, rows, loaded };
}

/** Deletes everything a trial tenant has, except the record of what was done with it. */
export async function clearTrial({ owner, app, tenant }) {
  await assertRoles(owner, app);
  const removed = {};
  await asOwner(owner, async (tx) => {
    const tables = await tx.$queryRawUnsafe(
      `SELECT c.relname AS name FROM pg_class c JOIN pg_attribute a ON a.attrelid=c.oid AND a.attname='tenant_id'
        WHERE c.relnamespace='public'::regnamespace AND c.relkind='r' ORDER BY 1`,
    );
    for (const { name } of tables) {
      if (RECORDS.includes(name)) continue;
      const n = await tx.$executeRawUnsafe(`DELETE FROM ${quote(name)} WHERE tenant_id=$1`, tenant);
      if (n) removed[name] = n;
    }
    await record(tx, {
      ...{ tenant, coCode: '', counts: removed, operator: 'cutover tool', reason: 'trial cleared' },
      hash: createHash('sha256').update(`clear:${Date.now()}`).digest('hex'),
    });
  });
  const rows = Object.values(removed).reduce((sum, n) => sum + n, 0);
  return { tenant, tables: Object.keys(removed).length, rows };
}

/** Gives the company's administrator a one-time password. `openCompany` is the web's own openImportedCompany. */
export async function openTrial({ app, tenant, co, login, passwordFile, openCompany }) {
  const password = randomBytes(12).toString('base64url');
  try {
    writeFileSync(passwordFile, `${password}\n`, { flag: 'wx', mode: 0o600 });
  } catch {
    throw new InventoryError('password-file');
  }
  let opened = null;
  try {
    opened = await openCompany(
      app,
      { tenantId: tenant, coCode: co },
      { loginName: login, password },
    );
  } finally {
    if (!opened) rmSync(passwordFile, { force: true });
  }
  if (!opened) throw new InventoryError('login-not-found');
  return { tenant, logins: opened.logins };
}

const NEEDS = { load: ['from'], open: ['co', 'login', 'password-file'], clear: [] };

export function parseArguments(args) {
  const [command, ...rest] = args;
  if (!Object.hasOwn(NEEDS, command ?? '')) throw new InventoryError('load-usage');
  const options = { command, acceptRounding: false };
  for (const argument of rest) {
    const [, name, value] = argument.match(/^--(from|tenant|co|login|password-file)=(.+)$/s) ?? [];
    if (argument === '--accept-rounding' && command === 'load') options.acceptRounding = true;
    else if (name && options[name] === undefined) options[name] = value.trim();
    else throw new InventoryError('argument-not-allowed');
  }
  const given = Object.keys(options).filter(
    (name) => !['command', 'acceptRounding'].includes(name),
  );
  if (given.sort().join() !== ['tenant', ...NEEDS[command]].sort().join())
    throw new InventoryError('load-usage');
  return options;
}

export async function main(args, env, { open, openCompany, out, err }) {
  const clients = [];
  try {
    const options = parseArguments(args);
    const { MIGRATE_DATABASE_URL: ownerUrl, DATABASE_URL: appUrl } = env;
    if (!ownerUrl || !appUrl) throw new InventoryError('target-not-named');
    for (const url of [ownerUrl, appUrl]) assertTrial(options.tenant, url);
    for (const url of [ownerUrl, appUrl]) clients.push(await open(url));
    const [owner, app] = clients;
    const run = { load: loadTrial, clear: clearTrial, open: openTrial }[options.command];
    const result = await run({
      ...{ ...options, owner, app, openCompany },
      passwordFile: options['password-file'],
    });
    out(`${JSON.stringify(result, null, 1)}\n`);
    return 0;
  } catch (error) {
    err(
      `${(error instanceof InventoryError ? error : new InventoryError('unexpected')).message}\n`,
    );
    return 1;
  } finally {
    for (const client of clients) await client.$disconnect().catch(() => {});
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  process.exitCode = await main(process.argv.slice(2), process.env, {
    open: async (url) => {
      const { PrismaClient } = await import('../../packages/db/dist/index.js');
      return new PrismaClient({ datasourceUrl: url, errorFormat: 'minimal', log: [] });
    },
    openCompany: async (...input) => {
      const { openImportedCompany } =
        await import('../../apps/api/dist/modules/rbac/userMaster.js');
      return openImportedCompany(...input);
    },
    out: (text) => process.stdout.write(text),
    err: (text) => process.stderr.write(text),
  });
