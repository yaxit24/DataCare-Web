'use client';

import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { ApiError, get } from '../lib/api';
import {
  blankedSaleTaxCode,
  blankSaleTaxOffered,
  NO_SALE_TAX,
  openingSaleTax,
  parseSaleTaxes,
  type SaleTaxes,
} from '../lib/saleTax';

/** The start of the page message when the list cannot be read. */
const LIST_FAILED = 'Tax list could not be loaded';

/**
 * B100: the Sales Invoice's bill tax, carried by its CODE.
 *
 * The desktop keeps the code in the totals grid's hidden column (MSG2_TOTAL[2, 4]) and saves it as SL_DATA.TAX_CODE
 * (TR_SALE.cs:15203-15204); the server resolves the tax by that code (taxPolicy.ts). The screen used to send only the
 * rate, which the server matched against TAX_MAST, so a second master at the same rate stopped every sale.
 *
 * - A new bill opens with the book's default code and its rate (CLEAR_DATA, TR_SALE.cs:14168-14184), which
 *   `GET /sales/taxes` computes; a bill the operator has already touched keeps what was typed.
 * - Until the selected book's list answers, and when it cannot be read, an untouched new bill holds no tax (no code,
 *   0%), never a rate without its code nor another book's default. Why the list failed goes to the page's message
 *   (`setErr`, as the print gate's refusal does); a later answer takes that message away, and only that one.
 * - Picking a tax by name sets its rate and its code (TR_SALE.cs:18660-18724). The rate stays editable and editing it
 *   keeps the code, as the desktop's Tax % cell does (:18156-18176, :18233-18236).
 * - A reopened bill shows its stored code and rate (DISPLAY_DATA, :14252-14254).
 *
 * `fresh` is true while the screen holds a new, unsaved bill.
 */
export function useSaleTax(
  scope: { coBook: string; coYear: string; lcCode: string },
  fresh: boolean,
  setErr: Dispatch<SetStateAction<string>>,
  /** The list's route: the Sales Return answers the same shape at `/sales-returns/taxes` (B211). */
  path = '/sales/taxes',
) {
  /** The last answer, with the query it answers. */
  const [answer, setAnswer] = useState<{ query: string; taxes: SaleTaxes | null } | null>(null);
  const [code, setCode] = useState(NO_SALE_TAX.code);
  const [pct, setPct] = useState(NO_SALE_TAX.pct);
  const touched = useRef(false);
  /** The message this hook put on the page. */
  const reported = useRef('');
  // The session scope travels with the book, as the other Sales Invoice reads send it; a blank part is left out.
  const params = new URLSearchParams({ coBook: scope.coBook });
  if (scope.coYear) params.set('coYear', scope.coYear);
  if (scope.lcCode) params.set('lcCode', scope.lcCode);
  const query = params.toString();
  const hasBook = Boolean(scope.coBook);
  useEffect(() => {
    if (!hasBook) return;
    let live = true;
    const settle = (taxes: SaleTaxes | null, failure?: string) => {
      if (!live) return;
      setAnswer({ query, taxes });
      const shown = reported.current;
      if (failure) {
        reported.current = `${LIST_FAILED}: ${failure}`;
        setErr(reported.current);
      } else if (shown) {
        reported.current = '';
        setErr((current) => (current === shown ? '' : current));
      }
    };
    get<unknown>(`${path}?${query}`)
      .then((value) => {
        const taxes = parseSaleTaxes(value);
        settle(taxes, taxes ? undefined : 'unexpected answer');
      })
      .catch((e: unknown) =>
        settle(
          null,
          e instanceof ApiError ? e.body?.message || e.body?.error || e.message : 'failed',
        ),
      );
    return () => {
      live = false;
    };
  }, [query, hasBook, setErr, path]);
  // This book's answer only: while its list is pending, or after it failed, there is none.
  const taxes = answer?.query === query ? answer.taxes : null;
  // B397: `reset` is called by a New / Cancel that may finish after an `await` (the number keys' neighbour step), from
  // the render that started it; it takes the list of the book shown NOW, never that render's book.
  const shownTaxes = useRef(taxes);
  useEffect(() => {
    shownTaxes.current = taxes;
  }, [taxes]);
  useEffect(() => {
    if (!fresh || touched.current) return;
    const start = openingSaleTax(taxes);
    setCode(start.code);
    setPct(start.pct);
  }, [taxes, fresh]);
  const rows = taxes?.rows ?? [];
  return {
    rows,
    code,
    pct,
    /** The answered book is a tax invoice (BOOK_TYPE 'T'); false while there is no answer. */
    taxInvoice: taxes?.taxInvoice ?? false,
    /** A tax picked by name: its rate and its code (TR_SALE.cs:18681-18683); the blank entry is TAX FREE. */
    pick(picked: string) {
      touched.current = true;
      const next = picked || blankedSaleTaxCode(taxes);
      setCode(next);
      const head = rows.find((row) => row.code === next);
      if (head) setPct(String(head.pct));
      else if (!next) setPct(NO_SALE_TAX.pct);
    },
    /** The typed rate; the code stays (TR_SALE.cs:18233-18236). */
    type(next: string) {
      touched.current = true;
      setPct(next);
    },
    /** A new bill: the book's opening tax again. */
    reset() {
      touched.current = false;
      const start = openingSaleTax(shownTaxes.current);
      setCode(start.code);
      setPct(start.pct);
    },
    /** A reopened bill: its stored code and rate. */
    load(view: { taxCode?: unknown; taxRatePct?: unknown }) {
      touched.current = false;
      setCode(String(view.taxCode ?? '').trim());
      setPct(Number(view.taxRatePct ?? 0) === 0 ? '0' : String(view.taxRatePct));
    },
  };
}

export type SaleTax = ReturnType<typeof useSaleTax>;

/**
 * The tax name and rate cells of the bill (TR_SALE MSG2_TOTAL row 2). The desktop types a name and opens its help
 * (F1) on an unknown one; the web offers the same header rows in a list, in code order, that takes type-ahead.
 * A stored code with no header row still shows, so a reopened bill keeps it. The blank entry is offered as the
 * desktop's empty name allows (lib/saleTax.ts blankSaleTaxOffered): on a T book only while the bill has no tax.
 */
export function SaleTaxField({ tax }: { tax: SaleTax }) {
  const listed = tax.rows.some((row) => row.code === tax.code);
  return (
    <>
      <div className="field">
        <label>Tax</label>
        <select
          aria-label="Tax"
          value={tax.code}
          onChange={(e) => tax.pick(e.target.value)}
          // Enter through an empty tax takes TAX FREE too (TR_SALE.cs:18475-18480).
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !tax.code && !tax.taxInvoice) tax.pick('');
          }}
        >
          {blankSaleTaxOffered(tax.taxInvoice, tax.code) && <option value="" />}
          {tax.code && !listed && <option value={tax.code}>{tax.code}</option>}
          {tax.rows.map((row) => (
            <option key={row.code} value={row.code}>
              {row.name || row.code}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label>Tax %</label>
        <input value={tax.pct} onChange={(e) => tax.type(e.target.value)} />
      </div>
    </>
  );
}

/** The heads the TCS name help lists (TR_SALE.cs:18499). */
const TCS_CODES = ['00', '20'];

/** The TCS name cell (row 3, TR_SALE.cs:18489-18553): a picked head brings its rate, an emptied one clears the row. */
export function SaleTcsCode({
  rows,
  code,
  onPick,
}: {
  rows: SaleTax['rows'];
  code: string;
  onPick: (code: string, pct: string) => void;
}) {
  const listed = rows.filter((row) => TCS_CODES.includes(row.code));
  return (
    <div className="field">
      <label>TCS Code</label>
      <select
        aria-label="TCS Code"
        // As wide as the code box it replaces: the settlement rests on six lines (U02); the open list shows the names.
        style={{ width: 44 }}
        title={listed.find((row) => row.code === code)?.name || undefined}
        value={code}
        onChange={(e) => {
          const head = listed.find((row) => row.code === e.target.value);
          onPick(e.target.value, head && Number(head.pct) ? String(head.pct) : '');
        }}
      >
        <option value="" />
        {code && !listed.some((row) => row.code === code) && <option value={code}>{code}</option>}
        {listed.map((row) => (
          <option key={row.code} value={row.code}>
            {row.name || row.code}
          </option>
        ))}
      </select>
    </div>
  );
}
