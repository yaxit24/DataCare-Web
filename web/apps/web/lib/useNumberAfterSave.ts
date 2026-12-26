import { useEffect, useRef, type RefObject } from 'react';

/**
 * CLEAR_DATA after a save puts the cursor back in Voucher No (TR_SALE.cs:14069, TR_SALE_ORD.cs:8521). The Save button that
 * held it is disabled while the save runs, so the browser drops the cursor. The returned function asks for it; it goes to
 * the box once the save is over and the Print Menu is closed (`waiting` false).
 */
export function useNumberAfterSave(
  numberRef: RefObject<HTMLInputElement | null>,
  waiting: boolean,
): () => void {
  const due = useRef(false);
  useEffect(() => {
    if (!due.current || waiting) return;
    due.current = false;
    numberRef.current?.focus();
  });
  return () => {
    due.current = true;
  };
}
