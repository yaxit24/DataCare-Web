import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(join(__dirname, '..', path), 'utf8');
const source = read('components/ContraClock.tsx');

/**
 * U216: the Time and Day boxes of the TR_CONTRA header, `mTime` and `mDay` (TR_CONTRA.cs:1126-1143), shared by Contra
 * Entry and Fine Jv Entry. Their behaviour is proved in the browser (features/modules/contraEntryKeys.mjs and
 * fineJvHeader.mjs); these checks pin the wiring to the desktop lines it copies.
 */
describe('ContraClockBoxes (the mTime and mDay boxes)', () => {
  const box = (label: string) => {
    const at = source.indexOf(`aria-label="${label}"`);
    expect(at, `${label} box`).toBeGreaterThan(-1);
    return source.slice(source.lastIndexOf('<input', at), source.indexOf('/>', at));
  };

  it('draws Time and Day read-only, Time first (TR_CONTRA.cs:1126-1143)', () => {
    expect(source.indexOf('aria-label="Time"')).toBeLessThan(source.indexOf('aria-label="Day"'));
    for (const label of ['Time', 'Day']) expect(box(label), label).toContain('readOnly');
  });

  it('never stops the cursor in them: TabIndex 1132 and 1133 are the last of the desktop tab order', () => {
    for (const label of ['Time', 'Day']) expect(box(label), label).toContain('tabIndex={-1}');
  });

  it('shows the clock it is given and the weekday of the date it is given', () => {
    expect(box('Time')).toContain('value={time}');
    expect(box('Day')).toContain('value={weekdayOf(date)}');
  });
});

describe('useContraClock (mTime, TR_CONTRA.cs:2367-2368)', () => {
  it('asks the server for the clock a blank form opens with, on mount and on restart', () => {
    expect(source).toContain('get<{ time: string }>(path)');
    expect(source).toContain('useEffect(() => {');
    expect(source).toMatch(/restart: \(\) => \{\s*setTime\(''\);\s*issue\(\);/);
  });

  it('never keeps an old clock for the next voucher: a restart blanks the box until the server answers', () => {
    expect(source).toContain("setTime('')");
    // A failed read leaves it blank too, so no stale clock is sent with the save.
    expect(source).toMatch(/\.catch\(\(\) => \{[^}]*setTime\(''\)/s);
  });

  it('drops an answer that arrives after the form restarted or showed a reopened voucher', () => {
    expect(source).toContain('latest.current++');
    expect(source).toContain('if (latest.current === mine)');
    expect(source).toMatch(
      /show: \(clock: string\) => \{\s*latest\.current\+\+;\s*setTime\(clock\);/,
    );
  });
});
