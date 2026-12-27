import assert from 'node:assert/strict';
import { describe, expect, it } from 'vitest';
import { assertionCalls, countAssertions, weakness } from './features/caseChecks.mjs';

describe('what a passing feature case has to prove', () => {
  it('counts the assertions a case makes, and they still throw', () => {
    countAssertions();
    const before = assertionCalls();
    assert.equal(1, 1);
    expect(() => assert.deepEqual({ a: 1 }, { a: 2 })).toThrow();
    expect(assertionCalls() - before).toBe(2);
  });

  it('a case that compares nothing, or did not see what it expects, is weak', () => {
    expect(weakness({ observation: 'opened' }, 0)).toBe('the case compares nothing');
    expect(weakness({ observation: { cr: 100 }, expected: { cr: 90 } }, 3)).toBe(
      'the observation is not what the case expects',
    );
    expect(weakness({ observation: { cr: 100 }, expected: { cr: 100 } }, 1)).toBeNull();
    // Texts, and values of another shape, describe the case for the reader.
    expect(weakness({ observation: 'saved 00001', expected: 'a saved bill' }, 1)).toBeNull();
    expect(weakness({ observation: { cr: 100 }, expected: { stock: 1 } }, 1)).toBeNull();
  });
});
