import { describe, it, expect } from 'vitest';
import { round, fineWeight, sumRounded, PRECISION } from '../src/money.js';

describe('round (half-up)', () => {
  it('rounds money to 2dp half-up', () => {
    expect(round(1.005, 2)).toBe(1.01);
    expect(round(2.344, 2)).toBe(2.34);
    expect(round(2.345, 2)).toBe(2.35);
  });
});

describe('fineWeight = netWt * touch / 100', () => {
  it('computes fine weight to 3dp', () => {
    expect(fineWeight(10, 91.6)).toBe(9.16);
    expect(fineWeight(12.5, 75)).toBe(9.375);
  });
  it('uses fine precision by default', () => {
    expect(PRECISION.fine).toBe(3);
    expect(fineWeight(1, 33.3333)).toBe(0.333);
  });
});

describe('sumRounded: an exact decimal total rounded once (engineering-standards section 4)', () => {
  it('sums in decimal, so a float that lands just under a midpoint does not round the wrong way', () => {
    // 1.0002 + 0.0353 is 1.0354999999999999 in binary floating point, which round(...,3) takes to 1.035; the exact
    // total 1.0355 rounds half-up to 1.036. A footer sums the rows and rounds that total once.
    expect(round(1.0002 + 0.0353, 3)).toBe(1.035);
    expect(sumRounded([1.0002, 0.0353], 3)).toBe(1.036);
    expect(sumRounded([1.0003, 0.0292], 3)).toBe(1.03);
  });

  it('rounds the half of an exact midpoint up and keeps the 2 and 3 place stages apart', () => {
    expect(sumRounded([0.0025, 0.0025], 2)).toBe(0.01);
    expect(sumRounded([10.125, 0.0], 2)).toBe(10.13);
    expect(sumRounded(['0.1', '0.2'], 3)).toBe(0.3);
    expect(sumRounded([1.5, 2.25, 0.75], 3)).toBe(4.5);
  });

  it('counts a missing value as zero and an empty list as zero', () => {
    expect(sumRounded([null, undefined, 1.25], 2)).toBe(1.25);
    expect(sumRounded([], 3)).toBe(0);
  });

  it('refuses a value that is not a finite decimal rather than printing NaN', () => {
    expect(() => sumRounded([1, Number.NaN], 3)).toThrow();
  });
});
