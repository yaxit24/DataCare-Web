import { describe, expect, it } from 'vitest';
import { saleMobileSearchRows, saleMobileSearchWanted } from '../components/SaleNameHelp';
import { APPROVAL_TAG_PATH, lookupHelp } from '../lib/lookupHelp';

/**
 * U135: the Sales Party Name box's mobile search (tAcName_TextChanged, TR_SALE.cs:19484-19532) and U225: the Approval
 * Isu TagNo help path (TR_APR_ISU.cs:4949-4963).
 */
describe('Sales Party Name mobile search', () => {
  it('opens on a typed number of 2 or 3 characters only (Len > 3 sets MobileSearch, :19486-19498)', () => {
    expect(['9', '98', '987', '9876', 'AB', '9A'].map(saleMobileSearchWanted)).toEqual([
      false,
      true,
      true,
      false,
      false,
      false,
    ]);
  });
  it('keeps the mobiles that start with the first two typed digits, ordered by mobile (:19501)', () => {
    const rows = [
      { code: '00003', name: 'C', AC_MOBILE: '9899999999' },
      { code: '00001', name: 'A', AC_MOBILE: '9712345678' },
      { code: '00002', name: 'B', AC_MOBILE: '9811111111' },
      { code: '00004', name: 'D', AC_MOBILE: null },
    ];
    expect(saleMobileSearchRows(rows, '987').map((row) => row.code)).toEqual(['00002', '00003']);
  });
});

describe('Approval Isu TagNo help path', () => {
  it('asks for the approval form and keeps the tag help columns (TagNo, DesignNo, ItName, ItCode, GrWt, NetWt, Mrp)', () => {
    expect(APPROVAL_TAG_PATH).toBe('/lookup/available-tags?form=approval');
    const help = lookupHelp('available-tags', APPROVAL_TAG_PATH, []);
    expect(help.columns.map((c) => [c.name, c.width])).toEqual([
      ['TagNoL', 120],
      ['DesignNoL', 120],
      ['ItNameL', 300],
      ['ItCodeL', 100],
      ['GrWtW', 100],
      ['NetWtW', 100],
      ['MrpR', 110],
    ]);
  });
});
