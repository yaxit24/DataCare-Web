'use client';
import type { MenuRightCells } from '@datacare/core';
import { get } from '../lib/api';
import { abandonEntries, mayClosePage } from '../lib/keptScreens';
import { rightsGridKind } from '../lib/userCreate';
import { UserRightsGrid } from './UserRightsGrid';
import { MenuRightsGrid, NewUserRights } from './MenuRightsGrid';

/**
 * The rights part of User Create. While a new user is typed (`fresh`) in Lite it is the table of the rights the first Save
 * writes (O12), null for an Admin, who has every right. An administrator sees the desktop's rights grid outside Lite (MS_USER.cs:1645-1672) and, in Lite, the rights
 * per menu (owner addition of 31 Dec 2026, MenuRightsGrid). The web keeps User Create to administrators (N231); anyone
 * else is offered Change Password for their own password.
 */
export function UserRightsPanel({
  user,
  edition,
  isAdmin,
  fresh,
  onMessage,
}: {
  user: string;
  edition: string | null | undefined;
  /** Whether the operator is an administrator; null until /me has answered. */
  isAdmin: boolean | null;
  fresh?: { cells: MenuRightCells | null; onChange: (cells: MenuRightCells) => void };
  onMessage: (kind: 'ok' | 'err', text: string) => void;
}) {
  const kind = rightsGridKind({ code: edition }, isAdmin === true);
  return (
    <>
      {kind === 'forms' && <UserRightsGrid user={user} onMessage={onMessage} />}
      {kind === 'menus' && !fresh && <MenuRightsGrid user={user} onMessage={onMessage} />}
      {kind === 'menus' && fresh?.cells && (
        <NewUserRights cells={fresh.cells} onChange={fresh.onChange} />
      )}
      {isAdmin === false && (
        <p>
          <a
            href="/password-change"
            onClick={(event) => {
              // In another tab this page stays, and with it the entries that wait (O3).
              if (event.ctrlKey || event.shiftKey || event.metaKey) return;
              if (mayClosePage('Change Password')) abandonEntries();
              else event.preventDefault();
            }}
          >
            Change my password
          </a>
        </p>
      )}
    </>
  );
}
