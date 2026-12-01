'use client';

import { useEffect, useRef, useState } from 'react';
import { get } from '../lib/api';

/** One tax the bill can take: a TAX_MAST header row (SR_NO 0), as `GET /sales/taxes` lists it. */
export interface SaleTaxHead {
  code: string;
  name: string;
  pct: number;
}

interface SaleTaxes {
  defaultCode: string;
  rows: SaleTaxHead[];
}

/** Before the book's taxes arrive the bill keeps the screen's former opening rate, with no code. */
const BEFORE_ANSWER = { code: '', pct: '3' };

/** The answer is used only in its own shape; anything else leaves the bill as it was before an answer. */
function asSaleTaxes(value: unknown): SaleTaxes | null {
  const answer = value as Partial<SaleTaxes> | null;
  if (!answer || typeof answer.defaultCode !== 'string' || !Array.isArray(answer.rows)) return null;
  return { defaultCode: answer.defaultCode, rows: answer.rows };
}

/** The tax a new bill opens with: the book's default code and its rate, or none (TR_SALE.cs:14168-14184). */
function openingTax(answer: SaleTaxes | null): { code: string; pct: string } {
  if (!answer) return BEFORE_ANSWER;
  const head = answer.rows.find((row) => row.code === answer.defaultCode);
  return head ? { code: head.code, pct: String(head.pct) } : { code: '', pct: '0' };
}

/**
 * B100: the Sales Invoice's bill tax, carried by its CODE.
 *
 * The desktop keeps the code in the totals grid's hidden column (MSG2_TOTAL[2, 4]) and saves it as SL_DATA.TAX_CODE
 * (TR_SALE.cs:15203-15204); the server resolves the tax by that code (taxPolicy.ts). The screen used to send only the
 * rate, which the server matched against TAX_MAST, so a second master at the same rate stopped every sale.
 *
 * - A new bill opens with the book's default code and its rate (CLEAR_DATA, TR_SALE.cs:14168-14184), which
 *   `GET /sales/taxes` computes; a bill the operator has already touched keeps what was typed.
 * - Picking a tax by name sets its rate and its code (TR_SALE.cs:18660-18724). The rate stays editable and editing it
 *   keeps the code, as the desktop's Tax % cell does (:18156-18176, :18233-18236).
 * - A reopened bill shows its stored code and rate (DISPLAY_DATA, :14252-14254).
 *
 * `fresh` is true while the screen holds a new, unsaved bill.
 */
export function useSaleTax(
  scope: { coBook: string; coYear: string; lcCode: string },
  fresh: boolean,
) {
  const [taxes, setTaxes] = useState<SaleTaxes | null>(null);
  const [code, setCode] = useState(BEFORE_ANSWER.code);
  const [pct, setPct] = useState(BEFORE_ANSWER.pct);
  const touched = useRef(false);
  // The session scope travels with the book, as the other Sales Invoice reads send it; a blank part is left out.
  const params = new URLSearchParams({ coBook: scope.coBook });
  if (scope.coYear) params.set('coYear', scope.coYear);
  if (scope.lcCode) params.set('lcCode', scope.lcCode);
  const query = params.toString();
  const hasBook = Boolean(scope.coBook);
  useEffect(() => {
    if (!hasBook) return;
    let live = true;
    get<unknown>(`/sales/taxes?${query}`)
      .then((answer) => {
        if (live) setTaxes(asSaleTaxes(answer));
      })
      .catch(() => {
        if (live) setTaxes(null);
      });
    return () => {
      live = false;
    };
  }, [query, hasBook]);
  useEffect(() => {
    if (!fresh || touched.current || !taxes) return;
    const start = openingTax(taxes);
    setCode(start.code);
    setPct(start.pct);
  }, [taxes, fresh]);
  const rows = taxes?.rows ?? [];
  return {
    rows,
    code,
    pct,
    /** A tax picked by name: its rate and its code (TR_SALE.cs:18681-18683); the blank entry is no tax. */
    pick(next: string) {
      touched.current = true;
      const head = rows.find((row) => row.code === next);
      setCode(head?.code ?? next);
      if (head) setPct(String(head.pct));
      else if (!next) setPct('0');
    },
    /** The typed rate; the code stays (TR_SALE.cs:18233-18236). */
    type(next: string) {
      touched.current = true;
      setPct(next);
    },
    /** A new bill: the book's opening tax again. */
    reset() {
      touched.current = false;
      const start = openingTax(taxes);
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
 * A stored code with no header row still shows, so a reopened bill keeps it.
 */
export function SaleTaxField({ tax }: { tax: SaleTax }) {
  const listed = tax.rows.some((row) => row.code === tax.code);
  return (
    <>
      <div className="field">
        <label>Tax</label>
        <select aria-label="Tax" value={tax.code} onChange={(e) => tax.pick(e.target.value)}>
          <option value="" />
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
