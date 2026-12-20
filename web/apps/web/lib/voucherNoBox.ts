'use client';
import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from 'react';

/**
 * Who put the number in a voucher screen's Voucher No box since the screen last cleared.
 * - `next`: the screen, with the number the next save takes (CLEAR_DATA on open, after a save, New and Delete).
 * - `voucher`: the screen, with the number of the voucher it opened.
 * - `typed`: the operator.
 */
export type VoucherNoHolder = 'next' | 'voucher' | 'typed';

/**
 * The rule behind the box (B38). The desktop writes the book's next number into Voucher No inside CLEAR_DATA, before
 * the operator can touch the box (TR_SALE.cs:14197-14208, TR_CASH.cs:2674-2683, TR_CONTRA.cs:2396-2404). The web reads
 * that number from the server, so its answer can arrive after the operator has typed a number or after a voucher was
 * opened (from the box, the recent list or a report zoom). Such a late answer is only `offer`ed: it fills the box while
 * the box still holds what the screen's last clear put there, and never replaces a typed number or an open voucher's.
 * Plain state so it can be tested without React; `useVoucherNoBox` keeps one per screen.
 */
export function createVoucherNoBox() {
  let holder: VoucherNoHolder = 'next';
  let written = '';
  return {
    get holder() {
      return holder;
    },
    /** The screen clears (open, save, New, Delete) and shows `value`, the next number it knows (may be blank). */
    write(value: string) {
      holder = 'next';
      written = value;
      return value;
    },
    /** The screen opens a voucher: the box shows that voucher's number. */
    show(value: string) {
      holder = 'voucher';
      written = value;
      return value;
    },
    /** The operator edits the box. */
    type(value: string) {
      holder = 'typed';
      return value;
    },
    /**
     * The next number has arrived: what the box should hold given what it holds now. The box takes it only while the
     * screen's clear owns it: blank, or still the number the screen wrote (a screen that sets the box directly, without
     * `type`, keeps a number that is not the one written).
     */
    offer(current: string, next: string) {
      if (holder !== 'next' || (current.trim() !== '' && current !== written)) return current;
      written = next;
      return next;
    },
  };
}

/**
 * Voucher No as screen state with the `createVoucherNoBox` rule. `write`, `show` and `type` set the box; `offer` is for
 * the asynchronous next number and decides when React applies it, so an answer that lands after a voucher was opened or
 * a number typed (even one queued by an effect of an earlier render) leaves the box alone. While the cursor is in the box
 * a number the screen put there stays selected, as when the cursor arrives in a box, so typing replaces it whole.
 */
export function useVoucherNoBox(boxRef: RefObject<HTMLInputElement | null>) {
  const [value, setValue] = useState('');
  const box = useRef(createVoucherNoBox()).current;
  const write = useCallback((next: string) => setValue(box.write(next)), [box]);
  const show = useCallback((next: string) => setValue(box.show(next)), [box]);
  const type = useCallback((next: string) => setValue(box.type(next)), [box]);
  const offer = useCallback(
    (next: string) => setValue((current) => box.offer(current, next)),
    [box],
  );
  useLayoutEffect(() => {
    const input = boxRef.current;
    if (box.holder !== 'typed' && input && document.activeElement === input) input.select();
  }, [value, box, boxRef]);
  return { value, write, show, type, offer, holder: () => box.holder };
}
