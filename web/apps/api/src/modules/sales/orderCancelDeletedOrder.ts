import { round, toIsoDate } from '@datacare/core';
import type { PendingOrder } from './orderCancel.js';
import {
  isOrderLine,
  savedOrderCancelTagsTx,
  withCellsTx,
  type OrderTagKey,
  type OrderTagRow,
  type OrderTagScope,
} from './orderCancelTags.js';

/**
 * An Order Cancel voucher whose order was deleted afterwards. The desktop still opens, edits and saves it:
 * TR_SL_ORD_ADJ reads SL_ORD_DATA only when an OrdNo is typed or picked (NextDm :2519-2523); DISPLAY_DATA fills the grid
 * from the voucher's own SL_ORD_ADJ rows (:3188) and the save writes the cells back (:3523-3584). So an edit takes a
 * row's order from the voucher itself when the order is gone.
 *
 * The web's cap on the adjusted amount (at most the advance still open) then uses the balance the row was saved with.
 */
const text = (value: unknown): string => String(value ?? '').trim();
const num = (value: unknown): number => Number(value ?? 0) || 0;

/** The orders the voucher's saved rows name, as they stood when it was saved. Read before the write set is replaced. */
async function savedCancelOrdersTx(
  tx: any,
  scope: OrderTagScope,
  voucherNo: string,
): Promise<PendingOrder[]> {
  const rows: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
    `SELECT "ORD_NO","ORD_YRCD","ORD_DBCD","ORD_HD_VCH_NO","AC_CODE","AC_NAME","VCH_DATE"::text AS vch_date,
            coalesce(NULLIF("ORD_BAL_AMT"::text,'')::numeric,0)::float AS bal,
            coalesce(NULLIF("ORD_AMT"::text,'')::numeric,0)::float AS adj,
            coalesce(NULLIF("PAID_AMT"::text,'')::numeric,0)::float AS paid,
            coalesce(NULLIF("KASAR_AMT"::text,'')::numeric,0)::float AS kasar
       FROM "SL_ORD_ADJ"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4 AND "CO_BOOK"=$5 AND "VCH_NO"=$6
      ORDER BY "SR_NO"`,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
    scope.coYear,
    scope.coBook,
    voucherNo,
  );
  const orders = new Map<string, PendingOrder>();
  for (const row of rows) {
    const id = [row.ORD_YRCD, row.ORD_DBCD, row.ORD_NO].map(text).join('|');
    // The first row of an order holds its whole open balance; a later one what the earlier rows left.
    if (orders.has(id)) continue;
    const open = round(num(row.bal) || num(row.adj) || num(row.paid) + num(row.kasar), 2);
    orders.set(id, {
      ordNo: text(row.ORD_NO),
      acCode: text(row.AC_CODE),
      acName: text(row.AC_NAME),
      ordDate: toIsoDate(row.vch_date),
      ordYear: text(row.ORD_YRCD),
      ordBook: text(row.ORD_DBCD),
      hdVchNo: text(row.ORD_HD_VCH_NO),
      advAmt: open,
      adjAmt: 0,
      openAmt: open,
    });
  }
  return [...orders.values()];
}

/** The tag rows of the voucher whose order line is gone: the grid keeps them as saved (OrderTagFeel, :3328-3378). */
async function tagsOfDeletedOrdersTx(
  tx: any,
  scope: OrderTagScope,
  tags: readonly OrderTagRow[],
): Promise<OrderTagRow[]> {
  const out: OrderTagRow[] = [];
  for (const tag of tags) {
    const lines: unknown[] = await tx.$queryRawUnsafe(
      `SELECT 1 FROM "SL_ORD_DETL" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4
          AND "CO_BOOK"=$5 AND "VCH_NO"=$6 AND coalesce("OLD_SRNO",0)=$7 LIMIT 1`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      tag.ordYear,
      tag.ordBook,
      tag.ordNo,
      tag.ordSrNo,
    );
    if (!lines.length) out.push(tag);
  }
  return out;
}

/** What an edit keeps of the saved voucher; read before its rows are replaced. */
export async function savedCancelTx(tx: any, scope: OrderTagScope, voucherNo: string) {
  const tags = await savedOrderCancelTagsTx(tx, scope, voucherNo);
  return {
    orders: await savedCancelOrdersTx(tx, scope, voucherNo),
    deletedTags: await tagsOfDeletedOrdersTx(tx, scope, tags),
  };
}

const sameOrderTag = (key: OrderTagKey, tag: OrderTagRow): boolean =>
  text(key.ordYear) === tag.ordYear &&
  text(key.ordBook) === tag.ordBook &&
  text(key.ordNo) === tag.ordNo &&
  num(key.ordSrNo) === tag.ordSrNo &&
  text(key.tagNo).toUpperCase() === tag.tagNo.toUpperCase();

/**
 * The sent grid split into the rows to read again (from their order line, or loose goods as sent) and the saved rows whose
 * order is gone, which keep their line and take the cells the screen sent.
 */
export async function keptOrderTagsTx(
  tx: any,
  scope: OrderTagScope,
  keys: OrderTagKey[],
  deletedTags: readonly OrderTagRow[],
) {
  const live: OrderTagKey[] = [];
  const deleted: OrderTagRow[] = [];
  const used = new Set<OrderTagRow>();
  for (const key of keys) {
    const saved = isOrderLine(key) ? deletedTags.find((tag) => sameOrderTag(key, tag)) : undefined;
    if (!saved) live.push(key);
    else if (!used.has(saved)) {
      used.add(saved);
      deleted.push(await withCellsTx(tx, scope, saved, key));
    }
  }
  return { live, deleted };
}
