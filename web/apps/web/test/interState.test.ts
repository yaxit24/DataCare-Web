import { describe, expect, it } from 'vitest';
import { isInterStateType } from '../lib/interState';

describe('the GST split of a party', () => {
  it("only AC_GST_TYPE 'I' is inter-state; blank and anything else are local (Ac_Tax.cs:92-128)", () => {
    expect([null, undefined, '', ' ', 'L', 'N', 'I', 'i '].map(isInterStateType)).toEqual([
      ...[false, false, false, false, false, false],
      ...[true, true],
    ]);
  });
});
