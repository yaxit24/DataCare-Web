/**
 * B100: the rules of the Sales Invoice tax field (components/SaleTaxField.tsx), kept free of React so they are tested
 * on their own. The list and the default come from `GET /sales/taxes` (taxPolicy.saleTaxesTx on the server).
 */

/** One tax the bill can take: a TAX_MAST header row (SR_NO 0). */
export interface SaleTaxHead {
  code: string;
  name: string;
  pct: number;
}

/** The answer of `GET /sales/taxes`. */
export interface SaleTaxes {
  /** The code a new bill opens with, '' for none. */
  defaultCode: string;
  /** BOOK_TYPE 'T': a tax-invoice book. */
  taxInvoice: boolean;
  rows: SaleTaxHead[];
}

/** The bill's tax as the screen holds it: the code and the typed rate. */
export interface SaleTaxValue {
  code: string;
  pct: string;
}

/**
 * No tax: what a new bill holds before the list answers and when it fails. Never a rate without its code, which the
 * server would resolve by rate (and refuse when two masters share it).
 */
export const NO_SALE_TAX: SaleTaxValue = { code: '', pct: '0' };

const isHead = (row: unknown): row is SaleTaxHead => {
  const head = row as Partial<SaleTaxHead> | null;
  return (
    !!head &&
    typeof head.code === 'string' &&
    typeof head.name === 'string' &&
    typeof head.pct === 'number'
  );
};

/** The answer, when it is one; anything else (an error page, another route's body) is no list. */
export function parseSaleTaxes(value: unknown): SaleTaxes | null {
  const answer = value as Partial<SaleTaxes> | null;
  if (
    !answer ||
    typeof answer !== 'object' ||
    typeof answer.defaultCode !== 'string' ||
    typeof answer.taxInvoice !== 'boolean' ||
    !Array.isArray(answer.rows) ||
    !answer.rows.every(isHead)
  )
    return null;
  return { defaultCode: answer.defaultCode, taxInvoice: answer.taxInvoice, rows: answer.rows };
}

/**
 * The tax a new bill opens with (CLEAR_DATA, TR_SALE.cs:14168-14184): the default code and its header rate, or none
 * when there is no default or no list yet.
 */
export function openingSaleTax(taxes: SaleTaxes | null): SaleTaxValue {
  const head = taxes?.rows.find((row) => row.code === taxes.defaultCode);
  return head ? { code: head.code, pct: String(head.pct) } : NO_SALE_TAX;
}

/**
 * Whether the list offers its blank entry. An empty tax name sets TAX FREE on a non-T book and changes nothing on a T
 * book (TR_SALE.cs:18704-18716), so a T book offers the blank only while the bill has no code.
 */
export function blankSaleTaxOffered(taxInvoice: boolean, code: string): boolean {
  return !taxInvoice || !code;
}

/**
 * The code an empty tax name leaves (TR_SALE.cs:18475-18480, TR_SALE_RTN.cs:16095-16096): on a non-T book TAX FREE, code
 * 00, when the company has that master; on a T book, or without it, no code.
 */
export const blankedSaleTaxCode = (taxes: SaleTaxes | null): string =>
  taxes && !taxes.taxInvoice && taxes.rows.some((row) => row.code === '00') ? '00' : '';
