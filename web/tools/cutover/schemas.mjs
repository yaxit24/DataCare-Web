/**
 * The schemas the cutover tools compare: the desktop baseline (structure files of a real company database), what
 * the desktop's own updater adds later (`desktop-updates.json`), and the web's Prisma schema. Structure only.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
export const webRoot = resolve(here, '../..');
export const repoRoot = resolve(webRoot, '..');
export const manifestDirectory = resolve(webRoot, 'migration/datacare-next/v1');
const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));

/** Two structure files of the same company database; the second has types, keys and one more table (TAG_DATA). */
export function loadBaseline() {
  const names = readJson(
    resolve(repoRoot, 'project-memory/parity/DESKTOP-REAL-SCHEMA.json'),
  ).tables;
  const typed = readJson(
    resolve(repoRoot, 'project-memory/catalogs/realdb-schema-full.json'),
  ).tables;
  const tables = {};
  for (const table of [...new Set([...Object.keys(names), ...Object.keys(typed)])].sort()) {
    const columns = {};
    // `len` is sys.columns.max_length, in bytes: an nvarchar holds half as many characters.
    for (const c of typed[table]?.columns ?? [])
      columns[c.col] = { type: c.type, length: c.type === 'nvarchar' ? c.len / 2 : c.len };
    for (const name of names[table] ?? []) columns[name] ??= { type: null, length: null };
    tables[table] = { columns, primaryKey: typed[table]?.pk ?? [], inReal145: table in names };
  }
  return tables;
}

export const loadDesktopUpdates = () =>
  readJson(resolve(manifestDirectory, 'desktop-updates.json')).tables;
export const loadManifest = () => readJson(resolve(manifestDirectory, 'ownership-manifest.json'));

/** Tables, columns and unique keys of schema.prisma, by database name. */
export function parsePrismaSchema(text) {
  const tables = {};
  for (const [, model, body] of text.matchAll(/^model (\w+) \{\r?\n([\s\S]*?)^\}/gm)) {
    const columns = {};
    const fieldToColumn = {};
    const uniqueFields = [];
    for (const raw of body.split(/\r?\n/)) {
      const line = raw.replace(/\/\/.*$/, '').trim();
      const unique = line.match(/^@@(?:unique|id)\(\[([^\]]+)\]/);
      if (unique) uniqueFields.push(unique[1].split(',').map((f) => f.trim().replace(/\(.*/, '')));
      const field = line.match(/^(\w+)\s+(\w+)(\?|\[\])?(.*)$/);
      if (!field) continue;
      const [, name, type, suffix, attributes] = field;
      if (suffix === '[]' || attributes.includes('@relation')) continue;
      const column = attributes.match(/@map\("([^"]+)"\)/)?.[1] ?? name;
      const width = attributes.match(/@db\.(?:VarChar|Char)\((\d+)\)/);
      const decimal = attributes.match(/@db\.Decimal\((\d+),\s*(\d+)\)/);
      fieldToColumn[name] = column;
      columns[column] = {
        type,
        // Date, Timestamp or Timestamptz; Prisma's undecorated DateTime is a timestamp without a zone.
        native: attributes.match(/@db\.(\w+)/)?.[1] ?? null,
        width: width ? Number(width[1]) : null,
        // Prisma's undecorated Decimal is numeric(65,30); a Float is a double and rounds nothing.
        scale: decimal ? Number(decimal[2]) : null,
        precision: decimal ? Number(decimal[1]) : null,
        required: suffix !== '?',
        hasDefault: attributes.includes('@default'),
      };
    }
    const uniques = uniqueFields
      .map((fields) => fields.map((f) => fieldToColumn[f]).filter((c) => c !== 'tenant_id'))
      .filter((fields) => fields.length && fields.join() !== 'row_id');
    tables[body.match(/@@map\("([^"]+)"\)/)?.[1] ?? model] = { columns, uniques };
  }
  return tables;
}

export const loadWebSchema = () =>
  parsePrismaSchema(readFileSync(resolve(webRoot, 'packages/db/prisma/schema.prisma'), 'utf8'));

/** Conversions that are not covered by the general numeric/text rules and need a named transform (S3). */
export function typeChange(source, web) {
  if (!source.type) return null;
  const from = source.type;
  if (from === 'float')
    return ['Decimal', 'Float'].includes(web.type) ? null : `float->${web.type}`;
  if (/^n?varchar$|^n?char$/.test(from)) return web.type === 'String' ? null : `text->${web.type}`;
  if (/int$/.test(from)) return web.type === 'Int' ? null : `integer->${web.type}`;
  if (/^(small)?date(time)?$/.test(from)) return web.type === 'DateTime' ? null : `${from}->text`;
  return from === 'image' && web.type === 'Bytes' ? null : `${from}->${web.type}`;
}

/** Everything about one table the manifest must state and S0 needs, computed from the schemas. */
export function compareTable(source, updates, web) {
  const result = { typeChanges: {}, narrower: {}, webOnly: [], noWebHome: [], webUnique: [] };
  const all = { ...updates, ...source.columns };
  for (const [name, column] of Object.entries(all)) {
    const target = web.columns[name];
    if (!target) {
      result.noWebHome.push(name);
      continue;
    }
    const change = typeChange(column, target);
    if (change) result.typeChanges[name] = change;
    if (/char$/.test(column.type ?? '') && target.width && column.length > target.width)
      result.narrower[name] = [column.length, target.width];
  }
  result.webOnly = Object.keys(web.columns)
    .filter((name) => !(name in all) && name !== 'tenant_id' && name !== 'row_id')
    .sort();
  result.webUnique = web.uniques.filter((key) => key.join() !== source.primaryKey.join());
  result.noWebHome.sort();
  return result;
}
