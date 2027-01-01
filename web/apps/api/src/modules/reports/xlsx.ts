import { xlsxFile, type FileCell } from './xlsxFile.js';

/**
 * Shared XLSX writer.
 *
 * 38 desktop forms expose an Excel export (`BtnExel` / Excel automation) and the web had **none** — CSV only.
 * Every report, master list and utility export goes through this one writer so the behaviour, security
 * posture and cell typing are identical everywhere.
 *
 * FORMULA INJECTION
 * -----------------
 * Spreadsheet applications evaluate a cell whose text begins `=`, `+`, `-` or `@`. Exported business data
 * routinely contains such strings (a negative amount rendered as text, a remark starting with `-`), so every
 * value written from data is emitted as a STRING cell and never as a formula. There is no code path here that
 * produces a formula cell, which is why the test can assert the output XML contains no `<f>` element.
 *
 * NO PACKAGE
 * ----------
 * The file is written by `xlsxFile.ts` (U495, decided by the Mac, 1 Jan 2027). `write-excel-file` wrote it before, all at once
 * on the server's only thread: nobody else was served for three seconds while one person exported a busy shop's year. SheetJS
 * `xlsx` was rejected earlier: its fixed versions are not on public npm.
 */

export type XlsxCellType = 'text' | 'number' | 'date' | 'boolean';

export interface XlsxColumn {
  /** Header text. */
  header: string;
  /** Key into each row object. */
  key: string;
  type?: XlsxCellType;
  /** Column width in characters; bounded to keep a sheet usable. */
  width?: number;
  /** Number/date format, e.g. `0.000` for metal weights or `dd/mm/yyyy`. */
  format?: string;
}

export interface XlsxSheet {
  name: string;
  columns: XlsxColumn[];
  rows: Record<string, unknown>[];
  /** Totals row appended as VALUES, never as formulas. */
  totals?: Record<string, unknown>;
}

/** A sheet holds 1,048,576 rows; every report stays far below it, so no row is left out. */
const MAX_ROWS = 1_048_000;
const MAX_SHEET_NAME = 31;

/** Excel forbids : \ / ? * [ ] in a sheet name and caps it at 31 characters. */
export function safeSheetName(name: string, taken: Set<string>): string {
  let base = (name || 'Sheet')
    .replace(/[:\\/?*[\]]/g, ' ')
    .trim()
    .slice(0, MAX_SHEET_NAME);
  if (!base) base = 'Sheet';
  let candidate = base;
  let n = 2;
  while (taken.has(candidate.toLowerCase())) {
    const suffix = ` (${n})`;
    candidate = base.slice(0, MAX_SHEET_NAME - suffix.length) + suffix;
    n += 1;
  }
  taken.add(candidate.toLowerCase());
  return candidate;
}

/** A filename safe for a Content-Disposition header and for every desktop filesystem. */
export function safeFileName(name: string): string {
  const cleaned = String(name || 'export')
    .replace(/[^\w.-]/g, '_')
    .replace(/_+/g, '_');
  return (cleaned.replace(/^[._]+|[._]+$/g, '') || 'export').slice(0, 80);
}

/** True when a spreadsheet would treat this text as a formula. */
export const looksLikeFormula = (s: string): boolean => /^[=+\-@]/.test(s);

function cellFor(value: unknown, col: XlsxColumn, bold?: boolean): FileCell | undefined {
  if (value == null || value === '') return undefined;
  const asText = (): FileCell => ({ type: 'text', value: String(value), bold });
  const type = col.type ?? 'text';
  if (type === 'number') {
    const n = typeof value === 'number' ? value : Number(String(value));
    // A non-numeric value in a numeric column is written as text rather than silently becoming 0.
    return Number.isFinite(n) ? { type, value: n, format: col.format, bold } : asText();
  }
  if (type === 'boolean') return { type, value: Boolean(value), bold };
  if (type === 'date') {
    const d = value instanceof Date ? value : new Date(String(value));
    if (Number.isNaN(d.getTime())) return asText();
    // Excel counts days; 1 January 1970 is day 25,569.
    return {
      type,
      value: d.getTime() / 86_400_000 + 25_569,
      format: col.format ?? 'dd/mm/yyyy',
      bold,
    };
  }
  // Text: always a string cell, so a leading = + - @ can never be evaluated as a formula.
  return asText();
}

/** The rows of a sheet: the header, the data, and the totals as VALUES. */
function* sheetRows(sheet: XlsxSheet): Generator<(FileCell | undefined)[]> {
  yield sheet.columns.map((c) => ({ type: 'text', value: c.header, bold: true }));
  const last = Math.min(sheet.rows.length, MAX_ROWS);
  for (let i = 0; i < last; i++) {
    const row = sheet.rows[i]!;
    yield sheet.columns.map((c) => cellFor(row[c.key], c));
  }
  // A formula would recompute in the client and could disagree with the figure the report actually produced.
  const { totals } = sheet;
  if (totals) yield sheet.columns.map((c) => cellFor(totals[c.key], c, true));
}

export interface XlsxResult {
  buffer: Buffer;
  fileName: string;
  contentType: string;
}

export const XLSX_CONTENT_TYPE =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** Render one or more sheets to an .xlsx buffer. */
export async function renderXlsx(sheets: XlsxSheet[], fileName: string): Promise<XlsxResult> {
  if (!sheets.length) throw new Error('xlsx export requires at least one sheet');
  const taken = new Set<string>();
  const buffer = await xlsxFile(
    sheets.map((s) => ({
      name: safeSheetName(s.name, taken),
      widths: s.columns.map((c) => Math.min(Math.max(c.width ?? 14, 6), 60)),
      rows: sheetRows(s), // the first row stays visible when scrolling a long report
    })),
  );
  return {
    buffer,
    fileName: `${safeFileName(fileName)}.xlsx`,
    contentType: XLSX_CONTENT_TYPE,
  };
}

/**
 * Convenience: turn a report's array-of-objects result into a single-sheet workbook, inferring a column
 * type per key from the values present. Explicit column metadata is always preferred where a caller has it.
 */
export function inferSheet(
  name: string,
  rows: Record<string, unknown>[],
  totals?: Record<string, unknown>,
): XlsxSheet {
  const keys: string[] = [];
  for (const r of rows) for (const k of Object.keys(r)) if (!keys.includes(k)) keys.push(k);
  const columns: XlsxColumn[] = keys.map((key) => {
    let numeric = false;
    let seen = false;
    for (const r of rows) {
      const v = r[key];
      if (v == null || v === '') continue;
      seen = true;
      if (
        typeof v === 'number' ||
        (typeof v === 'string' && v !== '' && Number.isFinite(Number(v)))
      ) {
        numeric = true;
      } else {
        numeric = false;
        break;
      }
    }
    return {
      header: key,
      key,
      type: seen && numeric ? 'number' : 'text',
      width: Math.min(Math.max(key.length + 2, 10), 30),
    };
  });
  return { name, columns, rows, totals };
}
