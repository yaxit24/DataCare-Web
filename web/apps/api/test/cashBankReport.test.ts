import { describe, expect, it } from 'vitest';
import {
  assembleCashBank,
  cashBankTitle,
  hasMovements,
  parseCashBankHelpQuery,
  parseCashBankPrintQuery,
  parseCashBankQuery,
  openingBefore,
  resolvePeriod,
  CashBankRequestError,
  type CashBankEntry,
} from '../src/modules/reports/cashBankReport.js';
import type {
  CashBankPrintData,
  CashBankPrintRecord,
} from '../src/modules/reports/cashBankPrintData.js';
import {
  assembleCashBankPrint,
  cashBankPrintHtml,
  cashBankSheet,
  CASH_BANK_COLUMNS,
} from '../src/modules/reports/cashBankOutput.js';
import { printRowsOf } from './printRows.js';

/**
 * Report -> Cash Bank (desktop RP_CASH_BANK, "Cash Bank" menu). Every expected figure below is worked out by hand
 * from the desktop arithmetic, never read back from the web:
 *
 *   RP_CASH_BANK.cs:3219-3246  the "Op Balance" row exists only when Dr + Cr of the opening query is not zero; its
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
  it('accepts a Party Code, dates and a book under the names the screen sends', () => {
    expect(
      parseCashBankQuery({
        partyCode: ' 00001 ',
        fromDate: '2024-04-01',
        toDate: '2024-04-30',
        bookCode: '001',
      }),
    ).toEqual({
      partyCode: '00001',
      fromDate: '2024-04-01',
      toDate: '2024-04-30',
      bookCode: '001',
    });
  });

  it('treats a blank Party Code, book or date as absent', () => {
    expect(parseCashBankQuery({ partyCode: '', bookCode: '  ', fromDate: '' })).toEqual({
      partyCode: undefined,
      fromDate: undefined,
      toDate: undefined,
      bookCode: undefined,
    });
  });

  it.each([
    [{ fromDate: '04/05/2024' }, 'invalid-date'],
    [{ toDate: '2024-02-31' }, 'invalid-date'],
    [{ partyCode: '123456789' }, 'invalid-query'],
    [{ bookCode: '1234' }, 'invalid-query'],
    [{ partyCode: ['a', 'b'] }, 'invalid-query'],
    [null, 'invalid-query'],
    ['partyCode=00001', 'invalid-query'],
  ])('refuses %j with %s', (query, code) => {
    try {
      parseCashBankQuery(query);
      throw new Error('expected a refusal');
    } catch (error) {
      expect(error).toBeInstanceOf(CashBankRequestError);
      expect((error as CashBankRequestError).code).toBe(code);
      expect((error as CashBankRequestError).statusCode).toBe(400);
    }
  });

  it("accepts the platform's own dataType key and ignores it, on the report, the print and the helps", () => {
    // app.ts sessionReportQuery writes the session's Data Type into the query of every /reports request of an A or B
    // session, after the schema was checked. The session scope decides the type, never this key; the route's own
    // preValidation hook is what refuses a dataType the client sent.
    const boxes = { partyCode: '00001', fromDate: '2024-04-01', toDate: '2024-04-30' };
    const parsed = { ...boxes, bookCode: undefined };
    expect(parseCashBankQuery({ ...boxes, dataType: 'A' })).toEqual(parsed);
    expect(parseCashBankPrintQuery({ ...boxes, dataType: 'B', format: 'html' })).toEqual({
      query: parsed,
      format: 'html',
    });
    expect(parseCashBankHelpQuery({ q: 'cash', limit: '5', dataType: 'A' })).toEqual({
      search: 'cash',
      limit: 5,
    });
  });

  it('reads the F1 help as the whole help query: help=Y has no search text and no row limit', () => {
    // The shared F1 help asks `q=&help=Y` (apps/web/lib/lookupHelp.ts); MS_HELP lists its whole query in its ORDER BY
    // (RP_CASH_BANK.cs:3640-3696, :4693-4702), whatever else the request says.
    expect(parseCashBankHelpQuery({ q: '', help: 'Y' })).toEqual({ search: '', limit: null });
    expect(parseCashBankHelpQuery({ q: 'bank', limit: '5', help: 'Y' })).toEqual({
      search: '',
      limit: null,
    });
    // Without it the type-ahead's page applies.
    expect(parseCashBankHelpQuery({ q: 'bank' })).toEqual({ search: 'bank', limit: 20 });
    for (const help of ['N', 'y', '', ['Y', 'Y']]) {
      expect(() => parseCashBankHelpQuery({ help })).toThrowError(
        expect.objectContaining({ code: 'invalid-query', details: { field: 'help' } }),
      );
    }
  });

  it('reads the print format and the help boxes, and refuses what is not one', () => {
    expect(parseCashBankPrintQuery({}).format).toBe('pdf');
    expect(parseCashBankPrintQuery({ format: 'html' }).format).toBe('html');
    expect(() => parseCashBankPrintQuery({ format: 'docx' })).toThrowError(
      expect.objectContaining({ code: 'invalid-query', details: { field: 'format' } }),
    );
    // The print takes the report's boxes, the helps take q and limit only.
    expect(() => parseCashBankHelpQuery({ partyCode: '00001' })).toThrowError(
      expect.objectContaining({ code: 'invalid-query', details: { fields: ['partyCode'] } }),
    );
    expect(parseCashBankHelpQuery({})).toEqual({ search: '', limit: 20 });
    expect(parseCashBankHelpQuery({ limit: '500' }).limit).toBe(100);
    for (const limit of ['x', '1.5', '-1']) {
      expect(() => parseCashBankHelpQuery({ limit })).toThrowError(
        expect.objectContaining({ code: 'invalid-query', details: { field: 'limit' } }),
      );
    }
  });

  it('refuses a key it does not know and names it, so a misspelt box is never ignored', () => {
    // acCode and lcCode are the shared report filters' names, coBook and book the scope resolver's: this report's boxes are
    // partyCode and bookCode.
    for (const key of ['acCode', 'lcCode', 'coBook', 'book', 'foo']) {
      try {
        parseCashBankQuery({ partyCode: '00001', [key]: 'x' });
        throw new Error('expected a refusal');
      } catch (error) {
        expect(error).toBeInstanceOf(CashBankRequestError);
        expect(error).toMatchObject({
          code: 'invalid-query',
          statusCode: 400,
          details: { fields: [key] },
        });
      }
    }
  });
});

/**
 * The period the report runs for. The desktop opens one database per financial year, so its rows can only be that
 * year's; the web keeps every year together and holds the opening to the session year (openingBefore). Any two dates are
 * taken, as the desktop takes them (RP_CASH_BANK.cs:3160-3162, RCB-004). The form's start state is today in the shop
 * (RP_CASH_BANK.cs:3103-3105), kept inside the year the session opened.
 */
describe('the period (resolvePeriod)', () => {
  const year = '2024-2025';

  it('takes the dates it is given', () => {
    expect(
      resolvePeriod({ fromDate: '2024-04-10', toDate: '2024-04-20' }, year, '2024-09-01'),
    ).toEqual({
      fromDate: '2024-04-10',
      toDate: '2024-04-20',
    });
  });

  it('starts both dates on the shop day when none is given', () => {
    expect(resolvePeriod({}, year, '2024-04-15')).toEqual({
      fromDate: '2024-04-15',
      toDate: '2024-04-15',
    });
  });

  it('keeps the start state inside the session year: the year after, the year before', () => {
    expect(resolvePeriod({}, '2025-2026', '2024-04-15')).toEqual({
      fromDate: '2025-04-01',
      toDate: '2025-04-01',
    });
    expect(resolvePeriod({}, '2023-2024', '2024-04-15')).toEqual({
      fromDate: '2024-03-31',
      toDate: '2024-03-31',
    });
  });

  it('accepts the first and the last day of the year', () => {
    expect(
      resolvePeriod({ fromDate: '2024-04-01', toDate: '2025-03-31' }, year, '2024-04-15'),
    ).toEqual({
      fromDate: '2024-04-01',
      toDate: '2025-03-31',
    });
  });

  it.each([
    [{ fromDate: '2024-04-20', toDate: '2024-04-10' }],
    [{ fromDate: '2024-03-31', toDate: '2024-04-10' }],
    [{ fromDate: '2024-04-10', toDate: '2025-04-01' }],
    [{ fromDate: '2023-01-01', toDate: '2023-01-31' }],
  ])('takes %j as given: From after To, or outside the year (RP_CASH_BANK.cs:3160)', (query) => {
    expect(resolvePeriod(query, year, '2024-04-15')).toEqual(query);
  });

  it('reads the opening inside the session year', () => {
    expect(openingBefore('2024-04-20', year)).toBe('2024-04-20');
    expect(openingBefore('2023-01-01', year)).toBe('2024-04-01');
    expect(openingBefore('2025-03-31', year)).toBe('2025-03-31');
    expect(openingBefore('2025-06-01', year)).toBe('2025-04-01');
  });

  it.each([[undefined], [''], ['2024'], ['2024-2026'], ['24-25']])(
    'refuses a session year it cannot read (%s)',
    (coYear) => {
      expect(() => resolvePeriod({}, coYear, '2024-04-15')).toThrowError(
        expect.objectContaining({ code: 'scope-incomplete', statusCode: 400 }),
      );
    },
  );
});

describe('Excel content (RP_CASH_BANK.cs:2357-2784)', () => {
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
    // U159: every DGV_DETL column, the hidden CoBook / AcCode / MainBook last (RP_CASH_BANK.cs:3178-3213).
    expect(sheet.columns.map((c) => c.header)).toEqual([
      ...CASH_BANK_COLUMNS.map((c) => c.header),
      'CoBook',
      'AcCode',
      'MainBook',
    ]);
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
    // U159: the Date column is written MM/dd/yyyy (RP_CASH_BANK.cs:2529-2533), with the movement's hidden cells.
    const first = assembled.rows[1]!;
    expect(sheet.rows[1]).toMatchObject({
      date: '04/03/2024',
      coBook: first.coBook,
      acCode: first.acCode,
      mainBook: first.mainBook,
    });
    // U159: a blank row stands between the last movement and the total (RP_CASH_BANK.cs:3315-3319).
    expect(sheet.rows).toHaveLength(1 + 2 + 2);
    expect(sheet.rows.at(-2)).toEqual({});
  });

  it('adds no Total : row when the period has only an opening (RP_CASH_BANK.cs:3321 is inside the movement branch)', () => {
    const onlyOpening = { ...result, ...assembleCashBank(-1000, []) };
    expect(hasMovements(onlyOpening)).toBe(false);
    expect(cashBankSheet(onlyOpening).rows.map((r) => r.book)).toEqual(['Op Balance']);
    expect(hasMovements(result)).toBe(true);
  });
});

/**
 * AcLedger.RPT, hand-worked from its formulas (web/apps/api/report-specs/AcLedger.spec.json; sort order in
 * extraction_output/rpt_xml/AcLedger.xml: records by VCH_DATE then VCH_NO). The layout's detail section is one printed
 * line per AC_DATA record, with the record's own DR_AMT and CR_AMT (`@DrRs`, `@CrRs`); BtnPrint_Click hands it the
 * records of its own query (RP_CASH_BANK.cs:3547-3559), not the grid's grouped rows.
 *   @AcBalance  AcBal := AcBal + CrRs - DrRs from @AcOpAmt; @RsCrDr 'Dr' below zero, else 'Cr'
 *   @DrTotAmt   abs(@AcOpAmt) + Σ Dr when @AcOpAmt < 0, else Σ Dr; @CrTotAmt likewise on the Cr side
 *   @BalDiff    @CrTotAmt - @DrTotAmt; Closing Balance shows it in the Debit column from 0 up, in the Credit column
 *               from 0 down (the suppress formulas of Field10 and Field18)
 */
const record = (over: Partial<CashBankPrintRecord> = {}): CashBankPrintRecord => ({
  vchType: 'RCT',
  vchNo: '00001',
  date: '2024-04-02',
  counterName: 'ALPHA A/C',
  desc: '',
  drAmt: 0,
  crAmt: 0,
  ...over,
});

describe('print figures (AcLedger.RPT, RP_CASH_BANK.cs:3461-3591)', () => {
  it('runs the balance from the opening in VCH_DATE, VCH_NO order and totals with the opening on its side', () => {
    // Opening Dr 1000.00. Given out of order on purpose.
    const lines = assembleCashBankPrint(-1000, [
      record({ drAmt: 400.25, vchNo: '00009', date: '2024-04-05', counterName: 'NINE' }),
      record({ crAmt: 250.5, vchNo: '00002', date: '2024-04-05', counterName: 'TWO' }),
      record({ crAmt: 10, vchNo: '00001', date: '2024-04-03', counterName: 'ONE' }),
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
      record({ crAmt: 1, vchNo: '00005', counterName: 'FIRST' }),
      record({ crAmt: 2, vchNo: '00005', counterName: 'SECOND' }),
    ]);
    expect(out.lines.map((l) => l.party)).toEqual(['FIRST', 'SECOND']);
  });

  it('prints each record on a line of its own: two records of one voucher are not merged', () => {
    // The grid adds records of one voucher, ledger key and counter account into one row; the layout prints both,
    // each with its own description.
    const out = assembleCashBankPrint(0, [
      record({ vchNo: '00005', crAmt: 100, desc: 'FIRST LEG' }),
      record({ vchNo: '00005', crAmt: 50, desc: 'SECOND LEG' }),
    ]);
    expect(out.lines.map((l) => [l.desc, l.crAmt, l.balAmt])).toEqual([
      ['FIRST LEG', 100, 100],
      ['SECOND LEG', 50, 150],
    ]);
    expect(out).toMatchObject({ drTotal: 0, crTotal: 150, balDiff: 150 });
  });

  it("prints a record's own Dr and Cr columns, both when it has both", () => {
    const out = assembleCashBankPrint(0, [record({ drAmt: 30, crAmt: 100 })]);
    expect(out.lines[0]).toMatchObject({ drAmt: 30, crAmt: 100, balAmt: 70, side: 'Cr' });
    expect(out).toMatchObject({ drTotal: 30, crTotal: 100, balDiff: 70 });
  });

  it('puts a Cr opening on the Cr total and flips the balance when payments pass it', () => {
    // Opening Cr 100; Dr 150 -> balance -50 Dr. DrTot 150, CrTot 100, BalDiff -50.
    const out = assembleCashBankPrint(100, [record({ drAmt: 150 })]);
    expect(out.lines[0]).toMatchObject({ drAmt: 150, balAmt: 50, side: 'Dr' });
    expect(out).toMatchObject({ drTotal: 150, crTotal: 100, balDiff: -50 });
  });

  it('adds paise exactly', () => {
    const out = assembleCashBankPrint(0, [record({ crAmt: 0.1 }), record({ crAmt: 0.2 })]);
    expect(out.lines[1]?.balAmt).toBe(0.3);
    expect(out.crTotal).toBe(0.3);
  });
});

describe('printed document (AcLedger.RPT layout)', () => {
  const period = { fromDate: '2024-04-01', toDate: '2024-04-30' };
  const build = (
    openingNet: number,
    records: CashBankPrintRecord[],
    extra: Partial<CashBankPrintData> = {},
  ): CashBankPrintData => ({
    account: { acCode: '00001', acName: 'CASH ON HAND' },
    book: null,
    period,
    openingNet,
    records,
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
        record({
          crAmt: 250.5,
          vchNo: '00007',
          date: '2024-04-03',
          counterName: 'A <B> & C',
          desc: 'ADVANCE <RENT>',
        }),
        record({
          drAmt: 400.25,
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
    // Opening Dr 1000.00 stands in the Debit column (Field6 shows for @AcOpAmt <= 0), nothing in Credit.
    expect(printRowsOf(html, 'opening')).toEqual([['Opening Balance :', '1000.00', '']]);
    // AcLedger prints the voucher type and the counter account, not the book or the voucher's party.
    expect(html).toContain('RCT');
    expect(html).toContain('PAY');
    expect(html).toContain('03/04/2024');
    expect(html).toContain('00007');
    expect(html).toContain('ADVANCE &lt;RENT&gt;');
    expect(html).toContain('A &lt;B&gt; &amp; C');
    expect(html).not.toContain('A <B> & C');
    // Running balance: -1000 + 250.50 = 749.50 Dr, then -400.25 -> 1149.75 Dr.
    expect(printRowsOf(html, 'line').map((r) => r.slice(4))).toEqual([
      ['', '250.50', '749.50', 'Dr'],
      ['400.25', '', '1149.75', 'Dr'],
    ]);
    // Transaction total: Dr 1000 + 400.25 = 1400.25 and Cr 250.50.
    expect(printRowsOf(html, 'transaction-total')).toEqual([
      ['Transaction Total :', '1400.25', '250.50'],
    ]);
    // BalDiff = 250.50 - 1400.25 = -1149.75: a Dr balance stands in the Credit column.
    expect(printRowsOf(html, 'closing')).toEqual([
      ['Closing Balance :', '', '1149.75', '1149.75', 'Dr'],
    ]);
  });

  it('stands a Cr closing balance in the Debit column', () => {
    const html = cashBankPrintHtml(build(0, [record({ crAmt: 500 })]), { company });
    expect(printRowsOf(html, 'closing')).toEqual([
      ['Closing Balance :', '500.00', '', '500.00', 'Cr'],
    ]);
  });

  it('prints a zero opening and a zero closing as 0.00, as the suppress formulas allow both sides', () => {
    const html = cashBankPrintHtml(build(0, []), { company });
    expect(printRowsOf(html, 'opening')).toEqual([['Opening Balance :', '0.00', '0.00']]);
    expect(printRowsOf(html, 'closing')).toEqual([
      ['Closing Balance :', '0.00', '0.00', '0.00', 'Cr'],
    ]);
  });

  it('prints no line for a record without money, but its description (Section6 and Section8 of AcLedger.xml)', () => {
    const html = cashBankPrintHtml(
      build(0, [record({ vchNo: '00015', desc: 'GOLD ONLY' }), record({ crAmt: 5 })]),
      { company },
    );
    expect(printRowsOf(html, 'line')).toHaveLength(1);
    expect(printRowsOf(html, 'desc')).toEqual([['GOLD ONLY']]);
  });

  it('prints two records of one voucher as two lines, each with its description', () => {
    const html = cashBankPrintHtml(
      build(0, [
        record({ vchNo: '00014', crAmt: 100, desc: 'FIRST LEG' }),
        record({ vchNo: '00014', crAmt: 50, desc: 'SECOND LEG' }),
      ]),
      { company },
    );
    expect(html).toContain('FIRST LEG');
    expect(html).toContain('SECOND LEG');
    expect(printRowsOf(html, 'line').map((r) => r[1])).toEqual(['00014', '00014']);
  });

  it('names the account alone, with or without a book (AcLedger.xml has no field for a book)', () => {
    const book = { coBook: '001', bookName: 'CASH RECEIVED' };
    const html = cashBankPrintHtml(build(0, [], { book }), { company: { CO_NAME: 'X' } });
    expect(printRowsOf(html, 'account')).toEqual([['CASH ON HAND']]);
  });
});
