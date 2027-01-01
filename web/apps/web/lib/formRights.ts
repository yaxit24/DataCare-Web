'use client';
import { useEffect, useState } from 'react';
import { get } from './api';
import { openDocument } from './openDocument';
import { useBusinessScope } from '../components/BusinessScope';

type Actions = { canDelete: boolean; canPrint: boolean };
const denied: Actions = { canDelete: false, canPrint: false };
/**
 * Session-owned USER_SET rights; unavailable/loading rights fail closed. Server authorization remains mandatory.
 * `known` (B393) is false until /me answered for this scope, and stays false after a failed read: a Delete then asks its
 * question and leaves the decision to the route (lib/voucherRefusal `rightsKnown`).
 */
export function useFormRights(form: string): Actions & { known: boolean } {
  const { coCode, lcCode, coYear } = useBusinessScope();
  const scope = `${coCode}/${lcCode}/${coYear}/${form}`;
  const [loaded, setLoaded] = useState<{ scope: string; rights: Actions; known: boolean } | null>(
    null,
  );
  useEffect(() => {
    let active = true;
    setLoaded(null);
    void get<{ isAdmin: boolean; formActions: Record<string, Actions> | null }>('/me')
      .then((me) => {
        if (active)
          setLoaded({
            scope,
            known: true,
            rights: me.isAdmin
              ? { canDelete: true, canPrint: true }
              : (me.formActions?.[form] ?? denied),
          });
      })
      .catch(() => {
        if (active) setLoaded({ scope, rights: denied, known: false });
      });
    return () => {
      active = false;
    };
  }, [scope, form]);
  return loaded?.scope === scope
    ? { ...loaded.rights, known: loaded.known }
    : { ...denied, known: false };
}

/** One right of the session for one form, read on demand (admins always may); a failed read refuses. */
async function fetchRight(form: string, right: keyof Actions): Promise<boolean> {
  try {
    const me = await get<{ isAdmin: boolean; formActions: Record<string, Actions> | null }>('/me');
    return me.isAdmin || me.formActions?.[form]?.[right] === true;
  } catch {
    return false;
  }
}
export const fetchCanPrint = (form: string): Promise<boolean> => fetchRight(form, 'canPrint');
export const fetchCanDelete = (form: string): Promise<boolean> => fetchRight(form, 'canDelete');

/**
 * A bill's Print: opens the document only with USER_SET.FRM_PRINT, else hands the desktop message to `deny`. The form's
 * delete right comes with it, for the Delete that refuses before it asks (B377, lib/voucherRefusal.ts).
 */
export function usePrintGate(form: string, deny: (message: string) => void) {
  const { canPrint, canDelete, known } = useFormRights(form);
  const open = (url: string) =>
    canPrint ? openDocument(url) : deny('You Have No Print Rights.....');
  return { canPrint, canDelete, rightsKnown: known, open };
}
