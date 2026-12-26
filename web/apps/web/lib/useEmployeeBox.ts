'use client';
import { useCallback, useRef, useState } from 'react';
import { get } from './api';

/**
 * tEmpCode with tEmpName beside it (TR_CASH.cs:1576-1589). A pick or a typed code brings its own name (:3612-3621); a code
 * the form puts there, the user's own (:2669-2672) or a reopened voucher's (:2753-2758), has its name read from EMP_MAST.
 */
export function useEmployeeBox(): {
  code: string;
  name: string;
  set: (code: string, name: string) => void;
  show: (code: string) => void;
} {
  const [box, setBox] = useState({ code: '', name: '' });
  // The code the box holds now: a name that arrives after the box has changed is dropped.
  const current = useRef('');
  const set = useCallback((code: string, name: string) => {
    current.current = code;
    setBox({ code, name });
  }, []);
  const show = useCallback(
    (code: string) => {
      set(code, '');
      if (!code) return;
      get<Array<{ code?: unknown; name?: unknown }>>(
        `/lookup/employees?q=${encodeURIComponent(code)}&limit=20`,
      )
        .then((rows) => {
          const row = rows.find((r) => String(r.code ?? '').trim() === code.trim());
          if (row && current.current === code) setBox({ code, name: String(row.name ?? '') });
        })
        .catch(() => {});
    },
    [set],
  );
  return { ...box, set, show };
}
