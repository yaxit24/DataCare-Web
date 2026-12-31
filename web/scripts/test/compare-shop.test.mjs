import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rowOf } from '../compare-shop.mjs';

// PostgreSQL passes at most 100 arguments to a function; SL_DATA alone has more columns than that.
test('a wide table is read in calls of at most 100 columns, each column once and in order', () => {
  const columns = Array.from({ length: 215 }, (_, i) => `C${i}`);
  const calls = [...rowOf(columns).matchAll(/jsonb_build_array\(([^)]*)\)/g)].map((m) =>
    m[1].split(','),
  );
  assert.ok(calls.every((call) => call.length <= 100));
  assert.deepEqual(
    calls.flat(),
    columns.map((name) => `"${name}"`),
  );
});
