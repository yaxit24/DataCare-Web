import * as React from 'react';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { BackupRestoreResult } from '../components/BackupRestoreResult';
import { UsersTable, type ListedUser } from '../components/UsersTable';

// Next compiles JSX by itself; this runner needs React in reach (see bookSelect.test.ts).
(globalThis as { React?: typeof React }).React = React;

/** S1: where many shops share the names, a user may type something else at the sign-in than the user name. */
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('the sign-in name of a user', () => {
  const table = (users: ListedUser[]) => {
    const nothing = () => {};
    return text(
      renderToStaticMarkup(
        createElement(UsersTable, {
          ...{ users, rightsShown: false, rightsSaved: 0, busy: false },
          ...{ onPermissions: nothing, onPause: nothing, onReset: nothing },
        }),
      ),
    );
  };

  it('stands in the list of users only where it differs', () => {
    const shown = table([
      { loginName: 'MEENA', role: 'U', signInName: 'meena2', signInCompany: '02' },
    ]);
    expect(shown).toContain('signs in as MEENA2');
    expect(shown).toContain('signs in through company 02');
    expect(table([{ loginName: 'MEENA', role: 'U' }])).not.toContain('signs in');
  });

  it('is listed after a restore that had to change it, and not otherwise', () => {
    const result = {
      ...{ runId: '1', company: '01', restored: 1, cleared: 1, archived: 1, keptSecrets: 1 },
      tenantConfig: { loaded: {}, kept: [] },
    };
    const shown = (names?: Array<{ loginName: string; signInName: string }>) =>
      text(
        renderToStaticMarkup(
          createElement(BackupRestoreResult, { result: { ...result, newSignInNames: names } }),
        ),
      );
    expect(shown([{ loginName: 'MEENA', signInName: 'meena2' }])).toMatch(
      /belong to another shop already.*MEENA MEENA2/,
    );
    expect(shown([])).not.toContain('another shop');
    expect(shown()).not.toContain('another shop');
  });
});
