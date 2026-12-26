'use client';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react';
import { ApiError } from './api';
import { useNextVoucherNo } from './useNextVoucherNo';
import { createVoucherNoBox, nextAfterSave } from './voucherNoBox';

/** Enter on a number the book does not have: a new voucher, without a message (TR_SALE.cs:14681-14684, TR_WH_SALE.cs:12688-12693). */
export const isMissingVoucher = (error: unknown) =>
  error instanceof ApiError &&
  /voucher not found: /.test(String(error.body?.message ?? error.body?.error ?? ''));

/**
 * B38 on the Sales Invoice: CLEAR_DATA writes the book's next number INTO Voucher No (tVchNo.Text, TR_SALE.cs:14197-14208),
 * on open and after every save, New and Delete; a number the operator typed stays. Right after a save the read still
 * holds the number that save took until the book is read again, so that number is not offered. `isNext` tells Enter or
 * Load on that number from a saved bill: the next number is the new entry (DISPLAY_DATA finds none and moves on).
 *
 * After a save the screen writes the number it can work out at once (`nextAfterSave`) in the same update as its clear,
 * so the box never shows blank while the book is read again; the read then confirms or corrects it.
 *
 * The desktop writes the number before the operator can touch the box; here the read answers later, so the answer is
 * only offered (lib/voucherNoBox): it fills the box while the box is blank or still holds the number written last, and
 * never once the operator typed (`type`, the box's onChange) or a voucher was opened. A number written while the cursor
 * is in the box is selected, so a key pressed as it lands replaces it instead of being appended to it.
 */
export function useSaleNextNumber(
  coBook: string,
  loadedVchNo: string,
  savedVchNo: number | undefined,
  setVoucherLookup: Dispatch<SetStateAction<string>>,
  /** The header table whose book numbers are read: the Sales Invoice's by default, B38 on the other voucher forms. */
  table = 'SL_DATA',
) {
  // New reads the book again: CLEAR_DATA takes MAX(VCH_NO) + 1 afresh, so a bill another operator saved meanwhile counts.
  const [reads, setReads] = useState(0);
  const read = useNextVoucherNo(table, coBook, !!loadedVchNo, `${savedVchNo}:${reads}`);
  // The number the last save took: the read answers it until the book is read again (also across New).
  const [taken, setTaken] = useState('');
  useEffect(() => {
    if (read && Number(read) !== Number(taken)) setTaken('');
  }, [read, taken]);
  // The last next number the book answered, kept while a voucher is open (the read is blank then): an edit's clear writes it.
  const known = useRef('');
  useEffect(() => {
    if (read) known.current = read;
  }, [read]);
  // The number the last save's clear wrote, until the book is read again or the screen clears (New).
  const [provisional, setProvisional] = useState('');
  const fresh = read && !(taken && Number(read) === Number(taken)) ? read : '';
  const nextNo = fresh || provisional;
  const box = useRef(createVoucherNoBox()).current;
  // An opened voucher holds the box; leaving it (New, Delete) hands the box back to the next number.
  useEffect(() => {
    if (loadedVchNo) box.show(loadedVchNo);
    else if (box.holder === 'voucher') box.write('');
  }, [loadedVchNo, box]);
  const [offered, setOffered] = useState(0);
  useEffect(() => {
    if (loadedVchNo || !nextNo) return;
    setVoucherLookup((current) => box.offer(current, nextNo));
    setOffered((count) => count + 1);
  }, [nextNo, loadedVchNo, setVoucherLookup, box]);
  useLayoutEffect(() => {
    if (!offered || box.holder !== 'next') return;
    const input = document.activeElement;
    if (input instanceof HTMLInputElement && input.value === nextNo) input.select();
    // Only after an offer: the box's own typing must not reselect it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offered]);
  return {
    nextNo,
    /** Changes with every New: the desktop's CLEAR_DATA takes the time again (TR_SALE.cs:14089). */
    cleared: reads,
    isNext: (vchNo: string) => !loadedVchNo && !!nextNo && Number(vchNo) === Number(nextNo),
    /** The operator edits Voucher No: a later next number leaves it alone until the screen clears. */
    type: (value: string) => setVoucherLookup(box.type(value)),
    /** New: the screen clears to `value` (the next number it knows, or blank for the read to fill). */
    reset: (value: string) => {
      setProvisional('');
      setVoucherLookup(box.write(value));
      setReads((count) => count + 1);
    },
    /**
     * After a save of `vchNo`, new or edited: the box holds the next number at once (`nextAfterSave`), and the read that
     * follows refreshes it unless the operator has typed since.
     */
    clear: (vchNo: number) => {
      const value = nextAfterSave(vchNo, known.current);
      setTaken(String(vchNo));
      setProvisional(value);
      setVoucherLookup(box.write(value));
    },
  };
}
