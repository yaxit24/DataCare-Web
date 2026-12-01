import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { voucherClock, weekdayOf } from '../lib/voucherClock';

/**
 * U216: the header's Time and Day boxes, TR_CONTRA mTime and mDay (TR_CONTRA.cs:1126-1143). CLEAR_DATA fills them with
 * `Now` as "HH:mm:ss" and `Format(date, "dddd")` (:2368-2369); a reopened voucher shows its saved clock (:2448-2449).
 */
describe('voucherClock (mTime, TR_CONTRA.cs:2368)', () => {
  it('reads hours, minutes and seconds with two digits each', () => {
    expect(voucherClock(new Date(2026, 11, 1, 21, 43, 30))).toBe('21:43:30');
    expect(voucherClock(new Date(2026, 0, 2, 3, 4, 5))).toBe('03:04:05');
  });

  it('is the 24-hour clock, with no am/pm and no zone', () => {
    expect(voucherClock(new Date(2026, 5, 15, 0, 0, 0))).toBe('00:00:00');
    expect(voucherClock(new Date(2026, 5, 15, 12, 0, 1))).toBe('12:00:01');
    expect(voucherClock(new Date(2026, 5, 15, 23, 59, 59))).toBe('23:59:59');
  });
});

describe('weekdayOf (mDay, TR_CONTRA.cs:2369, :2448)', () => {
  // Counted from 1 January 2026, a Thursday: 1 December is day 335, 334 days on, 334 mod 7 = 5, so a Tuesday.
  it('names the weekday of the voucher date in full, as Format(date, "dddd")', () => {
    expect(weekdayOf('2026-12-01')).toBe('Tuesday');
    expect(weekdayOf('2026-12-02')).toBe('Wednesday');
    expect(weekdayOf('2026-12-06')).toBe('Sunday');
    expect(weekdayOf('2026-12-07')).toBe('Monday');
    expect(weekdayOf('2026-04-01')).toBe('Wednesday');
  });

  it('follows a leap day', () => {
    expect(weekdayOf('2028-02-29')).toBe('Tuesday');
    expect(weekdayOf('2028-03-01')).toBe('Wednesday');
  });

  it('is blank while the date box holds no date', () => {
    expect(weekdayOf('')).toBe('');
    expect(weekdayOf('2026-13-45')).toBe('');
  });
});

describe('VoucherClockBoxes (the mTime and mDay boxes, components/VoucherClock.tsx)', () => {
  const source = readFileSync(join(__dirname, '..', 'components/VoucherClock.tsx'), 'utf8');
  const box = (label: string) => {
    const at = source.indexOf(`aria-label="${label}"`);
    expect(at, `${label} box`).toBeGreaterThan(-1);
    return source.slice(source.lastIndexOf('<input', at), source.indexOf('/>', at));
  };

  it('draws Time and Day read-only, Time first (TR_CONTRA.cs:1126-1143)', () => {
    expect(source.indexOf('aria-label="Time"')).toBeLessThan(source.indexOf('aria-label="Day"'));
    for (const label of ['Time', 'Day']) expect(box(label), label).toContain('readOnly');
  });

  it('never stops the cursor in them: TabIndex 1132 and 1133 are the last of the tab order', () => {
    for (const label of ['Time', 'Day']) expect(box(label), label).toContain('tabIndex={-1}');
  });

  it('shows the clock it is given and the weekday of the date it is given', () => {
    expect(box('Time')).toContain('value={time}');
    expect(box('Day')).toContain('value={weekdayOf(date)}');
  });
});
