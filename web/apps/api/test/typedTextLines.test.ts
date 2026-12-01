import { describe, expect, it } from 'vitest';
import { contraLines } from '../src/modules/finance/contra.js';
import { fineJvLines } from '../src/modules/finance/fineJv.js';

/**
 * U107: TR_CONTRA_KeyPress (TR_CONTRA.cs:2621-2633) holds every description in capitals without apostrophes. The
 * writers apply the rule to the grid they are sent, so a voucher posted by any client holds what the form would hold.
 * An account name is master data and is not passed through the rule.
 */
describe('contraLines holds descriptions as the form does', () => {
  const grid = (first: string | undefined, second: string | undefined) => ({
    lines: [
      { crdr: 'DR' as const, acCode: '00008', acName: "Bank o'Brien", amount: 250, itDesc: first },
      { crdr: 'CR' as const, acCode: '00001', amount: 250, itDesc: second },
    ],
  });

  it('upper-cases a description and drops its apostrophes', () => {
    const lines = contraLines(grid("bank's deposit", 'cash out'));
    expect(lines.map((l) => l.itDesc)).toEqual(['BANKS DEPOSIT', 'CASH OUT']);
  });

  it('leaves a picked account name as it is', () => {
    expect(contraLines(grid('a', 'b'))[0]!.acName).toBe("Bank o'Brien");
  });

  it('keeps a blank or missing description blank or missing', () => {
    expect(contraLines(grid('', undefined)).map((l) => l.itDesc)).toEqual([undefined, undefined]);
  });

  it('keeps text the form could already hold', () => {
    expect(contraLines(grid('RENT - A/C 12', 'DEPOSIT')).map((l) => l.itDesc)).toEqual([
      'RENT - A/C 12',
      'DEPOSIT',
    ]);
  });
});

describe('fineJvLines holds descriptions as the form does', () => {
  const grid = (first: unknown, second: unknown) => [
    { crdr: 'DR', acCode: 'A', fine: 1.5, itDesc: first },
    { crdr: 'CR', acCode: 'B', fine: 1.5, itDesc: second },
  ];

  it('upper-cases a description and drops its apostrophes', () => {
    expect(
      fineJvLines(grid("melted at o'neil's", 'gold To receiver')).map((l) => l.itDesc),
    ).toEqual(['MELTED AT ONEILS', 'GOLD TO RECEIVER']);
  });

  it('keeps a missing description missing', () => {
    expect(fineJvLines(grid(undefined, null)).map((l) => l.itDesc)).toEqual([undefined, undefined]);
  });

  it('keeps text the form could already hold', () => {
    expect(fineJvLines(grid('NET', 'OUT 12')).map((l) => l.itDesc)).toEqual(['NET', 'OUT 12']);
  });
});
