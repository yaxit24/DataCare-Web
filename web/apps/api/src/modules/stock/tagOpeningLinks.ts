import { insertRowTx } from '../posting/posting.js';
import type { VoucherScope } from '../vouchers/numbering.js';

/**
 * Tag Opening / Only Tag Entry: the pieces of TR_TAG_OPBL around the tag rows that are not the stock write itself
 * (WP-M2): the sales-order link, the employee box, and the guarded removal of a tag row.
 */

/** TR_TAG_OPBL.cs:10760-10766 (BtnSave_Click): EMP_CODE_MANDATORY = 'Y' and the employee box is blank. */
export const TAG_OPENING_EMPLOYEE_REQUIRED = 'Please Select Employee Code and Try......';

/** TR_TAG_OPBL.cs:7675-7682 (Ctrl+D on a grid row): the tag was already issued by another voucher. */
export const tagRowSoldMessage = (coBook: string, vchNo: string): string =>
  `You Cant Delete This Tag Because Tag Use in Book = ${coBook} And VchNo = ${vchNo} Transection....`;

const n = (value: unknown): number => (value == null || value === '' ? 0 : Number(value));
const text = (value: unknown): string => String(value ?? '').trim();

type CompleteScope = VoucherScope & { coYear: string; coBook: string };

/**
 * TR_TAG_OPBL.cs:11303, :11312 (save) and :11404, :11413 (delete): the order lines a tag row points at through
 * BAR_DETL.ORD_YRCD / ORD_DBCD / ORD_NO / ORD_SRNO get TAG_GEN = 'Y' once the tags are saved and 'N' again when the
 * voucher is deleted. The join is the desktop's (company, location, order year/book/number, OLD_SRNO).
 */
export async function setOrderTagGenTx(
  tx: any,
  scope: CompleteScope,
  voucherNo: string,
  flag: 'Y' | 'N',
): Promise<void> {
  await tx.$executeRawUnsafe(
    `UPDATE "SL_ORD_DETL" o SET "TAG_GEN"=$1
       FROM "BAR_DETL" b
      WHERE o.tenant_id=b.tenant_id AND o."CO_CODE"=b."CO_CODE" AND o."LC_CODE"=b."LC_CODE"
        AND o."CO_YEAR"=b."ORD_YRCD" AND o."CO_BOOK"=b."ORD_DBCD" AND o."VCH_NO"=b."ORD_NO"
        AND o."OLD_SRNO"=b."ORD_SRNO"
        AND b.tenant_id=$2 AND b."CO_CODE"=$3 AND b."LC_CODE"=$4 AND b."CO_YEAR"=$5
        AND b."CO_BOOK"=$6 AND b."VCH_NO"=$7`,
    flag,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
    scope.coYear,
    scope.coBook,
    voucherNo,
  );
}

/**
 * The employee box (tEmpCode, TR_TAG_OPBL.cs:10760, :12437-12465): blank is refused when the company makes the
 * employee mandatory (CO_SET.EMP_CODE_MANDATORY, DC_Main.MsEmpCodeMendetry); a typed code must be a company employee
 * (the box is filled from the EMP_MAST help). Returns the code BAR_DATA.EMP_CODE stores.
 */
export async function tagOpeningEmployeeTx(
  tx: any,
  scope: VoucherScope,
  raw: unknown,
  fail: (message: string) => Error,
): Promise<string> {
  const code = text(raw).slice(0, 3);
  const settings: Array<{ mandatory: unknown }> = await tx.$queryRawUnsafe(
    `SELECT "EMP_CODE_MANDATORY" mandatory FROM "CO_SET" WHERE tenant_id=$1 AND "CO_CODE"=$2 ORDER BY row_id LIMIT 1`,
    scope.tenantId,
    scope.coCode,
  );
  if (!code) {
    if (text(settings[0]?.mandatory).toUpperCase() === 'Y') throw fail(TAG_OPENING_EMPLOYEE_REQUIRED);
    return '';
  }
  const found: unknown[] = await tx.$queryRawUnsafe(
    `SELECT 1 FROM "EMP_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "EMP_CODE"=$3 LIMIT 1`,
    scope.tenantId,
    scope.coCode,
    code,
  );
  if (!found.length) throw fail(`Employee ${code} is not in this company`);
  return code;
}

/**
 * The header's employee and narration (TR_TAG_OPBL.cs:10893-10894: BAR_DATA.EMP_CODE = tEmpCode, VCH_DESC = tVchDesc).
 */
export async function tagOpeningHeaderTx(
  tx: any,
  scope: VoucherScope,
  input: { empCode?: string; vchDesc?: string },
  fail: (message: string) => Error,
): Promise<{ empCode: string; vchDesc: string }> {
  return {
    empCode: await tagOpeningEmployeeTx(tx, scope, input.empCode, fail),
    vchDesc: text(input.vchDesc),
  };
}

/**
 * TR_TAG_OPBL.cs:7703 (Ctrl+D on a grid row): removing a tag row writes one DELETE_DATA row for it at once, with the
 * desktop's own column mapping (AC_CODE = karigar, AC_NAME = tag, VCH_VAL_DR/CR = gross/net, FINE_TYPE = item type,
 * VCH_FINE_DR/CR = labour/other amount). The web writes it with the save that removes the row, in the same
 * transaction (desktop-adaptations.md): the desktop writes it before the voucher is saved.
 */
export async function auditRemovedTagRowsTx(
  tx: any,
  scope: CompleteScope,
  voucherNo: string,
  keep: ReadonlySet<string>,
  book: { vchType: string; bookName: string },
  deleteUser: string,
): Promise<number> {
  const rows: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
    `SELECT "OLD_SRNO","SR_NO","VCH_DATE","VCH_TIME","KR_NAME","TAG_NO","ITM_GWT","ITM_NWT","IT_TYPE","LBR_AMT",
            "OTH_AMT","HD_VCH_NO","MAIN_USER","IT_CODE"
       FROM "BAR_DETL" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4
        AND "CO_BOOK"=$5 AND "VCH_NO"=$6 ORDER BY "SR_NO"`,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
    scope.coYear,
    scope.coBook,
    voucherNo,
  );
  const removed = rows.filter((row) => !keep.has(text(row.TAG_NO)));
  const deletedAt = new Date();
  for (const row of removed) {
    await insertRowTx(tx, 'DELETE_DATA', scope.tenantId, {
      CO_CODE: scope.coCode,
      LC_CODE: scope.lcCode,
      CO_YEAR: scope.coYear,
      CO_BOOK: scope.coBook,
      VCH_NO: voucherNo,
      SR_NO: n(row.OLD_SRNO ?? row.SR_NO),
      VCH_DATE: row.VCH_DATE,
      DELETE_DATE: deletedAt,
      VCH_TYPE: book.vchType,
      VCH_TIME: row.VCH_TIME,
      DELETE_TIME: deletedAt,
      BOOK_NAME: book.bookName,
      AC_CODE: text(row.KR_NAME),
      AC_NAME: text(row.TAG_NO),
      VCH_VAL_DR: n(row.ITM_GWT),
      VCH_VAL_CR: n(row.ITM_NWT),
      FINE_TYPE: text(row.IT_TYPE),
      VCH_FINE_DR: n(row.LBR_AMT),
      VCH_FINE_CR: n(row.OTH_AMT),
      HD_VCH_NO: text(row.HD_VCH_NO),
      MAIN_USER: text(row.MAIN_USER),
      DELETE_USER: deleteUser || 'system',
      VCH_DESC: `ItCode/${text(row.IT_CODE)} TagNo/${text(row.TAG_NO)}`.slice(0, 150),
    });
  }
  return removed.length;
}
