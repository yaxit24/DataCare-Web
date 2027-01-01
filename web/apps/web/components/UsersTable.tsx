'use client';
import { useEffect, useState } from 'react';
import {
  choiceOfRights,
  EVERYTHING,
  NO_RIGHT,
  OWN_SELECTION,
  type MenuRightCell,
} from '@datacare/core';
import { get } from '../lib/api';
import { LITE_RIGHT_FORMS } from '../lib/liteMenus';
import { userTypeOf } from '../lib/userCreate';

export interface ListedUser {
  loginName: string;
  role: string;
  paused?: boolean;
  /** What the user types at the sign-in, where it is not the user name (many shops on one server). */
  signInName?: string;
  /** The company whose password the user signs in with, where it is not this one. */
  signInCompany?: string;
  /** The administrator at the screen, who cannot be paused here. */
  self?: boolean;
}
type Right = MenuRightCell & { form: string };

/** "Sales counter", or for an own selection also how many menus it opens. */
export function permissionsText(rights: readonly Right[]): string {
  const cells = Object.fromEntries(
    rights.map(({ form, view, edit, del, print }) => [form, { view, edit, del, print }]),
  );
  const forms = LITE_RIGHT_FORMS.filter((form) => form in cells);
  const choice = choiceOfRights(cells, forms);
  if (choice !== OWN_SELECTION) return choice;
  const open = forms.filter((form) => (cells[form] ?? NO_RIGHT).view).length;
  return `${OWN_SELECTION} (${open} of ${forms.length} menus)`;
}

/**
 * The users of the company under User Create (owner addition, 1 Jan 2027): what each may do and whether the user is paused.
 * Permissions opens the user's rights in the table beside the boxes; Pause keeps a user out without deleting anything.
 */
export function UsersTable({
  users,
  rightsShown,
  rightsSaved,
  busy,
  onPermissions,
  onPause,
  onReset,
}: {
  users: readonly ListedUser[];
  /** Only Lite has the rights per menu, which the column sums up. */
  rightsShown: boolean;
  /** Counts the saves of rights, so that the column is read again. */
  rightsSaved: number;
  busy: boolean;
  onPermissions: (loginName: string) => void;
  onPause: (loginName: string, paused: boolean) => void;
  onReset: (loginName: string, opener: HTMLButtonElement) => void;
}) {
  const [texts, setTexts] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!rightsShown) return;
    let live = true;
    void (async () => {
      const read = await Promise.all(
        users
          .filter((u) => userTypeOf(u.role) === 'User')
          .map(async ({ loginName }) => {
            try {
              const path = `/admin/users/${encodeURIComponent(loginName)}/menu-rights`;
              return [loginName, permissionsText(await get<Right[]>(path))] as const;
            } catch {
              return [loginName, 'Not loaded'] as const;
            }
          }),
      );
      if (live) setTexts(Object.fromEntries(read));
    })();
    return () => {
      live = false;
    };
  }, [users, rightsShown, rightsSaved]);

  return (
    <table className="grid" data-testid="users-table">
      <thead>
        <tr>
          <th>User Name</th>
          <th>User Type</th>
          {rightsShown && <th>Permissions</th>}
          <th>Status</th>
          <th />
        </tr>
      </thead>
      <tbody>
        {users.map((u) => {
          const admin = userTypeOf(u.role) === 'Admin';
          return (
            <tr key={u.loginName}>
              <td>
                {u.loginName}
                {u.signInName && <div>signs in as {u.signInName.toUpperCase()}</div>}
                {u.signInCompany && <div>signs in through company {u.signInCompany}</div>}
              </td>
              <td>{userTypeOf(u.role)}</td>
              {rightsShown && <td>{admin ? EVERYTHING : (texts[u.loginName] ?? '')}</td>}
              <td>{u.paused ? <strong>Paused</strong> : 'Active'}</td>
              <td>
                <div className="row" style={{ gap: 8 }}>
                  {rightsShown && !admin && (
                    <button
                      className="ghost"
                      disabled={busy}
                      onClick={() => onPermissions(u.loginName)}
                    >
                      Change permissions
                    </button>
                  )}
                  {!u.self && (
                    <button
                      className="ghost"
                      disabled={busy}
                      onClick={() => onPause(u.loginName, !u.paused)}
                    >
                      {u.paused ? 'Let in again' : 'Pause'}
                    </button>
                  )}
                  <button
                    className="ghost"
                    onClick={(event) => onReset(u.loginName, event.currentTarget)}
                  >
                    Reset password
                  </button>
                </div>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
