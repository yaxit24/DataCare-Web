import { describe, expect, it } from 'vitest';
import { dailyRateOpensFirst } from '../components/DailyRateFirst';

describe('B385: Daily Rate opens after login (CO_SET.RATE_MAST_OPEN, MS_OPNCOMP.cs:773-776)', () => {
  it.each([
    ['Y', true],
    ['N', false],
    ['', true],
    [null, true],
    [' n ', false],
  ])('RATE_MAST_OPEN %j opens Daily Rate first: %s', (value, opens) => {
    expect(dailyRateOpensFirst({ 'CO_SET.RATE_MAST_OPEN': value })).toBe(opens);
  });
});
