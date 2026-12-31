import { describe, expect, it } from 'vitest';
import { bookOfRequest, withPlainMessage } from '../lib/plainErrors';

const refusal = { error: 'book-unavailable' };
const save = { method: 'POST', guarded: true };

describe('a book taken out of use while an entry waits (B359)', () => {
  it('is told in a sentence that names the book', () => {
    const book = bookOfRequest('/sales', JSON.stringify({ coBook: 'SL', lines: [] }));
    expect(withPlainMessage(409, refusal, { ...save, book })).toEqual({
      error: 'book-unavailable',
      message: 'Book SL is not in use. Please select another book.',
    });
  });
  it('finds the book of a request without a body in its address', () => {
    expect(bookOfRequest('/vouchers/neighbour?coBook=PR&vchNo=1', undefined)).toBe('PR');
  });
  it('is still a sentence when the request names no book', () => {
    expect(bookOfRequest('/sales', 'no json')).toBeUndefined();
    expect(bookOfRequest('/sales', 'null')).toBeUndefined();
    expect(withPlainMessage(409, refusal, save).message).toBe(
      'This book is not in use. Please select another book.',
    );
  });
  it('leaves a text of the server as it is', () => {
    const said = { ...refusal, message: 'Said already.' };
    expect(withPlainMessage(409, said, save)).toBe(said);
  });
});
