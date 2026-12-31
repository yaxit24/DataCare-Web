import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { withTenant } from '@datacare/db';
import { getRepair, previewRepair } from '../src/modules/utilities/dataRepair.js';
import '../src/modules/utilities/dataRepairOps.js';
import {
  BOTH_WAYS,
  YEAR,
  changedTables,
  openTwoCompanyShop,
  type Co,
  type TwoCompanyShop,
} from './support/twoCompanyShop.js';

/**
 * Z3: the Data Repair console, run in one company, must leave the other company's rows alone, as the desktop statements
 * do (each carries CO_CODE, LC_CODE and CO_YEAR: DataCareNext MS_UPDATE.cs). The same tag number and serial in both
 * companies is the case that tells: each company has its own tag counter, so both have them from the first tag on.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'z3-two-repair';
const OPERATOR = 'z3-tester';

(enabled ? describe : describe.skip)('Data Repair works in one company only (Z3)', () => {
  let shop: TwoCompanyShop;
  const insert = (table: string, co: Co, values: Record<string, unknown>) => {
    const row = { CO_CODE: co, LC_CODE: '01', CO_YEAR: YEAR, VCH_NO: '00001', SR_NO: 1, ...values };
    const names = Object.keys(row);
    return shop.exec(
      `INSERT INTO "${table}"(tenant_id,${names.map((name) => `"${name}"`).join(',')})
       VALUES ($1,${names.map((_, i) => `$${i + 2}`).join(',')})`,
      tenantId,
      ...Object.values(row),
    );
  };
  /** The repair as the console applies it: the reviewed operation, in the open company, location and year. */
  const repair = async (co: Co, id: string) => {
    const scope = { tenantId, coCode: co, lcCode: '01', coYear: YEAR };
    const preview = await previewRepair(shop.runtime, id, scope, OPERATOR);
    expect(preview.clean, `${id} finds the broken row of company ${co}`).toBe(false);
    const applied = await withTenant(shop.runtime, tenantId, (tx: any) =>
      getRepair(id).apply(tx, scope),
    );
    return { preview, applied };
  };
  const inventory = [
    'MAIN_STOCK',
    'SL_DETL',
    'SL_DETL_RTN',
    'BAR_DETL',
    'BAR_IDTL',
    'BAR_CAN_DETL',
    'RATE_CUT_ISU',
    'LBR_ISU_DETL',
  ];
  /**
   * `broken` rows go to the company that is repaired, `healthy` ones to the other; the repair may change only the first.
   * The preview counts what the apply will write, so it must not count the other company's rows either.
   */
  const check = async (
    id: string,
    broken: (co: Co) => Promise<void>,
    healthy: (co: Co) => Promise<void>,
    updates: Record<string, number>,
  ) => {
    for (const [co, other] of BOTH_WAYS) {
      for (const table of inventory)
        await shop.exec(`DELETE FROM "${table}" WHERE tenant_id=$1`, tenantId);
      await broken(co);
      await healthy(other);
      const before = [await shop.snapshot(co), await shop.snapshot(other)] as const;
      const { preview, applied: result } = await repair(co, id);
      const applied = Array.isArray(result) ? result : result.applied;
      const after = [await shop.snapshot(co), await shop.snapshot(other)] as const;
      expect(changedTables(before[0], after[0])).toEqual(
        expect.arrayContaining(Object.keys(updates)),
      );
      const touched = changedTables(before[1], after[1]);
      expect(touched, `${id} in ${co} touched ${other}: ${touched.join(', ')}`).toEqual([]);
      // What the preview counted is what the run changed, and nothing was deleted without a word.
      const counts = (diffs: typeof preview.diffs) =>
        Object.fromEntries(diffs.map((d) => [d.table, d.update]));
      expect(counts(preview.diffs)).toEqual(updates);
      expect(counts(applied)).toEqual(updates);
      expect(applied.reduce((sum, d) => sum + d.delete, 0)).toBe(0);
    }
  };

  beforeAll(async () => {
    shop = await openTwoCompanyShop(tenantId);
    // A desktop database has '' here; the orphan-tag-refs repair sets a NULL to '' first (MS_UPDATE.cs:32468).
    await shop.exec(
      `UPDATE "BOOK_DATA" SET "BOOK_TBL_DETL"='' WHERE tenant_id=$1 AND "BOOK_TBL_DETL" IS NULL`,
      tenantId,
    );
  }, 180_000);
  afterAll(async () => {
    if (shop) await shop.close();
  }, 120_000);

  const sold = { CO_BOOK: 'SL', TAG_NO: 'T1', ITM_GWT: 5, BOOK_NAME: 'SALE' };
  const stock = { ...sold, IT_CODE: 'GOLD', ITM_NWT: 5, ITM_PCS: 1, ITM_SIGN: '-' };

  it('tag-serial-backfill gives the serial back to the sold tag of the open company only (MS_UPDATE.cs:31801-31830)', () =>
    check(
      'tag-serial-backfill',
      async (co) => {
        await insert('BAR_DETL', co, { ...sold, BOOK_NAME: 'PURCHASE', VCH_SRNO: 7 });
        await insert('MAIN_STOCK', co, { ...stock, VCH_SRNO: 0 });
        await insert('SL_DETL', co, { ...sold, VCH_SRNO: 0 });
      },
      async (co) => {
        // Same tag and weight, another serial, and right as it is.
        await insert('BAR_DETL', co, { ...sold, BOOK_NAME: 'PURCHASE', VCH_SRNO: 9 });
        await insert('MAIN_STOCK', co, { ...stock, VCH_SRNO: 9 });
        await insert('SL_DETL', co, { ...sold, VCH_SRNO: 9 });
      },
      { MAIN_STOCK: 1, SL_DETL: 1 },
    ));

  it('tag-serial-backfill deletes no cancelled tag of the other company (MS_UPDATE.cs:31829-31830)', () =>
    check(
      'tag-serial-backfill',
      async (co) => {
        await insert('BAR_DETL', co, { ...sold, BOOK_NAME: 'PURCHASE', VCH_SRNO: 7 });
        await insert('MAIN_STOCK', co, { ...stock, VCH_SRNO: 0 });
      },
      async (co) => {
        const cancelled = { CO_BOOK: 'TC', BOOK_NAME: 'TAG CANCEL', VCH_SRNO: 7 };
        await insert('MAIN_STOCK', co, { ...stock, ...cancelled });
        await insert('BAR_CAN_DETL', co, { ...sold, ...cancelled });
      },
      { MAIN_STOCK: 1 },
    ));

  it('orphan-tag-refs clears the tag of a sale line of the open company only (MS_UPDATE.cs:32457-32483)', () =>
    check(
      'orphan-tag-refs',
      async (co) => {
        await insert('MAIN_STOCK', co, { ...stock, VCH_SRNO: 7 });
        await insert('SL_DETL', co, { ...sold, VCH_SRNO: 7 });
      },
      async (co) => {
        await insert('BAR_DETL', co, { ...sold, BOOK_NAME: 'PURCHASE', VCH_SRNO: 7 });
        await insert('MAIN_STOCK', co, { ...stock, VCH_SRNO: 7 });
        await insert('SL_DETL', co, { ...sold, VCH_SRNO: 7 });
      },
      { SL_DETL: 1 },
    ));

  it('stock-fine-refresh writes the return lines of the open company only (MS_UPDATE.cs:2683)', () =>
    check(
      'stock-fine-refresh',
      async (co) => {
        await insert('BAR_DETL', co, {
          ...{ CO_BOOK: 'PR', TAG_NO: 'T1', VCH_SRNO: 7, ITM_NWT: 10, ITM_TOUCH: 90 },
          ITM_FINE: 0,
        });
        await insert('SL_DETL_RTN', co, {
          ...{ CO_BOOK: 'SR', TAG_NO: 'T1', VCH_SRNO: 7, ITM_FINE: 5.5 },
        });
      },
      async (co) => {
        await insert('BAR_DETL', co, {
          ...{ CO_BOOK: 'PR', TAG_NO: 'T1', VCH_SRNO: 7, ITM_NWT: 4, ITM_TOUCH: 75 },
          ITM_FINE: 3,
        });
        await insert('SL_DETL_RTN', co, {
          ...{ CO_BOOK: 'SR', TAG_NO: 'T1', VCH_SRNO: 7, ITM_FINE: 3 },
        });
      },
      { BAR_DETL: 1, SL_DETL_RTN: 1 },
    ));

  it('bar-idtl-serial renumbers the stone rows of the open company only (MS_UPDATE.cs:31977)', () =>
    check(
      'bar-idtl-serial',
      async (co) => {
        const tag = { CO_BOOK: '000', TAG_NO: 'T1', VCH_SRNO: 7, SR_NO: 5 };
        await insert('BAR_DETL', co, { ...tag, OLD_SRNO: 5 });
        await insert('BAR_IDTL', co, tag);
      },
      async (co) => {
        // The tag stands second on its opening voucher, and its stone row says so.
        const line = { CO_BOOK: '000', VCH_SRNO: 7 };
        await insert('BAR_DETL', co, { ...line, TAG_NO: 'T0', SR_NO: 1, OLD_SRNO: 1 });
        await insert('BAR_DETL', co, { ...line, TAG_NO: 'T1', SR_NO: 2, OLD_SRNO: 2 });
        await insert('BAR_IDTL', co, { ...line, TAG_NO: 'T1', SR_NO: 2 });
      },
      { BAR_DETL: 1, BAR_IDTL: 1 },
    ));
});
