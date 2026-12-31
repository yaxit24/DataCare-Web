'use client';
import { useEffect, useState } from 'react';
import { get } from '../lib/api';
import { abandonEntries, mayClosePage } from '../lib/keptScreens';
import { rightsGridKind } from '../lib/userCreate';
import { UserRightsGrid } from './UserRightsGrid';
import { MenuRightsGrid } from './MenuRightsGrid';

/**
 * The rights part of User Create. It asks /me itself, as CompanyResetPanel and BackupRestorePanel do, so the page asks
 * nothing. An administrator sees the desktop's rights grid outside Lite (MS_USER.cs:1645-1672) and, in Lite, the rights
 * per menu (owner addition of 31 Dec 2026, MenuRightsGrid). The web keeps User Create to administrators (N231); anyone
 * else is offered Change Password for their own password.
 */
export function UserRightsPanel({
  user,
  edition,
  onMessage,
}: {
  user: string;
  edition: string | null | undefined;
  onMessage: (kind: 'ok' | 'err', text: string) => void;
}) {
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    void get<{ isAdmin: boolean }>('/me')
      .then((me) => live && setIsAdmin(Boolean(me.isAdmin)))
      .catch(() => live && setIsAdmin(false));
    return () => {
      live = false;
    };
  }, []);
  const kind = rightsGridKind({ code: edition }, isAdmin === true);
  return (
    <>
      {kind === 'forms' && <UserRightsGrid user={user} onMessage={onMessage} />}
      {kind === 'menus' && <MenuRightsGrid user={user} onMessage={onMessage} />}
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
