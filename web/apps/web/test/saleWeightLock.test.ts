import * as React from 'react';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SaleItemsGrid } from '../components/SaleItemsGrid';
import { blank } from '../app/(app)/txn/sales/saleLine';
import {
  SALE_WEIGHT_LOCK_FIELDS,
  saleCellWeightLocked,
  saleWeightLockedFields,
  saleWeightLockOn,
  saleWeightLockProps,
} from '../lib/saleWeightLock';

/**
 * B386: SL_NWT_LOCK on Sales / Sales Quotation (TR_SALE.cs:9261-9278, :9297-9306). Read-only only when the setting is
 * 'Y', the user is not an administrator (MCo_UserType != "A") and the row has a tag; then GrWt, LsWt, NetWt, Mrp,
 * LDisc% and LDiscAmt. Every other cell, and every cell of a loose row, stays open.
 */
// The grid relies on Next's automatic JSX runtime; this runner compiles JSX to React.createElement (bookSelect.test.ts).
(globalThis as { React?: typeof React }).React = React;

const tagged = { tagNo: 'T00012' };
const loose = { tagNo: '' };
const OTHER_FIELDS = ['pcs', 'touch', 'rate', 'making', 'lbrPct', 'othAmt', 'itCode', 'tagCost'];

describe('SL_NWT_LOCK decision (setting x administrator x row x field)', () => {
  it('is on only for the setting with a non-administrator', () => {
    expect(saleWeightLockOn(true, false)).toBe(true);
    expect(saleWeightLockOn(true, true)).toBe(false);
    expect(saleWeightLockOn(false, false)).toBe(false);
    expect(saleWeightLockOn(false, true)).toBe(false);
  });

  for (const setting of [true, false])
    for (const admin of [true, false])
      for (const [rowName, row] of [
        ['tagged', tagged],
        ['loose', loose],
      ] as const)
        it(`setting ${setting ? 'Y' : 'N'}, ${admin ? 'administrator' : 'user'}, ${rowName} row`, () => {
          const on = saleWeightLockOn(setting, admin);
          const expected = setting && !admin && rowName === 'tagged';
          for (const field of SALE_WEIGHT_LOCK_FIELDS)
            expect(saleCellWeightLocked(on, row, field), field).toBe(expected);
          for (const field of OTHER_FIELDS)
            expect(saleCellWeightLocked(on, row, field), field).toBe(false);
          expect(saleWeightLockedFields(on, row)).toEqual(
            expected ? [...SALE_WEIGHT_LOCK_FIELDS] : [],
          );
        });

  it('locks exactly the six desktop cells', () => {
    expect([...SALE_WEIGHT_LOCK_FIELDS]).toEqual([
      'grossWt',
      'lessWt',
      'netWt',
      'mrp',
      'discountPct',
      'discountAmount',
    ]);
  });

  it('a blank-space tag is no tag', () => {
    expect(saleCellWeightLocked(true, { tagNo: '   ' }, 'netWt')).toBe(false);
  });

  it('gives read-only input attributes only for a locked cell', () => {
    expect(saleWeightLockProps(true, tagged, 'grossWt')).toMatchObject({
      readOnly: true,
      'aria-readonly': true,
    });
    expect(saleWeightLockProps(true, loose, 'grossWt')).toEqual({});
    expect(saleWeightLockProps(false, tagged, 'grossWt')).toEqual({});
  });
});

describe('SaleItemsGrid under SL_NWT_LOCK', () => {
  const render = (weightLock: boolean) => {
    const lines = [
      { ...blank(), tagNo: 'T00012', itCode: 'GLD22', grossWt: '10.25', netWt: '10', mrp: '5' },
      { ...blank(), itCode: 'GLD22', grossWt: '5', netWt: '5' },
    ];
    const html = renderToStaticMarkup(
      createElement(SaleItemsGrid<(typeof lines)[number]>, {
        lines,
        calc: () => ({ metal: 0, labour: 0, net: 0, tot: 0, fine: 0 }),
        setLine: () => {},
        onTotalsDraft: () => {},
        onCellLeave: () => {},
        onTagPick: () => {},
        onItemPick: () => {},
        onTaggedItemEnter: () => {},
        onGrossEnter: () => {},
        onRowFocus: () => {},
        onLbrPctBlur: () => {},
        weightLock,
        companyLabourType: 'G',
        edition: 'L',
        setupRead: true,
        onAppendRow: () => {},
        onKeyDown: () => {},
      }),
    );
    const readOnly = (label: string) => {
      const tag = html.match(new RegExp(`<input[^>]*aria-label="${label}"[^>]*>`))?.[0];
      expect(tag, label).toBeDefined();
      return /\sreadOnly=""|\sreadonly=""/.test(tag ?? '');
    };
    return readOnly;
  };
  const SIX = ['Gross', 'Ls Wt', 'Net Wt', 'MRP', 'Line Disc%', 'Line Disc Amt'];

  it('locks the six cells of the tagged row only', () => {
    const readOnly = render(true);
    for (const cell of SIX) {
      expect(readOnly(`${cell} line 1`), `${cell} tagged`).toBe(true);
      expect(readOnly(`${cell} line 2`), `${cell} loose`).toBe(false);
    }
    expect(readOnly('Touch% line 1')).toBe(false);
    expect(readOnly('Rate line 1')).toBe(false);
  });

  it('locks nothing for an administrator or with the setting off', () => {
    const readOnly = render(false);
    for (const cell of SIX) {
      expect(readOnly(`${cell} line 1`), cell).toBe(false);
      expect(readOnly(`${cell} line 2`), cell).toBe(false);
    }
  });
});
