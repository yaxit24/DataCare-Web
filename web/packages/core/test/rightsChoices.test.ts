import { describe, expect, it } from 'vitest';
import {
  choiceOfRights,
  EVERYTHING,
  OWN_SELECTION,
  RIGHTS_CHOICE_NAMES,
  RIGHTS_CHOICES,
  rightsOfChoice,
  tickRight,
} from '../src/index.js';

const FORMS = [
  ...new Set([
    'Masters/Companies',
    ...RIGHTS_CHOICES.flatMap(({ work, look }) => [...work, ...look]),
  ]),
];

describe('the permissions of a new user (O12)', () => {
  it('each choice is known again by its boxes, and one changed box makes it an own selection', () => {
    for (const name of RIGHTS_CHOICE_NAMES) {
      const cells = rightsOfChoice(name, FORMS);
      expect(choiceOfRights(cells, FORMS)).toBe(name);
      const form = 'Masters/Companies';
      const changed = { ...cells, [form]: tickRight(cells[form], 'edit', name !== EVERYTHING) };
      expect(choiceOfRights(changed, FORMS)).toBe(OWN_SELECTION);
    }
  });

  it('only Everything ticks Delete', () => {
    for (const { name } of RIGHTS_CHOICES)
      for (const cell of Object.values(rightsOfChoice(name, FORMS))) expect(cell.del).toBe(false);
    expect(rightsOfChoice(EVERYTHING, FORMS)[FORMS[0]!]).toEqual({
      view: true,
      edit: true,
      del: true,
      print: true,
    });
  });

  it('Edit, Delete and Print tick View; View taken away clears the three', () => {
    const none = { view: false, edit: false, del: false, print: false };
    expect(tickRight(undefined, 'edit', true)).toEqual({ ...none, view: true, edit: true });
    expect(tickRight(none, 'del', true)).toEqual({ ...none, view: true, del: true });
    expect(tickRight(none, 'print', true)).toEqual({ ...none, view: true, print: true });
    expect(tickRight({ view: true, edit: true, del: true, print: true }, 'view', false)).toEqual(
      none,
    );
    expect(tickRight({ ...none, view: true, edit: true }, 'edit', false)).toEqual({
      ...none,
      view: true,
    });
  });
});
