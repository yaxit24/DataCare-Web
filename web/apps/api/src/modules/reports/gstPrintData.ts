import { gstYearClosedTx } from './gstReportQueries.js';
import { SNAPSHOT_READ, withTxBudget, type Tx, type TxBudgetPrisma } from '../shared/txBudget.js';
import {
  assembleBills,
  assembleReturn,
  type GstPrintDoc,
  type GstTaxRecord,
} from './gstPrintFigures.js';
import { gstBillsHtml, gstr3Html, type GstPrintContext } from './gstPrintHtml.js';
import type { GstReportInput } from './gstReportTypes.js';

/**
 * Report -> Gst Report -> the Gstr 1, Gstr 2 and Gstr 3 prints (RP_GST.cs:1758-2207): TAX_DATA of the session company,
 * year and dates, joined to the book (a tax book, BOOK_TYPE 'T'), the party, its state and the company, as the .RPT
 * links them (extraction_output/rpt_xml/Gstr_*.xml TableLinks).
 *
 *   :1758-1819  Gstr 2 (BtnPrint_Click): TRAN_TYPE = 'P'
 *   :1997-2160  Gstr 1 (BtnGstr1_Click): TRAN_TYPE = 'S' and the section chosen on the screen
 *   :2162-2207  Gstr 3 (BtnSave_Click): both transaction types
 * All three also narrow to the screen's Book (TAX_DATA.CO_BOOK) and Party (TAX_DATA.AC_CODE) boxes.
 *
 * Every location of the company prints. The Location box is shown only in edition E and cleared and hidden in the others
 * (RP_GST.cs:1698-1702), and the three handlers add `{TAX_DATA.LC_CODE} = ..` only when that box is not blank (:1779-1781,
 * :2018-2020, :2175-2177): in Lite the selection never names a location. The state of the party joins STATE_MAST on
 * the name, compared as SQL Server compares it: without case and with trailing blanks ignored (RP_GST.cs:2665, :3195,
 * :3217; B226). The installer's own 'Arunachal Pradesh ' ends in a blank, and the party master saves the name trimmed.
 */
const OUTWARD_BOOKS = ['SALES', 'LABOUR WORK', 'SERVICE INC', 'E INVOICE'];
const NOTE_BOOKS = ['SALES RETURNE', 'PURC RETURN'];

export interface Gstr1Selection {
  /** `SectionType`, the heading under the form title. */
  title: string;
  /** The extra selection formula, with its values added to `params`. */
  where: (params: unknown[]) => string;
}

// The layouts join the party with a LEFT OUTER JOIN (Gstr_1.xml), so a bill whose party has no AC_MAST row has a NULL
// AC_GSTNO, which fails both `{AC_MAST.AC_GSTNO} <> ''` and `= ''` (RP_GST.cs:2043, :2056, :2069). A master row with a
// blank or NULL number is an unregistered party: the web's masters leave a blank number NULL as often as ''.
const registered = `m."AC_CODE" IS NOT NULL AND coalesce(m."AC_GSTNO",'')<>''`;
const unregistered = `m."AC_CODE" IS NOT NULL AND coalesce(m."AC_GSTNO",'')=''`;

function inBooks(books: readonly string[], params: unknown[]): string {
  return `a."BOOK_NAME" IN (${books
    .map((book) => {
      params.push(book);
      return `$${params.length}`;
    })
    .join(',')})`;
}

/**
 * RP_GST.cs:2032-2131: the section combo of the screen picks the extra record selection and the heading. CDNR prints
 * its own name: the desktop's new-viewer branch labels it `Summary For B2CS(7)` (:2080), a copy-and-paste slip its
 * old-viewer branch (:2075) does not make. ATADJ, EXEMP, HSN, DOCS and a blank box select every outward row.
 */
export function gstr1Selection(section: string | undefined): Gstr1Selection {
  const total = { title: 'Gstr 1 Total Entry', where: () => '' };
  switch (section) {
    case 'B2B':
      return {
        title: 'Summary For B2B(4)',
        where: (params) => ` AND ${registered} AND ${inBooks(OUTWARD_BOOKS, params)}`,
      };
    case 'B2CL':
      return {
        title: 'Summary For B2CL(5)',
        // The B2CL / B2CS split is 250,000 on the bill's total (RP_GST.cs:2056, :2069).
        where: (params) =>
          ` AND ${unregistered} AND ${inBooks(OUTWARD_BOOKS, params)} AND a."TOT_AMT">=250000`,
      };
    case 'B2CS':
      return {
        title: 'Summary For B2CS(7)',
        where: (params) =>
          ` AND ${unregistered} AND ${inBooks(OUTWARD_BOOKS, params)} AND a."TOT_AMT"<250000`,
      };
    case 'CDNR':
      return {
        title: 'Summary For CDNR(9B)',
        where: (params) => ` AND ${registered} AND ${inBooks(NOTE_BOOKS, params)}`,
      };
    case 'CDNUR':
      return {
        title: 'Summary For CDNR(9B)',
        where: (params) => ` AND ${unregistered} AND ${inBooks(NOTE_BOOKS, params)}`,
      };
    case 'EXP':
      return {
        title: 'Summary For EXP(6)',
        where: (params) => ` AND ${inBooks(['EXPORT'], params)}`,
      };
    case 'AT':
      return {
        title: 'Summary For Advance Adjust(11B)',
        where: (params) => ` AND ${inBooks(['ORD ADJUST'], params)}`,
      };
    default:
      return total;
  }
}

interface RawRecord {
  order: string;
  lcCode: string | null;
  coYear: string | null;
  coBook: string | null;
  vchNo: string | null;
  vchDate: string | null;
  taxCode: string | null;
  taxType: string | null;
  taxSign: string | null;
  taxPrc: string | null;
  netAmt: string | null;
  taxAmt: string | null;
  discAmt: string | null;
  totAmt: string | null;
  isrNo: string | null;
  partyName: string | null;
  billNo: string | null;
  bookSrName: string | null;
  acName: string | null;
  acGstNo: string | null;
  acGstType: string | null;
  stateShort: string | null;
  stateCode: string | null;
}

/** A blank or NULL LC_CODE is company-wide, like '00' (the same rule every master join of the reports uses). */
const sameOrCompanyWide = (alias: string): string =>
  `(${alias}."LC_CODE"=a."LC_CODE" OR ${alias}."LC_CODE" IS NULL OR btrim(${alias}."LC_CODE")='' OR ${alias}."LC_CODE"='00')`;

const voucherOf = (row: Pick<RawRecord, 'lcCode' | 'coBook' | 'vchNo'>): string =>
  `${row.lcCode ?? ''}|${row.coBook ?? ''}|${row.vchNo ?? ''}`;

/**
 * B334, B436: the Gst Type a closed year's voucher was saved with, the sale's before the purchase's. The heads of the books
 * on the print are read once; they have no index on the voucher, so a search for every row grew with the square of the year.
 */
async function savedGstTypesTx(
  tx: Tx,
  input: GstReportInput,
  rows: readonly RawRecord[],
): Promise<(row: RawRecord) => string | undefined> {
  const saved = new Map<string, string>();
  if (rows.length > 0 && (await gstYearClosedTx(tx, input))) {
    const books = [...new Set(rows.map((row) => row.coBook ?? ''))];
    for (const table of ['SL_DATA', 'PR_DATA'])
      for (const head of await tx.$queryRawUnsafe<
        Array<Pick<RawRecord, 'lcCode' | 'coBook' | 'vchNo'> & { gstType: string }>
      >(
        `SELECT btrim(h."LC_CODE") AS "lcCode",h."CO_BOOK" AS "coBook",h."VCH_NO" AS "vchNo",h."AC_GST_TYPE" AS "gstType"
           FROM "${table}" h
          WHERE h.tenant_id=$1 AND h."CO_CODE"=$2 AND h."CO_YEAR"=$3 AND h."CO_BOOK"=ANY($4::text[])
            AND h."AC_GST_TYPE" IS NOT NULL`,
        ...[input.tenantId, input.coCode, input.coYear, books],
      ))
        if (!saved.has(voucherOf(head))) saved.set(voucherOf(head), head.gstType);
  }
  return (row) => saved.get(voucherOf(row));
}

export async function loadGstTaxRecords(
  tx: Tx,
  input: GstReportInput,
  doc: GstPrintDoc,
  section?: string,
): Promise<GstTaxRecord[]> {
  const params: unknown[] = [
    input.tenantId,
    input.coCode,
    input.coYear,
    input.fromDate,
    input.toDate,
  ];
  let where = '';
  if (doc !== 'gstr3') {
    params.push(doc === 'gstr1' ? 'S' : 'P');
    where += ` AND a."TRAN_TYPE"=$${params.length}`;
  }
  if (input.bookCode) {
    params.push(input.bookCode);
    where += ` AND a."CO_BOOK"=$${params.length}`;
  }
  if (input.partyCode) {
    params.push(input.partyCode);
    where += ` AND a."AC_CODE"=$${params.length}`;
  }
  if (doc === 'gstr1') where += gstr1Selection(section).where(params);
  const rows = await tx.$queryRawUnsafe<RawRecord[]>(
    `SELECT a.row_id::text AS "order", btrim(a."LC_CODE") AS "lcCode", a."CO_YEAR" AS "coYear", a."CO_BOOK" AS "coBook", a."VCH_NO" AS "vchNo",
            to_char(a."VCH_DATE",'YYYY-MM-DD') AS "vchDate", a."TAX_CODE" AS "taxCode", a."TAX_TYPE" AS "taxType",
            a."TAX_SIGN" AS "taxSign", a."TAX_PRC"::text AS "taxPrc", a."NET_AMT"::text AS "netAmt",
            a."TAX_AMT"::text AS "taxAmt", a."DISC_AMT"::text AS "discAmt", a."TOT_AMT"::text AS "totAmt",
            a."ISR_NO"::text AS "isrNo", a."PARTY_NAME" AS "partyName", a."BILL_NO" AS "billNo",
            bk.sr_name AS "bookSrName", m."AC_NAME" AS "acName", m."AC_GSTNO" AS "acGstNo",
            m."AC_GST_TYPE" AS "acGstType", st."STATE_SHORT" AS "stateShort", st."STATE_CODE" AS "stateCode"
       FROM "TAX_DATA" a
       JOIN LATERAL (
         SELECT d."BOOK_SR_NAME" AS sr_name FROM "BOOK_DATA" d
          WHERE d.tenant_id=a.tenant_id AND d."CO_CODE"=a."CO_CODE" AND d."CO_BOOK"=a."CO_BOOK"
            AND d."BOOK_TYPE"='T' AND ${sameOrCompanyWide('d')}
          ORDER BY CASE WHEN d."LC_CODE"=a."LC_CODE" THEN 0 ELSE 1 END, d.row_id LIMIT 1
       ) bk ON TRUE
       LEFT JOIN LATERAL (
         SELECT x."AC_CODE", x."AC_NAME", x."AC_GSTNO", x."AC_GST_TYPE", x."AC_STATE" FROM "AC_MAST" x
          WHERE x.tenant_id=a.tenant_id AND x."CO_CODE"=a."CO_CODE" AND x."AC_CODE"=a."AC_CODE"
          ORDER BY CASE WHEN x."LC_CODE"=a."LC_CODE" THEN 0 ELSE 1 END, x.row_id LIMIT 1
       ) m ON TRUE
       LEFT JOIN LATERAL (
         SELECT s."STATE_SHORT", s."STATE_CODE" FROM "STATE_MAST" s
          WHERE s.tenant_id=a.tenant_id AND upper(rtrim(s."STATE_NAME"))=upper(rtrim(m."AC_STATE")) ORDER BY s.row_id LIMIT 1
       ) st ON TRUE
      WHERE a.tenant_id=$1 AND a."CO_CODE"=$2 AND a."CO_YEAR"=$3
        AND a."VCH_DATE">=$4::date AND a."VCH_DATE"<=$5::date${where}
      ORDER BY a.row_id`,
    ...params,
  );
  const text = (value: string | null): string => value ?? '';
  const savedType = await savedGstTypesTx(tx, input, rows);
  return rows.map((row): GstTaxRecord => ({
    order: Number(row.order),
    lcCode: text(row.lcCode),
    coYear: text(row.coYear),
    coBook: text(row.coBook),
    vchNo: text(row.vchNo),
    vchDate: text(row.vchDate),
    taxCode: text(row.taxCode),
    taxType: text(row.taxType),
    taxSign: text(row.taxSign),
    taxPrc: text(row.taxPrc),
    netAmt: text(row.netAmt),
    taxAmt: text(row.taxAmt),
    discAmt: text(row.discAmt),
    totAmt: text(row.totAmt),
    isrNo: text(row.isrNo),
    partyName: text(row.partyName),
    billNo: text(row.billNo),
    bookSrName: text(row.bookSrName),
    acName: text(row.acName),
    acGstNo: text(row.acGstNo),
    acGstType: text(savedType(row) ?? row.acGstType),
    stateShort: text(row.stateShort),
    stateCode: text(row.stateCode),
  }));
}

/** The company block of the form: CO_MAST.CO_NAME and CO_GST_NO (the layouts read `{CO_MAST.CO_NAME}`, `{CO_MAST.CO_GST_NO}`). */
async function company(tx: Tx, input: GstReportInput): Promise<GstPrintContext['company']> {
  const rows = await tx.$queryRawUnsafe<
    Array<{ CO_NAME: string | null; CO_GST_NO: string | null }>
  >(
    `SELECT "CO_NAME","CO_GST_NO" FROM "CO_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 LIMIT 1`,
    input.tenantId,
    input.coCode,
  );
  return rows[0] ?? null;
}

/** One statutory print as an HTML document, built from one tenant-bound snapshot. */
export async function gstStatutoryPrint(
  prisma: TxBudgetPrisma,
  input: GstReportInput,
  doc: GstPrintDoc,
  section?: string,
): Promise<string> {
  return withTxBudget(prisma, input.tenantId, SNAPSHOT_READ, async (tx: Tx) => {
    const records = await loadGstTaxRecords(tx, input, doc, section);
    const context: GstPrintContext = {
      company: await company(tx, input),
      fromDate: input.fromDate,
      toDate: input.toDate,
      sectionTitle: doc === 'gstr1' ? gstr1Selection(section).title : undefined,
    };
    if (doc === 'gstr3') return gstr3Html(assembleReturn(records), context);
    return gstBillsHtml(doc, assembleBills(doc, records), context);
  });
}
