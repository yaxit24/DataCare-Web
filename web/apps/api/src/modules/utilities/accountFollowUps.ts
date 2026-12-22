import { createHash } from 'node:crypto';
import type { Tx } from '@datacare/db';
import { executeBound, queryBound } from '../security/sql.js';
import { FAMILY_HEADER_TABLE } from '../shared/saveGuards.js';
import {
  diff,
  registerRepair,
  registerUndoAdapter,
  RepairError,
  type RepairScope,
} from './dataRepair.js';

/**
 * Two steps of the desktop's Account button that stand beside the posting families, each with undo: the books without a
 * data type (MS_UPDATE.cs:2347-2348) and the remarks of the vouchers (MS_UPDATE.cs:2354-2379, Ac_Tax.Vch_Remark
 * Ac_Tax.cs:534-760). The third such step, the empty clearing dates (:2349), is oldFieldClearing.ts.
 */

const fingerprint = (value: unknown): string =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex');
const notUndoable = () =>
  new RepairError('not-undoable', 'The record of this run is not in a form that can be undone.');
const changedSince = (n: number) =>
  new RepairError(
    'changed-since',
    `${n} row(s) were changed after the repair, so it cannot be undone.`,
  );

// ---- Books without a data type --------------------------------------------------------------------------------------

export const BOOK_TYPE_ID = 'data-refresh-book-type';
const BOOK_TABLES = ['BOOK_DATA', 'BOOK_DETL'] as const;

interface BookRow {
  id: string;
  was: string | null;
}
interface BookTypeImage {
  kind: 'book-type';
  table: (typeof BOOK_TABLES)[number];
  rows: BookRow[];
}
/** The desktop reaches every company of the database; the web keeps to the session's. */
const bookRows = (tx: Tx, table: string, scope: RepairScope, lock = '') =>
  queryBound<BookRow>(
    tx,
    `SELECT t.row_id::text AS id, t."DATA_TYPE" AS was FROM "${table}" t
      WHERE t.tenant_id=current_setting('app.tenant_id',true) AND t."CO_CODE"=$1
        AND coalesce(btrim(t."DATA_TYPE"),'')='' ORDER BY t.row_id ${lock}`,
    [scope.coCode],
  );

registerRepair({
  id: BOOK_TYPE_ID,
  title: 'Book types',
  description:
    'Gives each book, and each account of a book, that has no data type the type A, as the desktop does before it posts the accounts again. Undo puts the empty types back.',
  desktopSource: 'MS_UPDATE.cs:2347-2348',
  risk: 'medium',
  applyAvailable: true,
  completionText: 'Account Refersh Process Complete.',
  tables: [...BOOK_TABLES],
  async preview(tx: Tx, scope) {
    const found = [];
    for (const table of BOOK_TABLES) found.push({ table, rows: await bookRows(tx, table, scope) });
    const hit = found.filter((f) => f.rows.length);
    return {
      diffs: hit.map((f) => diff(f.table, { update: f.rows.length })),
      samples: hit.map(
        (f) =>
          `${f.rows.length} ${f.table === 'BOOK_DATA' ? 'book(s)' : 'account row(s) of books'} have no data type. Each gets A.`,
      ),
      candidateFingerprint: fingerprint(found),
    };
  },
  async apply(tx: Tx, scope) {
    const applied = [];
    const beforeRows: BookTypeImage[] = [];
    for (const table of BOOK_TABLES) {
      const rows = await bookRows(tx, table, scope, 'FOR UPDATE OF t');
      if (!rows.length) continue;
      const n = await executeBound(
        tx,
        `UPDATE "${table}" t SET "DATA_TYPE"='A'
          WHERE t.tenant_id=current_setting('app.tenant_id',true) AND t.row_id = ANY($1::bigint[])`,
        [rows.map((r) => r.id)],
      );
      applied.push(diff(table, { update: n }));
      beforeRows.push({ kind: 'book-type', table, rows });
    }
    return { applied, beforeRows };
  },
});

registerUndoAdapter({
  handles: (operationId) => operationId === BOOK_TYPE_ID,
  async capture() {
    return { kind: 'book-type' };
  },
  async restore(tx: Tx, _scope, run) {
    const images = (Array.isArray(run.beforeRows) ? run.beforeRows : []) as BookTypeImage[];
    const restored = [];
    for (const image of images) {
      if (image?.kind !== 'book-type' || !BOOK_TABLES.includes(image.table)) throw notUndoable();
      const n = await executeBound(
        tx,
        `UPDATE "${image.table}" t SET "DATA_TYPE"=x.was
           FROM (SELECT unnest($1::bigint[]) AS id, unnest($2::text[]) AS was) x
          WHERE t.tenant_id=current_setting('app.tenant_id',true) AND t.row_id=x.id AND t."DATA_TYPE"='A'`,
        [image.rows.map((r) => r.id), image.rows.map((r) => r.was)],
      );
      if (n !== image.rows.length) throw changedSince(image.rows.length - n);
      restored.push(diff(image.table, { update: n }));
    }
    return restored;
  },
});

// ---- Voucher remarks --------------------------------------------------------------------------------------------------

export const REMARKS_ID = 'data-refresh-remarks';

/** Vch_Remark by the table of the book, for the tables of the Lite menus: one row of the header, or one per line. */
const HEADER_TABLES = ['SL_DATA', 'SL_ORD_DATA', 'PR_DATA', 'RATE_CUT_DATA', 'APR_DATA'] as const;
const LINE_TABLES = ['CASH_DATA', 'CONTRA_DATA', 'SL_ORD_ADJ'] as const;

interface RemarkRow {
  book: string;
  vch: string;
  sr: number;
  date: string | null;
  ac: string | null;
  name: string | null;
  main: string | null;
  remark: string | null;
}
interface RemarkChange {
  was: RemarkRow | null;
  now: RemarkRow;
}
interface RemarksImage {
  kind: 'remarks';
  changes: RemarkChange[];
}

const ROW_COLUMNS = `r."CO_BOOK" AS book, r."VCH_NO" AS vch, r."SR_NO"::float AS sr, r."VCH_DATE"::date::text AS date,
  r."AC_CODE" AS ac, r."AC_NAME" AS name, r."MAIN_BOOK" AS main, r."VCH_REMARK" AS remark`;
const REMARK_KEY = `r.tenant_id=current_setting('app.tenant_id',true) AND r."CO_CODE"=$1 AND r."LC_CODE"=$2 AND r."CO_YEAR"=$3`;

/** The books of the year with the table each writes to, the blank ones by their family (saveGuards.ts). */
async function remarkBooksTx(tx: Tx, scope: RepairScope): Promise<Map<string, string[]>> {
  const rows = await queryBound<{ book: string; tbl: string; main: string }>(
    tx,
    `SELECT DISTINCT "CO_BOOK" AS book, upper(btrim(coalesce("BOOK_TBL_NAME",''))) AS tbl,
            upper(btrim(coalesce("MAIN_BOOK",''))) AS main
       FROM "BOOK_DATA" WHERE tenant_id=current_setting('app.tenant_id',true)
        AND "CO_CODE"=$1 AND "LC_CODE"=$2 AND "CUR_USE"='Y' ORDER BY 1`,
    [scope.coCode, scope.lcCode],
  );
  const books = new Map<string, string[]>();
  for (const row of rows) {
    const table = row.tbl || FAMILY_HEADER_TABLE[row.main] || '';
    books.set(table, [...(books.get(table) ?? []), row.book]);
  }
  return books;
}

/** What Vch_Remark writes for every voucher of the year. */
async function expectedTx(tx: Tx, scope: RepairScope): Promise<RemarkRow[]> {
  const books = await remarkBooksTx(tx, scope);
  const out: RemarkRow[] = [];
  for (const table of [...HEADER_TABLES, ...LINE_TABLES]) {
    const of = books.get(table);
    if (!of?.length) continue;
    const line = (LINE_TABLES as readonly string[]).includes(table);
    const text = line ? 'v."IT_DESC"' : 'v."VCH_DESC"';
    const serial = line ? 'v."SR_NO"' : '0::float';
    out.push(
      ...(await queryBound<RemarkRow>(
        tx,
        `SELECT DISTINCT ON (v."CO_BOOK", v."VCH_NO", ${serial})
                v."CO_BOOK" AS book, v."VCH_NO" AS vch, ${serial}::float AS sr, v."VCH_DATE"::date::text AS date,
                btrim(v."AC_CODE") AS ac,
                left((SELECT m."AC_NAME" FROM "AC_MAST" m
                       WHERE m.tenant_id=v.tenant_id AND m."CO_CODE"=v."CO_CODE" AND m."AC_CODE"=btrim(v."AC_CODE")
                       ORDER BY m.row_id LIMIT 1),50) AS name,
                (SELECT b."MAIN_BOOK" FROM "BOOK_DATA" b
                  WHERE b.tenant_id=v.tenant_id AND b."CO_CODE"=v."CO_CODE" AND b."LC_CODE"=v."LC_CODE"
                    AND b."CO_BOOK"=v."CO_BOOK" ORDER BY b.row_id LIMIT 1) AS main,
                left(btrim(${text}),250) AS remark
           FROM "${table}" v
          WHERE v.tenant_id=current_setting('app.tenant_id',true) AND v."CO_CODE"=$1 AND v."LC_CODE"=$2
            AND v."CO_YEAR"=$3 AND v."CO_BOOK" = ANY($4::text[]) AND coalesce(v."VCH_NO",'')<>''
            AND ${serial} IS NOT NULL AND btrim(coalesce(${text},''))<>''
          ORDER BY v."CO_BOOK", v."VCH_NO", ${serial}`,
        [scope.coCode, scope.lcCode, scope.coYear, of],
      )),
    );
  }
  return out;
}

const keyOf = (r: RemarkRow) => `${r.book}|${r.vch.trim()}|${r.sr}`;
const same = (a: RemarkRow, b: RemarkRow) =>
  (a.remark ?? '').trim() === (b.remark ?? '').trim() &&
  a.date === b.date &&
  (a.ac ?? '').trim() === (b.ac ?? '').trim();

async function remarkChangesTx(tx: Tx, scope: RepairScope, lock = '') {
  if (!scope.lcCode || !scope.coYear)
    throw new RepairError('invalid', 'Select the company, location and year first.');
  const expected = await expectedTx(tx, scope);
  const stored = await queryBound<RemarkRow>(
    tx,
    `SELECT ${ROW_COLUMNS} FROM "REMARK_DATA" r WHERE ${REMARK_KEY} ORDER BY 1,2,3 ${lock}`,
    [scope.coCode, scope.lcCode, scope.coYear],
  );
  const byKey = new Map(stored.map((r) => [keyOf(r), r]));
  const changes: RemarkChange[] = [];
  for (const now of expected) {
    const was = byKey.get(keyOf(now)) ?? null;
    // The stored number keeps its spelling, so an update finds its row.
    if (!was || !same(was, now)) changes.push({ was, now: was ? { ...now, vch: was.vch } : now });
  }
  return changes;
}

const VALUES = `"VCH_DATE"=$7::date,"AC_CODE"=$8,"AC_NAME"=$9,"MAIN_BOOK"=$10,"VCH_REMARK"=$11`;
const ROW_KEY = `${REMARK_KEY} AND r."CO_BOOK"=$4 AND r."VCH_NO"=$5 AND r."SR_NO"=$6::float`;
const keyParams = (scope: RepairScope, r: RemarkRow) => [
  scope.coCode,
  scope.lcCode,
  scope.coYear,
  r.book,
  r.vch,
  r.sr,
];
const valueParams = (r: RemarkRow) => [r.date, r.ac, r.name, r.main, r.remark];
const updateTx = (tx: Tx, scope: RepairScope, r: RemarkRow) =>
  executeBound(tx, `UPDATE "REMARK_DATA" r SET ${VALUES} WHERE ${ROW_KEY}`, [
    ...keyParams(scope, r),
    ...valueParams(r),
  ]);

registerRepair({
  id: REMARKS_ID,
  title: 'Voucher remarks',
  description:
    'Writes the remark of each voucher of the year again where the ledger shows none or another one. Undo puts the earlier remarks back.',
  desktopSource: 'MS_UPDATE.cs:2354-2379, Ac_Tax.cs:534-760',
  risk: 'medium',
  applyAvailable: true,
  completionText: 'Account Refersh Process Complete.',
  tables: ['REMARK_DATA'],
  async preview(tx: Tx, scope) {
    const changes = await remarkChangesTx(tx, scope);
    const missing = changes.filter((c) => !c.was).length;
    return {
      diffs: changes.length
        ? [diff('REMARK_DATA', { insert: missing, update: changes.length - missing })]
        : [],
      samples: changes
        .slice(0, 20)
        .map((c) =>
          c.was
            ? `Voucher ${c.now.book}/${c.now.vch}: the ledger shows another remark, date or party than the voucher has.`
            : `Voucher ${c.now.book}/${c.now.vch}: the ledger shows no remark, the voucher has one.`,
        ),
      candidateFingerprint: fingerprint(changes),
    };
  },
  async apply(tx: Tx, scope) {
    const changes = await remarkChangesTx(tx, scope, 'FOR UPDATE OF r');
    if (!changes.length) return [];
    let inserted = 0;
    let updated = 0;
    for (const { was, now } of changes) {
      if (was) updated += await updateTx(tx, scope, now);
      else
        inserted += await executeBound(
          tx,
          `INSERT INTO "REMARK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","AC_CODE","AC_NAME","MAIN_BOOK","VCH_REMARK")
           VALUES (current_setting('app.tenant_id',true),$1,$2,$3,$4,$5,$6::float,$7::date,$8,$9,$10,$11)`,
          [...keyParams(scope, now), ...valueParams(now)],
        );
    }
    const image: RemarksImage = { kind: 'remarks', changes };
    return {
      applied: [diff('REMARK_DATA', { insert: inserted, update: updated })],
      beforeRows: [image],
    };
  },
});

registerUndoAdapter({
  handles: (operationId) => operationId === REMARKS_ID,
  async capture() {
    return { kind: 'remarks' };
  },
  async restore(tx: Tx, scope, run) {
    const images = (Array.isArray(run.beforeRows) ? run.beforeRows : []) as RemarksImage[];
    if (images.some((image) => image?.kind !== 'remarks')) throw notUndoable();
    let removed = 0;
    let updated = 0;
    for (const { was, now } of images.flatMap((image) => image.changes)) {
      const [current] = await queryBound<RemarkRow>(
        tx,
        `SELECT ${ROW_COLUMNS} FROM "REMARK_DATA" r WHERE ${ROW_KEY} FOR UPDATE OF r`,
        keyParams(scope, now),
      );
      // Only a remark that is still the one the repair wrote goes back.
      if (!current || JSON.stringify(valueParams(current)) !== JSON.stringify(valueParams(now)))
        throw changedSince(1);
      if (was) updated += await updateTx(tx, scope, was);
      else
        removed += await executeBound(
          tx,
          `DELETE FROM "REMARK_DATA" r WHERE ${ROW_KEY}`,
          keyParams(scope, now),
        );
    }
    return removed + updated ? [diff('REMARK_DATA', { delete: removed, update: updated })] : [];
  },
});
