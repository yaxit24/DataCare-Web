import { describe, expect, it } from 'vitest';
import { dataRefreshOperationIds } from '../src/modules/utilities/dataRefreshOps.js';
import { getRepair, registerRepair, undoAdapterFor } from '../src/modules/utilities/dataRepair.js';
import '../src/modules/utilities/dataRepairOps.js';

/**
 * An enabled apply is never irreversible (WP-D3, G48). Every operation of the Data Refresh screen that can change a row
 * has an undo adapter, and the framework refuses an apply of such an operation that leaves nothing for the adapter. A new
 * operation, or a new Account voucher family, fails here until it has an adapter or is classified below.
 */
/** Operations that write no row at all. */
const WRITES_NOTHING = new Set(['data-refresh-image-data']);
/** Operations that refuse every apply: a check, or the aggregate Account preview. */
const REFUSES_APPLY = new Set([
  'data-refresh-account',
  'data-refresh-stock',
  'data-refresh-old-field',
]);

describe('every Data Refresh operation that can change a row can be undone', () => {
  it('has an undo adapter for each of them, Account families included', () => {
    const ids = dataRefreshOperationIds();
    expect(ids.length).toBeGreaterThanOrEqual(8);
    for (const id of ids) {
      if (WRITES_NOTHING.has(id) || REFUSES_APPLY.has(id)) continue;
      expect(undoAdapterFor(id), `${id} changes rows but cannot be undone`).toBeDefined();
    }
  });

  it('classifies the exceptions truthfully', () => {
    for (const id of REFUSES_APPLY) expect(getRepair(id).applyAvailable, id).toBe(false);
    expect(undoAdapterFor('data-refresh-field-update')).toBeDefined();
    expect(undoAdapterFor('approval-reconcile')).toBeDefined();
    expect(undoAdapterFor('data-refresh-image-data')).toBeUndefined();
    // The checks that record nothing are exactly the operations that refuse an apply and are read over GET.
    const checks = dataRefreshOperationIds().filter((id) => getRepair(id).recordPreview === false);
    expect(checks.sort()).toEqual(['data-refresh-old-field', 'data-refresh-stock']);
  });

  it('refuses to register an operation that can apply but records no preview', () => {
    // An apply is bound to the preview that was reviewed; a check that records none can never be applied.
    expect(() =>
      registerRepair({
        id: 'test-unbound-apply',
        title: 'Test only',
        description: 'x',
        desktopSource: 'test',
        risk: 'low',
        recordPreview: false,
        tables: [],
        preview: async () => ({ diffs: [], samples: [] }),
        apply: async () => [],
      }),
    ).toThrow(/records no preview, so it cannot apply/);
  });
});
