import { GST_SECTIONS, parseGstReportQuery } from './gstReport.js';
import type { GstPrintDoc } from './gstPrintFigures.js';
import {
  GstReportRequestError,
  type GstReportInput,
  type GstReportScope,
} from './gstReportTypes.js';

/**
 * The request of the Gst Report's statutory prints (RP_GST.cs BtnGstr1_Click :1997, BtnPrint_Click :1758, BtnSave_Click
 * :2162), parsed from the query string into a typed value at the edge (engineering standards §2): which form, the
 * Section Type box (Gstr 1 only), the dates, the Book and Party boxes and the document's format.
 *
 * The dates, Book and Party go through the Gst Report's own parser (`parseGstReportQuery`), so a print is held to the
 * same session-year and From-before-To rules as the grids. That parser's view and section are the grid's; the print
 * gives it the one view that takes no section.
 */
export const GST_PRINT_KEYS: readonly string[] = [
  'doc',
  'section',
  'fromDate',
  'toDate',
  'bookCode',
  'partyCode',
  'format',
];

/**
 * The platform writes the session's `dataType` into the query of every /reports/* request of an A or B session after the
 * schema was checked (sessionReportQuery, dataTypePolicy.ts). RP_GST has no data type filter, so the key is accepted and
 * ignored here, as the Gst Report's own parser does.
 */
const PLATFORM_KEYS: readonly string[] = ['dataType'];

const DOCS: readonly GstPrintDoc[] = ['gstr1', 'gstr2', 'gstr3'];
const isDoc = (value: unknown): value is GstPrintDoc => DOCS.some((doc) => doc === value);
const isFormat = (value: unknown): value is 'html' | 'pdf' => value === 'html' || value === 'pdf';
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export interface GstPrintRequest {
  doc: GstPrintDoc;
  /** The Section Type box, upper case; only Gstr 1 reads it. */
  section: string;
  format: 'html' | 'pdf';
  input: GstReportInput;
}

export function parseGstPrintRequest(scope: GstReportScope, query: unknown): GstPrintRequest {
  if (!isRecord(query)) throw new GstReportRequestError('invalid-query', 400);
  const unknown = Object.keys(query)
    .filter((key) => !GST_PRINT_KEYS.includes(key) && !PLATFORM_KEYS.includes(key))
    .sort();
  if (unknown.length) throw new GstReportRequestError('invalid-query', 400, { fields: unknown });
  const { doc, format } = query;
  if (!isDoc(doc)) throw new GstReportRequestError('invalid-query', 400, { field: 'doc' });
  if (format !== undefined && !isFormat(format))
    throw new GstReportRequestError('invalid-query', 400, { field: 'format' });
  const section = typeof query.section === 'string' ? query.section.trim().toUpperCase() : '';
  if (section && !GST_SECTIONS.some((known) => known === section)) {
    throw new GstReportRequestError('invalid-section', 400, { section });
  }
  const input = parseGstReportQuery(scope, {
    view: 'gstr3b',
    fromDate: query.fromDate,
    toDate: query.toDate,
    bookCode: query.bookCode,
    partyCode: query.partyCode,
  });
  return { doc, section, format: isFormat(format) ? format : 'pdf', input };
}
