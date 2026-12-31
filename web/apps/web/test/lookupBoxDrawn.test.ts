import { describe, expect, it } from 'vitest';
import { sameBox, type LookupPickerProps } from '../components/LookupPicker';

/** Z8: in a long voucher a key draws only the lookup boxes whose own values changed. */
describe('a lookup box is drawn again only for a change of its own', () => {
  const onChange = () => {};
  const box = (more: Partial<LookupPickerProps> = {}): LookupPickerProps => ({
    ...{ entity: 'items', value: 'G22', onChange, style: { width: 80 } },
    ...more,
  });
  it('not for a new style object with the same entries', () => {
    expect(sameBox(box(), box())).toBe(true);
    expect(sameBox(box({ style: undefined }), box({ style: undefined }))).toBe(true);
  });
  it.each([
    ['its value', { value: 'G18' }],
    ['its lock', { readOnly: true }],
    ['its lookup', { searchPath: '/lookup/items?itType=S' }],
    ['its style', { style: { width: 90 } }],
    ['a style gone', { style: undefined }],
    ['the call for a new help', { openHelpSignal: 1 }],
    ['a pick it did not have', { onPick: () => {} }],
  ])('for %s', (_, change) => {
    expect(sameBox(box(), box(change))).toBe(false);
    expect(sameBox(box(change), box())).toBe(false);
  });
});
