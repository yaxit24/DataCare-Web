'use client';
import { useEffect, useState } from 'react';
import { get } from './api';
import { neighbourPath, type NeighbourVoucher } from './voucherNumberKeys';

/**
 * The number the next save takes, which the desktop shows in the Voucher No box (CLEAR_DATA, TR_CASH.cs:2674-2683; B38): one
 * after the book's last voucher in CASH_DATA, where receipts and payments both live (:3005), or 00001. Blank until the first
 * answer. It is read again when the book changes, a voucher is closed and after a save (`savedVchNo`); while a voucher is open
 * the number is that voucher's. The screen may also set it, to the number a save just took.
 */
export function useNextVoucherNo(coBook: string, loadedVch: string, savedVchNo?: number) {
  const [nextNo, setNextNo] = useState('');
  useEffect(() => {
    if (!coBook || loadedVch) return;
    let live = true;
    get<NeighbourVoucher>(neighbourPath('CASH_DATA', coBook, '', 'previous'))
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
  }, [coBook, loadedVch, savedVchNo]);
  return [nextNo, setNextNo] as const;
}
