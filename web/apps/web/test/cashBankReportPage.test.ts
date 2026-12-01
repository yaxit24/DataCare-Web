import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cashBankQuery } from '../app/(app)/reports/cash-book/useCashBank';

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

  it('sends the account, the dates and the book it was given', () => {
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
    expect(Object.fromEntries(query)).toEqual({
      acCode: '00002',
      fromDate: '2024-04-01',
      toDate: '2024-04-30',
      bookCode: '001',
    });
  });

  it('reads no browser clock', () => {
    // The business clock is the server's (WP-X3): a page that defaulted dates itself would disagree after midnight UTC.
    const source = ['page.tsx', 'useCashBank.ts', 'CashBankGrid.tsx'].map(read).join('\n');
    expect(source).not.toMatch(/new Date\(|Date\.now\(|todayLocal/);
  });
});
