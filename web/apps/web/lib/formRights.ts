'use client';
import { useEffect, useState } from 'react';
import { get } from './api';
import { openDocument } from './openDocument';
import { useBusinessScope } from '../components/BusinessScope';

type Actions = { canDelete: boolean; canPrint: boolean };
const denied: Actions = { canDelete: false, canPrint: false };
/** Session-owned USER_SET rights; unavailable/loading rights fail closed. Server authorization remains mandatory. */
export function useFormRights(form: string): Actions {
  const { coCode, lcCode, coYear } = useBusinessScope();
  const scope = `${coCode}/${lcCode}/${coYear}/${form}`;
  const [loaded, setLoaded] = useState<{ scope: string; rights: Actions } | null>(null);
  useEffect(() => {
    let active = true;
    setLoaded(null);
    void get<{ isAdmin: boolean; formActions: Record<string, Actions> | null }>('/me')
      .then((me) => {
        if (active)
          setLoaded({
            scope,
            rights: me.isAdmin
              ? { canDelete: true, canPrint: true }
              : (me.formActions?.[form] ?? denied),
          });
      })
      .catch(() => {
        if (active) setLoaded({ scope, rights: denied });
      });
    return () => {
      active = false;
    };
  }, [scope, form]);
  return loaded?.scope === scope ? loaded.rights : denied;
}

/** The session's print right for one form, read on demand (admins always may); a failed read refuses. */
export async function fetchCanPrint(form: string): Promise<boolean> {
  try {
    const me = await get<{ isAdmin: boolean; formActions: Record<string, Actions> | null }>('/me');
    return me.isAdmin || me.formActions?.[form]?.canPrint === true;
  } catch {
    return false;
  }
}

/** A bill's Print: opens the document only with USER_SET.FRM_PRINT, else hands the desktop message to `deny`. */
export function usePrintGate(form: string, deny: (message: string) => void) {
  const { canPrint } = useFormRights(form);
  const open = (url: string) =>
    canPrint ? openDocument(url) : deny('You Have No Print Rights.....');
  return { canPrint, open };
}
