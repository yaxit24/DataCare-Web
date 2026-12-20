import { createHash } from 'node:crypto';
import type { Tx } from '@datacare/db';
import { queryBound } from '../security/sql.js';
import { diff, registerRepair, RepairError, type RepairTableDiff } from './dataRepair.js';
import { checkStockTx, stockPageOf } from './stockRefresh.js';
import { stockSampleOf } from './stockRefreshWords.js';
import { stockCoverage, type StockCoverage } from './stockRefreshCoverage.js';

/**
 * The Stock action of Data Refresh (`btnStock_Click`, `MS_UPDATE.cs:2671-3047`), a check that never writes.
 *
 * Its opening step lists the tags whose fine weight is missing (`:2680-2698`: the tags with a touch or wastage and a
 * fine of 0 or less, and their sales return lines). The rest of the desktop button corrects the voucher lines, deletes
 * MAIN_STOCK, LOT_DETL, DM_DATA and DM_KR_DATA and rebuilds them from every voucher. The web checks instead
 * (`stockRefresh.ts`): the preview lists, area by area, the vouchers whose stock, stone or lot rows differ from what the
 * desktop's builders would write for them after its corrections, and names the steps it does not check.
 */

const fingerprint = (value: unknown): string =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex');

const BLOCKED =
  'This check of every area only reports differences. To rebuild the stock rows of the vouchers that differ, repair one area at a time below.';

/** The first line of every Stock preview: what the check covers, in the operator's words. */
export function coverageSentence(coverage: StockCoverage): string {
  const { checked, total, notLite } = coverage.builders;
  return `This check reads every step of the desktop's Stock Refresh for the vouchers the Lite edition makes (${checked} of its ${total} steps) and makes the corrections the desktop makes to their lines first. The other ${notLite} steps build voucher types the Lite edition does not make; they are listed below and not checked.`;
}

/** `:2681`: a tag the desktop recomputes the fine weight of (SQL Server NULL rules: a NULL value is not selected). */
const MISSING_FINE = `(b."ITM_TOUCH"+b."ITM_WEST_PRC")<>0 AND b."ITM_FINE"<=0`;
/** `:2686-2692`: net x (touch + wastage) / 100, 0 without a net weight. */
const FINE = `round((CASE WHEN coalesce(b."ITM_NWT",0) <> 0
  THEN b."ITM_NWT" * (b."ITM_TOUCH" + b."ITM_WEST_PRC") / 100.0 ELSE 0 END)::numeric,3)`;

registerRepair({
  id: 'data-refresh-stock',
  title: 'Stock',
  description:
    'Compares the stock, stone and lot rows of the vouchers in twelve areas with the rows the desktop would rebuild from their lines after the corrections it makes first, lists the vouchers that differ and the tags whose fine weight is missing, and names what it does not check. It changes nothing.',
  desktopSource: 'MS_UPDATE.cs:2671-3047',
  risk: 'danger',
  applyAvailable: false,
  recordPreview: false,
  blockedReason: BLOCKED,
  completionText: 'Stock Refresh Process Complete.',
  tables: ['BAR_DETL', 'SL_DETL_RTN', 'MAIN_STOCK', 'DM_DATA', 'LOT_DETL'],
  async preview(tx, scope) {
    const rows = await queryBound<Record<string, any>>(
      tx,
      `SELECT b.row_id::text AS id,b."TAG_NO" AS tag,b."VCH_SRNO" AS serial,
              coalesce(b."ITM_FINE",0)::text AS stored, ${FINE}::text AS expected
         FROM "BAR_DETL" b
        WHERE b.tenant_id=current_setting('app.tenant_id',true)
          AND b."CO_CODE"=$1 AND ($2::text='' OR b."LC_CODE"=$2)
          AND ($3::text='' OR b."CO_YEAR"=$3)
          AND ${MISSING_FINE} AND coalesce(b."ITM_FINE",0)<>${FINE}
        ORDER BY b."TAG_NO",b."VCH_SRNO",b.row_id`,
      [scope.coCode, scope.lcCode ?? '', scope.coYear ?? ''],
    );
    const returns = await queryBound<Record<string, any>>(
      tx,
      `SELECT concat_ws('/',r."CO_YEAR",r."CO_BOOK",r."VCH_NO",r."SR_NO") AS id,
              r."TAG_NO" AS tag,r."VCH_SRNO" AS serial,
              coalesce(r."ITM_FINE",0)::text AS stored,x.expected::text AS expected
         FROM "SL_DETL_RTN" r
         JOIN LATERAL (
           SELECT ${FINE} AS expected
             FROM "BAR_DETL" b
            WHERE b.tenant_id=r.tenant_id AND b."CO_CODE"=$1
              AND ($2::text='' OR b."LC_CODE"=$2) AND ($3::text='' OR b."CO_YEAR"=$3)
              AND b."TAG_NO"=r."TAG_NO" AND b."VCH_SRNO"=r."VCH_SRNO" AND ${MISSING_FINE}
            ORDER BY b.row_id LIMIT 1
         ) x ON true
        WHERE r.tenant_id=current_setting('app.tenant_id',true)
          AND r."CO_CODE"=$1 AND ($2::text='' OR r."LC_CODE"=$2)
          AND ($3::text='' OR r."CO_YEAR"=$3)
          AND coalesce(r."ITM_FINE",0)<>x.expected
        ORDER BY r."TAG_NO",r."VCH_SRNO",r."CO_YEAR",r."CO_BOOK",r."VCH_NO",r."SR_NO"`,
      [scope.coCode, scope.lcCode ?? '', scope.coYear ?? ''],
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
        coverageSentence(coverage),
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
        BLOCKED,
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
  async apply(): Promise<RepairTableDiff[]> {
    throw new RepairError('preview-only', BLOCKED);
  },
});
