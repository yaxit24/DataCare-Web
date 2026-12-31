'use client';
import { useCallback, useEffect, useState } from 'react';
import { get } from './api';
import { useScreenReturns } from './useScreenReturns';
import { neighbourPath, type NeighbourVoucher } from './voucherNumberKeys';

/**
 * The number the next save takes, which the desktop shows in the Voucher No box (CLEAR_DATA, TR_CASH.cs:2674-2683, the
 * Contra form's :2396-2404; B38, U242): one after the book's last voucher in the header table — CASH_DATA, where receipts
 * and payments both live (TR_CASH.cs:3005), or CONTRA_DATA for Contra and Fine Jv — or 00001. Blank until the first
 * answer. It is read again when the book changes, a voucher is closed and after a save (`savedVchNo`); while a voucher is open
 * the number is that voucher's. The screen may also set it, to the number a save just took. `reread` reads it again: every
 * CLEAR_DATA takes MAX(VCH_NO) + 1 afresh, so New also sees a voucher another operator saved meanwhile.
 */
export function useNextVoucherNo(
  table: 'CASH_DATA' | 'CONTRA_DATA',
  coBook: string,
  loadedVch: string,
  savedVchNo?: number,
) {
  const [nextNo, setNextNo] = useState('');
  const [reads, setReads] = useState(0);
  // The screen waited while others were used: Cash and Bank share the numbers of CASH_DATA.
  const returns = useScreenReturns();
  const reread = useCallback(() => setReads((count) => count + 1), []);
  useEffect(() => {
    if (!coBook || loadedVch) return;
    let live = true;
    get<NeighbourVoucher>(neighbourPath(table, coBook, '', 'previous'))
      .then((a) => {
        if (live)
          setNextNo(a.action === 'open' ? String(Number(a.vchNo) + 1).padStart(5, '0') : '00001');
      })
      .catch(() => {
        if (live) setNextNo('');
      });
    return () => {
      live = false;
    };
  }, [table, coBook, loadedVch, savedVchNo, reads, returns]);
  return [nextNo, setNextNo, reread] as const;
}
