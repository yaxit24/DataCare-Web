import { describe, expect, it } from 'vitest';
import { ownValueProblem, shopConfigProblem, type OwnField } from '../src/index.js';

const FIELD = { label: 'Anniversary', type: 'date', order: 1, show: ['screen', 'print'] };

describe('shopConfigProblem', () => {
  it.each([
    ['field-rule', 'sales/refNo', { required: true, caption: 'Order No' }],
    ['field-rule', 'sales/refNo@U', { locked: true, default: '' }],
    ['own-field', 'party/anniversary', FIELD],
    ['own-field', 'line/finish', { ...FIELD, type: 'list', choices: ['Matt', 'Shiny'] }],
    ['tag-pattern', '*', { prefix: '', digits: 5 }],
    ['tag-pattern', 'GO', { prefix: 'R-', digits: 4 }],
    ['message', 'bill-thanks', { text: 'Thank you, {party}.\nCome again.' }],
    [
      'report-view',
      'stock/Only rings',
      { columns: ['it', 'net'], sort: [{ column: 'net', down: true }], filters: { it: 'RG' } },
    ],
  ])('takes %s %s', (kind, key, value) => {
    expect(shopConfigProblem(kind, key, value)).toBeNull();
  });

  it.each([
    ['a kind nobody knows', 'formula', 'x', { text: 'x' }],
    ['a name of an object itself as kind', 'constructor', 'x', {}],
    ['no value', 'message', 'bill-thanks', null],
    ['a list for an object', 'field-rule', 'sales/refNo', []],
    ['an empty rule', 'field-rule', 'sales/refNo', {}],
    ['a property nobody knows', 'field-rule', 'sales/refNo', { formula: 'a+b' }],
    ['a property every object has', 'field-rule', 'sales/refNo', { toString: true }],
    ['a level nobody knows', 'field-rule', 'sales/refNo@X', { locked: true }],
    ['a false that says nothing', 'field-rule', 'sales/refNo', { locked: false }],
    ['a place nobody knows', 'own-field', 'ledger/x', FIELD],
    ['a list without choices', 'own-field', 'party/x', { ...FIELD, type: 'list' }],
    ['choices for a date', 'own-field', 'party/x', { ...FIELD, choices: ['a'] }],
    [
      'the same choice twice',
      'own-field',
      'party/x',
      { ...FIELD, type: 'list', choices: ['a', 'a'] },
    ],
    ['a label with control characters', 'own-field', 'party/x', { ...FIELD, label: 'a\u0000' }],
    ['too few digits', 'tag-pattern', '*', { prefix: '', digits: 2 }],
    ['a prefix a scanner cannot read', 'tag-pattern', '*', { prefix: 'é', digits: 5 }],
    ['a view without columns', 'report-view', 'stock/a', { columns: [] }],
    ['a view with a second slash', 'report-view', 'stock/a/b', { columns: ['it'] }],
  ])('refuses %s', (_why, kind, key, value) => {
    expect(shopConfigProblem(kind, key, value)).not.toBeNull();
  });
});

describe('ownValueProblem', () => {
  const field = (type: OwnField['type']): OwnField => ({
    label: 'Finish',
    type,
    order: 1,
    show: [],
    ...(type === 'list' ? { choices: ['Matt', 'Shiny'] } : {}),
  });
  it.each([
    ['text', 'anything', true],
    ['text', 5, false],
    ['text', 'x'.repeat(201), false],
    ['number', 0, true],
    ['number', '5', false],
    ['number', NaN, false],
    ['date', '2026-02-28', true],
    ['date', '2026-02-30', false],
    ['date', '28/02/2026', false],
    ['list', 'Matt', true],
    ['list', 'matt', false],
    ['list', '', true],
    ['date', null, true],
  ] as const)('%s: %s is right: %s', (type, value, right) => {
    expect(ownValueProblem(field(type), value) === null).toBe(right);
  });
});
