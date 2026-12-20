import { toIsoDate } from '@datacare/core';
import { num, text } from '../finance/lifecycle.js';
import { getEntityImage, type EntityImageRecord } from '../images/entityImage.js';
import type { XlsxSheet } from '../reports/xlsx.js';
import { withTxBudget } from '../shared/txBudget.js';
import { formatVoucherNo, type VoucherScope } from '../vouchers/numbering.js';
import { lineFromRow } from './approvalRows.js';
import {
  completeApprovalScope,
  isApprovalTag,
  TourValidationError,
  type ApprovalKind,
  type ApprovalRow as Row,
  type CompleteApprovalScope,
  type TourIssueLine,
} from './approvalTypes.js';
import { approvalBookTx } from './approvalVoucher.js';

/**
 * The Approval Isu / Approval Rtn helps of TR_APR_ISU: the voucher list (F1 on Vch No), the pending-issue picker
 * (F1 on Isu No), the issue import and the tag scan of a return, the Excel export and the line picture. All are
 * read-only and scoped to the session's company and location; the voucher list also to its year and book.
 */

const partyName = (alias: string) =>
  `(SELECT m."AC_NAME" FROM "AC_MAST" m WHERE m.tenant_id=${alias}.tenant_id AND m."CO_CODE"=${alias}."CO_CODE"
     AND m."AC_CODE"=${alias}."AC_CODE"
     ORDER BY CASE WHEN m."LC_CODE"=${alias}."LC_CODE" THEN 0 ELSE 1 END,m.row_id LIMIT 1)`;

export interface ApprovalListRow {
  vchNo: string;
  vchDate: string | null;
  partyName: string;
  vchDesc: string;
  user: string;
}

/**
 * F1 on the voucher number (BtnF1_Click, TR_APR_ISU.cs:6906-6933): VchNo, VchDate, PartyName, VchDesc and User of
 * every voucher in the open menu's book, in voucher number order.
 */
export async function approvalVoucherList(
  prisma: any,
  scopeInput: VoucherScope,
  kind: ApprovalKind,
): Promise<ApprovalListRow[]> {
  const scope = completeApprovalScope(scopeInput);
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    await approvalBookTx(tx, scope, kind);
    const rows: Row[] = await tx.$queryRawUnsafe(
      `SELECT a."VCH_NO" vch,a."VCH_DATE" vd,${partyName('a')} party,a."VCH_DESC" descr,a."MAIN_USER" usr
         FROM "APR_DATA" a
        WHERE a.tenant_id=$1 AND a."CO_CODE"=$2 AND a."LC_CODE"=$3 AND a."CO_YEAR"=$4 AND a."CO_BOOK"=$5
        ORDER BY a."VCH_NO",a.row_id`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      scope.coYear,
      scope.coBook,
    );
    return rows.map((row) => ({
      vchNo: text(row.vch),
      vchDate: row.vd ? toIsoDate(row.vd) : null,
      partyName: text(row.party),
      vchDesc: text(row.descr),
      user: text(row.usr),
    }));
  });
}

export interface PendingIssueRow {
  vchNo: string;
  vchDate: string | null;
  partyAc: string;
  partyName: string;
  /** Lines issued on the voucher. */
  issued: number;
  /** Lines already returned or billed (ISU_REC <> 'N'). */
  adjusted: number;
  /** Lines still out on approval: the desktop's TagQty. */
  balance: number;
  year: string;
  book: string;
}

/**
 * F1 on Isu No of Approval Rtn (btnIsuNo_Click, TR_APR_ISU.cs:7572-7589): every Approval Isu voucher of the company
 * and location, any year, that still has a line with ISU_REC = 'N', with its pending line count (TagQtyM), year and
 * book. The issued and adjusted counts are shown beside the balance (desktop-adaptations.md).
 */
export async function pendingApprovalIssues(
  prisma: any,
  scopeInput: VoucherScope,
): Promise<PendingIssueRow[]> {
  const scope = completeApprovalScope(scopeInput);
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    await approvalBookTx(tx, scope, 'return');
    const rows: Row[] = await tx.$queryRawUnsafe(
      `SELECT a."VCH_NO" vch,min(a."VCH_DATE") vd,a."AC_CODE" ac,min(${partyName('a')}) party,
              count(*)::int issued,
              count(*) FILTER (WHERE coalesce(a."ISU_REC",'N')<>'N')::int adjusted,
              count(*) FILTER (WHERE coalesce(a."ISU_REC",'N')='N')::int balance,
              a."CO_YEAR" yr,a."CO_BOOK" book
         FROM "APR_DETL" a
         JOIN "BOOK_DATA" d ON d.tenant_id=a.tenant_id AND d."CO_CODE"=a."CO_CODE" AND d."LC_CODE"=a."LC_CODE"
          AND d."CO_BOOK"=a."CO_BOOK"
        WHERE a.tenant_id=$1 AND a."CO_CODE"=$2 AND a."LC_CODE"=$3 AND upper(btrim(d."MAIN_BOOK"))='APR ISU'
        GROUP BY a."VCH_NO",a."AC_CODE",a."CO_YEAR",a."CO_BOOK"
       HAVING count(*) FILTER (WHERE coalesce(a."ISU_REC",'N')='N') > 0
        ORDER BY a."VCH_NO",a."CO_YEAR",a."CO_BOOK"`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
    );
    return rows.map((row) => ({
      vchNo: text(row.vch),
      vchDate: row.vd ? toIsoDate(row.vd) : null,
      partyAc: text(row.ac),
      partyName: text(row.party),
      issued: num(row.issued),
      adjusted: num(row.adjusted),
      balance: num(row.balance),
      year: text(row.yr),
      book: text(row.book),
    }));
  });
}

/** A pending issue line in the shape of a return grid row, with its source columns (IsuNo/Year/Book/SrNo). */
export type ReturnSourceLine = Omit<TourIssueLine, 'oldSrNo'> & {
  origSrNo: number;
  isuNo: string;
  isuYrcd: string;
  isuDbcd: string;
  isuSrNo: number;
  itName: string;
};

async function stonesTx(tx: any, scope: CompleteApprovalScope, rows: Row[]): Promise<Row[]> {
  const keys = [
    ...new Set(rows.map((row) => `${text(row.CO_YEAR)}|${text(row.CO_BOOK)}|${text(row.VCH_NO)}`)),
  ];
  if (!keys.length) return [];
  return tx.$queryRawUnsafe(
    `SELECT * FROM "APR_IDTL" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3
       AND ("CO_YEAR"||'|'||"CO_BOOK"||'|'||"VCH_NO")=ANY($4::text[])
     ORDER BY "SR_NO","ISR_NO",row_id`,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
    keys,
  );
}

function sourceLine(row: Row, stones: Row[]): ReturnSourceLine {
  const srNo = num(row.OLD_SRNO ?? row.SR_NO);
  const own = stones.filter(
    (stone) =>
      text(stone.CO_YEAR) === text(row.CO_YEAR) &&
      text(stone.CO_BOOK) === text(row.CO_BOOK) &&
      text(stone.VCH_NO) === text(row.VCH_NO) &&
      num(stone.SR_NO) === srNo,
  );
  const { oldSrNo: _issueLineId, ...line } = lineFromRow({ ...row, stones: own });
  return {
    ...line,
    // A loose piece issued from the TagNo help keeps TAG_NO N with its id (U225, TR_APR_ISU.cs:6192-6201) and shows N;
    // a tag-less line (N, id 0) shows empty.
    tagNo: isApprovalTag(row.TAG_NO)
      ? text(row.TAG_NO)
      : num(row.VCH_SRNO) > 0 && text(row.TAG_NO).toUpperCase() === 'N'
        ? 'N'
        : '',
    origSrNo: srNo,
    isuNo: text(row.VCH_NO),
    isuYrcd: text(row.CO_YEAR),
    isuDbcd: text(row.CO_BOOK),
    isuSrNo: srNo,
    itName: text(row.IT_NAME),
  };
}

const LINE_SELECT = `SELECT a.*,(SELECT i."IT_NAME" FROM "ITEM_MAST" i WHERE i.tenant_id=a.tenant_id
    AND i."CO_CODE"=a."CO_CODE" AND i."IT_CODE"=a."IT_CODE" LIMIT 1) "IT_NAME"
  FROM "APR_DETL" a`;

/**
 * Enter on Isu No (tIsuNo_KeyDown, TR_APR_ISU.cs:7599-7774): the issue's lines still out (ISU_REC = 'N') with their
 * stones, and the issue's party, which the desktop puts in the Party box before asking "All Item In This Voucher
 * Import?" (:7621-7628, B115). No pending line returns an empty list: the desktop then reopens the picker (:7620).
 */
export async function approvalReturnSource(
  prisma: any,
  scopeInput: VoucherScope,
  issue: { book: string; year: string; vchNo: string },
): Promise<{ partyAc: string; partyName: string; lines: ReturnSourceLine[] }> {
  const scope = completeApprovalScope(scopeInput);
  const voucherNo = formatVoucherNo(issue.vchNo);
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    await approvalBookTx(tx, scope, 'return');
    await assertIssueBookTx(tx, scope, issue.book);
    const rows: Row[] = await tx.$queryRawUnsafe(
      `${LINE_SELECT}
        WHERE a.tenant_id=$1 AND a."CO_CODE"=$2 AND a."LC_CODE"=$3 AND a."CO_YEAR"=$4 AND a."CO_BOOK"=$5
          AND a."VCH_NO"=$6 AND coalesce(a."ISU_REC",'N')='N'
        ORDER BY a."SR_NO",a.row_id`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      issue.year || scope.coYear,
      issue.book,
      voucherNo,
    );
    const stones = await stonesTx(tx, scope, rows);
    const partyAc = text(rows[0]?.AC_CODE);
    const names: Row[] = partyAc
      ? await tx.$queryRawUnsafe(
          `SELECT "AC_NAME" FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "AC_CODE"=$3
            ORDER BY CASE WHEN "LC_CODE"=$4 THEN 0 ELSE 1 END,row_id LIMIT 1`,
          scope.tenantId,
          scope.coCode,
          partyAc,
          scope.lcCode,
        )
      : [];
    return {
      partyAc,
      partyName: text(names[0]?.AC_NAME),
      lines: rows.map((row) => sourceLine(row, stones)),
    };
  });
}

async function assertIssueBookTx(
  tx: any,
  scope: CompleteApprovalScope,
  book: string,
): Promise<void> {
  const rows: Row[] = await tx.$queryRawUnsafe(
    `SELECT "MAIN_BOOK" FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_BOOK"=$4`,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
    book,
  );
  if (rows.length !== 1 || text(rows[0]!.MAIN_BOOK).toUpperCase() !== 'APR ISU')
    throw new TourValidationError("approval return requires an original MAIN_BOOK='APR ISU'");
}

/**
 * The return grid's Tag No cell (TR_APR_ISU.cs:4741-4876). With a tag, the party's open Approval Isu lines with
 * that tag: in the issue typed in Isu No when there is one (:4745), otherwise across all the party's issues
 * (:4749). Without a tag, the help list of every open line of the party, by year, book, voucher and line
 * (:4756-4777). A blank party finds nothing, as the desktop's `AC_CODE = ''` does.
 */
export async function approvalPendingTags(
  prisma: any,
  scopeInput: VoucherScope,
  filter: {
    partyAc: string;
    tagNo?: string;
    issue?: { book: string; year: string; vchNo: string };
  },
): Promise<ReturnSourceLine[]> {
  const scope = completeApprovalScope(scopeInput);
  const partyAc = text(filter.partyAc);
  if (!partyAc) return [];
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    await approvalBookTx(tx, scope, 'return');
    const params: unknown[] = [scope.tenantId, scope.coCode, scope.lcCode, partyAc];
    const where = [
      `a.tenant_id=$1`,
      `a."CO_CODE"=$2`,
      `a."LC_CODE"=$3`,
      `a."AC_CODE"=$4`,
      `upper(btrim(a."BOOK_NAME"))='APR ISU'`,
      `coalesce(a."ISU_REC",'N')='N'`,
    ];
    const tag = text(filter.tagNo);
    if (tag) {
      params.push(tag);
      where.push(`a."TAG_NO"=$${params.length}`);
      if (filter.issue?.vchNo && filter.issue.book) {
        params.push(
          filter.issue.year || scope.coYear,
          filter.issue.book,
          formatVoucherNo(filter.issue.vchNo),
        );
        where.push(
          `a."CO_YEAR"=$${params.length - 2}`,
          `a."CO_BOOK"=$${params.length - 1}`,
          `a."VCH_NO"=$${params.length}`,
        );
      }
    }
    const rows: Row[] = await tx.$queryRawUnsafe(
      `${LINE_SELECT} WHERE ${where.join(' AND ')}
        ORDER BY a."CO_YEAR",a."CO_BOOK",a."VCH_NO",a."SR_NO",a.row_id`,
      ...params,
    );
    const stones = await stonesTx(tx, scope, rows);
    return rows.map((row) => sourceLine(row, stones));
  });
}

/**
 * btnExel_Click (TR_APR_ISU.cs:8194-8290) writes the grid's header row and every row of the visible columns 0-34, in
 * column order. On the approval books those are the captions set at :3066-3166 (Ght% has no data column and stays
 * empty; the karigar-order and IsuNo/Year/Book/SrNo columns are hidden or past column 34).
 */
const EXPORT_COLUMNS: Array<[string, keyof TourIssueLine | 'sr' | 'ghtPct', 'text' | 'number']> = [
  ['Sr', 'sr', 'number'],
  ['TagNo', 'tagNo', 'text'],
  ['ItCode', 'itCode', 'text'],
  ['Counter', 'tblCode', 'text'],
  ['Design', 'designNo', 'text'],
  ['Size', 'itmSize', 'text'],
  ['HmId', 'huid', 'text'],
  ['BagWt', 'bagWt', 'number'],
  ['Pcs', 'pcs', 'number'],
  ['GrWt', 'grossWt', 'number'],
  ['LsWt', 'lessWt', 'number'],
  ['NetWt', 'netWt', 'number'],
  ['Ght%', 'ghtPct', 'number'],
  ['GhtWt', 'ghtWt', 'number'],
  ['Touch', 'touch', 'number'],
  ['West%', 'westPct', 'number'],
  ['Fine', 'fineWt', 'number'],
  ['ItRate', 'rate', 'number'],
  ['ItAmt', 'amount', 'number'],
  ['Lbr%', 'labourPct', 'number'],
  ['LType', 'labourType', 'text'],
  ['LbrRate', 'labourRate', 'number'],
  ['LbrAmt', 'labourAmount', 'number'],
  ['OthAmt', 'otherAmount', 'number'],
  ['Mrp', 'mrp', 'number'],
  ['LDisc%', 'discountPct', 'number'],
  ['LDiscAmt', 'discountAmount', 'number'],
  ['NetAmt', 'netAmount', 'number'],
  ['KrCode', 'karigarName', 'text'],
];

const WEIGHT_KEYS = new Set(['bagWt', 'grossWt', 'lessWt', 'netWt', 'ghtWt', 'fineWt']);

export function approvalExportSheet(title: string, lines: TourIssueLine[]): XlsxSheet {
  return {
    name: title,
    columns: EXPORT_COLUMNS.map(([header, key, type]) => ({
      header,
      key,
      type,
      ...(type === 'number'
        ? { format: WEIGHT_KEYS.has(key) ? '0.000' : key === 'sr' || key === 'pcs' ? '0' : '0.00' }
        : {}),
    })),
    rows: lines.map((line, index) => {
      const row: Record<string, unknown> = { sr: index + 1, ghtPct: '' };
      for (const [, key] of EXPORT_COLUMNS) {
        if (key === 'sr' || key === 'ghtPct') continue;
        const value = line[key];
        row[key] = key === 'tagNo' ? (isApprovalTag(value) ? text(value) : '') : value;
      }
      return row;
    }),
  };
}
/**
 * The picture beside the grid (PicImage, MSG_RowColChange, TR_APR_ISU.cs:7033-7177). When the line has a design
 * (grid column 8) and a design image id (column 76) other than 'N', the desktop shows the design image (TagImage file
 * or TAG_IMAGE_DATA with IMAGE_TYPE 'D', :7033-7065) and nothing else; otherwise the line's tag image by TAG_NO and
 * VCH_SRNO (:7081-7167). Both run on every row change, so a tag picked on a new issue shows its picture before save.
 * Capture, select and delete exist only on the karigar-order books (:5649-5653).
 *
 * The menu's book is checked like every other help (approvalBookTx). A tag is shown only when it is on an approval
 * line or a BAR_DETL tag of this company and location, so the approval right does not open other pictures. The
 * web's DESIGN_IMG_ID column is nullable where the desktop's is NOT NULL DEFAULT 'N' (MS_UPDATE.cs, APR_DETL and
 * BAR_DETL), so a blank id reads as 'N'.
 */
export async function approvalTagImage(
  prisma: any,
  scopeInput: VoucherScope,
  kind: ApprovalKind,
  line: { tagNo: string; vchSrno: number; designNo?: string; designImageId?: string },
): Promise<EntityImageRecord | null> {
  const scope = completeApprovalScope(scopeInput);
  const tag = text(line.tagNo);
  const designId = text(line.designImageId) || 'N';
  const designImage = designId.toUpperCase() !== 'N' && !!text(line.designNo);
  const known = await withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    await approvalBookTx(tx, scope, kind);
    if (designImage || !isApprovalTag(tag)) return false;
    const rows: unknown[] = await tx.$queryRawUnsafe(
      `SELECT 1 FROM "APR_DETL" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "TAG_NO"=$4
         AND coalesce("VCH_SRNO",0)::numeric=$5::numeric
       UNION ALL
       SELECT 1 FROM "BAR_DETL" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "TAG_NO"=$4
         AND coalesce("VCH_SRNO",0)::numeric=$5::numeric
       LIMIT 1`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      tag,
      num(line.vchSrno),
    );
    return rows.length > 0;
  });
  if (designImage)
    // Design images are company-wide and keyed by the saved DESIGN_IMG_ID (entityImage.ts, MS_DESIGN_BOOK).
    return getEntityImage(prisma, {
      tenantId: scope.tenantId,
      coCode: scope.coCode,
      lcCode: '',
      entityType: 'DESIGN',
      entityKey: designId,
      instance: 0,
      imageType: 'D',
      requireDesignParent: true,
    });
  if (!known) return null;
  return getEntityImage(prisma, {
    tenantId: scope.tenantId,
    coCode: scope.coCode,
    lcCode: scope.lcCode,
    entityType: 'TAG',
    entityKey: tag,
    instance: num(line.vchSrno),
  });
}
