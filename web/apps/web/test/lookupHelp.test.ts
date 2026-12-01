import { describe, expect, it } from 'vitest';
import { lookupHelp, LOOKUP_HELP_ROWS } from '../lib/lookupHelp';

/**
 * U125: F1 in a code box opens MS_HELP over the rows the box's lookup returns. Each desktop help names its columns with
 * a type letter (`AC_NAME As AcNameL`) and sizes them with ColWidth; the web help of a LookupPicker shows, for its
 * entity, the desktop help's columns that the lookup's rows carry, in the desktop's order and ColWidth, and the rows in
 * the desktop query's ORDER BY.
 */
const cols = (help: { columns: Array<{ key: string; name: string; width?: number }> }) =>
  help.columns.map((c) => [c.key, c.name, c.width]);

describe('lookupHelp: the party help (accounts)', () => {
  // /lookup/accounts rows: code, name and the extras AC_GST_TYPE, AC_CITY, AC_MOBILE, AC_STATE (modules/masters/lookup.ts).
  const rows = [
    {
      code: '00012',
      name: 'ZETA JEWELLERS',
      AC_GST_TYPE: 'L',
      AC_CITY: 'SURAT',
      AC_MOBILE: '98',
      AC_STATE: 'GJ',
    },
    {
      code: '00007',
      name: 'ALPHA GOLD',
      AC_GST_TYPE: 'I',
      AC_CITY: 'MUMBAI',
      AC_MOBILE: '97',
      AC_STATE: 'MH',
    },
  ];
  it('shows AcName 270, AcCode 80, City 160 and Mobile 110, ordered by name (TR_PURC.cs:14634-14655)', () => {
    const help = lookupHelp('accounts', rows, { generic: true });
    expect(help.title).toBe('Party');
    expect(cols(help)).toEqual([
      ['name', 'AcNameL', 270],
      ['code', 'AcCodeL', 80],
      ['AC_CITY', 'CityL', 160],
      ['AC_MOBILE', 'MobileL', 110],
    ]);
    expect(help.rows.map((r) => r.code)).toEqual(['00007', '00012']);
  });
  it('a screen source that returns only code and name gets those two columns, in its own order', () => {
    const own = [
      { code: 'SALES', name: 'SALES A/C' },
      { code: 'FINESALE', name: 'FINE METAL SALE' },
    ];
    const help = lookupHelp('accounts', own, { generic: false });
    expect(cols(help)).toEqual([
      ['name', 'AcNameL', 270],
      ['code', 'AcCodeL', 80],
    ]);
    expect(help.rows).toEqual(own);
  });
  it('no rows: the two code columns, an empty grid', () => {
    const help = lookupHelp('customers', [], { generic: true });
    expect(cols(help)).toEqual([
      ['name', 'AcNameL', 270],
      ['code', 'AcCodeL', 80],
    ]);
    expect(help.rows).toEqual([]);
  });
});

describe('lookupHelp: the masters', () => {
  it('items: ItemName 300 and ItCode 100 by name (TR_PURC.cs:10463-10471)', () => {
    const help = lookupHelp(
      'items',
      [
        { code: 'RNG', name: 'RING', IT_TYPE: 'G', RATE_TYPE: 'N' },
        { code: 'BNG', name: 'BANGLE', IT_TYPE: 'G', RATE_TYPE: 'N' },
      ],
      { generic: true },
    );
    expect(help.title).toBe('Item');
    expect(cols(help)).toEqual([
      ['name', 'ItemNameL', 300],
      ['code', 'ItCodeL', 100],
    ]);
    expect(help.rows.map((r) => r.code)).toEqual(['BNG', 'RNG']);
  });
  it('products: PrName 300 and PrCode 100 by name (MS_ITEM.cs:3094-3098)', () => {
    const help = lookupHelp(
      'products',
      [
        { code: 'Y1', name: 'YELLOW' },
        { code: 'A1', name: 'ANKLET' },
      ],
      { generic: true },
    );
    expect(cols(help)).toEqual([
      ['name', 'PrNameL', 300],
      ['code', 'PrCodeL', 100],
    ]);
    expect(help.rows.map((r) => r.code)).toEqual(['A1', 'Y1']);
  });
  it('groups with their type and trade type when the source carries them (MS_ITEM.cs:3410-3416)', () => {
    const help = lookupHelp('groups', [{ code: 'E1', name: 'E2E GOLD', type: 'G', trade: 'T' }], {
      generic: false,
    });
    expect(cols(help)).toEqual([
      ['name', 'GrNameL', 300],
      ['code', 'GrCodeL', 100],
      ['type', 'TypeL', 100],
      ['trade', 'TradTypeL', 100],
    ]);
  });
  it('employees: EmpName 300 and Emp 100 by name (TR_CASH.cs:3612-3616)', () => {
    const help = lookupHelp(
      'employees',
      [
        { code: '002', name: 'ZUBIN' },
        { code: '001', name: 'ANIL' },
      ],
      { generic: true },
    );
    expect(cols(help)).toEqual([
      ['name', 'EmpNameL', 300],
      ['code', 'EmpL', 100],
    ]);
    expect(help.rows.map((r) => r.code)).toEqual(['001', '002']);
  });
});

describe('lookupHelp: the tag helps', () => {
  it('tags: TagNo, ItCode and the W and R columns, by tag (TR_SALE.cs:12381-12393)', () => {
    // /lookup/tags rows: code TAG_NO, name IT_CODE, ITM_NWT, ITM_GWT, ITM_TOUCH, ITM_FINE, ITM_RATE, ITM_MRP.
    const help = lookupHelp(
      'tags',
      [
        {
          code: 'RNG000002',
          name: 'RNG',
          ITM_NWT: 4,
          ITM_GWT: 4.2,
          ITM_TOUCH: 92,
          ITM_FINE: 3.68,
          ITM_RATE: 0,
          ITM_MRP: 0,
        },
        {
          code: 'RNG000001',
          name: 'RNG',
          ITM_NWT: 5,
          ITM_GWT: 5.1,
          ITM_TOUCH: 92,
          ITM_FINE: 4.6,
          ITM_RATE: 0,
          ITM_MRP: 0,
        },
      ],
      { generic: true },
    );
    expect(help.title).toBe('Tag');
    expect(cols(help)).toEqual([
      ['code', 'TagNoL', 120],
      ['name', 'ItCodeL', 100],
      ['ITM_GWT', 'GrWtW', 100],
      ['ITM_NWT', 'NetWtW', 100],
      ['ITM_MRP', 'MrpR', 110],
    ]);
    expect(help.rows.map((r) => r.code)).toEqual(['RNG000001', 'RNG000002']);
  });
  it('available tags: the whole desktop tag help, in the stock order the server returns', () => {
    const rows = [
      {
        code: 'T2',
        name: 'RING',
        TAG_NO: 'T2',
        DESIGN_NO: 'D9',
        IT_NAME: 'RING',
        IT_CODE: 'RNG',
        ITM_GWT: 5,
        ITM_NWT: 4.9,
        ITM_MRP: 0,
      },
      {
        code: 'T1',
        name: 'RING',
        TAG_NO: 'T1',
        DESIGN_NO: 'D1',
        IT_NAME: 'RING',
        IT_CODE: 'RNG',
        ITM_GWT: 6,
        ITM_NWT: 5.9,
        ITM_MRP: 0,
      },
    ];
    const help = lookupHelp('available-tags', rows, { generic: true });
    expect(cols(help)).toEqual([
      ['code', 'TagNoL', 120],
      ['DESIGN_NO', 'DesignNoL', 120],
      ['IT_NAME', 'ItNameL', 300],
      ['IT_CODE', 'ItCodeL', 100],
      ['ITM_GWT', 'GrWtW', 100],
      ['ITM_NWT', 'NetWtW', 100],
      ['ITM_MRP', 'MrpR', 110],
    ]);
    expect(help.rows).toEqual(rows);
  });
});

describe('lookupHelp: any other source', () => {
  it('code and name, in the order the source returns, titled by the entity', () => {
    const rows = [
      { code: '2024-2025/RCR/00002/1', name: 'B' },
      { code: '2024-2025/RCR/00001/1', name: 'A' },
    ];
    const help = lookupHelp('open customer repairs', rows, { generic: false });
    expect(help.title).toBe('open customer repairs');
    expect(cols(help)).toEqual([
      ['code', 'CodeL', 100],
      ['name', 'NameL', 300],
    ]);
    expect(help.rows).toEqual(rows);
  });
  it('asks the source for every row up to the help limit (the desktop help lists the whole query)', () => {
    expect(LOOKUP_HELP_ROWS).toBe(5000);
  });
});
