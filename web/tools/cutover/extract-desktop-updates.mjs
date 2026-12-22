#!/usr/bin/env node
/**
 * The columns and tables the desktop's own updater adds (`ALTER TABLE ... ADD`, `CREATE TABLE` in its C# source) that
 * the captured baseline of April 2025 does not have. A shop on a current desktop build has them; the baseline alone
 * would call them unknown. Each entry cites the source line. Structure only; no database is read.
 *
 *   node tools/cutover/extract-desktop-updates.mjs           # check the committed file
 *   node tools/cutover/extract-desktop-updates.mjs --write   # regenerate it
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import prettier from 'prettier';
import { loadBaseline, manifestDirectory, repoRoot } from './schemas.mjs';

const sourceDirectory = resolve(repoRoot, 'unified/src/csharp/DataCareNext');
const COLUMN =
  /^\s*\[?(\w+)\]?\s+\[?(varchar|nvarchar|float|int|smallint|datetime|date|image)\]?(?:\s*\((\d+|max)\))?/i;
/** The desktop's connections: Dc = year database, Mc = NextMain, Img = NextImage, Crm and Scm = add-on databases. */
const DATABASE = {
  Dc: 'year',
  DcSave: 'year',
  Mc: 'main',
  Img: 'image',
  Crm: 'crm',
  Scm: 'scheme',
};

/** Splits a column list at the commas that are not inside parentheses. */
function splitColumns(text) {
  const parts = [''];
  let depth = 0;
  for (const char of text) {
    if (char === ')' && depth === 0) break;
    if (char === '(') depth += 1;
    if (char === ')') depth -= 1;
    if (char === ',' && depth === 0) parts.push('');
    else parts[parts.length - 1] += char;
  }
  return parts;
}

export function extractDesktopUpdates() {
  const baseline = loadBaseline();
  const tables = {};
  for (const file of readdirSync(sourceDirectory)
    .filter((f) => f.endsWith('.cs'))
    .sort()) {
    const lines = readFileSync(resolve(sourceDirectory, file), 'utf8').split(/\r?\n/);
    lines.forEach((line, index) => {
      for (const statement of line.matchAll(
        /(ALTER TABLE|CREATE TABLE)\s+\[?(\w+)\]?\s*(ADD\s|\()([^"]*)/gi,
      )) {
        const [, verb, rawTable, marker, body] = statement;
        if (/^alter/i.test(verb) !== /^add/i.test(marker)) continue;
        const table = rawTable.toUpperCase();
        const call = lines
          .slice(index, index + 12)
          .join('\n')
          .match(/ExeQute(DcSave|Dc|Mc|Img|Crm|Scm)\(/);
        const database = DATABASE[call?.[1]];
        if (!database) continue;
        for (const part of splitColumns(body)) {
          const column = part.match(COLUMN);
          if (!column) continue;
          const name = column[1].toUpperCase();
          if (baseline[table]?.columns[name]) continue;
          const key = database === 'year' || database === 'main' ? table : `${database}:${table}`;
          const length = column[3] ? (column[3].toLowerCase() === 'max' ? -1 : +column[3]) : null;
          const entry = ((tables[key] ??= {})[name] ??= {
            type: column[2].toLowerCase(),
            length,
            source: `${file}:${index + 1}`,
          });
          // Later statements widen a column; keep the widest declaration.
          if (length !== null && entry.length !== null && entry.length !== -1)
            entry.length = length === -1 ? -1 : Math.max(entry.length, length);
        }
      }
    });
  }
  const sorted = (object) =>
    Object.fromEntries(Object.entries(object).sort(([a], [b]) => (a < b ? -1 : 1)));
  return {
    kind: 'datacare.desktop-updates/1',
    source: 'unified/src/csharp/DataCareNext/*.cs (tools/cutover/extract-desktop-updates.mjs)',
    note: 'Columns the desktop adds to itself that the April 2025 baseline lacks. Keys with a prefix are tables of the NextImage (image:), CRM (crm:) and scheme (scheme:) databases, which the Lite import does not read.',
    tables: sorted(Object.fromEntries(Object.entries(tables).map(([t, c]) => [t, sorted(c)]))),
  };
}

export async function renderDesktopUpdates() {
  const path = resolve(manifestDirectory, 'desktop-updates.json');
  const options = (await prettier.resolveConfig(path)) ?? {};
  return prettier.format(JSON.stringify(extractDesktopUpdates()), { ...options, parser: 'json' });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const path = resolve(manifestDirectory, 'desktop-updates.json');
  const text = await renderDesktopUpdates();
  if (process.argv.includes('--write')) writeFileSync(path, text);
  else if (readFileSync(path, 'utf8').replace(/\r\n/g, '\n') !== text) {
    console.error('desktop-updates.json is stale: run with --write and review the diff');
    process.exit(1);
  }
}
