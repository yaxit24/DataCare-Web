import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_BUSINESS_TIME_ZONE,
  addDays,
  businessTimeZone,
  businessToday,
  dmy,
  fiscalYearStart,
} from './features/fixtures/businessClock.mjs';

/**
 * The feature cases' clock (features/fixtures/businessClock.mjs) is the API's business clock (B37, B41;
 * web/apps/api/src/modules/shared/businessClock.ts): the shop's day in BUSINESS_TIME_ZONE, else PRINT_TIME_ZONE, else
 * Asia/Kolkata, whatever zone the process runs in. The harness runs the browser in that zone. The test processes run
 * in UTC (scripts/parity-test-env.mjs), where the process's own day is yesterday in the shop from 00:00 to 05:30 IST:
 * CI on 2 Dec 2026 at 00:22 IST failed tag-stock.journey.lifecycle-through-screens,
 * tag-stock.reverse.delete-source-vouchers and purchase-report.formula.register-item-party-group-totals on that.
 */
// 00:22 IST on Wednesday 2 December 2026, 18:52 UTC on Tuesday 1 December: the CI run that failed.
const AFTER_MIDNIGHT_IST = new Date('2026-12-01T18:52:00.000Z');
const processDay = (instant) =>
  `${instant.getFullYear()}-${String(instant.getMonth() + 1).padStart(2, '0')}-${String(instant.getDate()).padStart(2, '0')}`;

const saved = Object.fromEntries(
  ['TZ', 'BUSINESS_TIME_ZONE', 'PRINT_TIME_ZONE'].map((name) => [name, process.env[name]]),
);
const restore = () => {
  for (const [name, value] of Object.entries(saved))
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
};
const clearZones = () => {
  delete process.env.BUSINESS_TIME_ZONE;
  delete process.env.PRINT_TIME_ZONE;
};

test('the cases read the business zone as the API does, never the process zone', (t) => {
  t.after(restore);
  assert.equal(businessTimeZone({}), DEFAULT_BUSINESS_TIME_ZONE);
  assert.equal(DEFAULT_BUSINESS_TIME_ZONE, 'Asia/Kolkata');
  assert.equal(businessTimeZone({ TZ: 'UTC' }), 'Asia/Kolkata');
  assert.equal(businessTimeZone({ PRINT_TIME_ZONE: ' Asia/Dubai ' }), 'Asia/Dubai');
  assert.equal(
    businessTimeZone({ BUSINESS_TIME_ZONE: 'Europe/London', PRINT_TIME_ZONE: 'Asia/Dubai' }),
    'Europe/London',
  );
  assert.equal(businessTimeZone({ BUSINESS_TIME_ZONE: '  ', PRINT_TIME_ZONE: '' }), 'Asia/Kolkata');
  process.env.TZ = 'UTC';
  clearZones();
  assert.equal(businessTimeZone(), 'Asia/Kolkata');
});

test('just after midnight in India the shop is on the next day while a UTC process is not', (t) => {
  t.after(restore);
  for (const [zone, offset, day] of [
    ['UTC', 0, '2026-12-01'],
    ['Asia/Kolkata', -330, '2026-12-02'],
    ['America/New_York', 300, '2026-12-01'],
  ]) {
    process.env.TZ = zone;
    clearZones();
    assert.equal(new Date('2026-01-01T00:00:00Z').getTimezoneOffset(), offset, `${zone} in effect`);
    // What the helpers read before: the process's own day, which follows the process zone.
    assert.equal(processDay(AFTER_MIDNIGHT_IST), day, `the ${zone} process day`);
    // What the API and the browser read: the shop's day, whatever the process zone.
    assert.equal(businessToday(AFTER_MIDNIGHT_IST), '2026-12-02', `the shop's day under ${zone}`);
  }
});

test('the shop day turns at 00:00 IST and follows a configured zone', (t) => {
  t.after(restore);
  clearZones();
  assert.equal(businessToday(new Date('2026-12-01T18:29:59.999Z')), '2026-12-01');
  assert.equal(businessToday(new Date('2026-12-01T18:30:00.000Z')), '2026-12-02');
  assert.equal(businessToday(new Date('2026-12-02T00:00:00.000Z')), '2026-12-02');
  process.env.BUSINESS_TIME_ZONE = 'UTC';
  assert.equal(businessToday(AFTER_MIDNIGHT_IST), '2026-12-01');
  process.env.BUSINESS_TIME_ZONE = 'Pacific/Kiritimati';
  assert.equal(businessToday(new Date('2026-12-01T10:00:00.000Z')), '2026-12-02');
  assert.equal(businessToday(AFTER_MIDNIGHT_IST, 'America/Los_Angeles'), '2026-12-01');
  assert.throws(() => businessToday(new Date('x')), RangeError);
});

test('the fiscal year turns on 1 April in the shop, not on the UTC day', (t) => {
  t.after(restore);
  process.env.TZ = 'UTC';
  clearZones();
  // 00:22 IST on 1 April 2027: the UTC day, and so a UTC process, is still 31 March.
  const instant = new Date('2027-03-31T18:52:00.000Z');
  assert.equal(processDay(instant), '2027-03-31');
  assert.equal(fiscalYearStart(businessToday(instant)), 2027);
  assert.equal(fiscalYearStart('2027-03-31'), 2026);
  assert.equal(fiscalYearStart('2027-01-01'), 2026);
  assert.equal(fiscalYearStart('2026-12-02'), 2026);
});

test('day arithmetic and the desktop mask stay on the calendar', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2028-03-01', -1), '2028-02-29');
  assert.equal(addDays('2026-12-02', 0), '2026-12-02');
  assert.equal(dmy('2026-12-02'), '02/12/2026');
});

/**
 * No feature source reads a calendar day from another clock: `new Date()` read with local getters or `toISOString()`
 * is the process's day, `CURRENT_DATE` is the database's, and the process zone (TZ) is not the shop's. Allowed below:
 * instants that are real moments on purpose (run records), never a business day. Each entry must still match a
 * line, so a stale entry fails too.
 */
const features = join(dirname(fileURLToPath(import.meta.url)), 'features');
const CLOCK_FILE = 'fixtures/businessClock.mjs';
const PATTERNS = [
  ['new Date()', /\bnew Date\(\)/],
  ['new Date(Date.now() ...)', /\bnew Date\(\s*Date\.now\(\)/],
  ['CURRENT_DATE', /\bCURRENT_DATE\b/i],
  ['process.env.TZ', /process\.env\.TZ\b/],
];
const ALLOWED = [
  {
    file: 'run-features.mjs',
    contains: 'startedAt: new Date().toISOString()',
    reason: 'run record',
  },
  {
    file: 'run-features.mjs',
    contains: 'finishedAt = new Date().toISOString()',
    reason: 'run record',
  },
  {
    file: 'surface/runner.mjs',
    contains: 'finishedAt: new Date().toISOString()',
    reason: 'run record',
  },
  { file: 'harness.mjs', contains: 'startedAt = new Date().toISOString()', reason: 'case record' },
  { file: 'harness.mjs', contains: 'finishedAt: new Date().toISOString()', reason: 'case record' },
  {
    file: 'modules/dataBackup.mjs',
    contains: 'const started = new Date()',
    reason:
      'the backup file name carries the API process clock (ops/backupFilename.ts), checked as such',
  },
  {
    file: 'modules/dataBackup.mjs',
    contains: 'stamp(new Date())',
    reason:
      'the backup file name carries the API process clock (ops/backupFilename.ts), checked as such',
  },
];

function* sources(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* sources(path);
    else if (entry.name.endsWith('.mjs')) yield path;
  }
}

function scan() {
  const found = [];
  for (const path of sources(features)) {
    const file = relative(features, path).split(sep).join('/');
    if (file === CLOCK_FILE) continue;
    readFileSync(path, 'utf8')
      .split('\n')
      .forEach((text, index) => {
        if (/^\s*(\/\/|\*)/.test(text)) return; // comments
        for (const [pattern, re] of PATTERNS)
          if (re.test(text)) found.push({ file, line: index + 1, text: text.trim(), pattern });
      });
  }
  return found;
}

test('feature cases read today only through fixtures/businessClock.mjs', () => {
  const found = scan();
  const unexplained = found
    .filter((f) => !ALLOWED.some((a) => a.file === f.file && f.text.includes(a.contains)))
    .map((f) => `${f.file}:${f.line}: ${f.pattern}: ${f.text}`);
  assert.deepEqual(unexplained, []);
  const stale = ALLOWED.filter(
    (a) => !found.some((f) => f.file === a.file && f.text.includes(a.contains)),
  ).map((a) => `${a.file}: ${a.contains}`);
  assert.deepEqual(stale, []);
});
