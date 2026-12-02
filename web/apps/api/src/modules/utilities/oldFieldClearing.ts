import { createHash } from 'node:crypto';
import type { Tx } from '@datacare/db';
import { executeBound, queryBound } from '../security/sql.js';
import {
  diff,
  registerRepair,
  registerUndoAdapter,
  RepairError,
  type RepairScope,
} from './dataRepair.js';

/**
 * The empty clearing dates of cash and bank voucher lines, filled from the Old Field panel (WP-D3F, G109 item 5).
 *
 * The desktop's Old Field gives every cash and bank line with no clearing date its voucher date
 * (`MS_UPDATE.cs:21551`, `UPDATE CASH_DATA SET CLR_DATE = VCH_DATE WHERE CLR_DATE Is NULL`), and its Account button does
 * the same before it rebuilds the ledger (`MS_UPDATE.cs:2336`). Cash Received writes the voucher date itself when the
 * clearing cell is empty (`TR_CASH.cs:3022-3029`), but Bill Wise Rec saves its receipt with none
 * (`TR_BILL_TO.cs:4775-4802`) and so does the web's Multi-Party Receipt when the cell is left empty, so such lines exist.
 *
 * It fills only the session's company, location and year (the desktop has no filter), and keeps each line it changed (the
 * row, and the date it was given), so an undo puts back the empty dates, and is refused if any of those lines changed
 * since.
 */

export const CLEARING_DATE_ID = 'data-refresh-clearing-date';

const WHERE = `t.tenant_id=current_setting('app.tenant_id',true) AND t."CO_CODE"=$1
  AND ($2::text='' OR t."LC_CODE"=$2) AND ($3::text='' OR t."CO_YEAR"=$3)
  AND t."CLR_DATE" IS NULL AND t."VCH_DATE" IS NOT NULL`;
const params = (scope: RepairScope) => [scope.coCode, scope.lcCode ?? '', scope.coYear ?? ''];

interface Line {
  id: string;
  now: string;
}
interface ClearingImage {
  kind: 'clearing-dates';
  rows: Line[];
}

const SELECT = `SELECT t.row_id::text AS id, t."VCH_DATE"::date::text AS now FROM "CASH_DATA" t WHERE ${WHERE}
  ORDER BY t.row_id`;

registerRepair({
  id: CLEARING_DATE_ID,
  title: 'Clearing dates',
  description:
    'Gives each cash and bank voucher line that has no clearing date its voucher date, as the desktop does. Undo puts the empty dates back.',
  desktopSource: 'MS_UPDATE.cs:21551-21551',
  risk: 'medium',
  applyAvailable: true,
  completionText: 'Old Field Is Update ok....Please Re open Software',
  tables: ['CASH_DATA'],
  async preview(tx: Tx, scope) {
    const rows = await queryBound<Line>(tx, SELECT, params(scope));
    return {
      diffs: rows.length ? [diff('CASH_DATA', { update: rows.length })] : [],
      samples: rows.length
        ? [
            `${rows.length} cash and bank voucher line(s) have no clearing date. Each gets its voucher date, as the desktop does.`,
          ]
        : [],
      candidateFingerprint: createHash('sha256').update(JSON.stringify(rows)).digest('hex'),
    };
  },
  async apply(tx: Tx, scope) {
    const rows = await queryBound<Line>(tx, `${SELECT} FOR UPDATE OF t`, params(scope));
    if (!rows.length) return [];
    const n = await executeBound(
      tx,
      `UPDATE "CASH_DATA" t SET "CLR_DATE"=t."VCH_DATE"
        WHERE t.row_id = ANY($4::bigint[]) AND t."CLR_DATE" IS NULL AND ${WHERE}`,
      [...params(scope), rows.map((r) => r.id)],
    );
    const image: ClearingImage = { kind: 'clearing-dates', rows };
    return { applied: [diff('CASH_DATA', { update: n })], beforeRows: [image] };
  },
});

registerUndoAdapter({
  handles: (operationId) => operationId === CLEARING_DATE_ID,
  async capture() {
    return { kind: 'clearing-dates' };
  },
  async restore(tx: Tx, _scope, run) {
    const images = (Array.isArray(run.beforeRows) ? run.beforeRows : []) as ClearingImage[];
    if (images.some((image) => image?.kind !== 'clearing-dates'))
      throw new RepairError(
        'not-undoable',
        'The record of this run is not in a form that can be undone.',
      );
    const lines = images.flatMap((image) => image.rows);
    // Only a line that still holds the date the repair wrote goes back to empty; any other changed since.
    const restored = lines.length
      ? await executeBound(
          tx,
          `UPDATE "CASH_DATA" t SET "CLR_DATE"=NULL
             FROM (SELECT unnest($1::bigint[]) AS id, unnest($2::date[]) AS now) x
            WHERE t.tenant_id=current_setting('app.tenant_id',true) AND t.row_id=x.id
              AND t."CLR_DATE" IS NOT DISTINCT FROM x.now`,
          [lines.map((l) => l.id), lines.map((l) => l.now)],
        )
      : 0;
    if (restored !== lines.length)
      throw new RepairError(
        'changed-since',
        `${lines.length - restored} line(s) were changed after the repair, so it cannot be undone.`,
      );
    return lines.length ? [diff('CASH_DATA', { update: restored })] : [];
  },
});
