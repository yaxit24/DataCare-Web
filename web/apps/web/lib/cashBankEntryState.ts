'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { get } from './api';
import { onDataChanged } from './dataChanged';

/** The book's slot 1 account and the sum of its AC_DATA, Cr positive (`GET /receipts|payments/entry-state`). */
export interface BookBalance {
  acCode: string;
  balance: number;
}

interface EntryStateAnswer {
  time: string;
  bookAcCode: string;
  bookBalance: number;
  employee: string;
}

/**
 * What a blank Cash/Bank form opens with (CLEAR_DATA, TR_CASH.cs:2605-2738): the Time box, `Now` as "HH:mm:ss" (:2624), and the
 * book balance label (:2693-2727). The server is the one clock (desktop-adaptations.md, Business clock), so the form asks it,
 * and a create sends the clock back as `vchTime`: Save writes the clock the form shows (:3048).
 *
 * - `time` is blank until the first answer, and again while a new answer is awaited. A blank clock is not sent, and the
 *   server then stamps its own at the save. It changes only when the form clears, as the desktop's `mTime` does.
 * - `book` is the label's figure, null until the first answer. It is read on open, when the book changes and after every
 *   save, update and delete (the data-changed signal of lib/api.ts), as CLEAR_DATA runs then.
 * - `employee` is the user's own employee when Employee as User is Y, else blank (:2669-2672).
 * - `restart` is the blank form that follows a save, a delete or New: it asks again, for the clock too.
 * - `show` is the clock a reopened voucher was saved with (:2763). While a voucher is open an answer never replaces it.
 * - An answer that arrives after a newer one of its kind is dropped, so a slow read never overwrites a reopened voucher or
 *   a fresher balance.
 */
export function useCashBankEntryState(
  endpoint: '/receipts' | '/payments',
  coBook: string,
  voucherOpen: boolean,
) {
  const [time, setTime] = useState('');
  const [book, setBook] = useState<BookBalance | null>(null);
  const [employee, setEmployee] = useState('');
  const latest = useRef({ clock: 0, balance: 0 });
  const open = useRef(voucherOpen);
  open.current = voucherOpen;
  const issue = useCallback(
    (withClock: boolean) => {
      if (!coBook) return;
      const mine = {
        clock: withClock ? ++latest.current.clock : latest.current.clock,
        balance: ++latest.current.balance,
      };
      const clockCurrent = () => withClock && latest.current.clock === mine.clock && !open.current;
      void get<EntryStateAnswer>(`${endpoint}/entry-state?coBook=${encodeURIComponent(coBook)}`)
        .then((answer) => {
          setEmployee(String(answer.employee ?? ''));
          if (latest.current.balance === mine.balance)
            setBook({
              acCode: String(answer.bookAcCode ?? ''),
              balance: Number(answer.bookBalance),
            });
          if (clockCurrent()) setTime(String(answer.time ?? ''));
        })
        .catch(() => {
          if (latest.current.balance === mine.balance) setBook(null);
          if (clockCurrent()) setTime('');
        });
    },
    [endpoint, coBook],
  );
  useEffect(() => {
    issue(true);
  }, [issue]);
  useEffect(() => onDataChanged(() => issue(false)), [issue]);
  return {
    time,
    book,
    employee,
    restart: () => {
      setTime('');
      issue(true);
    },
    show: (clock: string) => {
      latest.current.clock++;
      setTime(clock);
    },
  };
}
