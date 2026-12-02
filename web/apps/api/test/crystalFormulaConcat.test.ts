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
