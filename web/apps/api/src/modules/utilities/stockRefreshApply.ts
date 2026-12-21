import { createHash } from 'node:crypto';
import type { Tx } from '@datacare/db';
import { formatDesktopDate } from '@datacare/core';
import { assertPeriodOpen } from '../posting/posting.js';
import { executeBound, queryBound, quoteIdent } from '../security/sql.js';
import {
  diff,
  registerRepair,
  registerUndoAdapter,
  RepairError,
  type RepairScope,
  type RepairTableDiff,
} from './dataRepair.js';
import {
  areaSourceTables,
  buildAreaRowsTx,
  checkStockAreaTx,
  completeStockScope,
  keyTable,
  STOCK_TARGETS,
  stockPageOf,
  stockSettingsTx,
  storedFilterOf,
  TARGET_COLUMNS,
  yearOpensTx,
  type CompleteScope,
  type StockVoucherCheck,
} from './stockRefresh.js';
import { correctedColumnsOf, correctedSourceTx } from './stockRefreshCorrections.js';
import { STOCK_AREAS, type StockArea, type StockTarget } from './stockRefreshSpecs.js';
import { stockSampleOf } from './stockRefreshWords.js';

/**
 * Data Refresh > Stock, the APPLY (WP-D5, G47). The desktop's Stock button (`btnStock_Click`, `MS_UPDATE.cs:2671-3047`)
 * corrects the voucher lines (`:2680-2898`), deletes MAIN_STOCK, LOT_DETL, DM_DATA and DM_KR_DATA of the year and
 * rebuilds them through the `Ac_Stock` builders, all in one press. The web does not copy the wipe (owner decision
 * 2026-11-27, docs/handbook/web/data-refresh.md): one operation per area of the check (`data-refresh-stock-<area>`)
 * rebuilds only the vouchers whose rows differ from what the builders write, in the framework's one transaction, with
 * the run recorded and the replaced rows kept so the run can be undone (`dataRefreshUndo.ts` style, below).
 *
 * For each voucher listed `differs`, `missing` or `minor` the apply, exactly as the desktop's button would leave it:
 *  1. writes back to the voucher's own source lines the corrections the desktop makes first (`MS_UPDATE.cs:2695-2896`,
 *     the `applied` rows of `stockRefreshCorrections.ts`), all of them before any stock row is touched, because two of
 *     the corrections read the stored stock rows (`:2771-2785`);
 *  2. deletes the voucher's stored rows of the area in MAIN_STOCK, DM_DATA and LOT_DETL and inserts the rows the
 *     desktop's builders write (the check's own SELECTs, `stockRefreshSpecs.ts` and `stockRefreshDerivedSpecs.ts`), with
 *     exactly the columns of the desktop's INSERT: a column it leaves out takes the table's default, as on the desktop.
 *
 * Never changed (each a recorded adaptation): a `match` voucher, an `unverified` one (the desktop's result is not
 * settled by the stored rows), and `orphan` stock rows with no voucher line (the desktop's wipe would drop them; the web
 * lists them and never deletes). A voucher in a locked period refuses the whole apply. DM_KR_DATA is filled only by
 * karigar builders, which no Lite voucher type reaches (`stockRefreshCoverage.ts`), so the web has nothing to rebuild there.
 *
 * Apply is on only for the areas listed in `STOCK_REFRESH_VERIFIED`, per owner decision D11: an area is listed after its
 * fixtures check clean (stockRefreshAreasSuite, stockRefreshLiteSuite, this file's suite) AND a replay of the real year
 * shows no `differs`. The replay needs the owner's desktop database on the Windows machine; every area not listed
 * previews and refuses apply.
 */

/**
 * Areas whose apply is on (D11): each checks clean on the fixtures and showed no `differs` on the owner's real years
 * (Windows lab, read-only copies of the 2024-25 and 2025-26 desktop databases, rounds of 20 Dec 2026 on main 853daa9e
 * and ad98fa0c; aggregates in orchestration/compare/findings/WIN2-VERIFY-2.md R1 and WIN2-VERIFY-3.md R2):
 * wholesale (2024-25: 15 vouchers, 2025-26: 2), purchase (51 vouchers / 77 stock rows, 1), sales-order (37, none);
 * their only differences were empty-value defaults (`minor`). Not listed yet: sales (every 2024-25 voucher `differs`,
 * older desktop SR_NO numbering), tag-opening and item-opening (`differs` in 2024-25), sales-return and tag-cancel (one
 * real voucher each), order-cancel, purchase-return and approval (no real vouchers).
 */
export const STOCK_REFRESH_VERIFIED: ReadonlySet<string> = new Set<string>([
  'wholesale',
  'purchase',
  'sales-order',
]);

/** The statuses an apply rebuilds. */
const REBUILT: ReadonlySet<string> = new Set(['differs', 'missing', 'minor']);

export const stockOperationId = (area: string) => `data-refresh-stock-${area}`;

const sha = (value: unknown): string =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex');

type Row = Record<string, unknown>;

/** A voucher's stored rows of the area in one target table, $5 the area's filter value, $6/$7 book and voucher. */
async function voucherRowsTx(
  tx: Tx,
  area: StockArea,
  table: StockTarget,
  scope: CompleteScope,
  v: { coBook: string; vchNo: string },
  lock = false,
): Promise<Row[]> {
  const filter = storedFilterOf(area, table);
  if (!filter) return [];
  const rows = await queryBound<{ r: Row }>(
    tx,
    `SELECT to_jsonb(t) AS r FROM ${quoteIdent(table)} t
      WHERE t.tenant_id=$1 AND t."CO_CODE"=$2 AND t."LC_CODE"=$3 AND t."CO_YEAR"=$4 AND ${filter.where}
        AND btrim(t."CO_BOOK")=$6 AND btrim(t."VCH_NO")=$7
      ORDER BY to_jsonb(t)::text${lock ? ' FOR UPDATE' : ''}`,
    [scope.tenantId, scope.coCode, scope.lcCode, scope.coYear, filter.param, v.coBook, v.vchNo],
  );
  return rows.map((row) => row.r);
}

async function deleteVoucherRowsTx(
  tx: Tx,
  area: StockArea,
  table: StockTarget,
  scope: CompleteScope,
  v: { coBook: string; vchNo: string },
): Promise<number> {
  const filter = storedFilterOf(area, table);
  if (!filter) return 0;
  return executeBound(
    tx,
    `DELETE FROM ${quoteIdent(table)} t
      WHERE t.tenant_id=$1 AND t."CO_CODE"=$2 AND t."LC_CODE"=$3 AND t."CO_YEAR"=$4 AND ${filter.where}
        AND btrim(t."CO_BOOK")=$6 AND btrim(t."VCH_NO")=$7`,
    [scope.tenantId, scope.coCode, scope.lcCode, scope.coYear, filter.param, v.coBook, v.vchNo],
  );
}

/** Insert one built row with the columns of the desktop's INSERT only; every other column takes its default. */
async function insertBuiltRowTx(tx: Tx, tenantId: string, row: Row): Promise<void> {
  const table = (row.__table as StockTarget) ?? 'MAIN_STOCK';
  if (!STOCK_TARGETS.includes(table)) throw new Error(`${table} is not a stock table`);
  const columns = TARGET_COLUMNS[table].filter((c) => c in row);
  const values = Object.fromEntries(columns.map((c) => [c, row[c]]));
  const list = columns.map(quoteIdent).join(',');
  await executeBound(
    tx,
    `INSERT INTO ${quoteIdent(table)}(tenant_id,${list})
     SELECT $1,${columns.map((c) => `r.${quoteIdent(c)}`).join(',')}
       FROM jsonb_populate_record(NULL::${quoteIdent(table)}, $2::jsonb) r`,
    [tenantId, JSON.stringify(values)],
  );
}

/** Restore whole rows as they were stored (row id included). */
async function insertStoredRowsTx(tx: Tx, table: StockTarget, rows: Row[]): Promise<void> {
  if (!rows.length) return;
  await executeBound(
    tx,
    `INSERT INTO ${quoteIdent(table)} SELECT * FROM jsonb_populate_recordset(NULL::${quoteIdent(table)}, $1::jsonb)`,
    [JSON.stringify(rows)],
  );
}

/** The value one corrected line had before the apply and the value the apply wrote, by column. */
export interface LineImage {
  table: string;
  id: string;
  was: Record<string, unknown>;
  now: Record<string, unknown>;
}

/** What an applied stock run keeps so it can be undone. */
export interface StockBefore {
  kind: 'stock';
  area: string;
  vouchers: Array<{ coBook: string; vchNo: string; rows: Partial<Record<StockTarget, Row[]>> }>;
  lines: LineImage[];
}

const voucherWhere = (alias: string) =>
  `${alias}.tenant_id=$1 AND ${alias}."CO_CODE"=$2 AND ${alias}."LC_CODE"=$3 AND ${alias}."CO_YEAR"=$4
   AND btrim(${alias}."CO_BOOK")=$5 AND btrim(${alias}."VCH_NO")=$6`;

/**
 * Step 1: the desktop's corrections written to the voucher's own lines. Returns the image of every line it changed.
 * The corrected value is read from the same sub-select the check builds from (`correctedSourceTx`), so what is written
 * is what the built rows were computed from.
 */
async function writeCorrectionsTx(
  tx: Tx,
  table: string,
  scope: CompleteScope,
  settings: Awaited<ReturnType<typeof stockSettingsTx>>,
  v: { coBook: string; vchNo: string },
): Promise<LineImage[]> {
  const columns = correctedColumnsOf(table, settings);
  if (!columns.length) return [];
  const corrected = await correctedSourceTx(tx, table, settings);
  const pick = (alias: string) =>
    `jsonb_build_object(${columns.map((c) => `'${c}',${alias}.${quoteIdent(c)}`).join(',')})`;
  const differs = columns
    .map((c) => `t.${quoteIdent(c)} IS DISTINCT FROM c.${quoteIdent(c)}`)
    .join(' OR ');
  const params = [scope.tenantId, scope.coCode, scope.lcCode, scope.coYear, v.coBook, v.vchNo];
  const images = await queryBound<{ id: string; was: Row; now: Row }>(
    tx,
    `SELECT t.row_id::text AS id, ${pick('t')} AS was, ${pick('c')} AS now
       FROM ${quoteIdent(table)} t JOIN ${corrected} c ON c.row_id=t.row_id
      WHERE ${voucherWhere('t')} AND (${differs})
      ORDER BY t.row_id FOR UPDATE OF t`,
    params,
  );
  if (!images.length) return [];
  await executeBound(
    tx,
    `UPDATE ${quoteIdent(table)} t SET ${columns.map((c) => `${quoteIdent(c)}=c.${quoteIdent(c)}`).join(',')}
       FROM ${corrected} c
      WHERE c.row_id=t.row_id AND ${voucherWhere('t')} AND (${differs})`,
    params,
  );
  return images.map((i) => ({ table, id: i.id, was: i.was, now: i.now }));
}

/**
 * `MS_UPDATE.cs:2771-2785` give a line the tag serial of a STORED out row with serial 0. Deleting such a row of this
 * area changes what those corrections give a line of another voucher; the desktop corrects every line before its wipe,
 * an apply of one area cannot. Rather than guess, the apply is refused and names the line.
 */
async function serialDependentsTx(
  tx: Tx,
  scope: CompleteScope,
  deleted: Row[],
  rebuilt: Set<string>,
): Promise<string[]> {
  const outs = deleted.filter(
    (r) =>
      String(r.ITM_SIGN ?? '') === '-' &&
      Number(r.VCH_SRNO ?? 0) === 0 &&
      String(r.TAG_NO ?? '').trim() !== 'N' &&
      String(r.TAG_NO ?? '').trim() !== '',
  );
  if (!outs.length) return [];
  const found: string[] = [];
  const LINES: Array<[string, boolean]> = [
    ['SL_DETL', true],
    ['BAR_CAN_DETL', true],
    ['RATE_CUT_ISU', true],
    ['APR_DETL', false],
  ];
  for (const out of outs)
    for (const [table, withBook] of LINES) {
      const rows = await queryBound<{ b: string; v: string }>(
        tx,
        `SELECT DISTINCT btrim(l."CO_BOOK") AS b, btrim(l."VCH_NO") AS v FROM ${quoteIdent(table)} l
          WHERE l.tenant_id=$1 AND l."CO_CODE"=$2 AND l."LC_CODE"=$3 AND l."CO_YEAR"=$4
            AND l."TAG_NO"=$5 AND l."ITM_GWT"=$6::numeric
            ${withBook ? `AND rtrim(l."BOOK_NAME")=rtrim($7::text)` : `AND $7::text IS NOT NULL`}`,
        [
          scope.tenantId,
          scope.coCode,
          scope.lcCode,
          scope.coYear,
          out.TAG_NO,
          out.ITM_GWT ?? 0,
          String(out.BOOK_NAME ?? ''),
        ],
      );
      for (const r of rows) if (!rebuilt.has(`${r.b}/${r.v}`)) found.push(`${r.b}/${r.v}`);
    }
  return [...new Set(found)];
}

async function periodOpenTx(tx: Tx, scope: CompleteScope, date: unknown): Promise<void> {
  if (date == null || String(date).trim() === '') return;
  try {
    await assertPeriodOpen(tx, scope.tenantId, {
      ledger: { table: 'MAIN_STOCK', lines: [{ CO_CODE: scope.coCode, VCH_DATE: date }] },
    } as any);
  } catch (error: any) {
    throw new RepairError(
      'period-locked',
      `A voucher of ${formatDesktopDate(date)} lies in a locked period, so the stock was not rebuilt. ${error?.message ?? ''}`.trim(),
    );
  }
}

/** The check of one area, as the preview and the apply both read it. */
async function areaCheckTx(tx: Tx, area: StockArea, repairScope: RepairScope) {
  const scope = completeStockScope(repairScope);
  const settings = await stockSettingsTx(tx, scope);
  const check = await checkStockAreaTx(tx, area, scope, settings, await yearOpensTx(tx, scope));
  return { scope, settings, check };
}

/** Rebuild the area's vouchers that differ, in the caller's transaction. */
export async function applyStockAreaTx(
  tx: Tx,
  area: StockArea,
  repairScope: RepairScope,
): Promise<{ applied: RepairTableDiff[]; beforeRows: StockBefore }> {
  const { scope, settings, check } = await areaCheckTx(tx, area, repairScope);
  const targets = check.vouchers.filter((v) => REBUILT.has(v.status));
  const before: StockBefore = { kind: 'stock', area: area.id, vouchers: [], lines: [] };
  if (!targets.length) return { applied: [], beforeRows: before };
  // The built rows, computed before anything is written (the desktop computes them from the corrected lines).
  const built = await buildAreaRowsTx(tx, area, scope, settings);
  const rebuilt = new Set(targets.map((v) => `${v.coBook}/${v.vchNo}`));

  // Read and lock what is replaced, and refuse before the first write when the apply cannot be the desktop's result.
  const stored = new Map<string, Partial<Record<StockTarget, Row[]>>>();
  for (const v of targets) {
    const rows: Partial<Record<StockTarget, Row[]>> = {};
    for (const table of STOCK_TARGETS)
      rows[table] = await voucherRowsTx(tx, area, table, scope, v, true);
    stored.set(`${v.coBook}/${v.vchNo}`, rows);
    await periodOpenTx(
      tx,
      scope,
      v.vchDate ??
        built.get(`${v.coBook}/${v.vchNo}`)?.[0]?.VCH_DATE ??
        rows.MAIN_STOCK?.[0]?.VCH_DATE,
    );
  }
  const dependents = await serialDependentsTx(
    tx,
    scope,
    [...stored.values()].flatMap((r) => r.MAIN_STOCK ?? []),
    rebuilt,
  );
  if (dependents.length)
    throw new RepairError(
      'depends-on-other-vouchers',
      `Lines of other vouchers take their tag serial from stock rows this repair would replace (${dependents
        .slice(0, 10)
        .join(
          ', ',
        )}), so the desktop's result cannot be reproduced one area at a time. Nothing was changed.`,
    );

  // 1. Every correction first: two of them read the stored stock rows that step 2 replaces.
  const lineCounts = new Map<string, Set<string>>();
  for (const v of targets)
    for (const table of areaSourceTables(area.id)) {
      const images = await writeCorrectionsTx(tx, table, scope, settings, v);
      before.lines.push(...images);
      const ids = lineCounts.get(table) ?? new Set<string>();
      for (const image of images) ids.add(image.id);
      lineCounts.set(table, ids);
    }

  // 2. Replace the voucher's stock, stone and lot rows with the builders' rows.
  for (const v of targets) {
    const key = `${v.coBook}/${v.vchNo}`;
    for (const table of STOCK_TARGETS) await deleteVoucherRowsTx(tx, area, table, scope, v);
    for (const row of built.get(key) ?? []) {
      const { __unsure: _unsure, ...clean } = row;
      await insertBuiltRowTx(tx, scope.tenantId, clean);
    }
    before.vouchers.push({ coBook: v.coBook, vchNo: v.vchNo, rows: stored.get(key) ?? {} });
  }

  const applied = countsOf(targets);
  for (const [table, ids] of lineCounts)
    if (ids.size) applied.push(diff(table, { update: ids.size }));
  return { applied, beforeRows: before };
}

/** The rows the rebuild added, changed and removed, by table, as the preview counted them. */
function countsOf(vouchers: StockVoucherCheck[]): RepairTableDiff[] {
  const out: RepairTableDiff[] = [];
  for (const table of STOCK_TARGETS) {
    const counts = diff(table, {});
    for (const v of vouchers) {
      counts.insert += v.onlyExpected.filter((k) => keyTable(k) === table).length;
      counts.delete += v.onlyStored.filter((k) => keyTable(k) === table).length;
      counts.update += new Set(v.changed.filter((c) => c.table === table).map((c) => c.key)).size;
    }
    if (counts.insert + counts.update + counts.delete) out.push(counts);
  }
  return out;
}

// ---- One operation per area ------------------------------------------------------------------------------------------

for (const area of STOCK_AREAS) {
  const verified = () => STOCK_REFRESH_VERIFIED.has(area.id);
  const blockedReason = `${area.title} stock repair is not available until a check of a real year shows no difference; check only.`;
  registerRepair({
    id: stockOperationId(area.id),
    title: `Stock: ${area.title}`,
    description: `Checks the stock, stone and lot rows of every ${area.title} voucher against the rows the desktop's Stock Refresh builds from the voucher's lines, and rebuilds only the vouchers that differ.`,
    desktopSource: 'MS_UPDATE.cs:2671-3047',
    risk: 'danger',
    get applyAvailable() {
      return verified();
    },
    get blockedReason() {
      return verified() ? undefined : blockedReason;
    },
    completionText: 'Stock Refresh Process Complete.',
    tables: [...STOCK_TARGETS, ...areaSourceTables(area.id)],
    async preview(tx, scope) {
      const { check } = await areaCheckTx(tx, area, scope);
      return {
        diffs: check.diffs,
        samples: check.vouchers
          .filter((v) => v.status !== 'match')
          .slice(0, 50)
          .map((v) => stockSampleOf(check, v)),
        candidateFingerprint: check.fingerprint,
        detail: stockPageOf(check, { limit: 20 }),
      };
    },
    async apply(tx, scope) {
      if (!verified()) throw new RepairError('preview-only', blockedReason);
      return applyStockAreaTx(tx, area, scope);
    },
  });
}

/** The stock areas as repair operations, in screen order. */
export const stockRepairAreas = (): Array<{
  id: string;
  title: string;
  operationId: string;
  verified: boolean;
}> =>
  STOCK_AREAS.map((a) => ({
    id: a.id,
    title: a.title,
    operationId: stockOperationId(a.id),
    verified: STOCK_REFRESH_VERIFIED.has(a.id),
  }));

// ---- Undo ------------------------------------------------------------------------------------------------------------

const isStockBefore = (value: unknown): value is StockBefore =>
  typeof value === 'object' && value !== null && (value as StockBefore).kind === 'stock';

registerUndoAdapter({
  handles: (operationId) => operationId.startsWith('data-refresh-stock-'),
  async capture(tx, repairScope, beforeRows) {
    if (!isStockBefore(beforeRows)) return null;
    const area = STOCK_AREAS.find((a) => a.id === beforeRows.area);
    if (!area) return null;
    const scope = completeStockScope(repairScope);
    const marks: Array<{ coBook: string; vchNo: string; hash: string }> = [];
    for (const v of beforeRows.vouchers) {
      const rows: Row[][] = [];
      for (const table of STOCK_TARGETS) rows.push(await voucherRowsTx(tx, area, table, scope, v));
      marks.push({ coBook: v.coBook, vchNo: v.vchNo, hash: sha(rows) });
    }
    return { kind: 'stock', marks };
  },
  async restore(tx, repairScope, run) {
    const before = run.beforeRows;
    const area = isStockBefore(before) ? STOCK_AREAS.find((a) => a.id === before.area) : undefined;
    if (!isStockBefore(before) || !area)
      throw new RepairError(
        'not-undoable',
        'The record of this run is not in a form that can be undone.',
      );
    const scope = completeStockScope(repairScope);
    const marks =
      (run.afterMarks as { marks?: Array<{ coBook: string; vchNo: string; hash: string }> })
        ?.marks ?? [];
    // The stock rows the repair wrote must still be exactly what it wrote.
    const changed: string[] = [];
    for (const v of before.vouchers) {
      const mark = marks.find((m) => m.coBook === v.coBook && m.vchNo === v.vchNo);
      const rows: Row[][] = [];
      for (const table of STOCK_TARGETS)
        rows.push(await voucherRowsTx(tx, area, table, scope, v, true));
      if (!mark || sha(rows) !== mark.hash) changed.push(`${v.coBook}/${v.vchNo}`);
    }
    // And each corrected line must still hold the value the repair wrote.
    for (const line of before.lines) {
      const allowed = new Set(
        correctedColumnsOf(line.table, {
          stockView: 'NEW',
          slTagWtDiff: false,
          oldGoldType: '',
          companyTypes: [],
        }),
      );
      const columns = Object.keys(line.now);
      if (!areaSourceTables(area.id).includes(line.table) || columns.some((c) => !allowed.has(c)))
        throw new RepairError(
          'not-undoable',
          'The record of this run is not in a form that can be undone.',
        );
      const now = await queryBound<{ v: Row }>(
        tx,
        `SELECT jsonb_build_object(${columns.map((c) => `'${c}',t.${quoteIdent(c)}`).join(',')}) AS v
           FROM ${quoteIdent(line.table)} t WHERE t.tenant_id=$1 AND t.row_id=$2::bigint FOR UPDATE`,
        [scope.tenantId, line.id],
      );
      if (!now[0] || sha(now[0].v) !== sha(line.now)) changed.push(`${line.table} line ${line.id}`);
    }
    if (changed.length)
      throw new RepairError(
        'changed-since',
        `These vouchers were changed after the repair, so it cannot be undone: ${changed.slice(0, 10).join(', ')}${changed.length > 10 ? ` and ${changed.length - 10} more` : ''}.`,
      );
    const counts = new Map<string, RepairTableDiff>();
    const count = (table: string) => {
      const d = counts.get(table) ?? diff(table, {});
      counts.set(table, d);
      return d;
    };
    for (const v of before.vouchers) {
      const date = v.rows.MAIN_STOCK?.[0]?.VCH_DATE;
      await periodOpenTx(tx, scope, date);
      for (const table of STOCK_TARGETS) {
        const removed = await deleteVoucherRowsTx(tx, area, table, scope, v);
        const rows = v.rows[table] ?? [];
        await insertStoredRowsTx(tx, table, rows);
        if (removed || rows.length) {
          count(table).delete += removed;
          count(table).insert += rows.length;
        }
      }
    }
    for (const line of before.lines) {
      const columns = Object.keys(line.was);
      await executeBound(
        tx,
        `UPDATE ${quoteIdent(line.table)} t SET ${columns.map((c) => `${quoteIdent(c)}=r.${quoteIdent(c)}`).join(',')}
           FROM jsonb_populate_record(NULL::${quoteIdent(line.table)}, $3::jsonb) r
          WHERE t.tenant_id=$1 AND t.row_id=$2::bigint`,
        [scope.tenantId, line.id, JSON.stringify(line.was)],
      );
      count(line.table).update += 1;
    }
    return [...counts.values()];
  },
});
