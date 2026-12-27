import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';

/**
 * What a passing feature case has to prove (docs/handbook/web/testing.md §4a). The runner used to call a case passed as
 * soon as it returned an `observation`; a case that compared nothing, or whose observation was not what it said it
 * expected, passed too. Every call of an `assert.*` method while a case runs is counted here, and the evidence of the
 * case is compared with itself.
 */
const METHODS = [
  'ok',
  'equal',
  'notEqual',
  'deepEqual',
  'notDeepEqual',
  'strictEqual',
  'deepStrictEqual',
  'match',
  'doesNotMatch',
  'rejects',
  'throws',
];
let calls = 0;
let counting = false;

/** Counts the `assert.*` calls of every module that imports node:assert/strict; the methods do what they did. */
export function countAssertions() {
  if (counting) return;
  counting = true;
  for (const name of METHODS) {
    const original = assert[name];
    assert[name] = function counted(...args) {
      calls += 1;
      return original.apply(this, args);
    };
  }
}
export const assertionCalls = () => calls;

const plain = (value) => value !== null && typeof value === 'object';

/** Why the evidence of a case that ran to its end does not prove it; null when it does. */
export function weakness(evidence, assertions) {
  const { observation, expected } = evidence;
  // Texts are descriptions for the reader; two values of the same shape are a comparison the case claims to have made.
  const comparable =
    expected !== undefined &&
    typeof observation === typeof expected &&
    (typeof observation === 'number' ||
      typeof observation === 'boolean' ||
      (plain(observation) &&
        plain(expected) &&
        isDeepStrictEqual(Object.keys(observation).sort(), Object.keys(expected).sort())));
  if (comparable && !isDeepStrictEqual(observation, expected))
    return 'the observation is not what the case expects';
  if (assertions === 0) return 'the case compares nothing';
  return null;
}
