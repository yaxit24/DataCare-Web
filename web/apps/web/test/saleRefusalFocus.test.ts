import { describe, expect, it } from 'vitest';
import { saleRefusalBox } from '../lib/saleRefusalFocus';
import { saleStoneCells } from '../lib/saleStones';

describe('saleRefusalBox (SAL-553, SAL-528)', () => {
  const lines = [{ tagNo: '' }, { tagNo: 'A 12' }, { tagNo: 'B7' }];
  it('names the box of each TR_SALE message that moves the cursor', () => {
    expect(saleRefusalBox('Please Insert Party and try', lines)).toBe('party');
    expect(saleRefusalBox('Please Select Party Account Because Bill Value > 200000', lines)).toBe(
      'party',
    );
    expect(saleRefusalBox('Please Select Employee Code and Try......', lines)).toBe('employee');
    const words = 'This TagNo Has No Tag Id Please Re Enter This Tag and Try...';
    expect(saleRefusalBox(` A 12  ${words}`, lines)).toEqual({ tag: 1 });
    expect(saleRefusalBox(` GONE  ${words}`, lines)).toBeNull();
    expect(saleRefusalBox('Please Insert Item Value Nat Amount  = 0 and try', lines)).toBeNull();
  });
});

describe('saleStoneCells (SAL-105, TR_SALE.cs:8038-8053)', () => {
  const labels = (hidden?: Set<string>) => saleStoneCells(hidden).map((cell) => cell.label);
  it('puts LbrRate and LbrAmt before NetAmt when the company shows them, each on its own', () => {
    expect(labels(new Set()).slice(-4)).toEqual(['ItAmt', 'LbrRate', 'LbrAmt', 'NetAmt']);
    expect(labels(new Set(['LBRRATE'])).slice(-3)).toEqual(['ItAmt', 'LbrAmt', 'NetAmt']);
    expect(labels(new Set(['LBRRATE', 'LBRAMT'])).slice(-2)).toEqual(['ItAmt', 'NetAmt']);
    expect(labels()).toEqual(labels(new Set(['LBRRATE', 'LBRAMT'])));
  });
});
