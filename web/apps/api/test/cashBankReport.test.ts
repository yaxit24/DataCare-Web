import { describe, expect, it } from 'vitest';
import {
  assembleCashBank,
  cashBankTitle,
  hasMovements,
  parseCashBankQuery,
  CashBankRequestError,
  type CashBankEntry,
} from '../src/modules/reports/cashBankReport.js';
import {
  assembleCashBankPrint,
  cashBankPrintHtml,
  cashBankSheet,
  CASH_BANK_COLUMNS,
} from '../src/modules/reports/cashBankOutput.js';

/**
 * Report -> Cash Bank (desktop RP_CASH_BANK, "Cash Bank" menu). Every expected figure below is worked out by hand
 * from the desktop arithmetic, never read back from the web:
 *
 *   RP_CASH_BANK.cs:3216-3231  the "Op Balance" row exists only when Dr + Cr of the opening query is not zero; its
 *                              Dr is max(Dr - Cr, 0) and its Cr max(Cr - Dr, 0) of the account before the From date;
 *   :3258-3280                 every row adds its Dr and Cr to two running sums; Bal Amt is |sumCr - sumDr| and
 *                              CrDr is "Cr" when sumCr - sumDr > 0, "Dr" when < 0, blank at 0;
 *   :3306-3330                 the last row is "Total :" with both sums, the same Bal Amt and CrDr.
 */
const entry = (net: number, over: Partial<CashBankEntry> = {}): CashBankEntry => ({
  book: 'CASH RECEIVED',
  coBook: '001',
  vchNo: '00001',
  vchType: 'RCT',
  date: '2024-04-02',
  party: 'ALPHA',
  counterName: 'ALPHA A/C',
  area: 'WARD1',
  acCode: 'A100',
  mainBook: 'CASH REC',
  desc: '',
  net,
  ...over,
});

describe('RP_CASH_BANK arithmetic (DGV_DETL_FILL)', () => {
  it('starts with an Op Balance row and carries the running balance (Dr opening)', () => {
    // Opening Dr 1000.00 (net -1000). Row 1: Cr 250.50 -> sumDr 1000, sumCr 250.50 -> Dr 749.50.
    // Row 2: Dr 400.25 -> sumDr 1400.25, sumCr 250.50 -> Dr 1149.75.
    const out = assembleCashBank(-1000, [entry(250.5), entry(-400.25, { vchNo: '00002' })]);
    expect(
      out.rows.map((r) => [r.srNo, r.kind, r.book, r.drAmt, r.crAmt, r.balAmt, r.side]),
    ).toEqual([
      [1, 'opening', 'Op Balance', 1000, 0, 1000, 'Dr'],
      [2, 'entry', 'CASH RECEIVED', 0, 250.5, 749.5, 'Dr'],
      [3, 'entry', 'CASH RECEIVED', 400.25, 0, 1149.75, 'Dr'],
    ]);
    expect(out.totals).toEqual({ drAmt: 1400.25, crAmt: 250.5, balAmt: 1149.75, side: 'Dr' });
    expect(out.opening).toEqual({ drAmt: 1000, crAmt: 0, net: -1000 });
  });

  it('has no Op Balance row when nothing came before the From date', () => {
    // Cr 500 -> 500 Cr; Dr 800 -> sumDr 800, sumCr 500 -> 300 Dr; Cr 300 -> sumCr 800 -> 0, blank side.
    const out = assembleCashBank(0, [entry(500), entry(-800), entry(300)]);
    expect(out.rows.map((r) => [r.srNo, r.kind, r.balAmt, r.side])).toEqual([
      [1, 'entry', 500, 'Cr'],
      [2, 'entry', 300, 'Dr'],
      [3, 'entry', 0, ''],
    ]);
    expect(out.totals).toEqual({ drAmt: 800, crAmt: 800, balAmt: 0, side: '' });
    expect(out.opening).toEqual({ drAmt: 0, crAmt: 0, net: 0 });
  });

  it('puts a Cr opening on the Cr side and flips to Dr when payments exceed it', () => {
    // Opening Cr 100. Dr 150 -> sumDr 150, sumCr 100 -> |100 - 150| = 50 Dr.
    const out = assembleCashBank(100, [entry(-150)]);
    expect(out.rows[0]).toMatchObject({
      kind: 'opening',
      drAmt: 0,
      crAmt: 100,
      balAmt: 100,
      side: 'Cr',
    });
    expect(out.rows[1]).toMatchObject({ drAmt: 150, crAmt: 0, balAmt: 50, side: 'Dr' });
    expect(out.totals).toEqual({ drAmt: 150, crAmt: 100, balAmt: 50, side: 'Dr' });
  });

  it('keeps a zero-amount movement as a row, as the desktop does (no HAVING on the detail query)', () => {
    const out = assembleCashBank(0, [entry(100), entry(0, { vchNo: '00009' })]);
    expect(out.rows).toHaveLength(2);
    expect(out.rows[1]).toMatchObject({ drAmt: 0, crAmt: 0, balAmt: 100, side: 'Cr' });
  });

  it('adds paise exactly (no binary float drift in the running sums)', () => {
    // 0.1 + 0.2 is 0.30000000000000004 in doubles; the desktop's money columns are 2 decimals.
    const out = assembleCashBank(0, [entry(0.1), entry(0.2)]);
    expect(out.rows[1]?.balAmt).toBe(0.3);
    expect(out.totals.crAmt).toBe(0.3);
  });

  it('rounds an opening below half a paisa to nothing', () => {
    const out = assembleCashBank(0.004, [entry(10)]);
    expect(out.rows.map((r) => r.kind)).toEqual(['entry']);
    expect(out.opening.net).toBe(0);
  });
});

describe('request parsing', () => {
  it('accepts an account, dates and a book', () => {
    expect(
      parseCashBankQuery({
        acCode: ' 00001 ',
        fromDate: '2024-04-01',
        toDate: '2024-04-30',
        bookCode: '001',
      }),
    ).toEqual({ acCode: '00001', fromDate: '2024-04-01', toDate: '2024-04-30', bookCode: '001' });
  });

  it('treats a blank account, book or date as absent', () => {
    expect(parseCashBankQuery({ acCode: '', bookCode: '  ', fromDate: '' })).toEqual({
      acCode: undefined,
      fromDate: undefined,
      toDate: undefined,
      bookCode: undefined,
    });
  });

  it.each([
    [{ fromDate: '04/05/2024' }, 'invalid-date'],
    [{ toDate: '2024-02-31' }, 'invalid-date'],
    [{ acCode: '123456789' }, 'invalid-query'],
    [{ bookCode: '1234' }, 'invalid-query'],
    [{ acCode: ['a', 'b'] }, 'invalid-query'],
  ])('refuses %j with %s', (query, code) => {
    try {
      parseCashBankQuery(query as Record<string, unknown>);
      throw new Error('expected a refusal');
    } catch (error) {
      expect(error).toBeInstanceOf(CashBankRequestError);
      expect((error as CashBankRequestError).code).toBe(code);
      expect((error as CashBankRequestError).statusCode).toBe(400);
    }
  });
});

describe('Excel content (RP_CASH_BANK.cs:2357-2785)', () => {
  const period = { fromDate: '2024-04-01', toDate: '2024-04-30' };
  const assembled = assembleCashBank(-1000, [
    entry(250.5, { vchNo: '00007', date: '2024-04-03' }),
    entry(-400.25, { vchNo: '00008', vchType: 'PAY', date: '2024-04-04', book: 'CASH PAYMENT' }),
  ]);
  const result = {
    account: { acCode: '00001', acName: 'CASH ON HAND' },
    book: null,
    period,
    ...assembled,
  };

  it('titles the report as the desktop does', () => {
    expect(cashBankTitle(period)).toBe('Cash and Bank Report From 01/04/2024 To 30/04/2024');
  });

  it('writes the grid columns, the Op Balance row and the Total : row', () => {
    const sheet = cashBankSheet(result);
    expect(sheet.columns.map((c) => c.header)).toEqual(CASH_BANK_COLUMNS.map((c) => c.header));
    expect(CASH_BANK_COLUMNS.map((c) => c.header)).toEqual([
      'Sr',
      'Book',
      'VchNo',
      'Date',
      'Party Name',
      'Area',
      'Dr Amt',
      'Cr Amt',
      'Bal Amt',
      'CrDr',
    ]);
    expect(sheet.rows[0]).toMatchObject({ srNo: 1, book: 'Op Balance', drAmt: 1000, balAmt: 1000 });
    expect(sheet.rows.at(-1)).toMatchObject({ party: 'Total :', drAmt: 1400.25, crAmt: 250.5 });
    // Dates are written as the desktop shows them in the grid.
    expect(sheet.rows[1]).toMatchObject({ date: '03/04/2024' });
  });

  it('adds no Total : row when the period has only an opening (RP_CASH_BANK.cs:3306 is inside the movement branch)', () => {
    const onlyOpening = { ...result, ...assembleCashBank(-1000, []) };
    expect(hasMovements(onlyOpening)).toBe(false);
    expect(cashBankSheet(onlyOpening).rows.map((r) => r.book)).toEqual(['Op Balance']);
    expect(hasMovements(result)).toBe(true);
  });
});

/**
 * AcLedger.RPT, hand-worked from its formulas (web/apps/api/report-specs/AcLedger.spec.json; sort order in
 * extraction_output/rpt_xml/AcLedger.xml: records by VCH_DATE then VCH_NO):
 *   @AcBalance  AcBal := AcBal + CrRs - DrRs from @AcOpAmt; @RsCrDr 'Dr' below zero, else 'Cr'
 *   @DrTotAmt   abs(@AcOpAmt) + Σ Dr when @AcOpAmt < 0, else Σ Dr; @CrTotAmt likewise on the Cr side
 *   @BalDiff    @CrTotAmt - @DrTotAmt; Closing Balance shows it in the Debit column from 0 up, in the Credit column
 *               from 0 down (the suppress formulas of Field10 and Field18)
 */
describe('print figures (AcLedger.RPT, RP_CASH_BANK.cs:3461-3585)', () => {
  it('runs the balance from the opening in VCH_DATE, VCH_NO order and totals with the opening on its side', () => {
    // Opening Dr 1000.00. Given out of order on purpose.
    const lines = assembleCashBankPrint(-1000, [
      entry(-400.25, { vchNo: '00009', date: '2024-04-05', counterName: 'NINE' }),
      entry(250.5, { vchNo: '00002', date: '2024-04-05', counterName: 'TWO' }),
      entry(10, { vchNo: '00001', date: '2024-04-03', counterName: 'ONE' }),
    ]);
    expect(lines.lines.map((l) => [l.vchNo, l.party, l.drAmt, l.crAmt, l.balAmt, l.side])).toEqual([
      // -1000 + 10 = -990 Dr; + 250.50 = -739.50 Dr; - 400.25 = -1139.75 Dr
      ['00001', 'ONE', 0, 10, 990, 'Dr'],
      ['00002', 'TWO', 0, 250.5, 739.5, 'Dr'],
      ['00009', 'NINE', 400.25, 0, 1139.75, 'Dr'],
    ]);
    // Dr 1000 + 400.25; Cr 10 + 250.50; BalDiff = 260.50 - 1400.25 = -1139.75
    expect(lines).toMatchObject({
      drTotal: 1400.25,
      crTotal: 260.5,
      balDiff: -1139.75,
      openingNet: -1000,
    });
  });

  it('keeps records of one date and number in the order they were read', () => {
    const out = assembleCashBankPrint(0, [
      entry(1, { vchNo: '00005', counterName: 'FIRST' }),
      entry(2, { vchNo: '00005', counterName: 'SECOND' }),
    ]);
    expect(out.lines.map((l) => l.party)).toEqual(['FIRST', 'SECOND']);
  });

  it('puts a Cr opening on the Cr total and flips the balance when payments pass it', () => {
    // Opening Cr 100; Dr 150 -> balance -50 Dr. DrTot 150, CrTot 100, BalDiff -50.
    const out = assembleCashBankPrint(100, [entry(-150)]);
    expect(out.lines[0]).toMatchObject({ drAmt: 150, balAmt: 50, side: 'Dr' });
    expect(out).toMatchObject({ drTotal: 150, crTotal: 100, balDiff: -50 });
  });

  it('adds paise exactly', () => {
    const out = assembleCashBankPrint(0, [entry(0.1), entry(0.2)]);
    expect(out.lines[1]?.balAmt).toBe(0.3);
    expect(out.crTotal).toBe(0.3);
  });
});

describe('printed document (AcLedger.RPT layout)', () => {
  const period = { fromDate: '2024-04-01', toDate: '2024-04-30' };
  const build = (opening: number, entries: CashBankEntry[], extra: object = {}) => ({
    account: { acCode: '00001', acName: 'CASH ON HAND' },
    book: null,
    period,
    ...assembleCashBank(opening, entries),
    ...extra,
  });
  const company = {
    CO_NAME: 'SHREE JEWELLERS',
    CO_ADD1: 'MG ROAD',
    CO_ADD2: '',
    CO_CITY: 'RAJKOT',
  };

  it('prints the company, title, account, opening, lines, transaction total and closing', () => {
    const html = cashBankPrintHtml(
      build(-1000, [
        entry(250.5, {
          vchNo: '00007',
          date: '2024-04-03',
          party: 'VOUCHER PARTY',
          counterName: 'A <B> & C',
          desc: 'ADVANCE <RENT>',
        }),
        entry(-400.25, {
          vchNo: '00008',
          vchType: 'PAY',
          date: '2024-04-04',
          counterName: 'OTHER',
        }),
      ]),
      { company },
    );
    expect(html).toContain('SHREE JEWELLERS');
    expect(html).toContain('MG ROAD RAJKOT');
    expect(html).toContain('Cash and Bank Report From 01/04/2024 To 30/04/2024');
    expect(html).toContain('CASH ON HAND');
    // Opening Dr 1,000.00 stands in the Debit column (Field6 shows for @AcOpAmt <= 0), nothing in Credit.
    expect(html).toMatch(
      /Opening Balance :<\/td><td class="r">1,000\.00<\/td><td class="r"><\/td>/,
    );
    // AcLedger prints the voucher type and the counter account, not the book or the voucher's party.
    expect(html).toContain('RCT');
    expect(html).toContain('PAY');
    expect(html).not.toContain('VOUCHER PARTY');
    expect(html).toContain('03/04/2024');
    expect(html).toContain('00007');
    expect(html).toContain('ADVANCE &lt;RENT&gt;');
    expect(html).toContain('A &lt;B&gt; &amp; C');
    expect(html).not.toContain('A <B> & C');
    // Running balance: -1000 + 250.50 = 749.50 Dr, then -400.25 -> 1,149.75 Dr.
    expect(html).toMatch(/250\.50<\/td><td class="r">749\.50<\/td><td>Dr<\/td>/);
    expect(html).toMatch(
      /400\.25<\/td><td class="r"><\/td><td class="r">1,149\.75<\/td><td>Dr<\/td>/,
    );
    // Transaction total: Dr 1,000 + 400.25 = 1,400.25 and Cr 250.50.
    expect(html).toMatch(
      /Transaction Total :<\/td><td class="r">1,400\.25<\/td><td class="r">250\.50<\/td>/,
    );
    // BalDiff = 250.50 - 1,400.25 = -1,149.75: a Dr balance stands in the Credit column.
    expect(html).toMatch(
      /Closing Balance :<\/td><td class="r"><\/td><td class="r">1,149\.75<\/td><td class="r">1,149\.75<\/td><td>Dr<\/td>/,
    );
  });

  it('stands a Cr closing balance in the Debit column', () => {
    const html = cashBankPrintHtml(build(0, [entry(500)]), { company });
    expect(html).toMatch(
      /Closing Balance :<\/td><td class="r">500\.00<\/td><td class="r"><\/td><td class="r">500\.00<\/td><td>Cr<\/td>/,
    );
  });

  it('prints a zero opening and a zero closing as 0.00, as the suppress formulas allow both sides', () => {
    const html = cashBankPrintHtml(build(0, []), { company });
    expect(html).toMatch(
      /Opening Balance :<\/td><td class="r">0\.00<\/td><td class="r">0\.00<\/td>/,
    );
    expect(html).toMatch(
      /Closing Balance :<\/td><td class="r">0\.00<\/td><td class="r">0\.00<\/td>/,
    );
  });

  it('names a book filter in the header', () => {
    const html = cashBankPrintHtml(
      build(0, [], { book: { coBook: '001', bookName: 'CASH RECEIVED' } }),
      { company: { CO_NAME: 'X' } },
    );
    expect(html).toContain('Book : CASH RECEIVED');
  });
});
