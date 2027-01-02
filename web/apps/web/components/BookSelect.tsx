'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { get } from '../lib/api';
import { HelpDialog } from './HelpDialog';
import type { HelpColumn } from '../lib/msHelp';

export interface ScopeBook {
  CO_BOOK: string;
  BOOK_NAME: string | null;
  BOOK_SNAME: string | null;
  MAIN_BOOK?: string | null;
  /** 'T' tax invoice, 'M' estimate: a T sale book's Old Gold / Silver rows open the linked URD purchase. */
  BOOK_TYPE?: string | null;
  /** The metal the book takes: G, S, or A for all (FormItmType). */
  ITM_TYPE?: string | null;
}

/** The book list by name; the web shows the code too, as its Book box does. */
const BOOK_COLUMNS: HelpColumn[] = [
  { key: 'BOOK_NAME', name: 'BookNameL', width: 300 },
  { key: 'CO_BOOK', name: 'BookCodeL', width: 90 },
];

const FAMILY_MAIN_BOOK: Record<string, string> = {
  purchase: 'PURCHASE',
  'tag-purchase': 'TAG PURCHASE',
  sales: 'SALES',
};

export function BookSelect({
  value,
  onChange,
  preferred,
  mainBooks,
  family,
  disabled = false,
  required = true,
  onBooks,
  askOnOpen = false,
}: {
  value: string;
  onChange: (book: string) => void;
  /** Historical desktop/web default; used only if that code is active in BOOK_DATA. */
  preferred?: string;
  /** Optional authoritative BOOK_DATA.MAIN_BOOK values accepted by this workflow. */
  mainBooks?: string[];
  /**
   * WP-28 (D7, D8): a book family the SERVER filters by MAIN_BOOK (`/context/books?family=`), as the desktop's book
   * help does (DC_Main.cs:1503). With no book of the family the desktop says "Please Creat Book From <MAIN_BOOK>...."
   * (DC_Main.cs:1508); the same text is shown here.
   */
  family?: 'purchase' | 'tag-purchase' | 'sales';
  /**
   * U491: a voucher screen passes "a saved voucher is loaded". The desktop opens one form for one book (CurBookHelp,
   * DC_Main.cs:1541-1562), so a loaded voucher cannot be taken into another book; Cancel frees the box.
   */
  disabled?: boolean;
  /**
   * The voucher's own book is required; a reference to another voucher's book may be optional. N189 (G199): a
   * purchase return needs only a party and a voucher number (TR_KR_ISU.cs:4986-4999), so its original purchase book
   * is blank on a free-standing return.
   */
  required?: boolean;
  /** The offered books as loaded (their BOOK_TYPE among them). */
  onBooks?: (books: ScopeBook[]) => void;
  /**
   * With several books of the family the screen opens on the list of them, by name (CurBookHelp and MS_BOOKLIST,
   * DC_Main.cs:1541-1562). Esc leaves the Book box to the operator; the desktop does not open the screen then.
   */
  askOnOpen?: boolean;
}) {
  const [asking, setAsking] = useState(false);
  const selectRef = useRef<HTMLSelectElement>(null);
  /** The box the screen wanted the cursor in when the list came over it. */
  const cursorRef = useRef<HTMLElement | null>(null);
  const [books, setBooks] = useState<ScopeBook[]>([]);
  /** The same list until the books change: new rows at every drawing would start the help's search again. */
  const rows = useMemo(
    () =>
      books
        .map((book) => ({ BOOK_NAME: String(book.BOOK_NAME ?? ''), CO_BOOK: book.CO_BOOK }))
        .sort((a, b) => a.BOOK_NAME.localeCompare(b.BOOK_NAME)),
    [books],
  );
  const [loaded, setLoaded] = useState(false);
  const valueRef = useRef(value);
  const onChangeRef = useRef(onChange);
  const onBooksRef = useRef(onBooks);
  // `mainBooks` is a prop array, so it is a NEW reference on every render. Deriving a stable string key and
  // memoising the parsed filter off that key keeps the fetch effect from re-firing each render while letting
  // it declare an honest dependency set — previously the effect depended on `mainBookKey` but read
  // `mainBookFilter`, which react-hooks/exhaustive-deps correctly flagged.
  const mainBookKey = (mainBooks ?? [])
    .map((name) => name.trim().toUpperCase())
    .filter(Boolean)
    .join('|');
  const mainBookFilter = useMemo(() => (mainBookKey ? mainBookKey.split('|') : []), [mainBookKey]);
  useEffect(() => {
    valueRef.current = value;
    onChangeRef.current = onChange;
    onBooksRef.current = onBooks;
  }, [onChange, onBooks, value]);

  useEffect(() => {
    let cancelled = false;
    get<ScopeBook[]>(
      family ? `/context/books?family=${encodeURIComponent(family)}` : '/context/books',
    )
      .then((rows) => {
        if (cancelled) return;
        const active = rows.filter(
          (row) =>
            String(row.CO_BOOK ?? '').trim() &&
            (!mainBookFilter.length ||
              mainBookFilter.includes(
                String(row.MAIN_BOOK ?? '')
                  .trim()
                  .toUpperCase(),
              )),
        );
        setBooks(active);
        setLoaded(true);
        onBooksRef.current?.(active);
        if (active.some((row) => row.CO_BOOK === valueRef.current)) return;
        // A zoom from a report names the voucher's book in the address (`?vchNo=&coBook=`, RP_STOCK.cs:5240-5600);
        // that book is the one shown, not the screen's first pick.
        const zoomBook =
          typeof window === 'undefined'
            ? ''
            : new URLSearchParams(window.location.search).get('vchNo')
              ? (new URLSearchParams(window.location.search).get('coBook') ?? '')
              : '';
        const zoomed = active.find((row) => row.CO_BOOK === zoomBook)?.CO_BOOK;
        if (zoomed) {
          onChangeRef.current(zoomed);
          return;
        }
        const configuredPreferred = active.find((row) => row.CO_BOOK === preferred)?.CO_BOOK;
        const only = active.length === 1 ? active[0]!.CO_BOOK : '';
        onChangeRef.current(configuredPreferred ?? only);
        if (askOnOpen && !configuredPreferred && active.length > 1) {
          const at = document.activeElement;
          cursorRef.current = at instanceof HTMLElement && at !== document.body ? at : null;
          setAsking(true);
        }
      })
      .catch(() => {
        if (cancelled) return;
        setBooks([]);
        setLoaded(true);
        onChangeRef.current('');
      });
    return () => {
      cancelled = true;
    };
  }, [preferred, mainBookFilter, family, askOnOpen]);
  const familyMainBook = family ? FAMILY_MAIN_BOOK[family] : '';

  function endAsking(book = '') {
    setAsking(false);
    if (book) onChange(book);
    const back = book && cursorRef.current?.isConnected ? cursorRef.current : selectRef.current;
    window.requestAnimationFrame(() => back?.focus());
  }

  const box = (
    <select
      ref={selectRef}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      disabled={disabled || !loaded || books.length === 0}
      required={required}
      aria-label="Configured book"
    >
      <option value="">
        {!loaded
          ? 'Loading books…'
          : books.length
            ? 'Select configured book…'
            : familyMainBook
              ? `Please Creat Book From ${familyMainBook}....`
              : 'No active books'}
      </option>
      {books.map((book) => (
        <option key={book.CO_BOOK} value={book.CO_BOOK}>
          {book.CO_BOOK} — {book.BOOK_NAME || book.BOOK_SNAME || 'Unnamed book'}
        </option>
      ))}
    </select>
  );
  // A book that came another way (a loaded voucher, a kept entry) answers the question.
  if (!asking || value) return box;
  return (
    <>
      {box}
      <HelpDialog
        label="Book list"
        testId="book-list"
        columns={BOOK_COLUMNS}
        search="B"
        rows={rows}
        rowKey={(row) => row.CO_BOOK}
        onPick={(row) => endAsking(row.CO_BOOK)}
        onClose={() => endAsking()}
      />
    </>
  );
}
