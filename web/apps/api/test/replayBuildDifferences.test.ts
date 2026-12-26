/**
 * B256 / B255: the replay oracle's build-difference rows (WIN2-VERIFY-4 R3 S1-S6, S9, P1, R1, P2) and the G59
 * `--book` rule. Invented keys and values only.
 */
import { describe, expect, it } from 'vitest';
// @ts-expect-error untyped integration module
import * as lib from '../integration/replay/lib.mjs';
import { diffBundles } from '../src/modules/parity/bundleDiff.js';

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

/*
 * #480 (REALDATA-R7 R7-01, R7-02; B269): the day book of an older-build year is paired by role and line before the
 * comparison, so every other column is compared; the older-build cash code order and purchase tax row 1 TOT_AMT are
 * listed only on their exact pattern. Invented keys, accounts and amounts only.
 */
describe('day book paired by role and line, every other column compared (R7-01, R7-02)', () => {
  const col = (name: string, type = 'varchar') => ({
    name,
    type,
    scale: type === 'float' ? 2 : null,
  });
  const ROJ_COLUMNS = [
    col('LEDR_KEY'),
    col('BOOK_NAME'),
    col('AC_CODE'),
    col('LD_CODE'),
    col('DR_AMT', 'float'),
    col('CR_AMT', 'float'),
  ];
  const line = (code: string, sr: number) => `${code}${String(sr).padStart(10)}`;
  type Row = [string, string, string, string, number, number];
  const dayBook = (rows: Row[]) => ({
    columns: ROJ_COLUMNS,
    rows: rows.map(([tail, ...rest]) => [`${head}${tail}`, ...rest]),
  });
  const kase = (
    family: string,
    caseId: string,
    rows: Row[],
    extra: Record<string, unknown> = {},
  ) => ({
    caseId,
    description: `${family} 035/00001 dated 2024-06-01`,
    voucher: { book: '035', vchNo: '00001', coYear: '2024-2025' },
    tables: { ROJ_MEL_DATA: dayBook(rows), ...extra },
  });
  const run = (family: string, desktopRows: Row[], webRows: Row[]) => {
    lib.forgetReplayCases();
    const d = lib.normaliseCase(kase(family, 'c1', desktopRows), undefined, 'desktop');
    const w = lib.normaliseCase(kase(family, 'c1', webRows), undefined, 'web');
    const bundle = (side: string, c: unknown) => ({
      kind: 'datacare.parity-bundle/1.0',
      side,
      capturedAt: '2026-12-26T00:00:00Z',
      source: { engine: side === 'desktop' ? 'sqlserver' : 'postgres', database: 'invented' },
      scope: {},
      cases: [c],
    });
    const report = diffBundles(bundle('desktop', d) as never, bundle('web', w) as never);
    const groups = lib.groupDifferences(report, () => family);
    return {
      report,
      table: report.cases[0]!.tables.find((t: { table: string }) => t.table === 'ROJ_MEL_DATA')!,
      kinds: groups
        .map((g: any) => `${g.table}.${g.column} ${g.kind}${g.buildDifference ? ' LISTED' : ''}`)
        .sort(),
    };
  };
  // The R7-01 voucher shape: older-build item 01, credit party 03, tax 04, kasar 13, advance 14 against the source's
  // 02 / 04 / 05 / 18 / 19. Desktop 04 (tax) and web 04 (credit party) share a code but not a role.
  const olderSale: Row[] = [
    [line('01', 1), 'SALES', 'B0001', 'P0001', 0, 1000],
    ['03', 'SALES', 'P0001', 'B0001', 1150, 0],
    ['04', 'SALES', 'T0001', 'P0001', 0, 30],
    ['13', 'SALES', 'K0001', 'P0001', 0, 5],
    ['14', 'SALES', 'A0001', 'P0001', 0, 115],
  ];
  const sourceSale: Row[] = [
    [line('02', 1), 'SALES', 'B0001', 'P0001', 0, 1000],
    ['04', 'SALES', 'P0001', 'B0001', 1150, 0],
    ['05', 'SALES', 'T0001', 'P0001', 0, 30],
    ['18', 'SALES', 'K0001', 'P0001', 0, 5],
    ['19', 'SALES', 'A0001', 'P0001', 0, 115],
  ];

  it('pairs the 03/04 collision voucher by role and lists only the renumbered key (R7-01)', () => {
    const { table, kinds } = run('SALES', olderSale, sourceSale);
    expect(table.missingRows).toEqual([]);
    expect(table.extraRows).toEqual([]);
    expect(kinds).toEqual(['ROJ_MEL_DATA.LEDR_KEY_SAVED build-difference LISTED']);
  });

  it('compares every column of the renumbered rows (R7-02)', () => {
    const { table } = run('SALES', olderSale, sourceSale);
    // 5 pairs x (6 columns + the stored key) are compared, not just the rows' roles.
    expect(table.fieldsCompared).toBe(35);
    expect(table.differences.map((d: any) => d.column)).toEqual(Array(5).fill('LEDR_KEY_SAVED'));
  });

  it('keeps a money or account difference in a renumbered row as other', () => {
    const web = sourceSale.map((r) => [...r] as Row);
    web[2]![5] = 31; // tax row CR_AMT
    web[1]![2] = 'P0002'; // credit-party row AC_CODE
    const { kinds } = run('SALES', olderSale, web);
    expect(kinds).toEqual([
      'ROJ_MEL_DATA.AC_CODE value',
      'ROJ_MEL_DATA.CR_AMT value',
      'ROJ_MEL_DATA.LEDR_KEY_SAVED build-difference LISTED',
    ]);
  });

  it('leaves rows of another role unpaired and other (older cheque 11, discount 15 against card 17, 23)', () => {
    const desktop: Row[] = [
      ...olderSale.slice(0, 1),
      ['11', 'SALES', 'C0001', 'P0001', 0, 50],
      ['15', 'SALES', 'D0001', 'P0001', 0, 10],
    ];
    const web: Row[] = [
      ...sourceSale.slice(0, 1),
      ['17', 'SALES', 'C0001', 'P0001', 0, 50],
      ['23', 'SALES', 'D0001', 'P0001', 0, 10],
    ];
    const { table, kinds } = run('SALES', desktop, web);
    expect(table.missingRows).toHaveLength(2);
    expect(table.extraRows).toHaveLength(2);
    // The item line pairs (and is listed); the two leftovers on each side are not the same roles: other.
    expect(kinds).toEqual([
      'ROJ_MEL_DATA.* rows-unpaired',
      'ROJ_MEL_DATA.LEDR_KEY_SAVED build-difference LISTED',
    ]);
  });

  it('does not touch a day book written with the source codes (a newer-build year)', () => {
    const { table, report, kinds } = run('SALES', sourceSale, sourceSale);
    expect(report.cases[0]!.matched).toBe(true);
    expect(table.fieldsCompared).toBe(30);
    expect(kinds).toEqual([]);
  });

  it('pairs the purchase day book the same way (B255) and keeps its money compared', () => {
    const older: Row[] = [
      [line('01', 1), 'PURCHASE', 'B0001', 'P0001', 1000, 0],
      ['03', 'PURCHASE', 'T0001', 'P0001', 30, 0],
      ['08', 'PURCHASE', 'P0001', 'B0001', 0, 1030],
    ];
    const source: Row[] = [
      [line('01', 1), 'PURCHASE', 'B0001', 'P0001', 1000, 0],
      ['06', 'PURCHASE', 'T0001', 'P0001', 30, 0],
      ['13', 'PURCHASE', 'P0001', 'B0001', 0, 1030],
    ];
    expect(run('PURCHASE', older, source).kinds).toEqual([
      'ROJ_MEL_DATA.LEDR_KEY_SAVED build-difference LISTED',
    ]);
    const changed = source.map((r) => [...r] as Row);
    changed[2]![5] = 1031;
    expect(run('PURCHASE', older, changed).kinds).toEqual([
      'ROJ_MEL_DATA.CR_AMT value',
      'ROJ_MEL_DATA.LEDR_KEY_SAVED build-difference LISTED',
    ]);
  });

  it('lists a stored key only when both codes name the same role on the same voucher', () => {
    const key = (tail: string, vch = '00001') => `01002024-2025035${vch}${tail}`;
    expect(diff('SALES', 'ROJ_MEL_DATA', 'LEDR_KEY_SAVED', key('04'), key('05'))).toMatch(
      /same role tax/,
    );
    expect(diff('SALES', 'ROJ_MEL_DATA', 'LEDR_KEY_SAVED', key('04'), key('04'))).toBeUndefined();
    expect(
      diff('SALES', 'ROJ_MEL_DATA', 'LEDR_KEY_SAVED', key('04'), key('05', '00002')),
    ).toBeUndefined();
    expect(diff('PURCHASE', 'ROJ_MEL_DATA', 'LEDR_KEY_SAVED', key('08'), key('13'))).toMatch(
      /same role party/,
    );
    expect(
      diff('CASH/BANK', 'ROJ_MEL_DATA', 'LEDR_KEY_SAVED', key('08'), key('13')),
    ).toBeUndefined();
  });
});

describe('B269: older-build cash day-book code order and purchase tax row 1 TOT_AMT', () => {
  const cashKey = (code: string) => `${'01002024-2025001'}00001${code}${'1'.padStart(10)}`;
  const cashTables = (code: string, bookName: string) => ({
    ROJ_MEL_DATA: {
      columns: [
        { name: 'LEDR_KEY', type: 'varchar', scale: null },
        { name: 'BOOK_NAME', type: 'varchar', scale: null },
      ],
      rows: [[cashKey(code), bookName]],
    },
  });
  const group = (
    family: string,
    table: string,
    differences: Array<{ column: string; desktop: string; web: string; rowKey: string }>,
    desktopTables: Record<string, unknown>,
    webTables?: Record<string, unknown>,
  ) =>
    lib
      .groupDifferences(
        {
          cases: [
            {
              caseId: 'b1',
              tables: [
                {
                  table,
                  presentOn: 'both',
                  desktopRows: 1,
                  webRows: 1,
                  missingRows: [],
                  extraRows: [],
                  missingColumns: [],
                  differences,
                },
              ],
            },
          ],
        },
        () => family,
        (_caseId: string, side: string) => (side === 'desktop' ? desktopTables : webTables),
      )
      .map((g: any) => `${g.column} ${g.kind}${g.buildDifference ? ' LISTED' : ''}`)
      .sort();
  const swap = (
    code: string,
    extra: Array<{ column: string; desktop: string; web: string }> = [],
  ) =>
    [
      { column: 'AC_CODE', desktop: 'C0001', web: 'P0001' },
      { column: 'LD_CODE', desktop: 'P0001', web: 'C0001' },
      ...extra,
    ].map((d) => ({ ...d, rowKey: `LEDR_KEY=${cashKey(code)}` }));

  it('lists the swapped party and cash account of a cash receipt 01 and payment 04 row', () => {
    for (const [code, book] of [
      ['01', 'CASH REC'],
      ['04', 'CASH PAY'],
    ])
      expect(group('CASH/BANK', 'ROJ_MEL_DATA', swap(code!), cashTables(code!, book!))).toEqual([
        'AC_CODE build-difference LISTED',
        'LD_CODE build-difference LISTED',
      ]);
  });

  it('keeps a swap with a money difference in the same row, a half swap, another slot or a bank book as other', () => {
    expect(
      group(
        'CASH/BANK',
        'ROJ_MEL_DATA',
        swap('01', [{ column: 'CR_AMT', desktop: '100.00', web: '101.00' }]),
        cashTables('01', 'CASH REC'),
      ),
    ).toEqual(['AC_CODE value', 'CR_AMT value', 'LD_CODE value']);
    const half = swap('01');
    half[1] = { ...half[1]!, desktop: 'P0002' };
    expect(group('CASH/BANK', 'ROJ_MEL_DATA', half, cashTables('01', 'CASH REC'))).toEqual([
      'AC_CODE value',
      'LD_CODE value',
    ]);
    expect(group('CASH/BANK', 'ROJ_MEL_DATA', swap('02'), cashTables('02', 'CASH REC'))).toEqual([
      'AC_CODE value',
      'LD_CODE value',
    ]);
    expect(group('CASH/BANK', 'ROJ_MEL_DATA', swap('01'), cashTables('01', 'BANK REC'))).toEqual([
      'AC_CODE value',
      'LD_CODE value',
    ]);
    expect(group('SALES', 'ROJ_MEL_DATA', swap('01'), cashTables('01', 'CASH REC'))).toEqual([
      'AC_CODE value',
      'LD_CODE value',
    ]);
  });

  const purchase = (oth: string, othTax: string | undefined, hm: string, hmTax: string) => {
    const columns = ['TOT_AMT', 'OTH_AMT', 'HM_AMT', 'HM_TAX_AMT'];
    const values = ['11800.00', oth, hm, hmTax];
    if (othTax !== undefined) {
      columns.push('OTH_TAX_AMT');
      values.push(othTax);
    }
    return {
      PR_DATA: {
        columns: columns.map((name) => ({ name, type: 'float', scale: 2 })),
        rows: [values],
      },
      TAX_DATA: {
        columns: [
          { name: 'SR_NO', type: 'float', scale: 0 },
          { name: 'TAX_CODE', type: 'varchar', scale: null },
          { name: 'TOT_AMT', type: 'float', scale: 2 },
        ],
        // The older build wrote row 1 like row 2: TOT - (HM + HM_TAX).
        rows: [
          ['1', 'G3', String(11800 - Number(hm) - Number(hmTax))],
          ['2', 'G3', String(11800 - Number(hm) - Number(hmTax))],
        ],
      },
    };
  };
  const tot = (desktop: number, web: number) => [
    { column: 'TOT_AMT', desktop: desktop.toFixed(2), web: web.toFixed(2), rowKey: 'TAX_CODE=G3' },
  ];

  const TAX_COLUMNS = [
    { name: 'SR_NO', type: 'float', scale: 0 },
    { name: 'TAX_CODE', type: 'varchar', scale: null },
    { name: 'TOT_AMT', type: 'float', scale: 2 },
  ];
  const webTax = (row1: number, row2: number) => ({
    TAX_DATA: {
      columns: TAX_COLUMNS,
      rows: [
        ['1', 'G3', String(row1)],
        ['2', 'G3', String(row2)],
      ],
    },
  });

  it('lists purchase tax row 1 TOT_AMT stored as TOT - HM where the source takes off the other charges too', () => {
    // TOT 11800, OTH 200, HM 100, HM tax 18: data 11682 (row 2's TOT - (HM + HM tax)), source
    // 11800 - (200 + 0 + 100 + 18) = 11482 (Ac_Tax.cs:122).
    const tables = purchase('200.00', undefined, '100.00', '18.00');
    expect(group('PURCHASE', 'TAX_DATA', tot(11682, 11482), tables, webTax(11482, 11682))).toEqual([
      'TOT_AMT build-difference LISTED',
    ]);
    // With an other-charges tax column: 11800 - (200 + 36 + 100 + 18) = 11446.
    const taxed = purchase('200.00', '36.00', '100.00', '18.00');
    expect(group('PURCHASE', 'TAX_DATA', tot(11682, 11446), taxed, webTax(11446, 11682))).toEqual([
      'TOT_AMT build-difference LISTED',
    ]);
  });

  it('keeps any other TOT_AMT difference, row 2, and every other family as other', () => {
    const tables = purchase('200.00', undefined, '100.00', '18.00');
    const web = webTax(11482, 11682);
    expect(group('PURCHASE', 'TAX_DATA', tot(11682, 11481), tables, webTax(11481, 11682))).toEqual([
      'TOT_AMT value',
    ]);
    expect(group('PURCHASE', 'TAX_DATA', tot(11681, 11482), tables, web)).toEqual([
      'TOT_AMT value',
    ]);
    // The source value on the web's row 2, not row 1.
    expect(group('PURCHASE', 'TAX_DATA', tot(11682, 11482), tables, webTax(11682, 11482))).toEqual([
      'TOT_AMT value',
    ]);
    // No other charges: nothing for the older build to have left in.
    const none = purchase('0.00', undefined, '100.00', '18.00');
    expect(group('PURCHASE', 'TAX_DATA', tot(11682, 11582), none, webTax(11582, 11682))).toEqual([
      'TOT_AMT value',
    ]);
    expect(group('PURCHASE', 'TAX_DATA', tot(11682, 11482), {}, web)).toEqual(['TOT_AMT value']);
    expect(group('PURCHASE', 'TAX_DATA', tot(11682, 11482), tables)).toEqual(['TOT_AMT value']);
    expect(group('WH SALES', 'TAX_DATA', tot(11682, 11482), tables, web)).toEqual([
      'TOT_AMT value',
    ]);
  });
});
