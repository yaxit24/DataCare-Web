import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * B37, B41 (WP-X3): one business clock. Every "now" and every "today" a writer stamps or a report defaults to comes
 * from `modules/shared/businessClock.ts`, the shop's wall clock in the business time zone, as the desktop stamps the
 * shop PC's `Now` (MS_OPNCOMP.cs:1366, TR_SALE.cs:15054). A server clock read anywhere else (`new Date()`,
 * `Date.now()`, SQL `CURRENT_DATE` / `CURRENT_TIMESTAMP` / `LOCALTIMESTAMP` / `now()`) is the UTC or database clock and
 * disagrees with business-dated rows between 00:00 and 05:30 in India. This test fails when one regrows.
 *
 * Out of scope: modules/ops, modules/auth and modules/integrations (session expiry, backups, device links measure
 * real time, not the shop's day). Allowed below: instants that are real moments on purpose (ISO `...Z` metadata of a
 * web-only table or response, expiry and elapsed-time arithmetic), never a desktop business column. Each entry must
 * still match a line, so a stale entry fails too.
 */
const api = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ROOTS = ['src/modules', 'src/routes'];
const EXCLUDED = ['src/modules/ops/', 'src/modules/auth/', 'src/modules/integrations/'];
const CLOCK_FILE = 'src/modules/shared/businessClock.ts';

const PATTERNS: Array<[string, RegExp]> = [
  ['new Date()', /\bnew Date\(\)/],
  ['Date.now()', /\bDate\.now\(\)/],
  // SQL keywords match in any case: shared/lastDayLock.ts read the database's day as `current_date` and slipped past
  // an upper-case-only pattern, locking the day before yesterday from 00:00 to 05:30 IST.
  ['CURRENT_DATE', /\bCURRENT_DATE\b/i],
  ['CURRENT_TIMESTAMP', /\bCURRENT_TIMESTAMP\b/i],
  ['LOCALTIMESTAMP', /\bLOCALTIMESTAMP\b/i],
  ['SQL now()', /(?<![.\w])now\(\)/i],
];

const ALLOWED: Array<{ file: string; contains: string; reason: string }> = [
  {
    file: 'src/modules/parity/bundleDiff.ts',
    contains: 'comparedAt: new Date().toISOString()',
    reason: 'report metadata instant',
  },
  {
    file: 'src/modules/reports/reportDiff.ts',
    contains: 'comparedAt: new Date().toISOString()',
    reason: 'report metadata instant',
  },
  {
    file: 'src/modules/utilities/estimateReset.ts',
    contains: 'generatedAt: new Date().toISOString()',
    reason: 'preview metadata instant',
  },
  {
    file: 'src/modules/utilities/dataRefresh.ts',
    contains: 'ranAt: new Date().toISOString()',
    reason: 'run metadata instant',
  },
  {
    file: 'src/modules/utilities/dataExport.ts',
    contains: 'generatedAt: new Date().toISOString()',
    reason: 'export metadata instant',
  },
  {
    file: 'src/modules/stock/tagInvariants.ts',
    contains: 'checkedAt: new Date().toISOString()',
    reason: 'check metadata instant',
  },
  {
    file: 'src/modules/utilities/dataRepair.ts',
    contains: 'Date.now() - generatedAt',
    reason: 'backup age in real time',
  },
  {
    file: 'src/modules/utilities/dataRepair.ts',
    contains: 'authority.reauthentication ? new Date()',
    reason: 'web audit instant',
  },
  {
    file: 'src/modules/utilities/dataRepair.ts',
    contains: '$13,now(),$14::jsonb',
    reason: 'data_repair_run.applied_at, a web table',
  },
  {
    file: 'src/modules/utilities/dataRefreshUndo.ts',
    contains: 'authority.reauthentication ? new Date()',
    reason: 'web audit instant',
  },
  {
    file: 'src/modules/utilities/dataRefreshUndo.ts',
    contains: '$12,now(),$13::bigint)',
    reason: 'data_repair_run.applied_at, a web table',
  },
  {
    file: 'src/modules/masters/companyReset.ts',
    contains: 'const reauthenticatedAt = new Date()',
    reason: 'web audit instant',
  },
  {
    file: 'src/modules/masters/companyReset.ts',
    contains: '$10,$11,now())',
    reason: 'web reset run instant',
  },
  {
    file: 'src/modules/shared/idempotency.ts',
    contains: 'now()',
    reason: 'receipt expiry in real time',
  },
  {
    file: 'src/modules/shared/idempotency.ts',
    contains: 'Date.now()',
    reason: 'receipt expiry in real time',
  },
  {
    file: 'src/modules/shared/idempotencyContext.ts',
    contains: 'now()',
    reason: 'receipt expiry in real time',
  },
  {
    file: 'src/modules/purchase/urdBook.ts',
    contains: 'now()',
    reason: 'web configuration audit columns',
  },
  {
    file: 'src/modules/einvoice/einvoice.ts',
    contains: 'const now = Date.now()',
    reason: 'GSP token expiry in real time',
  },
  {
    file: 'src/modules/reports/render.ts',
    contains: 'now = Date.now()',
    reason: 'renderer readiness cache',
  },
  {
    file: 'src/routes/txn.ts',
    contains: 'printedAt: new Date()',
    reason: 'an instant printed in the business zone (printedTimestamp)',
  },
];

function* sources(dir: string): Generator<string> {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* sources(path);
    else if (/\.ts$/.test(entry.name)) yield path;
  }
}

/** Every clock read in scope, as `file:line: text`, with the allow-list entries each one satisfied. */
function scan() {
  const found: Array<{ file: string; line: number; text: string; pattern: string }> = [];
  for (const root of ROOTS)
    for (const path of sources(join(api, root))) {
      const file = relative(api, path).split(sep).join('/');
      if (file === CLOCK_FILE || EXCLUDED.some((prefix) => file.startsWith(prefix))) continue;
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

describe('one business clock (B37, B41)', () => {
  const found = scan();

  it('reads "now" and "today" only through modules/shared/businessClock.ts', () => {
    const unexplained = found
      .filter((f) => !ALLOWED.some((a) => a.file === f.file && f.text.includes(a.contains)))
      .map((f) => `${f.file}:${f.line}: ${f.pattern}: ${f.text}`);
    expect(unexplained).toEqual([]);
  });

  it('keeps no stale allow-list entry', () => {
    const stale = ALLOWED.filter(
      (a) => !found.some((f) => f.file === a.file && f.text.includes(a.contains)),
    ).map((a) => `${a.file}: ${a.contains}`);
    expect(stale).toEqual([]);
  });
});
