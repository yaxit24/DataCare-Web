#!/usr/bin/env node
/**
 * Compares two copies of one shop's database, table by table and row by row: the copy before an update and the copy after.
 *
 *   BEFORE_DSN=postgresql://… AFTER_DSN=postgresql://… node scripts/compare-shop.mjs [--values] [--skip=table,table]
 *
 * It only reads (READ ONLY transactions). The role must see every tenant: a superuser or one with BYPASSRLS, or it stops.
 * Without --values it prints names and counts only, no content of any row, so its answer can be passed on. Columns that
 * only one side has are named and left out of the comparison of rows. It ends with 1 when a row is gone or changed, with 0
 * when rows were only added or nothing differs: read the added ones too, each must come from a migration.
 */
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = createRequire(new URL('../packages/db/package.json', import.meta.url));
const pg = createRequire(root.resolve('@prisma/adapter-pg'))('pg');
const quote = (name) => `"${name.replaceAll('"', '""')}"`;

async function open(dsn) {
  const client = new pg.Client({ connectionString: dsn });
  await client.connect();
  await client.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
  const { rows } = await client.query(
    'SELECT rolsuper OR rolbypassrls AS all_rows FROM pg_roles WHERE rolname=current_user',
  );
  if (!rows[0]?.all_rows)
    throw new Error('this role does not see every tenant; use the owner or a BYPASSRLS role');
  return client;
}

/** table → { columns, key } of the public schema. */
async function tablesOf(client) {
  const { rows } = await client.query(
    `SELECT c.relname AS name,
            array_agg(a.attname::text ORDER BY a.attnum) AS columns,
            coalesce((SELECT array_agg(k.attname::text ORDER BY k.attnum) FROM pg_index i
                        JOIN pg_attribute k ON k.attrelid=c.oid AND k.attnum = ANY(i.indkey)
                       WHERE i.indrelid=c.oid AND i.indisprimary), '{}') AS key
       FROM pg_class c JOIN pg_attribute a ON a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped
      WHERE c.relnamespace='public'::regnamespace AND c.relkind='r'
      GROUP BY c.oid, c.relname ORDER BY 1`,
  );
  return new Map(rows.map((row) => [row.name, row]));
}

/** All columns of a row as one value. A function takes at most 100 arguments and SL_DATA has more columns than that. */
export const rowOf = (columns) =>
  Array.from(
    { length: Math.ceil(columns.length / 90) },
    (_, i) =>
      `jsonb_build_array(${columns
        .slice(i * 90, i * 90 + 90)
        .map(quote)
        .join(',')})`,
  ).join('||');

/** How often each distinct row stands in the table, by its checksum; the rows themselves stay in the database. */
async function checksums(client, table, columns) {
  const row = rowOf(columns);
  const { rows } = await client.query(
    `SELECT md5((${row})::text) AS sum, count(*)::int AS n FROM ${quote(table)} GROUP BY 1`,
  );
  return new Map(rows.map(({ sum, n }) => [sum, n]));
}
const surplus = (one, other) =>
  [...one].flatMap(([sum, n]) =>
    n > (other.get(sum) ?? 0) ? [[sum, n - (other.get(sum) ?? 0)]] : [],
  );
const total = (counts) => counts.reduce((sum, [, n]) => sum + n, 0);

async function rowsBySum(client, table, columns, sums) {
  const row = rowOf(columns);
  const { rows } = await client.query(
    `SELECT ${columns.map((c) => `${quote(c)}::text`).join(',')} FROM ${quote(table)} WHERE md5((${row})::text) = ANY($1)`,
    [sums],
  );
  return rows;
}

export async function compareShops(beforeDsn, afterDsn, { values = false, skip = [], print }) {
  const before = await open(beforeDsn);
  const after = await open(afterDsn);
  const result = { same: 0, rows: 0, added: 0, changed: 0, gone: 0 };
  try {
    const [old, now] = [await tablesOf(before), await tablesOf(after)];
    for (const name of [...old.keys()].filter((table) => !now.has(table))) {
      const [{ n }] = (await before.query(`SELECT count(*)::int n FROM ${quote(name)}`)).rows;
      result.gone += n;
      print(`${name}: the table is gone, with ${n} rows`);
    }
    for (const name of [...now.keys()].filter((table) => !old.has(table)))
      print(`${name}: new table`);
    for (const [name, { columns: oldColumns, key }] of old) {
      if (!now.has(name) || skip.includes(name)) continue;
      const newColumns = now.get(name).columns;
      const columns = oldColumns.filter((column) => newColumns.includes(column));
      for (const column of oldColumns.filter((c) => !newColumns.includes(c)))
        print(`${name}: the column ${column} is gone`);
      for (const column of newColumns.filter((c) => !oldColumns.includes(c)))
        print(`${name}: new column ${column}`);
      const [was, is] = [
        await checksums(before, name, columns),
        await checksums(after, name, columns),
      ];
      result.rows += total([...was]);
      const [lost, extra] = [surplus(was, is), surplus(is, was)];
      if (!lost.length && !extra.length) {
        result.same++;
        continue;
      }
      const lostRows = await rowsBySum(
        before,
        name,
        columns,
        lost.map(([sum]) => sum),
      );
      const extraRows = await rowsBySum(
        after,
        name,
        columns,
        extra.map(([sum]) => sum),
      );
      const id = (row) => JSON.stringify(key.map((column) => row[column]));
      const byKey = new Map(key.length ? extraRows.map((row) => [id(row), row]) : []);
      const pairs = lostRows.map((row) => [row, byKey.get(id(row))]);
      const changed = pairs.filter(([, twin]) => twin);
      const names = new Set(
        changed.flatMap(([row, twin]) => columns.filter((column) => row[column] !== twin[column])),
      );
      const gone = total(lost) - changed.length;
      const added = total(extra) - changed.length;
      result.changed += changed.length;
      result.gone += gone;
      result.added += added;
      print(
        `${name}: ${total([...was])} -> ${total([...is])} rows; gone ${gone}, changed ${changed.length}, added ${added}` +
          (names.size ? `; changed columns ${[...names].join(', ')}` : ''),
      );
      if (!values) continue;
      for (const row of lostRows.slice(0, 5)) print(`   before ${JSON.stringify(row)}`);
      for (const row of extraRows.slice(0, 5)) print(`   after  ${JSON.stringify(row)}`);
    }
  } finally {
    await before.end();
    await after.end();
  }
  print(
    `COMPARE_SHOP ${result.rows} rows before; ${result.same} tables the same; ` +
      `gone ${result.gone}, changed ${result.changed}, added ${result.added}`,
  );
  return result;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { BEFORE_DSN, AFTER_DSN } = process.env;
  if (!BEFORE_DSN || !AFTER_DSN) {
    console.error(
      'Set BEFORE_DSN and AFTER_DSN: the database before the update and the one after it.',
    );
    process.exit(2);
  }
  const skip =
    process.argv
      .find((arg) => arg.startsWith('--skip='))
      ?.slice(7)
      .split(',') ?? [];
  const { gone, changed } = await compareShops(BEFORE_DSN, AFTER_DSN, {
    values: process.argv.includes('--values'),
    skip,
    print: (line) => console.log(line),
  });
  process.exitCode = gone || changed ? 1 : 0;
}
