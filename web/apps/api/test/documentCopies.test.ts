import { describe, expect, it } from 'vitest';
import { joinDocumentCopies, requestedCopies } from '../src/modules/documents/documentCopies.js';

describe('the copies of one print (MS_PRINT)', () => {
  const sheet = (text: string) =>
    `<html><body><div class="noprint">x</div><article class="order-page">${text}</article></body></html>`;

  it('SOR-261: an order prints a sheet per ticked copy (TR_SALE_ORD.cs:9899-9917)', () => {
    const html = joinDocumentCopies([sheet('ORIGINAL'), sheet('DUPLICATE'), sheet('TRIPLICATE')]);
    expect(html.match(/<article class="order-page">/g)).toHaveLength(3);
    expect(html.match(/class="noprint"/g)).toHaveLength(1);
    expect(html.indexOf('ORIGINAL')).toBeLessThan(html.indexOf('DUPLICATE'));
    expect(html.endsWith('</body></html>')).toBe(true);
  });

  it('a repeated letter prints once and an unknown one stops the request', () => {
    const label = (raw: unknown) => (raw === 'X' ? null : (raw as string | undefined));
    expect(requestedCopies({ copies: 'OTO' }, label)).toEqual(['O', 'T']);
    expect(requestedCopies({ copies: 'OX' }, label)).toBeNull();
    expect(requestedCopies({}, label)).toEqual([undefined]);
  });
});
