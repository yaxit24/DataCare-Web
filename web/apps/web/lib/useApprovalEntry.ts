'use client';

import { useEffect, useState } from 'react';
import { get } from './api';
import type { GridColumnSetup } from './gridColumnSetup';

/** GET /tour/entry-helps and /tour/return/entry-helps (apps/api approvalEntry.ts). */
export interface ApprovalEntry {
  /** The user's own employee on a new voucher, when EMP_AS_USER is Y (TR_APR_ISU.cs:5754-5758). */
  employee: { empCode: string; empName: string } | null;
  columns: GridColumnSetup[];
  stoneColumns: GridColumnSetup[];
}

const NOTHING: ApprovalEntry = { employee: null, columns: [], stoneColumns: [] };

/** What the Approval Isu / Approval Rtn form reads when it opens; without an answer the grid shows every column. */
export function useApprovalEntry(
  route: string,
  coBook: string,
  opened: (entry: ApprovalEntry) => void,
): ApprovalEntry {
  const [entry, setEntry] = useState<ApprovalEntry>(NOTHING);
  useEffect(() => {
    if (!coBook) return;
    let active = true;
    get<ApprovalEntry>(`${route}/entry-helps?coBook=${encodeURIComponent(coBook)}`)
      .then((answer) => {
        if (!active || !answer) return;
        setEntry({ ...NOTHING, ...answer });
        opened({ ...NOTHING, ...answer });
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route, coBook]);
  return entry;
}
