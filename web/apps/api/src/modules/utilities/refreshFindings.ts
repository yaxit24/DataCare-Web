import { previewRepair, type RepairScope, type RepairTableDiff } from './dataRepair.js';
import { dataRefreshOperationIds } from './dataRefreshOps.js';
import { stockAreaList, stockCheck, type StockRowChange } from './stockRefresh.js';
import { stockRepairAreas } from './stockRefreshApply.js';

/**
 * What Data Refresh would still put right in one company, location and year: the proof that normal use needs no Data
 * Refresh (owner decision, 2 Jan 2027). Each operation of the former screen is previewed; a finding names a screen to mend.
 *
 * Left out, each by name, with the reason:
 * - `data-refresh-account`, the Account button's first step: its apply is refused (the voucher families and the Clearing
 *   Dates, Book Types and Remarks steps, all previewed here, do its work), and the one more thing it derives, the
 *   BANK_RECONCILE rows of the ledger, no Lite screen or report reads (desktop-adaptations.md).
 * - In the Stock check, whatever is not "differs" or "missing": an `unverified` voucher (one the check cannot rebuild,
 *   such as an opening carried from the previous year) and an `orphan` row are listed by the check and never repaired.
 * - In the Stock check, a voucher's "minor" cells: an empty cell where the desktop's refresh writes its default (0, blank,
 *   `001`). Where a Lite report reads such a cell, the report reads the default itself (the counter `001`: Stock Report,
 *   Tag Stock Out and All, Counter Sales).
 * - In the Stock check, two corrections of the desktop's refresh that the web's save does not follow, because the desktop's
 *   own save does not either: the header discount spread into a sale's stock row (`ITM_DISC`; TR_SALE.cs:16127 posts the
 *   stock before :16166-16193 spread the discount, Ac_Stock.cs:114 adds it on a refresh; U25), and a Tag Cancel line's
 *   tag number of five characters or fewer made `N` (MS_UPDATE.cs:2731), which would turn a cancelled tag into loose stock.
 *
 * The stock areas are read through `stockCheck` (the same check the screen's Stock button and each area's repair ran);
 * the one-by-one stock repairs (`data-refresh-stock-<area>`) preview exactly that check, so they are not previewed again.
 */
export interface RefreshFinding {
  id: string;
  diffs: RepairTableDiff[];
  samples: string[];
}

const LEFT_OUT = new Set(['data-refresh-account', 'data-refresh-stock']);

/** A stock cell the web's save does not write as the desktop's refresh would, on purpose (see above). */
const explained = (area: string, change: StockRowChange): boolean =>
  change.kind !== 'value' ||
  (area === 'sales' && change.table === 'MAIN_STOCK' && change.col === 'ITM_DISC') ||
  (area === 'tag-cancel' &&
    change.table === 'MAIN_STOCK' &&
    change.col === 'TAG_NO' &&
    String(change.expected ?? '').trim() === 'N' &&
    String(change.stored ?? '').trim().length <= 5);

export async function refreshFindings(
  prisma: any,
  scope: RepairScope,
  operator = 'refresh-findings',
): Promise<RefreshFinding[]> {
  const stockRepairs = new Set(stockRepairAreas().map((area) => area.operationId));
  const out: RefreshFinding[] = [];
  for (const id of dataRefreshOperationIds()) {
    if (LEFT_OUT.has(id) || stockRepairs.has(id)) continue;
    const preview = await previewRepair(prisma, id, scope, operator);
    if (!preview.clean)
      out.push({ id, diffs: preview.diffs, samples: preview.samples.slice(0, 5) });
  }
  for (const area of stockAreaList()) {
    const page = await stockCheck(prisma, area.id, scope, { limit: 1000 });
    const wrong = page.vouchers.filter(
      (voucher) =>
        voucher.status === 'missing' ||
        (voucher.status === 'differs' &&
          (voucher.onlyStored.length > 0 ||
            voucher.onlyExpected.length > 0 ||
            voucher.changed.some((change) => !explained(area.id, change)))),
    );
    if (wrong.length)
      out.push({
        id: `stock:${area.id}`,
        diffs: [],
        samples: wrong.slice(0, 5).map(
          (v) =>
            `${v.coBook}/${v.vchNo} ${v.status}${v.reason ? `: ${v.reason}` : ''} ${v.changed
              .filter((c) => !explained(area.id, c))
              .map((c) => `${c.table}.${c.col} ${String(c.stored)} -> ${String(c.expected)}`)
              .join(', ')}`,
        ),
      });
  }
  return out;
}
