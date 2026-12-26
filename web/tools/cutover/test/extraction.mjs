import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

/** Writes a folder as the extractor does. `tables` = { NAME: { columns: { X: 'varchar' }, rows: [[...]] } }. */
export function writeExtraction(directory, tables, { complete = true, coCode = '01' } = {}) {
  const extracted = {};
  for (const [table, { columns, rows, secret = [] }] of Object.entries(tables)) {
    const text = rows.map((row) => `${JSON.stringify(row)}\n`).join('');
    const file = `${table}.00001.ndjson.gz`;
    writeFileSync(join(directory, file), gzipSync(text));
    extracted[table] = {
      source: 'year',
      rows: rows.length,
      columns: Object.entries(columns).map(([name, type]) => ({
        name,
        type,
        ...(secret.includes(name) ? { secret: true } : {}),
      })),
      chunks: [
        { file, rows: rows.length, sha256: createHash('sha256').update(text).digest('hex') },
      ],
    };
  }
  if (complete)
    writeFileSync(
      join(directory, 'extract.json'),
      JSON.stringify({ kind: 'datacare.cutover-extract/1', complete, coCode, extracted }),
    );
  return directory;
}
