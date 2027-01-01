import { describe, expect, it } from 'vitest';
import { masterDeleteQuestion, masterRowKeys } from '../lib/masterRowKey';

/**
 * B396: the generic master list keyed its rows by index, so after a save read the list again another record moved into
 * the row under the pointer and Del removed it; the question did not say which record it would delete.
 */
const KEYS = ['CO_CODE', 'LC_CODE', 'VCH_DATE', 'SR_NO'];
const first = {
  CO_CODE: '01',
  LC_CODE: '01',
  VCH_DATE: '2001-02-03T00:00:00.000Z',
  SR_NO: 97,
  GR_RATE: 6150,
};
const second = { ...first, VCH_DATE: '2001-02-04T00:00:00.000Z', GR_RATE: 6100 };

describe('master row key', () => {
  it('names each row by its key values, not by its place in the list', () => {
    const [a, b] = masterRowKeys([first, second], KEYS);
    expect(masterRowKeys([second, first], KEYS)).toEqual([b, a]);
    expect(a).not.toEqual(b);
  });

  it('a changed non-key value keeps the row its key', () => {
    expect(masterRowKeys([{ ...first, GR_RATE: 1 }], KEYS)).toEqual(masterRowKeys([first], KEYS));
  });

  it('a repeated key gets a count, so React keys stay unique', () => {
    const keys = masterRowKeys([first, { ...first }], KEYS);
    expect(new Set(keys).size).toBe(2);
  });

  it('row_id tells apart rows that share a key', () => {
    const keys = masterRowKeys(
      [
        { ...first, row_id: '7' },
        { ...first, row_id: '8' },
      ],
      KEYS,
    );
    expect(keys[0]).toContain('"7"');
    expect(keys[1]).toContain('"8"');
  });

  it('the delete question names the record by its key values', () => {
    expect(masterDeleteQuestion(first, KEYS)).toBe(
      'Delete this record? CO_CODE=01, LC_CODE=01, VCH_DATE=2001-02-03T00:00:00.000Z, SR_NO=97',
    );
  });
});
