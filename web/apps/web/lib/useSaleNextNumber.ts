'use client';
import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { useNextVoucherNo } from './useNextVoucherNo';

/**
 * B38 on the Sales Invoice: CLEAR_DATA writes the book's next number INTO Voucher No (tVchNo.Text, TR_SALE.cs:14197-14208),
 * on open and after every save, New and Delete; a number the operator typed stays. Right after a save the read still
 * holds the number that save took until the book is read again, so that number is not offered. `isNext` tells Enter or
 * Load on that number from a saved bill: the next number is the new entry (DISPLAY_DATA finds none and moves on).
 */
export function useSaleNextNumber(
  coBook: string,
  loadedVchNo: string,
  savedVchNo: number | undefined,
  setVoucherLookup: Dispatch<SetStateAction<string>>,
  /** The header table whose book numbers are read: the Sales Invoice's by default, B38 on the other voucher forms. */
  table = 'SL_DATA',
) {
  const read = useNextVoucherNo(table, coBook, !!loadedVchNo, savedVchNo);
  // The number the last save took: the read answers it until the book is read again (also across New).
  const [taken, setTaken] = useState('');
  useEffect(() => {
    if (read && Number(read) !== Number(taken)) setTaken('');
  }, [read, taken]);
  const nextNo = read && !(taken && Number(read) === Number(taken)) ? read : '';
  const written = useRef('');
  useEffect(() => {
    if (loadedVchNo || !nextNo) return;
    setVoucherLookup((current) =>
      current.trim() === '' || current === written.current ? nextNo : current,
    );
    written.current = nextNo;
  }, [nextNo, loadedVchNo, setVoucherLookup]);
  return {
    nextNo,
    isNext: (vchNo: string) => !loadedVchNo && !!nextNo && Number(vchNo) === Number(nextNo),
    /** After a save of `vchNo`: an empty box, which the next read fills. */
    clear: (vchNo: number) => {
      setTaken(String(vchNo));
      setVoucherLookup('');
      written.current = '';
    },
  };
}
