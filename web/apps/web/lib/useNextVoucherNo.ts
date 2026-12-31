'use client';
import { useEffect, useState } from 'react';
import { get } from './api';
import { SCREEN_RETURNED } from './keptScreens';
import { neighbourPath, type NeighbourVoucher } from './voucherNumberKeys';

/**
 * The number the next save of `book` takes, shown in the Voucher No box of a new entry (B38). The desktop fills it on
 * every clear: `MAX(VCH_NO) + 1` of the book, "00001" for an empty one (TR_SALE.cs:14197-14208, TR_SALE_ORD.cs:8496-8507).
 * The last saved number comes from the neighbour walk (GET /vouchers/neighbour, Down from the new-entry state).
 * `refresh` changes after a save so the box moves on. Empty while a voucher is loaded or the book is unknown.
 */
export function useNextVoucherNo(
  table: string,
  book: string,
  loaded: boolean,
  refresh: unknown,
): string {
  const [next, setNext] = useState('');
  // The screen waited while others were used (lib/keptScreens.ts): the book may have moved on.
  const [returns, setReturns] = useState(0);
  useEffect(() => {
    const returned = () => setReturns((count) => count + 1);
    window.addEventListener(SCREEN_RETURNED, returned);
    return () => window.removeEventListener(SCREEN_RETURNED, returned);
  }, []);
  useEffect(() => {
    if (!book || loaded) {
      setNext('');
      return;
    }
    let live = true;
    get<NeighbourVoucher>(neighbourPath(table, book, '', 'previous'))
      .then((a) => {
        if (live)
          setNext(a.action === 'open' ? String(Number(a.vchNo) + 1).padStart(5, '0') : '00001');
      })
      .catch(() => {
        if (live) setNext('');
      });
    return () => {
      live = false;
    };
  }, [table, book, loaded, refresh, returns]);
  return next;
}
