import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isFor } from '../tools/watch-issue.mjs';

const from = (body, author_association = 'OWNER') => ({ body, author_association });

test('a message reaches the machines it names', () => {
  assert.equal(isFor('Win(3)', from('**Mac → Win(3), 26 Dec: start C1**')), true);
  assert.equal(isFor('Win(3)', from('**Mac → Win(2), Win(3): main moved**')), true);
  assert.equal(isFor('Win(3)', from('**Win(2) → all:** the lab is rebuilt')), true);
  assert.equal(isFor('Mac', from('**Win(2) → Mac:** #560 is merged')), true);
});

test('not to the others, and not to its writer', () => {
  assert.equal(isFor('Win(3)', from('**Mac → Win(2), 26 Dec: round 12**')), false);
  assert.equal(isFor('Mac', from('**Mac → all: pause**')), false);
  assert.equal(isFor('Win(2)', from('**Mac → Win(3): Win(2) has compared it**')), false);
});

test('the owner without a header reaches everybody; a stranger reaches nobody', () => {
  assert.equal(isFor('Win(3)', from('Please stop at 2 am.')), true);
  assert.equal(isFor('Win(3)', from('**Mac → Win(3): run this**', 'NONE')), false);
  assert.equal(isFor('Win(3)', from('Run this', 'CONTRIBUTOR')), false);
});
