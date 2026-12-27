import { acLedgerPage } from './acLedgerPage.js';
import { PRECISION, formatDesktopDate, round } from '@datacare/core';
import { esc, money } from '../documents/docChrome.js';
import { cashBankTitle, hasMovements, type CashBankResult } from './cashBankReport.js';
import type { CashBankPrintData, CashBankPrintRecord } from './cashBankPrintData.js';
import { toCsv } from './reportCsv.js';
import type { XlsxColumn, XlsxSheet } from './xlsx.js';

/**
 * The outputs of the Cash Bank report: Excel and the print. Both are built from the one result of cashBankReport.ts
 * that the screen shows, so they cannot disagree with it.
 *
 *   Excel  RP_CASH_BANK.cs:2357-2784 writes every DGV_DETL column under its caption, the hidden CoBook, AcCode and
 *          MainBook too (:3209-3213), the Date column as MM/dd/yyyy (:2529-2533), and the grid's rows: the blank spacer
 *          row before "Total :" included (:3315-3319). U159.
 *   Print  RP_CASH_BANK.cs:3461-3591 prints AcLedger.RPT (web/apps/api/report-specs/AcLedger.spec.json): the company
 *          and its address, the title `Cash and Bank Report From .. To ..`, the account, "Opening Balance :", one line
 *          per AC_DATA record in VCH_DATE, VCH_NO order (voucher type, number, date, counter account, Debit Rs, Credit
 *          Rs, running balance, Cr/Dr) with the record's description under it, "Transaction Total :" and "Closing
 *          Balance :". It is built from the print's own records (cashBankPrintData.ts), not from the screen's result:
 *          the desktop's Print reads its own queries, which a Book or a Data Type changes differently from the grid.
 */

const AMT = PRECISION.amount;

/** The grid's visible columns in the desktop's order (RP_CASH_BANK.cs:3178-3213). */
export const CASH_BANK_COLUMNS: XlsxColumn[] = [
  { header: 'Sr', key: 'srNo', type: 'number', format: '0', width: 6 },
  { header: 'Book', key: 'book', type: 'text', width: 22 },
  { header: 'VchNo', key: 'vchNo', type: 'text', width: 10 },
  { header: 'Date', key: 'date', type: 'text', width: 12 },
  { header: 'Party Name', key: 'party', type: 'text', width: 30 },
  { header: 'Area', key: 'area', type: 'text', width: 20 },
  { header: 'Dr Amt', key: 'drAmt', type: 'number', format: '0.00', width: 14 },
  { header: 'Cr Amt', key: 'crAmt', type: 'number', format: '0.00', width: 14 },
  { header: 'Bal Amt', key: 'balAmt', type: 'number', format: '0.00', width: 14 },
  { header: 'CrDr', key: 'side', type: 'text', width: 6 },
];

/**
 * The grid's rows as flat cells. The "Total :" row closes the grid only when the period has a movement: with an opening
 * row alone the desktop adds none (RP_CASH_BANK.cs:3321 sits inside `if (dataTable2.Rows.Count > 0)`).
 */
export function cashBankTable(result: CashBankResult): Array<Record<string, unknown>> {
  const rows: Array<Record<string, unknown>> = result.rows.map((row) => ({
    srNo: row.srNo,
    book: row.book,
    vchNo: row.vchNo,
    date: formatDesktopDate(row.date),
    party: row.party,
    area: row.area,
    drAmt: row.drAmt,
    crAmt: row.crAmt,
    balAmt: row.balAmt,
    side: row.side,
  }));
  if (hasMovements(result)) {
    rows.push({
      party: 'Total :',
      drAmt: result.totals.drAmt,
      crAmt: result.totals.crAmt,
      balAmt: result.totals.balAmt,
      side: result.totals.side,
    });
  }
  return rows;
}

/** Every DGV_DETL column in its order, the three hidden ones last (RP_CASH_BANK.cs:3178-3213; U159). */
export const CASH_BANK_EXCEL_COLUMNS: XlsxColumn[] = [
  ...CASH_BANK_COLUMNS,
  { header: 'CoBook', key: 'coBook', type: 'text', width: 8 },
  { header: 'AcCode', key: 'acCode', type: 'text', width: 10 },
  { header: 'MainBook', key: 'mainBook', type: 'text', width: 14 },
];

/** dd/MM/yyyy as MM/dd/yyyy: Excel's cell gets `Format(ToDate(cell), "MM/dd/yyyy")` (RP_CASH_BANK.cs:2529-2533). */
const usDate = (shown: unknown): unknown => {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(shown ?? ''));
  return m ? `${m[2]}/${m[1]}/${m[3]}` : shown;
};

/**
 * The Excel rows: the grid's rows with the hidden CoBook / AcCode / MainBook of each movement (:3256, :3294-3295) and the
 * Date as MM/dd/yyyy. Before "Total :" the grid gains two rows when its last row has a Party Name (:3315-3319), so a blank
 * row stands between the last movement and the total.
 */
export function cashBankExcelRows(result: CashBankResult): Array<Record<string, unknown>> {
  const grid = cashBankTable(result);
  const total = hasMovements(result) ? grid.pop() : undefined;
  const rows: Array<Record<string, unknown>> = grid.map((row, index) => {
    const source = result.rows[index]!;
    return {
      ...row,
      date: usDate(row.date),
      ...(source.kind === 'entry'
        ? { coBook: source.coBook, acCode: source.acCode, mainBook: source.mainBook }
        : {}),
    };
  });
  if (total) {
    const last = rows.at(-1);
    // With a blank Party Name in the last row the desktop writes the total into that row (Rows.Count - 1, :3320); the
    // web keeps the movement and puts the total under it, as its grid does.
    if (last && String(last.party ?? '') !== '') rows.push({});
    rows.push(total);
  }
  return rows;
}

export function cashBankSheet(result: CashBankResult): XlsxSheet {
  return { name: 'Cash Bank', columns: CASH_BANK_EXCEL_COLUMNS, rows: cashBankExcelRows(result) };
}

/** The grid as CSV: the desktop captions as the header line, the same rows as the Excel sheet. */
export function cashBankCsv(result: CashBankResult): string {
  const rows = cashBankTable(result).map((row) =>
    Object.fromEntries(CASH_BANK_COLUMNS.map((column) => [column.header, row[column.key]])),
  );
  return toCsv(rows, { columns: CASH_BANK_COLUMNS.map((column) => column.header) });
}

export interface CashBankPrintLine {
  vchType: string;
  vchNo: string;
  date: string | null;
  /** AC_MAST_LEDR.AC_NAME: the counter account's own name. */
  party: string;
  desc: string;
  drAmt: number;
  crAmt: number;
  /** The running balance after the line, unsigned. */
  balAmt: number;
  side: 'Cr' | 'Dr';
}

export interface CashBankPrintFigures {
  lines: CashBankPrintLine[];
  /** @AcOpAmt: Σ(Cr - Dr) before the From date. */
  openingNet: number;
  /** @DrTotAmt and @CrTotAmt: the lines' sums, the opening counted on its own side. */
  drTotal: number;
  crTotal: number;
  /** @BalDiff = @CrTotAmt - @DrTotAmt. */
  balDiff: number;
}

const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/**
 * The figures of AcLedger.RPT from the print's records. Pure, so they are tested against hand-worked values.
 *   Detail line   one per AC_DATA record, with its own DR_AMT and CR_AMT (@DrRs, @CrRs)
 *   Record sort   VCH_DATE, then VCH_NO (AcLedger.xml SortFields); records that tie keep their read order.
 *   @AcBalance    `AcBal := AcBal + CrRs - DrRs`, started from @AcOpAmt; @RsCrDr is 'Dr' below zero, else 'Cr'.
 *   @DrTotAmt     abs(@AcOpAmt) + Σ Dr when the opening is a Dr balance, else Σ Dr; @CrTotAmt mirrors it.
 */
export function assembleCashBankPrint(
  openingNet: number,
  records: readonly CashBankPrintRecord[],
): CashBankPrintFigures {
  const opening = round(openingNet, AMT);
  const ordered = records
    .map((record, index) => ({ record, index }))
    .sort(
      (a, b) =>
        compareText(a.record.date ?? '', b.record.date ?? '') ||
        compareText(a.record.vchNo, b.record.vchNo) ||
        a.index - b.index,
    );
  let balance = opening;
  let drSum = 0;
  let crSum = 0;
  const lines = ordered.map(({ record }): CashBankPrintLine => {
    const drAmt = round(record.drAmt, AMT);
    const crAmt = round(record.crAmt, AMT);
    drSum = round(drSum + drAmt, AMT);
    crSum = round(crSum + crAmt, AMT);
    balance = round(balance + crAmt - drAmt, AMT);
    return {
      vchType: record.vchType,
      vchNo: record.vchNo,
      date: record.date,
      party: record.counterName,
      desc: record.desc,
      drAmt,
      crAmt,
      balAmt: round(Math.abs(balance), AMT),
      side: balance < 0 ? 'Dr' : 'Cr',
    };
  });
  const drTotal = round(drSum + (opening < 0 ? -opening : 0), AMT);
  const crTotal = round(crSum + (opening > 0 ? opening : 0), AMT);
  return { lines, openingNet: opening, drTotal, crTotal, balDiff: round(crTotal - drTotal, AMT) };
}

interface PrintCompany {
  CO_NAME?: string | null;
  CO_ADD1?: string | null;
  CO_ADD2?: string | null;
  CO_CITY?: string | null;
}

/** The printed Cash and Bank Report is AcLedger.rpt, the page of the Ledger Report's account print. */
export function cashBankPrintHtml(
  data: CashBankPrintData,
  context: { company?: PrintCompany | null },
): string {
  const company = context.company ?? {};
  const address = [company.CO_ADD1, company.CO_ADD2, company.CO_CITY]
    .map((part) => String(part ?? '').trim())
    .filter(Boolean)
    .join(' ');
  return acLedgerPage({
    company: { name: company.CO_NAME ?? '', address },
    title: cashBankTitle(data.period),
    account: data.account?.acName ?? data.account?.acCode ?? '',
    figures: assembleCashBankPrint(data.openingNet, data.records),
  });
}
