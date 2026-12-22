/**
 * The narration row of a voucher in REMARK_DATA, `Ac_Tax.Vch_Remark(book, vch, 0)` (NextDm Ac_Tax.cs:534-760, the
 * ordinary-table branch :722): one row, SR_NO 0, when the header's VCH_DESC is not blank. VCH_REMARK = VCH_DESC, AC_NAME
 * from AC_MAST (the master's name, not the one typed on the bill) and MAIN_BOOK from the book. The Account Ledger reads
 * its Remark column from here (RP_ACLED; reports/accountLedgerShared.ts). TR_PURC calls it after the commit
 * (TR_PURC.cs:13280); the web writes the row with the voucher. Modes 1 to 3 (one row per detail line) are the cash,
 * contra and journal writers' own.
 *
 * The voucher's old rows go first (:534). That also covers a new voucher whose number has a row left behind, as in a
 * database brought over from the desktop. A caller's write set still holds REMARK_DATA, so a delete removes the row.
 */
import type { VoucherScope } from '../vouchers/numbering.js';

const text = (value: unknown): string => String(value ?? '').trim();

export async function voucherRemarkWritesTx(
  tx: { $queryRawUnsafe: (...args: any[]) => Promise<any> },
  scope: Pick<VoucherScope, 'tenantId' | 'coCode'>,
  header: Record<string, unknown>,
  mainBook: string,
): Promise<Array<{ table: string; rows: Record<string, unknown>[] }>> {
  await tx.$queryRawUnsafe(
    `DELETE FROM "REMARK_DATA" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4 AND "CO_BOOK"=$5 AND btrim("VCH_NO")=$6`,
    scope.tenantId,
    scope.coCode,
    text(header.LC_CODE),
    text(header.CO_YEAR),
    text(header.CO_BOOK),
    text(header.VCH_NO),
  );
  if (!text(header.VCH_DESC)) return [];
  const names: Array<{ name: string | null }> = await tx.$queryRawUnsafe(
    `SELECT "AC_NAME" AS name FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "AC_CODE"=$3
      ORDER BY row_id LIMIT 1`,
    scope.tenantId,
    scope.coCode,
    text(header.AC_CODE),
  );
  return [
    {
      table: 'REMARK_DATA',
      rows: [
        {
          CO_CODE: header.CO_CODE,
          LC_CODE: header.LC_CODE,
          CO_YEAR: header.CO_YEAR,
          CO_BOOK: header.CO_BOOK,
          VCH_NO: header.VCH_NO,
          SR_NO: 0,
          VCH_DATE: header.VCH_DATE,
          AC_CODE: text(header.AC_CODE),
          AC_NAME: names[0]?.name ?? null,
          MAIN_BOOK: mainBook,
          VCH_REMARK: text(header.VCH_DESC).slice(0, 250),
        },
      ],
    },
  ];
}
