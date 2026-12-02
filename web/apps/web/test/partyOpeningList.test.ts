import { describe, expect, it } from 'vitest';
import { balanceText, openingTable } from '../app/(app)/txn/ac-opbl/openingList';

/**
 * U207: the opening list under Party Opening is the desktop's MSG_AC (TR_AC_OPBL.cs:2274-2419): `Sr.` | `AcGr` |
 * `Account Name` | `Dr Balance` | `Cr Balance`, a blank row, a `Total :` row and a `Differenc :` row whose amount stands
 * under the smaller side. A zero balance shows nothing (MSG_AC_CellFormatting :2422-2445).
 */
const party = (acCode: string, group: string, acName: string, cr: number, dr: number) => ({
  acCode,
  acName,
  group,
  cr,
  dr,
});

describe('Party Opening list: the desktop MSG_AC rows', () => {
  it('a party with 1,000.00 Cr lists AcGr, name and the amount under Cr, then the blank, Total and Differenc rows', () => {
    const table = openingTable(
      [party('100205', '20', 'C5 RAMESH', 1000, 0)],
      { cr: 1000, dr: 0 },
      2,
    );
    expect(table.map((r) => [r.sr, r.kind, r.group, r.name, r.dr, r.cr])).toEqual([
      [1, 'party', '20', 'C5 RAMESH', '', '1,000.00'],
      [2, 'blank', '', '', '', ''],
      [3, 'total', '', 'Total :', '', '1,000.00'],
      // Cr is the larger side, so the difference is the amount that would bring Dr level (:2414-2417).
      [4, 'difference', '', 'Differenc :', '1,000.00', ''],
    ]);
    expect(table[0]?.acCode).toBe('100205');
  });

  it('Dr larger than Cr puts the difference under Cr (:2410-2413), equal sides leave it blank', () => {
    const rows = [party('A1', '10', 'ALPHA', 0, 5000), party('B1', '10', 'BETA', 1250.5, 0)];
    const table = openingTable(rows, { cr: 1250.5, dr: 5000 }, 2);
    expect(table.map((r) => [r.name, r.dr, r.cr])).toEqual([
      ['ALPHA', '5,000.00', ''],
      ['BETA', '', '1,250.50'],
      ['', '', ''],
      ['Total :', '5,000.00', '1,250.50'],
      ['Differenc :', '', '3,749.50'],
    ]);
    const level = openingTable(
      [party('A1', '10', 'ALPHA', 100, 0), party('B1', '10', 'BETA', 0, 100)],
      { cr: 100, dr: 100 },
      2,
    );
    expect(level.at(-1)).toMatchObject({ name: 'Differenc :', dr: '', cr: '' });
  });

  it('fine balances show three decimals (N3, :2373-2376)', () => {
    expect(balanceText(8.37, 3)).toBe('8.370');
    expect(balanceText(1234567.5, 2)).toBe('12,34,567.50');
    expect(balanceText(0, 2)).toBe('');
    const table = openingTable([party('G1', '10', 'GOLD PARTY', 0, 8.37)], { cr: 0, dr: 8.37 }, 3);
    expect(table.at(-2)).toMatchObject({ name: 'Total :', dr: '8.370', cr: '' });
    expect(table.at(-1)).toMatchObject({ name: 'Differenc :', dr: '', cr: '8.370' });
  });

  it('a party without a group or name still has its row, and the rows are numbered 1 to N, then N+1 to N+3', () => {
    const table = openingTable(
      [{ acCode: 'X1', acName: null, group: null, cr: 10, dr: 0 }, party('X2', '15', 'TWO', 0, 4)],
      { cr: 10, dr: 4 },
      2,
    );
    expect(table.map((r) => r.sr)).toEqual([1, 2, 3, 4, 5]);
    expect(table[0]).toMatchObject({ group: '', name: '', cr: '10.00' });
  });

  it('an empty list is the desktop row { 1, "", 0, 0 }: numbered 1 with a 0 in Account Name, the zero balances blank (:2340, :2422-2445)', () => {
    expect(openingTable([], { cr: 0, dr: 0 }, 2)).toEqual([
      { key: 'empty', sr: 1, kind: 'blank', group: '', name: '0', dr: '', cr: '' },
    ]);
  });

  it('shows exactly the places of the balance type, rounding the exact decimal (midpoint, excess precision, negative, zero)', () => {
    expect(balanceText(0.125, 2)).toBe('0.13');
    expect(balanceText(2.675, 2)).toBe('2.68');
    expect(balanceText(8.37049, 3)).toBe('8.370');
    expect(balanceText(1234.5678, 2)).toBe('1,234.57');
    expect(balanceText(-1234.565, 2)).toBe('-1,234.57');
    expect(balanceText(0, 3)).toBe('');
  });

  it('the difference is the exact decimal difference of the two totals, not a float subtraction', () => {
    // 0.3 - 0.1 is 0.19999999999999998 in binary floating point; the totals are decimals.
    const table = openingTable(
      [party('A1', '10', 'ALPHA', 0, 0.3), party('B1', '10', 'BETA', 0.1, 0)],
      { cr: 0.1, dr: 0.3 },
      2,
    );
    expect(table.at(-1)).toMatchObject({ name: 'Differenc :', dr: '', cr: '0.20' });
    // Three places: 1.0002 + 0.0353 style sums that sit just under a midpoint in binary.
    const fine = openingTable(
      [party('A1', '10', 'ALPHA', 0, 1.0357)],
      { cr: 0.0002, dr: 1.0357 },
      3,
    );
    expect(fine.at(-1)).toMatchObject({ name: 'Differenc :', dr: '', cr: '1.036' });
  });
});
