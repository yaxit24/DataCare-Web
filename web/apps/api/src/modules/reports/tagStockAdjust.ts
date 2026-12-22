import { withTxBudget, type Tx, type TxBudgetPrisma } from '../shared/txBudget.js';
import { tagIdDiffRows, tagNotInDetailRows, type CheckScope } from './tagStockCheckSql.js';

/**
 * The repairs of the desktop Tag Stock form.
 *
 *   adjustCheck    BtnAdjust_Click (RP_TAG.cs:9746-9857), the button of the difference panel:
 *                  - Tag Less But Tag Id Diff: the voucher line of each listed row takes the tag id the number has in
 *                    stock (:9757-9803).
 *                  - Tag Not In BarDetail: the voucher line of each listed row loses its tag number, TAG_NO = 'N'
 *                    (:9806-9852).
 *   readjustTag    F1 in TagNo after "Re Adjust This Tag..." (:10669-10692): the later '-' movements of one tag take
 *                  the tag id of its entry, on the voucher line and in MAIN_STOCK.
 *
 * WEB-CHANGE (docs/handbook/web/desktop-adaptations.md, "Tag Stock repairs"). The desktop rewrites every listed row, also
 * one that is right or that cannot be decided, and picks a voucher by number without its year. The web changes a row
 * only when it is provably wrong and has one possible answer; every other row stays and is named with the reason:
 *   - an id is replaced only when no '+' movement of the number carries it, and only when exactly one entry of that
 *     number, of the same item and not later than the movement, is still in stock;
 *   - a number is taken off only when neither a tag entry, a live tag nor a '+' movement knows it. The desktop DELETES
 *     the Tag Cancel line instead (:9821-9824), which loses a line of a saved voucher: the web leaves that line;
 *   - MAIN_STOCK is changed with the voucher line (the desktop's F1 does it, its Adjust leaves it to Data Refresh).
 */

/** The voucher line table of a book (BOOK_DATA.BOOK_TBL_NAME, the desktop's `switch`, :9771-9797). */
const LINE_TABLES: Readonly<Record<string, string>> = {
  SL_DATA: 'SL_DETL',
  KR_DATA: 'KR_DETL',
  BAR_CAN_DATA: 'BAR_CAN_DETL',
  RATE_CUT_DATA: 'RATE_CUT_ISU',
  LBR_DATA: 'LBR_ISU_DETL',
  APR_DATA: 'APR_DETL',
};

export type AdjustCheck = 'tag-id-diff' | 'tag-not-in-detail';
export interface AdjustedRow {
  tagNo: string;
  book: string;
  vchNo: string;
  reason?: string;
}
export interface AdjustResult {
  changed: AdjustedRow[];
  left: AdjustedRow[];
}

interface Movement {
  rowId: string;
  tagNo: string;
  id: number;
  sign: string;
  itCode: string;
  date: string;
  year: string;
  book: string;
  vchNo: string;
  table: string | undefined;
}

const text = (v: unknown): string => String(v ?? '').trim();

/** One tag number: the same lock as every voucher that issues it, then its movements, oldest first. */
async function movementsOf(tx: Tx, s: CheckScope, tagNo: string): Promise<Movement[]> {
  await tx.$executeRawUnsafe(
    'SELECT pg_advisory_xact_lock(hashtext($1))',
    `tag-issue|${s.coCode}|${s.lcCode}|${tagNo}`,
  );
  const rows = await tx.$queryRawUnsafe<Array<Record<string, unknown>>>(
    `SELECT a.row_id::text AS "rowId", coalesce(a."VCH_SRNO",0)::float8 AS id, a."ITM_SIGN" AS sign,
            a."IT_CODE" AS "itCode", a."VCH_DATE"::date::text AS date, a."CO_YEAR" AS year, a."CO_BOOK" AS book,
            a."VCH_NO" AS "vchNo", b."BOOK_TBL_NAME" AS "table"
       FROM "MAIN_STOCK" a
       LEFT JOIN "BOOK_DATA" b ON b.tenant_id=a.tenant_id AND b."CO_CODE"=a."CO_CODE" AND b."LC_CODE"=a."LC_CODE"
                              AND b."CO_BOOK"=a."CO_BOOK"
      WHERE a."CO_CODE"=$1 AND a."LC_CODE"=$2 AND a."TAG_NO"=$3
      ORDER BY a."VCH_DATE", a.row_id FOR UPDATE OF a`,
    s.coCode,
    s.lcCode,
    tagNo,
  );
  return rows.map((r) => ({
    rowId: text(r.rowId),
    tagNo,
    id: Number(r.id),
    sign: text(r.sign),
    itCode: text(r.itCode),
    date: text(r.date),
    year: text(r.year),
    book: text(r.book),
    vchNo: text(r.vchNo),
    table: LINE_TABLES[text(r.table)],
  }));
}

/** The tag id a wrong '-' movement must have, or why it cannot be decided. */
function rightId(all: Movement[], out: Movement): number | string {
  const live = new Map<number, number>();
  for (const m of all) live.set(m.id, (live.get(m.id) ?? 0) + (m.sign === '-' ? -1 : 1));
  const ids = [
    ...new Set(
      all
        .filter((m) => m.sign === '+' && (live.get(m.id) ?? 0) > 0)
        .filter((m) => m.itCode === out.itCode && m.date <= out.date)
        .map((m) => m.id),
    ),
  ];
  if (ids.length === 1) return ids[0]!;
  return ids.length ? 'more than one entry in stock' : 'no entry of this tag in stock';
}

/** Rewrites the voucher line and its MAIN_STOCK row together; false when the line is not there. */
async function rewrite(
  tx: Tx,
  s: CheckScope,
  m: Movement,
  set: { sql: string; value: string | number },
): Promise<boolean> {
  // `m.table` is one of the LINE_TABLES constants and `set.sql` a literal of this module, never input.
  const lines = await tx.$executeRawUnsafe(
    `UPDATE "${m.table}" SET ${set.sql}
      WHERE "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4 AND "CO_BOOK"=$5 AND "VCH_NO"=$6 AND "TAG_NO"=$7
        AND coalesce("VCH_SRNO",0)=$8`,
    set.value,
    s.coCode,
    s.lcCode,
    m.year,
    m.book,
    m.vchNo,
    m.tagNo,
    m.id,
  );
  if (!lines) return false;
  await tx.$executeRawUnsafe(
    `UPDATE "MAIN_STOCK" SET ${set.sql} WHERE row_id=$2::bigint`,
    set.value,
    m.rowId,
  );
  return true;
}

async function repairIds(
  tx: Tx,
  s: CheckScope,
  tagNo: string,
  result: AdjustResult,
): Promise<void> {
  const all = await movementsOf(tx, s, tagNo);
  const entries = new Set(all.filter((m) => m.sign === '+').map((m) => m.id));
  for (const out of all.filter((m) => m.sign === '-' && !entries.has(m.id))) {
    const row = { tagNo, book: out.book, vchNo: out.vchNo };
    const id = rightId(all, out);
    if (typeof id === 'string') result.left.push({ ...row, reason: id });
    else if (!out.table) result.left.push({ ...row, reason: 'its book has no voucher lines' });
    else if (await rewrite(tx, s, out, { sql: '"VCH_SRNO"=$1::float8', value: id })) {
      out.id = id;
      result.changed.push(row);
    } else result.left.push({ ...row, reason: 'its voucher line was not found' });
  }
}

async function takeNumberOff(
  tx: Tx,
  s: CheckScope,
  tagNo: string,
  result: AdjustResult,
): Promise<void> {
  const all = await movementsOf(tx, s, tagNo);
  const [known] = await tx.$queryRawUnsafe<Array<{ known: boolean }>>(
    `SELECT EXISTS(SELECT 1 FROM "BAR_DETL" WHERE "CO_CODE"=$1 AND "LC_CODE"=$2 AND "TAG_NO"=$3)
         OR EXISTS(SELECT 1 FROM "TAG_STOCK" WHERE "CO_CODE"=$1 AND "LC_CODE"=$2 AND "TAG_NO"=$3) AS known`,
    s.coCode,
    s.lcCode,
    tagNo,
  );
  const cameIn = known?.known || all.some((m) => m.sign === '+');
  for (const m of all) {
    const row = { tagNo, book: m.book, vchNo: m.vchNo };
    if (cameIn) result.left.push({ ...row, reason: 'the tag came into stock' });
    else if (!m.table || m.table === 'KR_DETL')
      result.left.push({ ...row, reason: 'its book has no voucher lines' });
    else if (m.table === 'BAR_CAN_DETL')
      result.left.push({ ...row, reason: 'open the voucher and remove the line' });
    else if (await rewrite(tx, s, m, { sql: '"TAG_NO"=$1', value: 'N' })) result.changed.push(row);
    else result.left.push({ ...row, reason: 'its voucher line was not found' });
  }
}

export function adjustCheck(
  prisma: TxBudgetPrisma,
  tenantId: string,
  s: CheckScope,
  check: AdjustCheck,
): Promise<AdjustResult> {
  return withTxBudget(prisma, tenantId, 'heavy', async (tx: Tx) => {
    const listed = await (check === 'tag-id-diff'
      ? tagIdDiffRows(tx, s)
      : tagNotInDetailRows(tx, s));
    const result: AdjustResult = { changed: [], left: [] };
    // Sorted, so two operators take the tag locks in one order.
    for (const tagNo of [...new Set(listed.map((r) => String(r.tagNo ?? '')))].sort())
      await (check === 'tag-id-diff' ? repairIds : takeNumberOff)(tx, s, tagNo, result);
    return result;
  });
}

export function readjustTag(
  prisma: TxBudgetPrisma,
  tenantId: string,
  s: CheckScope,
  tagNo: string,
): Promise<AdjustResult> {
  return withTxBudget(prisma, tenantId, 'voucher', async (tx: Tx) => {
    const result: AdjustResult = { changed: [], left: [] };
    await repairIds(tx, s, tagNo, result);
    return result;
  });
}
