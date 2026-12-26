import { createHash } from 'node:crypto';
import {
  diff,
  getRepair,
  registerRepair,
  RepairError,
  type RepairScope,
  type RepairTableDiff,
} from './dataRepair.js';
import './dataRefreshFieldUpdate.js';
import './accountRefresh.js';
import { accountRefreshFamilies } from './accountRefresh.js';
import './dataRefreshUndo.js';
// The Stock and Old Field actions, checks that never write (WP-D3, WP-D3F).
import './oldFieldOperation.js';
import './oldFieldClearing.js';
import { BOOK_TYPE_ID, REMARKS_ID } from './accountFollowUps.js';
import './stockRefreshOperation.js';
import { stockRepairAreas } from './stockRefreshApply.js';

/**
 * The six operator-visible MS_UPDATE actions. Approval Adj, Field Update and Image Data apply. Account applies one
 * voucher family at a time (accountRefresh.ts). Stock checks every area at once (stockRefreshOperation.ts) and repairs one
 * area at a time (stockRefreshApply.ts), each area's apply on only after a real-year replay shows no difference (D11). Old Field
 * (oldFieldOperation.ts) checks the data against the statements of the desktop's upgrade and changes nothing either.
 *
 * Every string that reaches the operator here is plain wording; the desktop evidence stays in `desktopSource`, which
 * the screen does not show.
 */

/**
 * SrNo Mast Update and A Stock Set: two of the buttons Ctrl+O shows on the desktop form (MS_UPDATE.cs:2285-2302, NextDm
 * :31913-31942, :32489-32518; DRF-042, DRF-044). They only fill in what is missing. The desktop's click checks no right; here
 * they are under the screen's one Print boundary (G225) like the others.
 */
const hiddenRefreshIds: readonly string[] = ['serial-master', 'active-stock-type'];

/** The six operator actions of Data Refresh, then one operation per Account voucher family. */
export const dataRefreshOperationIds = (): string[] => [
  'data-refresh-account',
  'data-refresh-stock',
  'data-refresh-field-update',
  'approval-reconcile',
  'data-refresh-image-data',
  'data-refresh-old-field',
  'data-refresh-clearing-date',
  BOOK_TYPE_ID,
  REMARKS_ID,
  ...hiddenRefreshIds,
  ...accountRefreshFamilies().map((family) => family.operationId),
  ...stockRepairAreas().map((area) => area.operationId),
];

const fingerprint = (value: unknown): string =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex');

const refuseApply = (reason: string) => async (): Promise<RepairTableDiff[]> => {
  throw new RepairError('preview-only', reason);
};

const blocked = {
  account:
    'Account Refresh does not rebuild every posting in one step. Check and repair the postings one voucher family at a time, below; Clearing Dates, Book Types and Remarks do the other steps.',
} as const;

registerRepair({
  id: 'data-refresh-account',
  title: 'Account',
  description:
    'Checks the book flags, the cash clearing dates and the bank reconciliation, and lets you check and repair the ledger, day book and GST postings of one voucher family at a time.',
  desktopSource: 'MS_UPDATE.cs:2334-2669',
  risk: 'danger',
  applyAvailable: false,
  blockedReason: blocked.account,
  completionText: 'Account Refersh Process Complete.',
  tables: ['BOOK_DATA', 'BOOK_DETL', 'CASH_DATA', 'BANK_RECONCILE'],
  async preview(tx, scope) {
    const partial = await getRepair('ledger-normalise').preview(tx, scope);
    return {
      ...partial,
      samples: [...partial.samples, blocked.account],
      candidateFingerprint: fingerprint({
        classifiedPrefix: 'ledger-normalise',
        candidates: partial.candidateFingerprint,
      }),
    };
  },
  apply: refuseApply(blocked.account),
});

const CONSUMED = `
  EXISTS (
    SELECT 1 FROM "APR_DETL" r
     WHERE r.tenant_id=i.tenant_id AND r."CO_CODE"=i."CO_CODE" AND r."LC_CODE"=i."LC_CODE"
       AND r."BOOK_NAME"='APR RTN' AND rtrim(coalesce(r."ISU_NO",''))<>''
       AND rtrim(coalesce(r."ISU_YRCD",''))=rtrim(coalesce(i."CO_YEAR",''))
       AND rtrim(coalesce(r."ISU_DBCD",''))=rtrim(coalesce(i."CO_BOOK",''))
       AND rtrim(coalesce(r."ISU_NO",''))=rtrim(coalesce(i."VCH_NO",''))
       AND r."ISU_SRNO"=i."OLD_SRNO"
  ) OR EXISTS (
    SELECT 1 FROM "SL_DETL" s
     WHERE s.tenant_id=i.tenant_id AND s."CO_CODE"=i."CO_CODE" AND s."LC_CODE"=i."LC_CODE"
       AND s."BOOK_NAME"='SALES' AND rtrim(coalesce(s."ISU_NO",''))<>''
       AND rtrim(coalesce(s."ISU_YRCD",''))=rtrim(coalesce(i."CO_YEAR",''))
       AND rtrim(coalesce(s."ISU_DBCD",''))=rtrim(coalesce(i."CO_BOOK",''))
       AND rtrim(coalesce(s."ISU_NO",''))=rtrim(coalesce(i."VCH_NO",''))
       AND s."ISU_SRNO"=i."OLD_SRNO"
  ) OR EXISTS (
    SELECT 1 FROM "RATE_CUT_ISU" w
     WHERE w.tenant_id=i.tenant_id AND w."CO_CODE"=i."CO_CODE" AND w."LC_CODE"=i."LC_CODE"
       AND w."BOOK_NAME"='WH SALES' AND rtrim(coalesce(w."ISU_NO",''))<>''
       AND rtrim(coalesce(w."ISU_YRCD",''))=rtrim(coalesce(i."CO_YEAR",''))
       AND rtrim(coalesce(w."ISU_DBCD",''))=rtrim(coalesce(i."CO_BOOK",''))
       AND rtrim(coalesce(w."ISU_NO",''))=rtrim(coalesce(i."VCH_NO",''))
       AND w."ISU_SRNO"=i."OLD_SRNO"
  ) OR EXISTS (
    SELECT 1 FROM "RATE_CUT_ISU" c
     WHERE c.tenant_id=i.tenant_id AND c."CO_CODE"=i."CO_CODE" AND c."LC_CODE"=i."LC_CODE"
       AND c."BOOK_NAME"='RATE CUT' AND rtrim(coalesce(c."ISU_NO",''))<>''
       AND rtrim(coalesce(c."ISU_YRCD",''))=rtrim(coalesce(i."CO_YEAR",''))
       AND rtrim(coalesce(c."ISU_DBCD",''))=rtrim(coalesce(i."CO_BOOK",''))
       AND rtrim(coalesce(c."ISU_NO",''))=rtrim(coalesce(i."VCH_NO",''))
       AND c."ISU_SRNO"=i."OLD_SRNO"
  )`;

/**
 * btnAprUpdate_Click (NextDm MS_UPDATE.cs:8242-8270, unified :8809-8823): ISU_REC = 'N' on every 'APR ISU' line of the company and location
 * (:8247), 'Y' on each issue line an 'APR RTN', 'SALES', 'WH SALES' or 'RATE CUT' line names by ISU_YRCD / ISU_DBCD /
 * ISU_NO / ISU_SRNO (:8248, :8259), then BAR_DETL.APR_ISU = 'N' for the location (:8264) and 'Y' for each tag an
 * unconsumed issue line holds, joined on company, tag and VCH_SRNO (:8265). No statement filters the year: a tag issued
 * in an earlier year and returned or sold in this one is re-marked too (B154). The web keeps every year in one database,
 * so the year is not filtered here either; the tag join keeps the location (the desktop's own UPDATE reaches a tag of
 * the same number and serial in another location, which its reset at :8264 never clears).
 */
const ISSUE_EXPECTED = `CASE WHEN (${CONSUMED}) THEN 'Y' ELSE 'N' END`;
const BAR_EXPECTED = `CASE WHEN EXISTS (
  SELECT 1 FROM "APR_DETL" i
   WHERE i.tenant_id=b.tenant_id AND i."CO_CODE"=b."CO_CODE" AND i."LC_CODE"=b."LC_CODE"
     AND i."BOOK_NAME"='APR ISU'
     AND i."TAG_NO"=b."TAG_NO" AND i."VCH_SRNO"=b."VCH_SRNO"
     AND NOT (${CONSUMED})
) THEN 'Y' ELSE 'N' END`;

registerRepair({
  id: 'approval-reconcile',
  title: 'Approval Adj',
  description:
    'Marks each approval issue as used when a later approval return, sale, wholesale sale or rate cut takes it back, and marks only the tags still out on approval.',
  desktopSource: 'MS_UPDATE.cs:8809-8823',
  risk: 'medium',
  applyAvailable: true,
  completionText: 'Approval Refersh Process Complete.',
  tables: ['APR_DETL', 'BAR_DETL'],
  async preview(tx, scope) {
    const params = [scope.coCode, scope.lcCode ?? ''];
    const issues: any[] = await tx.$queryRawUnsafe(
      `SELECT i.row_id::text AS id,i."TAG_NO" AS tag,coalesce(i."ISU_REC",'') AS stored,
              ${ISSUE_EXPECTED} AS expected
         FROM "APR_DETL" i
        WHERE i.tenant_id=current_setting('app.tenant_id',true)
          AND i."CO_CODE"=$1 AND ($2::text='' OR i."LC_CODE"=$2)
          AND i."BOOK_NAME"='APR ISU'
          AND coalesce(i."ISU_REC",'')<>${ISSUE_EXPECTED}
        ORDER BY i."CO_YEAR",i."CO_BOOK",i."VCH_NO",i."OLD_SRNO",i.row_id`,
      ...params,
    );
    const bars: any[] = await tx.$queryRawUnsafe(
      `SELECT b.row_id::text AS id,b."TAG_NO" AS tag,coalesce(b."APR_ISU",'') AS stored,
              ${BAR_EXPECTED} AS expected
         FROM "BAR_DETL" b
        WHERE b.tenant_id=current_setting('app.tenant_id',true)
          AND b."CO_CODE"=$1 AND ($2::text='' OR b."LC_CODE"=$2)
          AND coalesce(b."APR_ISU",'')<>${BAR_EXPECTED}
        ORDER BY b."TAG_NO",b."VCH_SRNO",b.row_id`,
      ...params,
    );
    const diffs: RepairTableDiff[] = [];
    if (issues.length) diffs.push(diff('APR_DETL', { update: issues.length }));
    if (bars.length) diffs.push(diff('BAR_DETL', { update: bars.length }));
    const samples = [
      ...issues
        .slice(0, 10)
        .map(
          (r) =>
            `Approval issue of tag ${r.tag}: used flag ${r.stored || '(blank)'} should be ${r.expected}`,
        ),
      ...bars
        .slice(0, 10)
        .map(
          (r) => `Tag ${r.tag}: on-approval flag ${r.stored || '(blank)'} should be ${r.expected}`,
        ),
    ];
    return {
      diffs,
      samples,
      candidateFingerprint: fingerprint({ issues, bars }),
    };
  },
  async apply(tx, scope) {
    const params = [scope.coCode, scope.lcCode ?? ''];
    // The value of every flag the two updates below will change, so the run can be undone (dataRefreshUndo.ts).
    const aprImage: any[] = await tx.$queryRawUnsafe(
      `SELECT i.row_id::text AS id, i."ISU_REC" AS was, ${ISSUE_EXPECTED} AS now
         FROM "APR_DETL" i
        WHERE i.tenant_id=current_setting('app.tenant_id',true)
          AND i."CO_CODE"=$1 AND ($2::text='' OR i."LC_CODE"=$2)
          AND i."BOOK_NAME"='APR ISU'
          AND coalesce(i."ISU_REC",'')<>${ISSUE_EXPECTED}
        ORDER BY i.row_id`,
      ...params,
    );
    const barImage: any[] = await tx.$queryRawUnsafe(
      `SELECT b.row_id::text AS id, b."APR_ISU" AS was, ${BAR_EXPECTED} AS now
         FROM "BAR_DETL" b
        WHERE b.tenant_id=current_setting('app.tenant_id',true)
          AND b."CO_CODE"=$1 AND ($2::text='' OR b."LC_CODE"=$2)
          AND coalesce(b."APR_ISU",'')<>${BAR_EXPECTED}
        ORDER BY b.row_id`,
      ...params,
    );
    const apr: number = await tx.$executeRawUnsafe(
      `UPDATE "APR_DETL" i SET "ISU_REC"=${ISSUE_EXPECTED}
        WHERE i.tenant_id=current_setting('app.tenant_id',true)
          AND i."CO_CODE"=$1 AND ($2::text='' OR i."LC_CODE"=$2)
          AND i."BOOK_NAME"='APR ISU'
          AND coalesce(i."ISU_REC",'')<>${ISSUE_EXPECTED}`,
      ...params,
    );
    const bar: number = await tx.$executeRawUnsafe(
      `UPDATE "BAR_DETL" b SET "APR_ISU"=${BAR_EXPECTED}
        WHERE b.tenant_id=current_setting('app.tenant_id',true)
          AND b."CO_CODE"=$1 AND ($2::text='' OR b."LC_CODE"=$2)
          AND coalesce(b."APR_ISU",'')<>${BAR_EXPECTED}`,
      ...params,
    );
    const applied: RepairTableDiff[] = [];
    if (apr) applied.push(diff('APR_DETL', { update: apr }));
    if (bar) applied.push(diff('BAR_DETL', { update: bar }));
    const images = [
      { kind: 'columns', table: 'APR_DETL', column: 'ISU_REC', rows: aprImage },
      { kind: 'columns', table: 'BAR_DETL', column: 'APR_ISU', rows: barImage },
    ].filter((image) => image.rows.length > 0);
    return images.length ? { applied, beforeRows: images } : applied;
  },
});

/**
 * Image Data (`BtnImgData_Click`, `MS_UPDATE.cs:8825-9038`), class (b) of D-REF-3. Every statement of the desktop
 * handler is schema work in a side database: it creates NextImage when its file is missing (:8941-8955), creates
 * TAG_IMAGE_DATA (:8966, key CO_CODE/LC_CODE/TAG_NO/VCH_SRNO, IMAGE_TYPE) and adds the MOB_IMAGE, IMG_IMPORT and
 * CONV_IMAGE columns (:8972, :8986, :9006), then defaults the two flags to 'N' (:8998, :9033). It copies no image bytes
 * and touches no business row. The web keeps tag image metadata in the committed, tenant-scoped TAG_IMAGE_DATA and
 * the bytes in ENTITY_IMAGE; its schema belongs to the migrations and runtime DDL is forbidden, so there is nothing
 * for the button to build. The preview proves that on the live database (the committed table has the key columns the
 * desktop creates) and reports no row change, which is the desktop's own outcome on a database that is already
 * current ("No records need adjustment").
 */
const IMAGE_KEY_COLUMNS = ['CO_CODE', 'LC_CODE', 'TAG_NO', 'VCH_SRNO', 'IMAGE_TYPE'] as const;

registerRepair({
  id: 'data-refresh-image-data',
  title: 'Image Data',
  description: 'Checks that the tag image storage is ready. It changes no record.',
  desktopSource: 'MS_UPDATE.cs:8825-9038',
  risk: 'low',
  applyAvailable: true,
  completionText: 'Image Data Carete Process Complete.',
  tables: ['TAG_IMAGE_DATA'],
  async preview(tx) {
    const present: Array<{ column_name: string }> = await tx.$queryRawUnsafe(
      `SELECT column_name FROM information_schema.columns
        WHERE table_schema='public' AND table_name='TAG_IMAGE_DATA'`,
    );
    const have = new Set(present.map((row) => row.column_name));
    const missing = IMAGE_KEY_COLUMNS.filter((column) => !have.has(column));
    const samples = [
      missing.length
        ? `The tag image storage is not ready (missing ${missing.join(', ')}). It needs a database update; nothing was changed.`
        : 'The tag image storage is ready. There is nothing to create.',
      'The desktop flags for mobile and imported images have no use on the web.',
    ];
    return { diffs: [], samples, candidateFingerprint: fingerprint({ missing, samples }) };
  },
  async apply() {
    return [];
  },
});
