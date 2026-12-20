import type { VoucherScope } from '../vouchers/numbering.js';

/**
 * B235: the desktop's per-tag SRNO_MAST rows.
 *
 * Every tag a Purchase tag grid or a Tag Opening saves gets one SRNO_MAST row (CO_CODE, LC_CODE, TAG_SRNO, VCH_SRNO,
 * TAG_NO, IT_CODE): the save deletes the row of the same TAG_SRNO + TAG_NO and inserts it again (NextDm
 * TR_PURC.cs:13052-13055, TR_TAG_OPBL.cs:10941-10953), and a voucher delete removes each tag's row by VCH_SRNO + TAG_NO
 * (TR_PURC.cs:13462, TR_TAG_OPBL.cs:11225). The web's tag-serial counter is the row with a blank TAG_NO
 * (numbering.ts nextTagNoTx); a tag row always has its TAG_NO, so these statements never touch the counter.
 */

export interface SrnoMastTagRow {
  tagSrno: string;
  vchSrno: unknown;
  tagNo: string;
  itCode: string;
}

const text = (value: unknown): string => String(value ?? '').trim();

/** VCH_SRNO as the desktop grid holds it: Format(Val(VCH_SRNO), "0") (TR_PURC.cs:12226). */
export function vchSrnoText(vchSrno: unknown): string {
  const value = Number(text(vchSrno) || 0);
  return Number.isFinite(value) ? String(Math.trunc(value)) : text(vchSrno);
}

/**
 * TAG_SRNO = Mid(VCH_SRNO, 7, 6) (NextDm TR_PURC.cs:13054, TR_TAG_OPBL.cs:10952). The desktop id is Val(CO_CODE) + LC_CODE +
 * year digit + month + the six-digit serial (TR_PURC.cs:8772), so Mid takes the serial. A web id is the serial alone
 * (numbering.ts), which the desktop pads to six digits (MsVchSrno, Format(..., "000000"), :8765); a desktop-shaped id
 * (twelve digits or more, from an import) is cut as Mid does.
 */
export function tagSerialOfVchSrno(vchSrno: unknown): string {
  const id = vchSrnoText(vchSrno);
  return id.length >= 12 ? id.slice(6, 12) : id.padStart(6, '0');
}

/** The save: per tag, delete the row of the same TAG_SRNO + TAG_NO, then insert it (TR_PURC.cs:13052-13055). */
export async function writeSrnoMastTagRowsTx(
  tx: any,
  scope: VoucherScope,
  rows: SrnoMastTagRow[],
): Promise<void> {
  for (const row of rows) {
    const tagNo = text(row.tagNo).slice(0, 15);
    // A row without a tag number is the counter's shape; a saved tag always has its number.
    if (!tagNo) continue;
    const tagSrno = text(row.tagSrno);
    await tx.$executeRawUnsafe(
      `DELETE FROM "SRNO_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3
          AND "TAG_SRNO"=$4 AND "TAG_NO"=$5`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      tagSrno,
      tagNo,
    );
    await tx.$executeRawUnsafe(
      `INSERT INTO "SRNO_MAST"(tenant_id,"CO_CODE","LC_CODE","TAG_SRNO","VCH_SRNO","TAG_NO","IT_CODE")
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      tagSrno,
      vchSrnoText(row.vchSrno).slice(0, 15),
      tagNo,
      text(row.itCode),
    );
  }
}

/** The voucher delete: each tag's row by VCH_SRNO + TAG_NO (TR_PURC.cs:13462, TR_TAG_OPBL.cs:11225). */
export async function deleteSrnoMastTagRowsTx(
  tx: any,
  scope: VoucherScope,
  rows: Array<{ vchSrno: unknown; tagNo: unknown }>,
): Promise<void> {
  for (const row of rows) {
    const tagNo = text(row.tagNo);
    if (!tagNo) continue;
    await tx.$executeRawUnsafe(
      `DELETE FROM "SRNO_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3
          AND "VCH_SRNO"=$4 AND "TAG_NO"=$5`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      vchSrnoText(row.vchSrno),
      tagNo,
    );
  }
}

/**
 * The SRNO_MAST rows of a save's BAR_DETL rows. TAG_SRNO is the row's serial (BAR_DETL.TAG_SRNO, grid column 61) when
 * the row carries an SF_NO (column 97, Tag Opening only, NextDm TR_TAG_OPBL.cs:10941-10946), else Mid(VCH_SRNO, 7, 6)
 * (TR_TAG_OPBL.cs:10950-10953, TR_PURC.cs:13052-13055); IT_CODE is the row's item.
 */
export async function writeBarTagSerialsTx(
  tx: any,
  scope: VoucherScope,
  rows: Array<Record<string, unknown>>,
): Promise<void> {
  await writeSrnoMastTagRowsTx(
    tx,
    scope,
    rows.map((row) => ({
      tagSrno: text(row.SF_NO) ? vchSrnoText(row.TAG_SRNO) : tagSerialOfVchSrno(row.VCH_SRNO),
      vchSrno: row.VCH_SRNO,
      tagNo: text(row.TAG_NO),
      itCode: text(row.IT_CODE),
    })),
  );
}

/** The voucher delete of a purchase: every BAR_DETL tag of the voucher by VCH_SRNO + TAG_NO (TR_PURC.cs:13462). */
export async function deleteVoucherTagSerialsTx(
  tx: any,
  scope: VoucherScope & { coYear: string; coBook: string },
  voucherNo: string,
): Promise<void> {
  const rows: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
    `SELECT "TAG_NO","VCH_SRNO" FROM "BAR_DETL" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3
        AND "CO_YEAR"=$4 AND "CO_BOOK"=$5 AND "VCH_NO"=$6 ORDER BY "SR_NO"`,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
    scope.coYear,
    scope.coBook,
    voucherNo,
  );
  await deleteSrnoMastTagRowsTx(
    tx,
    scope,
    rows.map((row) => ({ vchSrno: row.VCH_SRNO, tagNo: row.TAG_NO })),
  );
}
