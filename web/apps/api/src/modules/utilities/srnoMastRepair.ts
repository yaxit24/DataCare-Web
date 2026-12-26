import { createHash } from 'node:crypto';
import { diff, registerRepair, type RepairScope } from './dataRepair.js';

/**
 * serial-master — Data Refresh's hidden "SrNo Mast Update" button (B235 follow-up). It is on the Lite Data Refresh
 * screen (Company > Data Refresh, MS_UPDATE), hidden until Ctrl+O shows it with the other maintenance buttons
 * (MS_UPDATE.cs:2292 in NextDm; designer `Visible = false`, :1711). BtnCounter_Click, MS_UPDATE.cs:32465-32495 (NextDm
 * :31913-31943):
 *
 *   SELECT * FROM SRNO_MAST WHERE CO_CODE = <co> AND LC_CODE = <lc>                  -- read once, a fixed view
 *   SELECT A.CO_CODE,A.LC_CODE,A.TAG_SRNO,A.VCH_SRNO,A.TAG_NO,A.IT_CODE FROM BAR_DETL AS A
 *    WHERE A.CO_CODE = <co> AND A.LC_CODE = <lc> AND A.TAG_NO <> 'N' ORDER BY A.TAG_NO,A.VCH_SRNO
 *   for each row: when the view has no row with TAG_NO = '<tag>' AND VCH_SRNO = <id>,
 *     INSERT INTO SRNO_MAST(CO_CODE,LC_CODE,TAG_SRNO,VCH_SRNO,TAG_NO,IT_CODE) VALUES (<the row's six values>)
 *   "SrNo Mast Update Ok...."
 *
 * Copied as it is: one row per BAR_DETL row that has no SRNO_MAST row of the same TAG_NO and VCH_SRNO (the view is read
 * before the loop, so two BAR_DETL rows of one tag both get a row, as on the desktop); TAG_SRNO is BAR_DETL's serial as
 * text ('' when it has none), VCH_SRNO the tag id written as a whole number. Nothing is updated or deleted.
 *
 * Web differences (desktop-adaptations.md, B235):
 * - A BAR_DETL row with a blank TAG_NO is skipped. The web's tag-serial counter is the SRNO_MAST row with a blank
 *   TAG_NO (uq_srno_mast_counter, numbering.ts nextTagNoTx); the desktop would insert a second blank-TAG_NO row.
 * - The desktop runs inside one year's database, so it reads that year's BAR_DETL. The web keeps every year in one
 *   database, so the BAR_DETL rows are those of the open year (RepairScope.coYear) when the scope has one. SRNO_MAST has
 *   no year column in either, so the existing rows are matched for the company and location.
 */

const fingerprint = (value: unknown): string =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex');

/** The BAR_DETL rows that get an SRNO_MAST row, with the values the desktop inserts. */
const candidatesSql = (scope: RepairScope): { sql: string; params: unknown[] } => {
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

registerRepair({
  id: 'serial-master',
  title: 'SrNo Mast Update',
  description:
    'Adds the missing tag serial records: every tag in tag stock that has no tag serial record gets one, with ' +
    'its serial, tag id, tag number and item. Existing records are not changed.',
  desktopSource: 'MS_UPDATE.cs:32465-32495',
  risk: 'low',
  completionText: 'SrNo Mast Update Ok....',
  tables: ['SRNO_MAST'],
  async preview(tx, scope) {
    const q = candidatesSql(scope);
    const rows: Array<Record<string, string>> = await tx.$queryRawUnsafe(q.sql, ...q.params);
    return {
      diffs: rows.length ? [diff('SRNO_MAST', { insert: rows.length })] : [],
      samples: rows
        .slice(0, 5)
        .map(
          (r) =>
            `Tag ${r.tag_no} (id ${r.vch_srno}, item ${r.it_code ?? ''}) gets its serial record`,
        ),
      candidateFingerprint: fingerprint(rows),
    };
  },
  async apply(tx, scope) {
    const q = candidatesSql(scope);
    const rows: Array<{ id: string }> = await tx.$queryRawUnsafe(
      `INSERT INTO "SRNO_MAST"(tenant_id,"CO_CODE","LC_CODE","TAG_SRNO","VCH_SRNO","TAG_NO","IT_CODE")
       SELECT current_setting('app.tenant_id', true), c.co, c.lc, c.tag_srno, c.vch_srno, c.tag_no, c.it_code
         FROM (${q.sql}) c
       RETURNING row_id::text AS id`,
      ...q.params,
    );
    if (!rows.length) return [];
    // The added rows stay on the run, so Data Refresh can take them away again (dataRefreshUndo.ts).
    return {
      applied: [diff('SRNO_MAST', { insert: rows.length })],
      beforeRows: { kind: 'added', ids: rows.map((row) => row.id) },
    };
  },
});
