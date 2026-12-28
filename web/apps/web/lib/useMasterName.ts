'use client';
import { useEffect, useState } from 'react';
import { get } from './api';

/** The name of a master code, for the label beside its box; '' while it is blank, unknown or being read. */
export function useMasterName(entity: 'employees' | 'accounts' | 'items', code: string): string {
  const [found, setFound] = useState({ code: '', name: '' });
  const wanted = code.trim();
  useEffect(() => {
    if (!wanted) return;
    let live = true;
    get<{ rows?: Array<{ code: string; name: string }> } | Array<{ code: string; name: string }>>(
      `/lookup/${entity}?q=${encodeURIComponent(wanted)}`,
    )
      .then((answer) => {
        const rows = Array.isArray(answer) ? answer : (answer.rows ?? []);
        const row = rows.find((r) => String(r.code).trim() === wanted);
        if (live) setFound({ code: wanted, name: String(row?.name ?? '').trim() });
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [entity, wanted]);
  return found.code === wanted ? found.name : '';
}
