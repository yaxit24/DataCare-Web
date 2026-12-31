import { executeBound } from '../security/sql.js';
import { versionKeyOf, writeSetStateTx } from '../vouchers/version.js';
import type { VoucherScope } from '../vouchers/numbering.js';
import { PURCHASE_WRITE_TABLES, purchaseVersionTx } from './purchase.js';

/**
 * B389: the content of a stored purchase, every row of its write set without the database row ids. A purchase written
 * again from the same entry has the same content (the rewrite only renumbers row_id), so two equal fingerprints mean
 * the operator changed nothing.
 */
async function contentTx(tx: any, scope: VoucherScope, vchNo: string): Promise<string> {
  const state = await writeSetStateTx(tx, PURCHASE_WRITE_TABLES, versionKeyOf(scope, vchNo));
  const plain = (value: unknown) =>
    JSON.stringify(value, (_key, v) => (typeof v === 'bigint' ? String(v) : v));
  return plain(
    Object.entries(state).map(([table, rows]) => [
      table,
      rows
        .map((row) => {
          const { row_id: _id, ...rest } = row as Record<string, unknown>;
          return plain(
            Object.fromEntries(Object.entries(rest).sort(([a], [b]) => (a < b ? -1 : 1))),
          );
        })
        .sort(),
    ]),
  );
}

/**
 * Write a stored linked purchase again and keep the write only when it changed something.
 *
 * Desktop: the sale's Old Gold cell opens TR_PURC without the menu's View check (TR_SALE.cs:18756-18834); its Save asks
 * for the Purchase Edit right only in edit mode (TR_PURC.cs:12439-12441), and a sale saved again whose Old Gold amount
 * is unchanged opens no purchase at all (`OldGoldPurcAmt != TEXT_ENTRY_2`, :18762). So a purchase sent back unchanged
 * is rolled back to its savepoint and stays exactly as stored (no right asked); a changed one needs `onChanged` (the
 * Purchase Edit check, which throws and so rolls back the whole sale) before the write is kept.
 */
export async function writeIfChangedTx<T>(
  tx: any,
  scope: VoucherScope,
  vchNo: string,
  write: () => Promise<T>,
  onChanged: () => Promise<void>,
): Promise<{ changed: true; result: T } | { changed: false; version: string }> {
  const before = await contentTx(tx, scope, vchNo);
  await executeBound(tx, 'SAVEPOINT linked_purchase_rewrite');
  let result: T;
  try {
    result = await write();
  } catch (error) {
    await executeBound(tx, 'ROLLBACK TO SAVEPOINT linked_purchase_rewrite');
    throw error;
  }
  if ((await contentTx(tx, scope, vchNo)) === before) {
    await executeBound(tx, 'ROLLBACK TO SAVEPOINT linked_purchase_rewrite');
    return { changed: false, version: await purchaseVersionTx(tx, scope, vchNo) };
  }
  await onChanged();
  await executeBound(tx, 'RELEASE SAVEPOINT linked_purchase_rewrite');
  return { changed: true, result };
}
