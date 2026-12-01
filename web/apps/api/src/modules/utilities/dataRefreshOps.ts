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
import { oldFieldSummary } from './dataRefreshOldField.js';
import './dataRefreshUndo.js';
import { checkStockTx, stockPageOf, stockSampleOf } from './stockRefresh.js';
import { stockCoverage } from './stockRefreshCoverage.js';

/**
 * The six operator-visible MS_UPDATE actions. Approval Adj, Field Update and Image Data apply. Account applies one
 * voucher family at a time (accountRefresh.ts). Stock is a check only (stockRefresh.ts): it lists the vouchers whose
 * stock rows differ from what the desktop's stock builders would write, and changes nothing (D11). Old Field checks
 * the data for the old-version problems the desktop button repaired.
 *
 * Every string that reaches the operator here is plain wording; the desktop evidence stays in `desktopSource`, which
 * the screen does not show.
 */

/** The six operator actions of Data Refresh, then one operation per Account voucher family. */
export const dataRefreshOperationIds = (): string[] => [
  'data-refresh-account',
  'data-refresh-stock',
  'data-refresh-field-update',
  'approval-reconcile',
  'data-refresh-image-data',
  'data-refresh-old-field',
  ...accountRefreshFamilies().map((family) => family.operationId),
];

const fingerprint = (value: unknown): string =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex');

const refuseApply = (reason: string) => async (): Promise<RepairTableDiff[]> => {
  throw new RepairError('preview-only', reason);
};

const blocked = {
  account:
    'Account Refresh does not rebuild every posting in one step. Check and repair the postings one voucher family at a time, below.',
  stock: 'The stock check only reports differences. It does not change any stock row.',
  oldField:
    'Old Field only reports. It does not change any record, and it has not checked your data against the desktop upgrade yet.',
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

/**
 * Stock (`btnStock_Click`, `MS_UPDATE.cs:2671-3047`). Its opening step lists the tags whose fine weight is missing
 * (:2671-2705); the rest of the desktop button deletes MAIN_STOCK, LOT_DETL, DM_DATA and DM_KR_DATA and rebuilds them
 * from every voucher. The web checks instead (stockRefresh.ts) and never writes: the preview lists, area by area,
 * the vouchers whose stock rows differ from what the desktop's builders would write for them.
 */
registerRepair({
  id: 'data-refresh-stock',
  title: 'Stock',
  description:
    'Compares the stock rows of the vouchers in twelve areas with the stock the desktop would rebuild from their lines, lists the vouchers that differ and the tags whose fine weight is missing, and names what it does not check. It changes nothing.',
  desktopSource: 'MS_UPDATE.cs:2671-3047',
  risk: 'danger',
  applyAvailable: false,
  recordPreview: false,
  blockedReason: blocked.stock,
  completionText: 'Stock Refresh Process Complete.',
  tables: ['BAR_DETL', 'SL_DETL_RTN', 'MAIN_STOCK'],
  async preview(tx, scope) {
    const rows: any[] = await tx.$queryRawUnsafe(
      `SELECT b.row_id::text AS id,b."TAG_NO" AS tag,b."VCH_SRNO" AS serial,
              coalesce(b."ITM_FINE",0)::text AS stored,
              round(CASE WHEN coalesce(b."ITM_NWT",0) <> 0
                THEN coalesce(b."ITM_NWT",0) *
                     (coalesce(b."ITM_TOUCH",0) + coalesce(b."ITM_WEST_PRC",0)) / 100.0
                ELSE 0 END,3)::text AS expected
         FROM "BAR_DETL" b
        WHERE b.tenant_id=current_setting('app.tenant_id',true)
          AND b."CO_CODE"=$1 AND ($2::text='' OR b."LC_CODE"=$2)
          AND ($3::text='' OR b."CO_YEAR"=$3)
          AND (coalesce(b."ITM_TOUCH",0)+coalesce(b."ITM_WEST_PRC",0))<>0
          AND coalesce(b."ITM_FINE",0)<=0
          AND coalesce(b."ITM_FINE",0)<>round(CASE WHEN coalesce(b."ITM_NWT",0) <> 0
                THEN coalesce(b."ITM_NWT",0) *
                     (coalesce(b."ITM_TOUCH",0) + coalesce(b."ITM_WEST_PRC",0)) / 100.0
                ELSE 0 END,3)
        ORDER BY b."TAG_NO",b."VCH_SRNO",b.row_id`,
      scope.coCode,
      scope.lcCode ?? '',
      scope.coYear ?? '',
    );
    const returns: any[] = await tx.$queryRawUnsafe(
      `SELECT concat_ws('/',r."CO_YEAR",r."CO_BOOK",r."VCH_NO",r."SR_NO") AS id,
              r."TAG_NO" AS tag,r."VCH_SRNO" AS serial,
              coalesce(r."ITM_FINE",0)::text AS stored,x.expected::text AS expected
         FROM "SL_DETL_RTN" r
         JOIN LATERAL (
           SELECT round(CASE WHEN coalesce(b."ITM_NWT",0) <> 0
                    THEN coalesce(b."ITM_NWT",0) *
                         (coalesce(b."ITM_TOUCH",0) + coalesce(b."ITM_WEST_PRC",0)) / 100.0
                    ELSE 0 END,3) AS expected
             FROM "BAR_DETL" b
            WHERE b.tenant_id=r.tenant_id AND b."CO_CODE"=$1
              AND ($2::text='' OR b."LC_CODE"=$2) AND ($3::text='' OR b."CO_YEAR"=$3)
              AND b."TAG_NO"=r."TAG_NO" AND b."VCH_SRNO"=r."VCH_SRNO"
              AND (coalesce(b."ITM_TOUCH",0)+coalesce(b."ITM_WEST_PRC",0))<>0
              AND coalesce(b."ITM_FINE",0)<=0
            ORDER BY b.row_id LIMIT 1
         ) x ON true
        WHERE r.tenant_id=current_setting('app.tenant_id',true)
          AND r."CO_CODE"=$1 AND ($2::text='' OR r."LC_CODE"=$2)
          AND ($3::text='' OR r."CO_YEAR"=$3)
          AND coalesce(r."ITM_FINE",0)<>x.expected
        ORDER BY r."TAG_NO",r."VCH_SRNO",r."CO_YEAR",r."CO_BOOK",r."VCH_NO",r."SR_NO"`,
      scope.coCode,
      scope.lcCode ?? '',
      scope.coYear ?? '',
    );
    const diffs: RepairTableDiff[] = [];
    if (rows.length) diffs.push(diff('BAR_DETL', { update: rows.length }));
    if (returns.length) diffs.push(diff('SL_DETL_RTN', { update: returns.length }));
    // The check needs the session's company, location and year; without them only the opening step is listed.
    const complete = Boolean(scope.coCode && scope.lcCode && scope.coYear);
    const check = complete ? await checkStockTx(tx, scope) : null;
    if (check) diffs.push(...check.diffs);
    const stockSamples = (check?.areas ?? []).flatMap((area) =>
      area.vouchers
        .filter((v) => v.status !== 'match')
        .slice(0, 5)
        .map((v) => stockSampleOf(area, v)),
    );
    const coverage = check?.coverage ?? stockCoverage();
    return {
      diffs,
      samples: [
        `This check is not complete. It reads ${coverage.builders.checked} of the ${coverage.builders.total} steps of the desktop's Stock Refresh and makes none of the corrections the desktop makes to the voucher lines first. The lists below name what is not checked.`,
        ...rows
          .slice(0, 10)
          .map(
            (r) =>
              `Tag ${r.tag} (serial ${r.serial}): fine weight ${r.stored} should be ${r.expected}`,
          ),
        ...returns
          .slice(0, 10)
          .map(
            (r) =>
              `Sales return line of tag ${r.tag} (serial ${r.serial}): fine weight ${r.stored} should be ${r.expected}`,
          ),
        ...stockSamples,
        ...(complete
          ? []
          : ['The stock check needs a company, a location and a year to be selected.']),
        blocked.stock,
      ],
      candidateFingerprint: fingerprint({ rows, returns, stock: check?.fingerprint ?? null }),
      detail: {
        stock: {
          areas: (check?.areas ?? []).map((area) => stockPageOf(area, { limit: 20 })),
          coverage,
        },
      },
    };
  },
  apply: refuseApply(blocked.stock),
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

const ISSUE_EXPECTED = `CASE WHEN (${CONSUMED}) THEN 'Y' ELSE 'N' END`;
const BAR_EXPECTED = `CASE WHEN EXISTS (
  SELECT 1 FROM "APR_DETL" i
   WHERE i.tenant_id=b.tenant_id AND i."CO_CODE"=b."CO_CODE" AND i."LC_CODE"=b."LC_CODE"
     AND i."CO_YEAR"=b."CO_YEAR" AND i."BOOK_NAME"='APR ISU'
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
    const params = [scope.coCode, scope.lcCode ?? '', scope.coYear ?? ''];
    const issues: any[] = await tx.$queryRawUnsafe(
      `SELECT i.row_id::text AS id,i."TAG_NO" AS tag,coalesce(i."ISU_REC",'') AS stored,
              ${ISSUE_EXPECTED} AS expected
         FROM "APR_DETL" i
        WHERE i.tenant_id=current_setting('app.tenant_id',true)
          AND i."CO_CODE"=$1 AND ($2::text='' OR i."LC_CODE"=$2)
          AND ($3::text='' OR i."CO_YEAR"=$3) AND i."BOOK_NAME"='APR ISU'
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
          AND ($3::text='' OR b."CO_YEAR"=$3)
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
    const params = [scope.coCode, scope.lcCode ?? '', scope.coYear ?? ''];
    // The value of every flag the two updates below will change, so the run can be undone (dataRefreshUndo.ts).
    const aprImage: any[] = await tx.$queryRawUnsafe(
      `SELECT i.row_id::text AS id, i."ISU_REC" AS was, ${ISSUE_EXPECTED} AS now
         FROM "APR_DETL" i
        WHERE i.tenant_id=current_setting('app.tenant_id',true)
          AND i."CO_CODE"=$1 AND ($2::text='' OR i."LC_CODE"=$2)
          AND ($3::text='' OR i."CO_YEAR"=$3) AND i."BOOK_NAME"='APR ISU'
          AND coalesce(i."ISU_REC",'')<>${ISSUE_EXPECTED}
        ORDER BY i.row_id`,
      ...params,
    );
    const barImage: any[] = await tx.$queryRawUnsafe(
      `SELECT b.row_id::text AS id, b."APR_ISU" AS was, ${BAR_EXPECTED} AS now
         FROM "BAR_DETL" b
        WHERE b.tenant_id=current_setting('app.tenant_id',true)
          AND b."CO_CODE"=$1 AND ($2::text='' OR b."LC_CODE"=$2)
          AND ($3::text='' OR b."CO_YEAR"=$3)
          AND coalesce(b."APR_ISU",'')<>${BAR_EXPECTED}
        ORDER BY b.row_id`,
      ...params,
    );
    const apr: number = await tx.$executeRawUnsafe(
      `UPDATE "APR_DETL" i SET "ISU_REC"=${ISSUE_EXPECTED}
        WHERE i.tenant_id=current_setting('app.tenant_id',true)
          AND i."CO_CODE"=$1 AND ($2::text='' OR i."LC_CODE"=$2)
          AND ($3::text='' OR i."CO_YEAR"=$3) AND i."BOOK_NAME"='APR ISU'
          AND coalesce(i."ISU_REC",'')<>${ISSUE_EXPECTED}`,
      ...params,
    );
    const bar: number = await tx.$executeRawUnsafe(
      `UPDATE "BAR_DETL" b SET "APR_ISU"=${BAR_EXPECTED}
        WHERE b.tenant_id=current_setting('app.tenant_id',true)
          AND b."CO_CODE"=$1 AND ($2::text='' OR b."LC_CODE"=$2)
          AND ($3::text='' OR b."CO_YEAR"=$3)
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

/**
 * Old Field (`btnFildUpdate2_Click`, `MS_UPDATE.cs:9412-32332`): sorted statement by statement in dataRefreshOldField.ts.
 * It reports that sorting and changes nothing. It does NOT claim the web needs none of the repairs: the statements that
 * correct business data are reported as not yet checked against the web's data.
 */
registerRepair({
  id: 'data-refresh-old-field',
  title: 'Old Field',
  description:
    "Sorts the statements of the desktop's Old Field upgrade by what they do, and says which ones the web already covers and which it has not checked. It changes nothing.",
  desktopSource: 'MS_UPDATE.cs:9412-32332',
  risk: 'danger',
  applyAvailable: false,
  recordPreview: false,
  blockedReason: blocked.oldField,
  completionText: 'Old Field Is Update ok....Please Re open Software',
  tables: ['BOOK_DATA'],
  async preview() {
    const samples = oldFieldSummary();
    return { diffs: [], samples, candidateFingerprint: fingerprint(samples) };
  },
  apply: refuseApply(blocked.oldField),
});
