'use client';
import { useEffect, useState } from 'react';
import { get } from '../lib/api';

/** The name box beside an employee code (`tEmpName`, TR_WH_SALE.cs:12125, :12289, :14734-14741). */
export function EmployeeName({ code }: { code: string }) {
  const [name, setName] = useState('');
  const wanted = code.trim();
  useEffect(() => {
    setName('');
    if (!wanted) return;
    let live = true;
    const timer = setTimeout(() => {
      get<Array<{ code: string; name: string }>>(
        `/lookup/employees?q=${encodeURIComponent(wanted)}&limit=20`,
      )
        .then((rows) => {
          if (live) setName(rows.find((row) => String(row.code).trim() === wanted)?.name ?? '');
        })
        .catch(() => {});
    }, 250);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [wanted]);
  return name ? (
    <span className="muted" style={{ fontSize: 12 }} data-testid="employee-name">
      {name}
    </span>
  ) : null;
}
