import { describe, expect, it } from 'vitest';
import { saleLinkKind } from '../src/modules/sales/wholesaleLinks.js';

/**
 * WP-T4F, B129: which link statements a workflow runs. The Wh Sales bill and the Rate Cut menu open the same
 * TR_WH_SALE form and run its statements (MDI_FORM.cs:8113-8116, TR_WH_SALE.cs:13341-13346, :13571-13577); Tour Sales has
 * statements of its own (TR_TOUR_SALE.cs:11242-11249, :11381-11390); a quotation document and a bullion sale move
 * nothing. WP-T4 (#360) ran the Wh Sales statements for a Tour Sale as well.
 */
describe('saleLinkKind', () => {
  it('gives each workflow its own statements', () => {
    expect(saleLinkKind('wholesale-sale')).toBe('wholesale');
    expect(saleLinkKind('rate-cut')).toBe('wholesale');
    expect(saleLinkKind('tour-sale')).toBe('tour');
  });
  it('gives a quotation, a bullion sale and an unguarded call none', () => {
    expect(saleLinkKind('wholesale-quotation')).toBeUndefined();
    expect(saleLinkKind('bullion-sale')).toBeUndefined();
    expect(saleLinkKind(undefined)).toBeUndefined();
  });
});
