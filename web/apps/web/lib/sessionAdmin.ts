'use client';
import { useEffect, useState } from 'react';
import { get } from './api';

/**
 * Whether the session's user is an administrator (`/me` isAdmin: LOGIN_CATG 'A', the desktop's
 * `MCo_UserType == "A"`). Not known yet, or a failed read, answers false, so a lock that spares administrators
 * stays on until the answer comes.
 */
export function useSessionAdmin(): boolean {
  const [admin, setAdmin] = useState(false);
  useEffect(() => {
    let active = true;
    void get<{ isAdmin: boolean }>('/me')
      .then((me) => active && setAdmin(Boolean(me.isAdmin)))
      .catch(() => active && setAdmin(false));
    return () => {
      active = false;
    };
  }, []);
  return admin;
}
