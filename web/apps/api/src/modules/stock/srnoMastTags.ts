import { deleteTagImagesTx } from '../images/tagImages.js';
import type { VoucherScope } from '../vouchers/numbering.js';

/**
 * B235: the desktop's per-tag SRNO_MAST rows.
 *
 * Every tag a Purchase tag grid, a Tag Opening or a TAG PURCHASE line saves gets one SRNO_MAST row (CO_CODE, LC_CODE,
 * TAG_SRNO, VCH_SRNO, TAG_NO, IT_CODE): the save deletes the row of the same TAG_SRNO + TAG_NO and inserts it again
 * (NextDm TR_PURC.cs:13052-13055, TR_TAG_OPBL.cs:10941-10953, TR_PURC_HM.cs:8324-8327), and a voucher delete removes
 * each tag's row by VCH_SRNO + TAG_NO (TR_PURC.cs:13462, TR_TAG_OPBL.cs:11225; Sales Return and Tag Split delete by
 * their grid, deleteDetailTagSerialsTx). The web's tag-serial counter is the row with a blank TAG_NO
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

/**
 * The voucher delete of a purchase: every BAR_DETL tag of the voucher by VCH_SRNO + TAG_NO (TR_PURC.cs:13462) and its photograph. A TAG
 * PURCHASE book is TR_PURC_HM (MDI_FORM.cs:8540-8541), whose delete has no SRNO_MAST or image statement (NextDm TR_PURC_HM.cs
 * touches SRNO_MAST only in the save, :8324-8327), so its tags keep their rows.
 */
export async function deleteVoucherTagSerialsTx(
  tx: any,
  scope: VoucherScope & { coYear: string; coBook: string },
  voucherNo: string,
  mainBook: string,
): Promise<void> {
  if (mainBook === 'TAG PURCHASE') return;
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
  const tags = rows.map((row) => ({ vchSrno: row.VCH_SRNO, tagNo: row.TAG_NO }));
  await deleteSrnoMastTagRowsTx(tx, scope, tags);
  await deleteTagImagesTx(tx, scope, tags); // the same loop, TR_PURC.cs:13463-13464 (PUR-260)
}

/**
 * The SRNO_MAST rows of a voucher's own BAR_DETL tags, by VCH_SRNO + TAG_NO, and nothing else (no photograph): the rows a
 * Sales Return's save wrote for the tags it took back, removed with the voucher on its delete and edit.
 */
export async function deleteVoucherBarSerialsTx(
  tx: any,
  scope: VoucherScope & { coYear: string; coBook: string },
  voucherNo: string,
): Promise<void> {
  const rows: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
    `SELECT "TAG_NO","VCH_SRNO" FROM "BAR_DETL" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3
        AND "CO_YEAR"=$4 AND "CO_BOOK"=$5 AND "VCH_NO"=$6 AND btrim(coalesce("TAG_NO",'')) NOT IN ('','N')
      ORDER BY "SR_NO"`,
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

/**
 * A voucher delete that loops its grid and removes each line's SRNO_MAST row by VCH_SRNO + TAG_NO (B235 follow-up):
 * - Sales Return, the issued grid MSG = SL_DETL of the voucher (NextDm TR_SALE_RTN.cs:14959 cols 29 and 1; the grid
 *   is filled from SL_DETL at :10159-10220, a TAG_NO 'N' shown blank at :10175-10178);
 * - Tag Split, the parent grid MSG = LBR_ISU_DETL of the voucher (TR_TAG_SPLIT.cs:10874 cols 61 and 1; filled at
 *   :9584-9642, col 61 = Format(Val(VCH_SRNO), "0")).
 * Only the delete does this; neither save writes or removes an SRNO_MAST row. A blank TAG_NO is skipped, so the
 * counter row (blank TAG_NO) is never matched.
 */
export async function deleteDetailTagSerialsTx(
  tx: any,
  scope: VoucherScope & { coYear: string; coBook: string },
  table: 'SL_DETL' | 'LBR_ISU_DETL',
  voucherNo: string,
): Promise<void> {
  const rows: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
    `SELECT "TAG_NO","VCH_SRNO" FROM "${table}" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3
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
    rows.map((row) => ({
      vchSrno: row.VCH_SRNO,
      tagNo: table === 'SL_DETL' && text(row.TAG_NO) === 'N' ? '' : text(row.TAG_NO),
    })),
  );
}

/**
 * The tag-serial counter of a company moved over from a desktop, which has none: it takes the highest serial of six
 * digits among its per-tag rows at the location, and the next tag is one above it (TR_PURC.cs:8763-8772). Without the
 * counter the first tag made in the web would start again at 1 (numbering.ts nextTagNoTx).
 */
export async function startTagCounterTx(
  tx: any,
  scope: { tenantId: string; coCode: string },
  locations: string[],
): Promise<void> {
  await tx.$executeRawUnsafe(
    `INSERT INTO "SRNO_MAST"(tenant_id,"CO_CODE","LC_CODE","TAG_SRNO","VCH_SRNO","TAG_NO","IT_CODE")
     SELECT $1::varchar,$2::varchar,l.code,
            (SELECT coalesce(max(s."TAG_SRNO"::int),0) FROM "SRNO_MAST" s
              WHERE s.tenant_id=$1::varchar AND s."CO_CODE"=$2::varchar AND s."LC_CODE"=l.code AND s."TAG_SRNO" ~ '^[0-9]{6}$')::text,
            '0','',''
       FROM unnest($3::text[]) AS l(code)
      WHERE NOT EXISTS (SELECT 1 FROM "SRNO_MAST" c WHERE c.tenant_id=$1::varchar AND c."CO_CODE"=$2::varchar AND c."LC_CODE"=l.code
                           AND coalesce(c."TAG_NO",'')='')`,
    scope.tenantId,
    scope.coCode,
    locations,
  );
}

/**
 * The BAR_DETL rows of the company, location and (when given) year that have no SRNO_MAST row of their TAG_NO and
 * VCH_SRNO, with the values SrNo Mast Update inserts (MS_UPDATE.cs:32465-32495; utilities/srnoMastRepair.ts). A blank
 * TAG_NO is skipped: that row is the web's tag-serial counter.
 */
export const missingTagSerialsSql = (scope: {
  coCode: string;
  lcCode?: string | null;
  coYear?: string | null;
}): { sql: string; params: unknown[] } => {
  const params: unknown[] = [scope.coCode, scope.lcCode ?? ''];
  const year = scope.coYear ? ` AND b."CO_YEAR"=$3` : '';
  if (scope.coYear) params.push(scope.coYear);
  return {
    sql: `SELECT b."CO_CODE" co, b."LC_CODE" lc,
                 coalesce(b."TAG_SRNO"::text,'') tag_srno,
                 trunc(coalesce(b."VCH_SRNO",0))::bigint::text vch_srno,
                 b."TAG_NO" tag_no, b."IT_CODE" it_code
            FROM "BAR_DETL" b
           WHERE b.tenant_id=current_setting('app.tenant_id', true)
             AND b."CO_CODE"=$1 AND b."LC_CODE"=$2${year}
             AND b."TAG_NO"<>'N' AND btrim(b."TAG_NO")<>''
             AND NOT EXISTS (
               SELECT 1 FROM "SRNO_MAST" s
                WHERE s.tenant_id=b.tenant_id AND s."CO_CODE"=b."CO_CODE" AND s."LC_CODE"=b."LC_CODE"
                  AND s."TAG_NO"=b."TAG_NO"
                  AND CASE WHEN btrim(s."VCH_SRNO") ~ '^-?[0-9]+([.][0-9]+)?$'
                           THEN btrim(s."VCH_SRNO")::numeric = coalesce(b."VCH_SRNO",0)::numeric
                           ELSE false END)
           ORDER BY b."TAG_NO", b."VCH_SRNO", b.row_id`,
    params,
  };
};

/**
 * Data Import (Lite Soft) writes its tags with no SRNO_MAST row, as the desktop's UT_IMPORT does (:8447-8692); on the
 * desktop the hidden SrNo Mast Update button of Data Refresh adds them. The web has no Data Refresh (owner decision,
 * 2 Jan 2027), so the import adds the rows of its tags itself, with the values that button writes. A company whose type is
 * neither blank nor P reads the next tag serial from these rows (tagOpeningNumbers.ts, B364). Returns the rows added.
 */
export async function insertMissingTagSerialsTx(
  tx: any,
  scope: { coCode: string; lcCode?: string | null; coYear?: string | null },
): Promise<string[]> {
  const q = missingTagSerialsSql(scope);
  const rows: Array<{ id: string }> = await tx.$queryRawUnsafe(
    `INSERT INTO "SRNO_MAST"(tenant_id,"CO_CODE","LC_CODE","TAG_SRNO","VCH_SRNO","TAG_NO","IT_CODE")
     SELECT current_setting('app.tenant_id', true), c.co, c.lc, c.tag_srno, c.vch_srno, c.tag_no, c.it_code
       FROM (${q.sql}) c
     RETURNING row_id::text AS id`,
    ...q.params,
  );
  return rows.map((row) => row.id);
}
