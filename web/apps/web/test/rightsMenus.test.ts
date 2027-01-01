import { EVERYTHING, RIGHTS_CHOICE_NAMES, choiceOfRights, rightsOfChoice } from '@datacare/core';
import { describe, expect, it } from 'vitest';
import { getFormEntry } from '../../api/src/modules/rbac/formCatalog';
import { LITE_RIGHT_FORMS } from '../lib/liteMenus';

/** O12: the table of rights and the server speak of the same menus, or the server refuses the save of a new user. */
describe('the menus of the table of rights', () => {
  it('are all forms the server knows', () => {
    expect(LITE_RIGHT_FORMS.filter((form) => !getFormEntry(form))).toEqual([]);
  });
  it('make every choice read back as itself', () => {
    for (const name of RIGHTS_CHOICE_NAMES)
      expect(choiceOfRights(rightsOfChoice(name, LITE_RIGHT_FORMS), LITE_RIGHT_FORMS)).toBe(name);
    expect(RIGHTS_CHOICE_NAMES[0]).toBe(EVERYTHING);
  });
});
