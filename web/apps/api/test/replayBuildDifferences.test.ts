/**
 * B256 / B255: the replay oracle's build-difference rows (WIN2-VERIFY-4 R3 S1-S6, S9, P1, R1, P2) and the G59
 * `--book` rule. Invented keys and values only.
 */
import { describe, expect, it } from 'vitest';
// @ts-expect-error untyped integration module
import * as lib from '../integration/replay/lib.mjs';

const head = '01002024-2025035' + '00001';
const diff = (
  family: string,
  table: string,
  column: string,
  desktop: unknown,
  web: unknown,
  rowKey = 'k',
) => lib.buildDifferenceOf({ family, table, column, desktop, web, rowKey });

describe('G59: a SALES run brings PURCHASE (B256)', () => {
  const books = [
    { CO_BOOK: '026', MAIN_BOOK: 'SALES' },
    { CO_BOOK: '035', MAIN_BOOK: 'PURCHASE' },
    { CO_BOOK: '043', MAIN_BOOK: '', BOOK_SNAME: 'GLURD' },
    { CO_BOOK: '060', MAIN_BOOK: 'RATE CUT' },
  ];
  it('adds the purchase books, so a linked URD purchase travels inside its sale', () => {
    expect(lib.selectBooks(books, 'RATE CUT,SALES ORDER,SALES').map((b: any) => b.CO_BOOK)).toEqual(
      ['026', '035', '043', '060'],
    );
  });
  it('leaves a run without SALES alone', () => {
    expect(lib.selectBooks(books, 'RATE CUT').map((b: any) => b.CO_BOOK)).toEqual(['060']);
  });
});

describe('per-field older-build differences (B256)', () => {
  it('stock ITM_LOT NULL against the line value on sales and purchases', () => {
    expect(diff('SALES', 'MAIN_STOCK', 'ITM_LOT', '(null)', '')).toMatch(/Ac_Stock\.cs:114/);
    expect(diff('PURCHASE', 'MAIN_STOCK', 'ITM_LOT', '(null)', '')).toMatch(/:140/);
    expect(diff('PURCHASE', 'MAIN_STOCK', 'ITM_LOT', '(null)', 'L1')).toBeUndefined();
  });
  it('sale RATE_WITH, TAG_GWT / TAG_NWT, header OTH_AMT, TBL_CODE and LBR_TYPE', () => {
    expect(diff('SALES', 'SL_DETL', 'RATE_WITH', '', 'N')).toMatch(/:15432/);
    expect(diff('SALES', 'SL_DETL', 'RATE_WITH', 'Y', 'N')).toBeUndefined();
    expect(diff('SALES', 'SL_DETL', 'TAG_GWT', '0.000', '5.120')).toMatch(/15413-15417/);
    expect(diff('SALES', 'SL_DETL', 'TAG_NWT', '4.000', '5.120')).toBeUndefined();
    expect(diff('SALES', 'SL_DATA', 'OTH_AMT', '0.00', '150.00')).toMatch(/TR_SALE\.cs:15224/);
    expect(diff('SALES', 'SL_DATA', 'OTH_AMT', '10.00', '150.00')).toBeUndefined();
    expect(diff('SALES', 'SL_DETL', 'TBL_CODE', '(null)', '001')).toMatch(/15388-15394/);
    expect(diff('SALES', 'SL_DETL', 'TBL_CODE', '(null)', '002')).toBeUndefined();
    expect(diff('SALES', 'SL_DETL', 'LBR_TYPE', '', 'N')).toMatch(/:15425/);
  });
  it('the sale header labour note cites the statement line', () => {
    expect(diff('SALES', 'SL_DATA', 'LBR_AMT', '0.00', '100.00')).toMatch(/TR_SALE\.cs:15223/);
  });
  it('purchase stone AC_CODE NULL against the party', () => {
    expect(diff('PURCHASE', 'PR_IDTL', 'AC_CODE', '(null)', 'S0001')).toMatch(/TR_PURC\.cs:13221/);
    expect(diff('PURCHASE', 'PR_IDTL', 'AC_CODE', 'S0002', 'S0001')).toBeUndefined();
  });
  it('day-book row 13 of Wh Sales and Rate Cut: money only on the source, only on row 13', () => {
    const row13 = `LEDR_KEY=${'01002024-2025060' + '00001'}13`;
    const row01 = `LEDR_KEY=${'01002024-2025060' + '00001'}01`;
    for (const [column, desktop, web] of [
      ['IT_TYPE', 'G', 'A'],
      ['SIGN', '-', ''],
      ['ITM_FINE', '10.000', '0.000'],
      ['ITM_RATE', '7000.00', '0.00'],
    ] as [string, string, string][])
      expect(diff('RATE CUT', 'ROJ_MEL_DATA', column, desktop, web, row13)).toMatch(
        /Ac_Rojmel\.cs:247/,
      );
    expect(diff('RATE CUT', 'ROJ_MEL_DATA', 'ITM_FINE', '10.000', '0.000', row01)).toBeUndefined();
    expect(diff('RATE CUT', 'ROJ_MEL_DATA', 'ITM_FINE', '10.000', '9.000', row13)).toBeUndefined();
  });
  it('a book renamed later with OLD added, in any family', () => {
    for (const family of ['SALES', 'CASH/BANK', 'PURCHASE'])
      expect(diff(family, 'TEMP_BOOK_DATA', 'BOOK_NAME', 'BANK ONE', 'BANK ONE OLD')).toMatch(
        /renamed later/,
      );
    expect(diff('SALES', 'TEMP_BOOK_DATA', 'BOOK_NAME', 'Sale', 'Old Sale')).toMatch(/renamed/);
    expect(
      diff('SALES', 'TEMP_BOOK_DATA', 'BOOK_NAME', 'BANK ONE', 'BANK TWO OLD'),
    ).toBeUndefined();
    expect(diff('SALES', 'TEMP_BOOK_DATA', 'BOOK_NAME', 'BANK ONE', 'BANK ONE')).toBeUndefined();
  });
  it('a book whose name held OLD at save and got a second OLD later (B259)', () => {
    expect(diff('SALES', 'TEMP_BOOK_DATA', 'BOOK_NAME', 'SALE OLD', 'SALE OLD OLD')).toMatch(
      /renamed later/,
    );
    expect(diff('CASH/BANK', 'TEMP_BOOK_DATA', 'BOOK_NAME', 'Old Bank', 'OLD Old Bank')).toMatch(
      /renamed later/,
    );
    expect(diff('PURCHASE', 'TEMP_BOOK_DATA', 'BOOK_NAME', 'URD OLD', 'URD old OLD')).toMatch(
      /renamed later/,
    );
    // Same OLD count, a different name, or OLD removed: not a later OLD rename.
    expect(diff('SALES', 'TEMP_BOOK_DATA', 'BOOK_NAME', 'SALE OLD', 'SALE OLD')).toBeUndefined();
    expect(
      diff('SALES', 'TEMP_BOOK_DATA', 'BOOK_NAME', 'SALE OLD', 'CASH OLD OLD'),
    ).toBeUndefined();
    expect(
      diff('SALES', 'TEMP_BOOK_DATA', 'BOOK_NAME', 'SALE OLD OLD', 'SALE OLD'),
    ).toBeUndefined();
  });
});

describe('purchase LEDR_KEY: older build against Purc_Ledr source numbering (B255)', () => {
  it('passes a renumbered key only when both builds name the same role (and line)', () => {
    expect(diff('PURCHASE', 'AC_DATA', 'LEDR_KEY', `${head}16`, `${head}22`)).toMatch(
      /same role cash\.party/,
    );
    expect(diff('PURCHASE', 'AC_DATA', 'LEDR_KEY', `${head}19`, `${head}25`)).toMatch(/kasar/);
    expect(diff('PURCHASE', 'AC_DATA', 'LEDR_KEY', `${head}12`, `${head}18`)).toMatch(/cheque/);
    expect(diff('PURCHASE', 'AC_DATA', 'LEDR_KEY', `${head}06`, `${head}12`)).toMatch(/tax/);
    expect(diff('PURCHASE', 'AC_DATA', 'LEDR_KEY', `${head}03`, `${head}09`)).toMatch(/purchase/);
    expect(diff('PURCHASE', 'AC_DATA', 'LEDR_KEY', `${head}03`, `${head}         108`)).toMatch(
      /purchase/,
    );
    expect(
      diff('PURCHASE', 'AC_DATA', 'LEDR_KEY', `${head}         121`, `${head}         129`),
    ).toMatch(/fine#1/);
  });
  it('keeps colliding codes and a moved line as defects', () => {
    // Data 18 is the kasar pair, source 18 the cheque pair; data 12 cheque, source 12 tax.
    expect(diff('PURCHASE', 'AC_DATA', 'LEDR_KEY', `${head}18`, `${head}18`)).toBeUndefined();
    expect(diff('PURCHASE', 'AC_DATA', 'LEDR_KEY', `${head}12`, `${head}12`)).toBeUndefined();
    expect(
      diff('PURCHASE', 'AC_DATA', 'LEDR_KEY', `${head}         121`, `${head}         229`),
    ).toBeUndefined();
  });
});

describe('known unpaired rows (B255, B256)', () => {
  const tbl = (table: string, extra: Record<string, unknown>) => ({
    table,
    presentOn: 'both',
    desktopRows: 1,
    webRows: 1,
    missingRows: [],
    extraRows: [],
    missingColumns: [],
    differences: [],
    ...extra,
  });
  const kindsOf = (tables: unknown[], family = 'PURCHASE') =>
    lib
      .groupDifferences({ cases: [{ caseId: 'p1', tables }] }, () => family)
      .map((g: any) => [g.table, g.kind, Boolean(g.buildDifference)]);
  it('PR_IDTL rows that differ only in AC_CODE', () => {
    const row = (ac: string) => `content:AC_CODE=${ac}|IT_CODE=D1|ITM_PCS=2|ITM_WT=0.100`;
    expect(
      kindsOf([tbl('PR_IDTL', { missingRows: [row('⌀')], extraRows: [row('S0001')] })]),
    ).toEqual([['PR_IDTL', 'rows-unpaired (known rows)', true]]);
    expect(
      kindsOf([
        tbl('PR_IDTL', {
          missingRows: [row('⌀')],
          extraRows: [row('S0001').replace('ITM_PCS=2', 'ITM_PCS=3')],
        }),
      ]),
    ).toEqual([['PR_IDTL', 'rows-unpaired', false]]);
  });
  it('purchase day-book rows renumbered role for role', () => {
    const k = (tail: string) => `LEDR_KEY=${head}${tail}`;
    expect(
      kindsOf([
        tbl('ROJ_MEL_DATA', {
          desktopRows: 4,
          webRows: 4,
          missingRows: [k('03'), k('08'), k('11'), k('14         1')],
          extraRows: [k('06'), k('13'), k('16'), k('20         1')],
        }),
      ]),
    ).toEqual([['ROJ_MEL_DATA', 'rows-unpaired (known rows)', true]]);
    // A different role (data cheque 09 against source kasar 16) stays a defect.
    expect(
      kindsOf([tbl('ROJ_MEL_DATA', { missingRows: [k('09')], extraRows: [k('16')] })]),
    ).toEqual([['ROJ_MEL_DATA', 'rows-unpaired', false]]);
  });
  it('sale day-book rows renumbered role for role (SAL-608)', () => {
    const k = (tail: string) => `LEDR_KEY=${head}${tail}`;
    const missingRows = [k('02'), k('04'), k('01         1'), k('16         1')];
    const extraRows = [k('03'), k('05'), k('02         1'), k('21         1')];
    const rows = tbl('ROJ_MEL_DATA', { desktopRows: 4, webRows: 4, missingRows, extraRows });
    expect(kindsOf([rows], 'SALES')).toEqual([
      ['ROJ_MEL_DATA', 'rows-unpaired (known rows)', true],
    ]);
    const key = (tail: string) => `${head}${tail}`;
    expect(diff('SALES', 'ROJ_MEL_DATA', 'LEDR_KEY', key('02'), key('03'))).toMatch(/role party/);
    expect(
      diff('SALES', 'ROJ_MEL_DATA', 'LEDR_KEY', key('01         2'), key('02         2')),
    ).toMatch(/role item#2/);
    // The data's cheque 11 against the source's card 17 is another role.
    expect(diff('SALES', 'ROJ_MEL_DATA', 'LEDR_KEY', key('11'), key('17'))).toBeUndefined();
  });
  it('purchase day-book rows paired on content with a renumbered LEDR_KEY (B259)', () => {
    const key = (tail: string) => `${head}${tail}`;
    const keyDiff = (desktop: string, web: string) =>
      tbl('ROJ_MEL_DATA', {
        differences: [
          { column: 'LEDR_KEY', desktop: key(desktop), web: key(web), rowKey: 'content:X=1' },
        ],
      });
    const renumbered: Array<[string, string]> = [
      ['08', '13'],
      ['11', '16'],
      ['14         1', '20         1'],
    ];
    for (const [d, w] of renumbered)
      expect(kindsOf([keyDiff(d, w)])).toEqual([['ROJ_MEL_DATA', 'build-difference', true]]);
    expect(diff('PURCHASE', 'ROJ_MEL_DATA', 'LEDR_KEY', key('08'), key('13'))).toMatch(
      /same role party/,
    );
    // A different role (data cheque 09 against source kasar 16), a moved line, or another family stays a defect.
    expect(kindsOf([keyDiff('09', '16')])).toEqual([['ROJ_MEL_DATA', 'value', false]]);
    expect(kindsOf([keyDiff('14         1', '20         2')])).toEqual([
      ['ROJ_MEL_DATA', 'value', false],
    ]);
    expect(diff('WH SALES', 'ROJ_MEL_DATA', 'LEDR_KEY', key('08'), key('13'))).toBeUndefined();
  });
});
