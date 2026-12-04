import { describe, expect, it } from 'vitest';
import { evalCrystal } from '../src/modules/reports/crystalFormula.js';

/**
 * B136 (WP-P1): the address formulas of OrderBill (web/apps/api/report-specs/OrderBill.spec.json, @AcAdd1
 * `{AC_MAST.AC_ADD1} + ' , ' + {AC_MAST.AC_ADD2}`, @AcAdd2, @CoAdd2) join string fields. With the fields empty Crystal
 * prints the separator ' , ', never a number: the literal ' , ' has no digit, so it is text and `+` concatenates.
 */
describe('B136: string concatenation with empty fields prints text, not 0', () => {
  const empty = () => '';
  it('empty fields around a comma separator give the separator', () => {
    expect(evalCrystal("{AC_MAST.AC_ADD1} + ' , ' + {AC_MAST.AC_ADD2}", empty)).toBe(' , ');
  });
  it('filled fields join with the separator', () => {
    const get = (r: string) =>
      r.includes('ADD1') ? 'MAIN ROAD' : r.includes('ADD2') ? 'SURAT' : '';
    expect(evalCrystal("{AC_MAST.AC_ADD1} + ' , ' + {AC_MAST.AC_ADD2}", get)).toBe(
      'MAIN ROAD , SURAT',
    );
  });
  it('a lone comma or dot is not a number', () => {
    expect(evalCrystal("{X.A} + ','", empty)).toBe(',');
    expect(evalCrystal("{X.A} + '.'", empty)).toBe('.');
  });
  it('numbers still add', () => {
    const get = (r: string) => (r.includes('A') ? '2.5' : '1,000');
    expect(evalCrystal('{X.A} + {X.B}', get)).toBe('1002.5');
  });
});

/**
 * Review finding 8. `isNumeric` is shared by every report that runs through evalCrystal, so the change must touch
 * nothing but a value made only of punctuation. Every string with a digit kept its meaning: the old pattern
 * `^\s*-?[0-9.,]+\s*$` and the new one differ only for strings with no digit (`','`, `'.'`, `' , '`, `'-,'`).
 */
describe('B136: the numeric test changes only for values without a digit', () => {
  const values: Record<string, string> = {
    A: '1,000',
    B: '-2.5',
    C: ' 7 ',
    D: '0',
    E: '.5',
    F: '12.',
  };
  const get = (ref: string) => values[ref.slice(ref.indexOf('.') + 1, -1)] ?? '';
  it('values with a digit still add, with the separators the pattern allows', () => {
    expect(evalCrystal('{X.A} + {X.B}', get)).toBe('997.5');
    expect(evalCrystal('{X.A} + {X.C}', get)).toBe('1007');
    expect(evalCrystal('{X.D} + {X.E}', get)).toBe('0.5');
    expect(evalCrystal('{X.F} + {X.C}', get)).toBe('19');
  });
  it('a value with letters is text, as before', () => {
    expect(evalCrystal("{X.A} + 'kg'", get)).toBe('1,000kg');
  });
  it('a value made only of separators is text, not 0', () => {
    for (const value of [',', '.', ' , ', '.,', '-,'])
      expect(evalCrystal("{X.A} + '|'", () => value)).toBe(`${value}|`);
  });
});
