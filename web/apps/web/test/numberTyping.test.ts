import { describe, expect, it } from 'vitest';
import { isNumberCaption, numberInsertion } from '../lib/numberTyping';

describe('a grouped number in a number box (B402)', () => {
  it.each([
    [' 1,000.00 ', '1000.00'],
    ['₹ 1,23,456.50', '123456.50'],
    ['-1,000', '-1000'],
    ['12.5\n', '12.5'],
    [',', ''],
  ])('%j goes in as %j', (text, clean) => expect(numberInsertion(text)).toBe(clean));
  it.each(['1000', '12.5', '1', '.', '1,2', 'N', 'GLD22', '1,000 advance', '10/12/2026'])(
    '%j stays as it is',
    (text) => expect(numberInsertion(text)).toBeNull(),
  );
  it('knows the captions of numbers from those of texts', () => {
    for (const caption of ['Cash ₹', 'Tax %', 'GrWt Receive line 1', 'Amount row 1', 'Round Off'])
      expect(isNumberCaption(caption), caption).toBe(true);
    for (const caption of ['Description', 'Vch Desc', 'Customer Name', 'Remark row 1', 'Ref No'])
      expect(isNumberCaption(caption), caption).toBe(false);
  });
});
