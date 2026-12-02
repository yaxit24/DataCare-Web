import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ApiError } from '../lib/api';
import { cashBankMessage, cashBankQuery } from '../app/(app)/reports/cash-book/useCashBank';

const dir = join(__dirname, '..', 'app/(app)/reports/cash-book');
const read = (file: string) => readFileSync(join(dir, file), 'utf8');
const lines = (text: string) => text.split('\n').length - (text.endsWith('\n') ? 1 : 0);

/**
 * Report -> Cash Bank (RP_CASH_BANK, "Cash Bank" mode). The screen is a dedicated route, so the generic
 * `/reports/[report]` page, which calls a /filters route this report never had (B02), no longer opens it.
 */
describe('Cash Bank screen', () => {
  it('is its own route with a page, a state hook and a grid', () => {
    for (const file of ['page.tsx', 'useCashBank.ts', 'CashBankGrid.tsx', 'types.ts'])
      expect(existsSync(join(dir, file)), file).toBe(true);
    for (const file of ['page.tsx', 'useCashBank.ts', 'CashBankGrid.tsx'])
      expect(lines(read(file)), file).toBeLessThanOrEqual(600);
  });

  it('asks the server for the start state when a box is blank', () => {
    // RP_CASH_BANK.cs:3103-3123: today's dates and CASH ON HAND are the server's to name, never the browser's clock.
    expect(cashBankQuery({})).toBe('');
    expect(cashBankQuery({ acCode: ' ', bookCode: '', fromDate: '', toDate: '' })).toBe('');
  });

  it("sends the Party Code, the dates and the book under the report's own names", () => {
    const query = new URLSearchParams(
      cashBankQuery({
        acCode: ' 00002 ',
        fromDate: '2024-04-01',
        toDate: '2024-04-30',
        bookCode: '001',
        acName: 'IGNORED',
        bookName: 'IGNORED',
      }),
    );
    // partyCode and coBook, not the shared report filters' acCode and bookCode, which the API refuses here.
    expect(Object.fromEntries(query)).toEqual({
      partyCode: '00002',
      fromDate: '2024-04-01',
      toDate: '2024-04-30',
      coBook: '001',
    });
  });

  it('says what the server refused, in the words of the Gst Report and the desktop', () => {
    const refused = (status: number, body: Record<string, unknown>) =>
      cashBankMessage(new ApiError('failed', status, body));
    expect(refused(400, { error: 'invalid-date-range' })).toBe('From Date must not be after To Date.');
    expect(refused(400, { error: 'date-outside-year' })).toBe(
      'Date must be inside the selected financial year.',
    );
    expect(refused(400, { error: 'invalid-date' })).toBe('Date Not Valid...');
    expect(refused(404, { error: 'account-not-found' })).toBe('Party Code not found.');
    expect(refused(404, { error: 'book-not-found' })).toBe('Book not found.');
    // A server fault carries nothing the operator can use.
    expect(refused(500, { error: 'internal-error' })).toBe('Unable to run the Cash Bank report.');
  });

  it('reads no browser clock', () => {
    // The business clock is the server's (WP-X3): a page that defaulted dates itself would disagree after midnight UTC.
    const source = ['page.tsx', 'useCashBank.ts', 'CashBankGrid.tsx'].map(read).join('\n');
    expect(source).not.toMatch(/new Date\(|Date\.now\(|todayLocal/);
  });
});
