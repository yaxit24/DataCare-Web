import { describe, expect, it } from 'vitest';
import {
  BANK_HELP_PATH,
  CARD_HELP_PATH,
  ORDER_UPI_PATH,
  lookupHelp,
  LOOKUP_HELP_QUERY,
  RETURN_TAG_DESIGN_PATH,
  TAG_BY_ITEM_PATH,
} from '../lib/lookupHelp';

/**
 * U125: F1 in a code box opens MS_HELP over the box's whole help query (`help=Y`). The server answers the desktop
 * query's rows in its ORDER BY; the help shows the desktop call's columns (alias with its type letter, ColWidth) for the
 * box's source: the generic lookup by entity, a screen's own source by its path.
 */
const cols = (help: { columns: Array<{ key: string; name: string; width?: number }> }) =>
  help.columns.map((c) => [c.key, c.name, c.width]);

describe('lookupHelp: the generic lookup by entity', () => {
  it('the party help: AcName 270, AcCode 80, Group 170, Area 180, Address 220, City 160, Mobile 110 (TR_PURC.cs:14634-14655)', () => {
    const rows = [{ code: '00007', name: 'ALPHA GOLD', group: 'SUNDRY DEBTORS' }];
    const help = lookupHelp('accounts', undefined, rows);
    expect(help.title).toBe('Party');
    expect(cols(help)).toEqual([
      ['name', 'AcNameL', 270],
      ['code', 'AcCodeL', 80],
      ['group', 'GroupL', 170],
      ['area', 'AreaL', 180],
      ['address', 'AddressL', 220],
      ['AC_CITY', 'CityL', 160],
      ['AC_MOBILE', 'MobileL', 110],
    ]);
    expect(cols(lookupHelp('customers', undefined, []))).toEqual(cols(help));
  });
  it('keeps the rows in the order the server gave, the desktop ORDER BY', () => {
    const rows = [
      { code: '00012', name: 'ZETA' },
      { code: '00007', name: 'ALPHA' },
    ];
    expect(lookupHelp('accounts', undefined, rows).rows).toEqual(rows);
  });
  it('the item help: ItemName 300, ItCode 100, Group 250 (TR_PURC.cs:10463-10471)', () => {
    const help = lookupHelp('items', undefined, []);
    expect(help.title).toBe('Item');
    expect(cols(help)).toEqual([
      ['name', 'ItemNameL', 300],
      ['code', 'ItCodeL', 100],
      ['group', 'GroupL', 250],
    ]);
  });
  it("the tag grid's item cell asks its own source, which shows the same three columns whatever scope its path carries (TR_TAG_OPBL.cs:8101-8118)", () => {
    const path = '/stock/tag-opening/items?coBook=TOP&coYear=2026-2027&lcCode=01&itType=G';
    const help = lookupHelp('items', path, [{ code: 'GLD22', name: 'GOLD', group: 'E2E GOLD' }]);
    expect(help.title).toBe('Item');
    expect(cols(help)).toEqual([
      ['name', 'ItemNameL', 300],
      ['code', 'ItCodeL', 100],
      ['group', 'GroupL', 250],
    ]);
    expect(cols(lookupHelp('items', '/stock/tag-opening/items', []))).toEqual(cols(help));
  });
  it('the labour help: LbrCode 90, Category 250, Value 110 (MS_STK_LIMIT.cs:1330-1335)', () => {
    expect(cols(lookupHelp('labour', undefined, []))).toEqual([
      ['code', 'LbrCodeL', 90],
      ['name', 'CategoryL', 250],
      ['LBR_VAL', 'LbrValueR', 110],
    ]);
  });
  it('products, employees and the tags', () => {
    expect(cols(lookupHelp('products', undefined, []))).toEqual([
      ['name', 'PrNameL', 300],
      ['code', 'PrCodeL', 100],
    ]);
    expect(cols(lookupHelp('employees', undefined, []))).toEqual([
      ['name', 'EmpNameL', 300],
      ['code', 'EmpL', 100],
    ]);
    expect(cols(lookupHelp('available-tags', undefined, []))).toEqual([
      ['code', 'TagNoL', 120],
      ['DESIGN_NO', 'DesignNoL', 120],
      ['IT_NAME', 'ItNameL', 300],
      ['IT_CODE', 'ItCodeL', 100],
      ['ITM_GWT', 'GrWtW', 100],
      ['ITM_NWT', 'NetWtW', 100],
      ['ITM_MRP', 'MrpR', 110],
    ]);
  });
});

describe("lookupHelp: a screen's own source by its path", () => {
  it('PRT-033, SOR-041: the tag help of Purchase Return and Sales Order (TR_KR_ISU.cs:3322-3334, TR_SALE_ORD.cs:7502)', () => {
    expect(cols(lookupHelp('available-tags', TAG_BY_ITEM_PATH, []))).toEqual([
      ['code', 'TagNoL', 120],
      ['IT_NAME', 'ItNameL', 300],
      ['IT_CODE', 'ItCodeL', 100],
      ['DESIGN_NO', 'DesignNoL', 120],
      ['ITM_GWT', 'GrWtW', 100],
      ['ITM_NWT', 'NetWtW', 100],
      ['ITM_MRP', 'MrpR', 110],
    ]);
  });
  it('Item master Pr Code and Gr Code (MS_ITEM.cs:3094-3098, :3410-3416)', () => {
    expect(cols(lookupHelp('products', '/masters/item-master/products', []))).toEqual([
      ['name', 'PrNameL', 300],
      ['code', 'PrCodeL', 100],
    ]);
    expect(cols(lookupHelp('groups', '/masters/item-master/groups', []))).toEqual([
      ['name', 'GrNameL', 300],
      ['code', 'GrCodeL', 100],
      ['type', 'TypeL', 100],
      ['trade', 'TradTypeL', 100],
    ]);
  });
  it('Auto Item Group Code with its HSN (MS_AUTO_ITEM.cs:3259-3266)', () => {
    expect(cols(lookupHelp('groups', '/masters/auto-item/groups', []))).toEqual([
      ['name', 'GrNameL', 300],
      ['code', 'GrCodeL', 100],
      ['type', 'TypeL', 100],
      ['trade', 'TradTypeL', 100],
      ['hsn', 'HsnCodeL', 120],
    ]);
  });
  it('the Tax master: the header help hides its GroupL, the component help shows the group name (MS_TAX.cs:2039-2043, :1252-1257)', () => {
    expect(cols(lookupHelp('accounts', '/masters/tax-master/accounts?kind=header', []))).toEqual([
      ['name', 'AcNameL', 300],
      ['code', 'AcCodeL', 100],
    ]);
    expect(cols(lookupHelp('accounts', '/masters/tax-master/accounts?kind=component', []))).toEqual(
      [
        ['name', 'AcNameL', 400],
        ['code', 'AcCodeL', 100],
        ['groupName', 'GrNameL', 350],
      ],
    );
  });
  it('the Group master accounts and trade type (MS_GROUP.cs:2208-2212, :2246-2250, :2284-2288)', () => {
    for (const kind of ['sale', 'purchase'])
      expect(
        cols(lookupHelp('accounts', `/masters/group-master/accounts?kind=${kind}`, [])),
      ).toEqual([
        ['name', 'AcNameL', 300],
        ['code', 'AcCodeL', 100],
      ]);
    expect(cols(lookupHelp('trade-types', '/masters/group-master/trade-types', []))).toEqual([
      ['name', 'TradNameL', 300],
      ['code', 'CodeL', 100],
    ]);
  });
  it('the Employee and Books account helps (MS_EMP.cs:1644-1649, MS_BOOK.cs:2318-2324)', () => {
    expect(cols(lookupHelp('accounts', '/masters/employee-master/accounts', []))).toEqual([
      ['name', 'AcNameL', 300],
      ['code', 'AcCodeL', 100],
      ['group', 'AcGrL', 100],
    ]);
    expect(cols(lookupHelp('accounts', '/masters/books-master/accounts', []))).toEqual([
      ['name', 'AcNameL', 300],
      ['code', 'AcCodeL', 100],
      ['group', 'GroupL', 100],
      ['groupName', 'GrNameL', 250],
    ]);
  });
  it('the Cash Bank Party Code help lists the party help columns, the Book help the book columns (RP_CASH_BANK.cs:3657-3667, :4693-4702)', () => {
    expect(cols(lookupHelp('accounts', '/reports/cash-book/accounts', []))).toEqual([
      ['name', 'AcNameL', 270],
      ['code', 'AcCodeL', 80],
      ['group', 'GroupL', 170],
      ['area', 'AreaL', 180],
      ['address', 'AddressL', 220],
      ['AC_CITY', 'CityL', 160],
      ['AC_MOBILE', 'MobileL', 110],
    ]);
    expect(cols(lookupHelp('books', '/reports/cash-book/books', []))).toEqual([
      ['name', 'BookNameL', 300],
      ['code', 'BookL', 100],
    ]);
  });
  it('any other source: code and name, titled by the entity', () => {
    const rows = [{ code: '2024-2025/RCR/00001/1', name: 'A' }];
    const help = lookupHelp(
      'open customer repairs',
      '/repair-karigar-issues/open-lines?coBook=RKI',
      rows,
    );
    expect(help.title).toBe('open customer repairs');
    expect(cols(help)).toEqual([
      ['code', 'CodeL', 100],
      ['name', 'NameL', 300],
    ]);
    expect(help.rows).toEqual(rows);
  });
});

describe('the Cheque and Card account help', () => {
  it('shows the group name beside name and code (TR_PURC.cs:14756-14766, TR_WH_SALE.cs:15077-15086)', () => {
    for (const path of [BANK_HELP_PATH, CARD_HELP_PATH])
      expect(cols(lookupHelp('accounts', path, []))).toEqual([
        ['name', 'AcNameL', 400],
        ['code', 'AcCodeL', 100],
        ['group', 'GrNameL', 250],
      ]);
  });
  it('the counter help: Counter 400, Code 100 (SRT-062, TR_SALE_RTN.cs:4186-4190)', () => {
    expect(cols(lookupHelp('counters', undefined, []))).toEqual([
      ['name', 'CounterL', 400],
      ['code', 'CodeL', 100],
    ]);
  });
  it('the Sales Order UPI help has the party columns (SOR-090, TR_SALE_ORD.cs:3846-3854)', () => {
    expect(cols(lookupHelp('accounts', ORDER_UPI_PATH, []))).toEqual([
      ['name', 'AcNameL', 270],
      ['code', 'AcCodeL', 80],
      ['group', 'GroupL', 170],
      ['area', 'AreaL', 180],
      ['address', 'AddressL', 220],
      ['AC_CITY', 'CityL', 160],
      ['AC_MOBILE', 'MobileL', 110],
    ]);
  });
});

describe('the help request', () => {
  it('asks for the whole help query, not a page (help=Y)', () => {
    expect(LOOKUP_HELP_QUERY).toBe('q=&help=Y');
  });
});

describe('the tag help with DESIGN_HELP Y', () => {
  it('shows the design first and sorts by its first two letters, its length, the design and the tag (TR_SALE_RTN.cs:8497-8504)', () => {
    const row = (code: string, DESIGN_NO: string) => ({ code, DESIGN_NO });
    const rows = [
      row('T1', 'RN10'),
      row('T4', ''),
      row('T3', 'RN9'),
      row('T2', 'RN9'),
      row('T5', 'BG100'),
    ];
    const help = lookupHelp('available-tags', RETURN_TAG_DESIGN_PATH, rows);
    expect(cols(help).slice(0, 3)).toEqual([
      ['DESIGN_NO', 'DesignNoL', 120],
      ['code', 'TagNoL', 120],
      ['IT_NAME', 'ItNameL', 300],
    ]);
    expect(help.rows.map((r) => r.code)).toEqual(['T4', 'T5', 'T2', 'T3', 'T1']);
    // Without the setting the server's own order stays.
    expect(lookupHelp('available-tags', undefined, rows).rows).toEqual(rows);
  });
});
