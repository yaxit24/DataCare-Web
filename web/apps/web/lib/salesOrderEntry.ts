import { salesOrderBill } from '@datacare/core';
import type { Row } from './salesOrderForm';

/**
 * WP-T3B: the Sales Order entry rules that are not React (tested in test/salesOrderEntry.test.ts).
 *
 * - B210, the tax row: `GET /sales-orders/configuration` answers the book's TAX_MAST header rows and the tax a new order
 *   opens with (server salesOrderDefaults.ts: a T book the company tax MsTaxCode, any other book TAX FREE / 0 / '00';
 *   TR_SALE_ORD.cs:8462-8477, :11054-11059).
 * - U222, the delivery date cell (grid column 26, DelDate): the desktop inserts the '/' after two and five characters
 *   (TEXT_ENTRY_KeyUp, :12001-12013) and keeps the cursor in the cell until it holds ten (:7900-7905).
 */
export interface OrderTax {
  code: string;
  name: string;
  pct: number;
  /** TAX_MAST.SR_NO of a listed row: the help lists the head and its parts (TR_SALE_ORD.cs:11013). */
  srNo?: number;
}
export interface OrderTaxes {
  taxInvoice: boolean;
  rows: OrderTax[];
  opening: OrderTax;
}

const isTax = (row: unknown): row is OrderTax => {
  const tax = row as Partial<OrderTax> | null;
  return (
    !!tax &&
    typeof tax.code === 'string' &&
    typeof tax.name === 'string' &&
    typeof tax.pct === 'number' &&
    (tax.srNo === undefined || typeof tax.srNo === 'number')
  );
};

/** The configuration's `taxes`, when it is one; anything else is no list (the screen then keeps no tax). */
export function parseOrderTaxes(value: unknown): OrderTaxes | null {
  const taxes = value as Partial<OrderTaxes> | null;
  if (
    !taxes ||
    typeof taxes !== 'object' ||
    typeof taxes.taxInvoice !== 'boolean' ||
    !Array.isArray(taxes.rows) ||
    !taxes.rows.every(isTax) ||
    !isTax(taxes.opening)
  )
    return null;
  return { taxInvoice: taxes.taxInvoice, rows: taxes.rows, opening: taxes.opening };
}

/** The desktop's literal TAX FREE row, which closing the tax help without a pick gives (TR_SALE_ORD.cs:11032-11035). */
export const ORDER_TAX_FREE: OrderTax = { code: '00', name: 'TAX FREE', pct: 0 };

/** The Tax row's choices: the company's tax heads, and TAX FREE when no head carries its code. */
export function orderTaxChoices(taxes: OrderTaxes | null): OrderTax[] {
  const rows = taxes?.rows ?? [];
  return rows.some((row) => row.code === ORDER_TAX_FREE.code) ? rows : [ORDER_TAX_FREE, ...rows];
}

/** A listed row's key in the Tax list (one code has several rows). */
export const orderTaxKey = (tax: OrderTax) => `${tax.code}|${tax.srNo ?? 0}`;

/** The listed row the saved code and rate stand for: the row with both, else the code's first row. */
export function shownOrderTax(
  taxes: OrderTaxes | null,
  code: string,
  pct: string | number,
): OrderTax | undefined {
  const rows = orderTaxChoices(taxes).filter((row) => row.code === code);
  return rows.find((row) => row.pct === Number(pct)) ?? rows[0];
}

/** The tax picked by code from the list: its rate; the blank entry is TAX FREE's 0 (:11032-11035). */
export function pickedOrderTax(taxes: OrderTaxes | null, code: string): OrderTax {
  return (
    orderTaxChoices(taxes).find((row) => row.code === code) ?? {
      code,
      name: '',
      pct: code ? Number.NaN : 0,
    }
  );
}

/** The totals grid's Net, Tax and Total rows: whole-rupee tax and total (TR_SALE_ORD.cs:11340-11342). */
export function orderBillPreview(lineNetTotal: number, taxPct: string | number) {
  const pct = Number(taxPct);
  return salesOrderBill(lineNetTotal, Number.isFinite(pct) ? pct : 0);
}

/** The DelDate cell's text as typed: the digits with the desktop's slashes after the day and the month. */
export function deliveryDateText(typed: string): string {
  const digits = typed.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

/** The ISO date of a complete DelDate text (dd/MM/yyyy, a real calendar day), else ''. */
export function deliveryDateIso(text: string): string {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text);
  if (!match) return '';
  const [day, month, year] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
    ? `${match[3]}-${match[2]}-${match[1]}`
    : '';
}

/** A stored ORD_DEL_DATE (YYYY-MM-DD) as the cell shows it. */
export function deliveryDateShown(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : '';
}

/**
 * Enter may leave the DelDate cell only with ten characters (TR_SALE_ORD.cs:7900-7905; the column is shown, so
 * `mSG[26] != 0`). The web also keeps the cursor on ten characters that are not a calendar day, which the desktop
 * would fail to convert when it saves ORD_DEL_DATE (:9290).
 */
export function deliveryDateMayLeave(text: string): boolean {
  return deliveryDateIso(text) !== '';
}

/**
 * CommPassAdd (TR_SALE_ORD.cs:5537-5558): a new row opens with Pcs 1, RtFix 'N' and the LType MsLbrType (the
 * configuration's `labourType`; B221, U222). Pcs and LType are also the row journal's opening values, which the server
 * replays to price the labour, so the two never disagree.
 */
export function newRowDefaults(row: Row, labourType: string | undefined): Row {
  const opening: Record<string, string | number> = {
    pcs: 1,
    ...(labourType ? { labourType } : {}),
  };
  return {
    ...row,
    rateFix: 'N',
    pcs: '1',
    ...(labourType ? { labourType } : {}),
    orderEdits: row.orderEdits.map((event) =>
      event.kind === 'field' && event.field in opening
        ? { ...event, value: opening[event.field]! }
        : event,
    ),
  };
}

/** One column of the company's setup, `GET /sales-orders/configuration` (COL_MAST SALE_ORDER / TAG_IDTL). */
export interface OrderColumn {
  name: string;
  caption: string;
  hidden: boolean;
}
export function parseOrderColumns(value: unknown): OrderColumn[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (column): column is OrderColumn =>
      !!column &&
      typeof column.name === 'string' &&
      typeof column.caption === 'string' &&
      typeof column.hidden === 'boolean',
  );
}
export const hiddenOrderColumns = (columns: readonly OrderColumn[]): Set<string> =>
  new Set(columns.filter((column) => column.hidden).map((column) => column.name));
export const orderColumnCaption = (columns: readonly OrderColumn[], name: string): string =>
  columns.find((column) => column.name === name)?.caption ?? name;

/** What a new order's header opens with beside the tax (`GET /sales-orders/configuration`, CLEAR_DATA :8441-8494). */
export interface OrderOpening {
  party: { code: string; name: string } | null;
  employee: { empCode: string; empName: string } | null;
  bankLocked: boolean;
}

/** The order counter party 00020 (TR_SALE_ORD.cs:10499, :11715), ORDADV in a company the web provisioned. */
export const isOrderCounter = (code: unknown): boolean =>
  ['00020', 'ORDADV'].includes(
    String(code ?? '')
      .trim()
      .toUpperCase(),
  );
/** TR_SALE_ORD.cs:11717, word for word. */
export const NEW_ADDRESS_QUESTION = 'Creat New Addres ?';

/** SOR-015: the counter party in a party box that is still empty. */
export function openingHeader<T extends { acCode: string; acName: string }>(
  header: T,
  opening: OrderOpening | undefined,
): T {
  const party = opening?.party;
  return party && !header.acCode.trim()
    ? { ...header, acCode: party.code, acName: header.acName || party.name }
    : header;
}

/** SOR-023: the user's own employee in an Employee box that is still empty. */
export function openingDetails(
  header: Record<string, string>,
  opening: OrderOpening | undefined,
): Record<string, string> {
  const own = opening?.employee?.empCode;
  return own && !header.empCode ? { ...header, empCode: own } : header;
}
