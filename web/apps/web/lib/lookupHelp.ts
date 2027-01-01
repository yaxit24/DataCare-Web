import type { HelpColumn, HelpName } from './msHelp';

/**
 * The F1 help of a code box (LookupPicker), U125. The desktop opens MS_HELP over its help query, whose column aliases end
 * in their type letter and whose ColWidth sizes them; the query has no row limit. The box asks its source for the help
 * (`help=Y`): the server answers every row of the desktop query in its ORDER BY (modules/masters/lookup.ts and the
 * screens' own sources), and this file names the desktop call's columns for that source: the generic lookup by entity, a
 * screen's own source by its path. An unknown source shows its code and name.
 */

/** The query string of the help request: every row, not a page. */
export const LOOKUP_HELP_QUERY = 'q=&help=Y';

/** [row field, desktop alias (type letter last), ColWidth]. */
type Column = readonly [field: string, alias: HelpName, width: number];
interface Spec {
  /** The dialog's name, "<title> help", when the box has no label of its own. */
  title: string;
  columns: readonly Column[];
}

/** The party help of the voucher screens (TR_PURC.cs:14634-14655; TR_CASH.cs:2229-2247, TR_SALE_ORD.cs:10462-10480). */
const PARTY: Spec = {
  title: 'Party',
  columns: [
    ['name', 'AcNameL', 270],
    ['code', 'AcCodeL', 80],
    ['group', 'GroupL', 170],
    ['area', 'AreaL', 180],
    ['address', 'AddressL', 220],
    ['AC_CITY', 'CityL', 160],
    ['AC_MOBILE', 'MobileL', 110],
  ],
};

/**
 * The Sales screen's party help (TR_SALE.cs:17695-17740, B142): the Purchase party help with Area narrowed to 150 and City
 * to 140, and PanNoL 110 after the six hidden columns. The server leaves out account group 15 outside the Standard edition.
 */
export const SALE_PARTY_PATH = '/lookup/accounts?form=sale';
/** SOR-090: the Sales Order's UPI account help, the party help over the bank and card groups (TR_SALE_ORD.cs:3828-3877). */
export const ORDER_UPI_PATH = '/lookup/accounts?form=order-upi';
/** Approval Isu and Rtn: the party help without account group 15 (TR_APR_ISU.cs:7376-7387). */
export const APPROVAL_PARTY_PATH = '/lookup/accounts?form=approval';
/**
 * The Sales item row's item and tag boxes: the book's own item type only ('A' = all, FormItmType), and no BULK_SALE 'N' item
 * on a row without a tag (TR_SALE.cs:12234-12249, :12659-12663).
 */
export const saleItemPath = (itmType: string | undefined): string =>
  `/lookup/items?form=sale&itType=${encodeURIComponent(itmType || 'A')}`;
export const saleTagPath = (itmType: string | undefined): string =>
  `/lookup/available-tags?itType=${encodeURIComponent(itmType || 'A')}`;
/**
 * U225: the Approval Isu TagNo help (TR_APR_ISU.cs:4949-4963): the in-stock tags and, as its query has no
 * TAG_NO <> 'N', the loose pieces in stock as TagNo N, sorted by TAG_NO with the tags.
 */
export const APPROVAL_TAG_PATH = '/lookup/available-tags?form=approval';
/** The same help with the design first, when CO_SET_NEW.DESIGN_HELP is Y (TR_APR_ISU.cs:4946-4954). */
export const APPROVAL_TAG_DESIGN_PATH = '/lookup/available-tags?form=approval&first=design';
/** The same for the items given on a Sales Return (TR_SALE_RTN.cs:8497-8504). */
export const RETURN_TAG_DESIGN_PATH = '/lookup/available-tags?form=return&first=design';

/** The tags in stock with the design first: Tag Cancel (TR_TAG_CAN.cs:3875-3879). */
export const TAG_DESIGN_PATH = '/lookup/available-tags?first=design';

/** The same tags with the item before the design: Purchase Return (TR_KR_ISU.cs:3322) and Sales Order (TR_SALE_ORD.cs:7502). */
export const TAG_BY_ITEM_PATH = '/lookup/available-tags?form=by-item';

const cell = (row: unknown, key: string): string =>
  String((row as Record<string, unknown>)[key] ?? '').trim();
const order = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
/** ORDER BY SUBSTRING(DESIGN_NO,1,2), LEN(DESIGN_NO), DESIGN_NO, TAG_NO (TR_SALE_RTN.cs:8500). */
export function byDesign(a: unknown, b: unknown): number {
  const [x, y] = [cell(a, 'DESIGN_NO').toUpperCase(), cell(b, 'DESIGN_NO').toUpperCase()];
  return (
    order(x.slice(0, 2), y.slice(0, 2)) ||
    x.length - y.length ||
    order(x, y) ||
    order(cell(a, 'code'), cell(b, 'code'))
  );
}
const SALE_PARTY: Spec = {
  title: 'Party',
  columns: [
    ['name', 'AcNameL', 270],
    ['code', 'AcCodeL', 80],
    ['group', 'GroupL', 170],
    ['area', 'AreaL', 150],
    ['address', 'AddressL', 220],
    ['AC_CITY', 'CityL', 140],
    ['AC_MOBILE', 'MobileL', 110],
    ['panNo', 'PanNoL', 110],
  ],
};

/**
 * The Cheque and Card rows' account help of Purchase and Wh Sales: AcNameL 400, AcCodeL 100, GrNameL 250, the group's name
 * (TR_PURC.cs:14756-14766, TR_WH_SALE.cs:15077-15086).
 */
export const BANK_HELP_PATH = '/lookup/accounts?acGroups=02,22,03,23';
export const CARD_HELP_PATH = '/lookup/accounts?acGroups=19,22,23';

const BY_ENTITY: Record<string, Spec> = {
  accounts: PARTY,
  customers: PARTY,
  // The voucher grids' item help (TR_PURC.cs:10463-10471): ItemNameL 300, ItCodeL 100, GroupL 250 (the rest hidden).
  items: {
    title: 'Item',
    columns: [
      ['name', 'ItemNameL', 300],
      ['code', 'ItCodeL', 100],
      ['group', 'GroupL', 250],
    ],
  },
  // MS_ITEM.cs:3410-3416.
  groups: {
    title: 'Group',
    columns: [
      ['name', 'GrNameL', 300],
      ['code', 'GrCodeL', 100],
      ['GR_TYPE', 'TypeL', 100],
      ['TRAD_TYPE', 'TradTypeL', 100],
    ],
  },
  // MS_ITEM.cs:3094-3098.
  products: {
    title: 'Product',
    columns: [
      ['name', 'PrNameL', 300],
      ['code', 'PrCodeL', 100],
    ],
  },
  // The Counter cells of the vouchers (TR_SALE_RTN.cs:4186-4190, and the same in every other form).
  counters: {
    title: 'Counter',
    columns: [
      ['name', 'CounterL', 400],
      ['code', 'CodeL', 100],
    ],
  },
  // TR_CASH.cs:3612-3616.
  employees: {
    title: 'Employee',
    columns: [
      ['name', 'EmpNameL', 300],
      ['code', 'EmpL', 100],
    ],
  },
  // MS_STK_LIMIT.cs:1330-1335.
  labour: {
    title: 'Labour',
    columns: [
      ['code', 'LbrCodeL', 90],
      ['name', 'CategoryL', 250],
      ['LBR_VAL', 'LbrValueR', 110],
    ],
  },
  // TR_PURC.cs:9936-9950 (DesignIdL has no width, so it is hidden).
  'item-designs': {
    title: 'Design',
    columns: [
      ['code', 'DesignL', 120],
      ['name', 'BookNameL', 120],
      ['product', 'ProductL', 150],
      ['size', 'SizeL', 110],
      ['krName', 'KrNameL', 100],
      ['touch', 'TouchR', 100],
      ['west', 'WestPrcR', 100],
      ['labourPct', 'LbrPrcR', 100],
      ['labourRate', 'LbrRateR', 100],
    ],
  },
  // TR_PURC.cs:9998-10003.
  'karigar-codes': {
    title: 'Karigar',
    columns: [
      ['name', 'KarigarL', 400],
      ['code', 'CodeL', 100],
    ],
  },
  // /lookup/tags: code TAG_NO and name IT_CODE with the weights (TR_SALE.cs:12381-12393 without ItName and DesignNo).
  tags: {
    title: 'Tag',
    columns: [
      ['code', 'TagNoL', 120],
      ['name', 'ItCodeL', 100],
      ['ITM_GWT', 'GrWtW', 100],
      ['ITM_NWT', 'NetWtW', 100],
      ['ITM_MRP', 'MrpR', 110],
    ],
  },
  // The in-stock tags (TR_SALE.cs:12381-12393).
  'available-tags': {
    title: 'Tag',
    columns: [
      ['code', 'TagNoL', 120],
      ['DESIGN_NO', 'DesignNoL', 120],
      ['IT_NAME', 'ItNameL', 300],
      ['IT_CODE', 'ItCodeL', 100],
      ['ITM_GWT', 'GrWtW', 100],
      ['ITM_NWT', 'NetWtW', 100],
      ['ITM_MRP', 'MrpR', 110],
    ],
  },
  // RP_ALL.cs:7411-7416 (ORDER BY PR_CODE).
  'report-products': {
    title: 'Product',
    columns: [
      ['name', 'ProdNameL', 300],
      ['code', 'CodeL', 100],
    ],
  },
  // RP_ALL.cs:7627-7633.
  locations: {
    title: 'lc Code',
    columns: [
      ['code', 'CodeL', 70],
      ['name', 'NameL', 280],
      ['LC_ADD1', 'AddressL', 300],
      ['LC_CITY', 'CityL', 250],
    ],
  },
  // RP_ALL.cs:9623-9628 (the name is the value of the box).
  'order-customers': {
    title: 'Cust Name',
    columns: [
      ['code', 'CustomerNameL', 300],
      ['name', 'AcCodeL', 100],
    ],
  },
  // RP_STOCK.cs:6148-6156 (ORDER BY IT_TYPE, IT_NAME).
  'stock-items': {
    title: 'Item',
    columns: [
      ['name', 'ItNameL', 300],
      ['code', 'ItCodeL', 100],
      ['IT_TYPE', 'TypeL', 100],
      ['GR_CODE', 'GrCodeL', 100],
    ],
  },
  // RP_STOCK.cs:6182-6190.
  'stock-designs': {
    title: 'Design',
    columns: [
      ['code', 'DesignL', 150],
      ['name', 'ItNameL', 250],
      ['IT_CODE', 'ItCodeL', 100],
      ['IT_TYPE', 'TypeL', 90],
    ],
  },
  // RP_TAG.cs:10713-10726.
  'stock-tags': {
    title: 'Tag',
    columns: [
      ['code', 'TagNoL', 110],
      ['DESIGN_NO', 'DesignL', 120],
      ['name', 'ItNameL', 300],
      ['IT_CODE', 'ItCodeL', 100],
    ],
  },
  // RP_HUID.cs:2235-2241, the same tags.
  'huid-tags': {
    title: 'Tag',
    columns: [
      ['code', 'TagNoL', 120],
      ['name', 'ItNameL', 300],
      ['IT_CODE', 'ItCodeL', 100],
    ],
  },
  // RP_LEDR.cs:8153-8158 (GrL has no width, so it is hidden).
  'ac-groups': {
    title: 'Ac Group',
    columns: [
      ['code', 'GrCodeL', 100],
      ['name', 'AcGroupL', 300],
      ['AC_SUB_GR', 'MainGroupL', 300],
    ],
  },
  // RP_LEDR.cs:9291-9296.
  'ledger-khata': {
    title: 'Khata',
    columns: [
      ['code', 'KhataNoL', 100],
      ['name', 'PartyNameL', 300],
      ['address', 'AddressL', 250],
      ['AC_CITY', 'CityL', 170],
    ],
  },
  // RP_LEDR.cs:9523-9529.
  'ledger-refs': {
    title: 'Ref by',
    columns: [
      ['name', 'AcNameL', 300],
      ['code', 'AcCodeL', 100],
      ['AC_CITY', 'CityL', 220],
      ['address', 'AddressL', 280],
      ['AC_MOBILE', 'MobileL', 120],
    ],
  },
  // UT_TAG_PRINT.cs:5454-5458.
  books: {
    title: 'Book',
    columns: [
      ['name', 'BookNameL', 300],
      ['code', 'BookL', 100],
    ],
  },
  // TR_PURC.cs:5742-5747 (DM_NAME As ItemNameL, DM_CODE As ItCodeL).
  diamonds: {
    title: 'Diamond',
    columns: [
      ['name', 'ItemNameL', 300],
      ['code', 'ItCodeL', 100],
    ],
  },
};

const ACCOUNT_CODE_NAME = (name: number): readonly Column[] => [
  ['name', 'AcNameL', name],
  ['code', 'AcCodeL', 100],
];
const ITEM_GROUPS: readonly Column[] = [
  ['name', 'GrNameL', 300],
  ['code', 'GrCodeL', 100],
  ['type', 'TypeL', 100],
  ['trade', 'TradTypeL', 100],
];

const SETTLEMENT_ACCOUNT: Spec = {
  title: 'Account',
  columns: [...ACCOUNT_CODE_NAME(400), ['group', 'GrNameL', 250]],
};

/** The screens' own help sources, by the path the box asks (each answers every row for `help=Y`). */
const TAGS_BY_DESIGN: Spec = {
  title: 'Tag',
  columns: [
    ['DESIGN_NO', 'DesignNoL', 120],
    ['code', 'TagNoL', 120],
    ...BY_ENTITY['available-tags']!.columns.slice(2),
  ],
};

const TAG_COLUMNS = BY_ENTITY['available-tags']!.columns;
const TAGS_BY_ITEM: Spec = {
  title: 'Tag',
  columns: [
    TAG_COLUMNS[0]!,
    TAG_COLUMNS[2]!,
    TAG_COLUMNS[3]!,
    TAG_COLUMNS[1]!,
    ...TAG_COLUMNS.slice(4),
  ],
};

const BY_PATH: Record<string, Spec> = {
  [TAG_BY_ITEM_PATH]: TAGS_BY_ITEM,
  [ORDER_UPI_PATH]: PARTY,
  [BANK_HELP_PATH]: SETTLEMENT_ACCOUNT,
  [CARD_HELP_PATH]: SETTLEMENT_ACCOUNT,
  // TR_PURC.cs:10018-10034: F1 in OrdNo of a tag row (the columns without a width are hidden).
  '/purchases/order-issues': {
    title: 'Order',
    columns: [
      ['name', 'CustNameL', 250],
      ['code', 'VchNoL', 80],
      ['design', 'DesignL', 100],
      ['itemName', 'ItNameL', 180],
      ['remark', 'OrderDescL', 200],
      ['size', 'SizeL', 80],
      ['srNo', 'SrNoM', 60],
      ['year', 'YearL', 100],
      ['book', 'BookL', 70],
      ['karigar', 'KrgrL', 125],
      ['lcCode', 'OrdLcM', 60],
    ],
  },
  // TR_APR_ISU.cs:4953-4963: the same columns and ColWidths as the Sales tag help.
  [APPROVAL_TAG_PATH]: BY_ENTITY['available-tags']!,
  [APPROVAL_PARTY_PATH]: PARTY,
  [APPROVAL_TAG_DESIGN_PATH]: TAGS_BY_DESIGN,
  [RETURN_TAG_DESIGN_PATH]: TAGS_BY_DESIGN,
  // TR_TAG_OPBL.cs:8101-8118: the tag grid's item cell opens ItemNameL 300, ItCodeL 100, GroupL 250 (the rest hidden,
  // ColWidth 0), narrowed by the Item Type combo; the screen's path carries its scope and type in a query.
  '/stock/tag-opening/items': BY_ENTITY.items!,
  // MS_ITEM.cs:3094-3098 and :3410-3416.
  '/masters/item-master/products': BY_ENTITY.products!,
  '/masters/item-master/groups': { title: 'Group', columns: ITEM_GROUPS },
  // MS_AUTO_ITEM.cs:3259-3266.
  '/masters/auto-item/groups': {
    title: 'Group',
    columns: [...ITEM_GROUPS, ['hsn', 'HsnCodeL', 120]],
  },
  // MS_TAX.cs:2039-2043 (GroupL has no width, so it is hidden) and :1252-1257.
  '/masters/tax-master/accounts?kind=header': { title: 'Account', columns: ACCOUNT_CODE_NAME(300) },
  '/masters/tax-master/accounts?kind=component': {
    title: 'Account',
    columns: [...ACCOUNT_CODE_NAME(400), ['groupName', 'GrNameL', 350]],
  },
  // MS_GROUP.cs:2208-2212, :2246-2250 (GroupL hidden) and :2284-2288.
  '/masters/group-master/accounts?kind=sale': { title: 'Account', columns: ACCOUNT_CODE_NAME(300) },
  '/masters/group-master/accounts?kind=purchase': {
    title: 'Account',
    columns: ACCOUNT_CODE_NAME(300),
  },
  '/masters/group-master/trade-types': {
    title: 'Trade Type',
    columns: [
      ['name', 'TradNameL', 300],
      ['code', 'CodeL', 100],
    ],
  },
  // MS_EMP.cs:1644-1649.
  '/masters/employee-master/accounts': {
    title: 'Account',
    columns: [...ACCOUNT_CODE_NAME(300), ['group', 'AcGrL', 100]],
  },
  // MS_BOOK.cs:2318-2324.
  '/masters/books-master/accounts': {
    title: 'Account',
    columns: [...ACCOUNT_CODE_NAME(300), ['group', 'GroupL', 100], ['groupName', 'GrNameL', 250]],
  },
  // RP_CASH_BANK.cs:3657-3667 (the Party Code help names the party help's seven columns over the cash, bank, card and
  // loan accounts) and :4693-4702 (BookNameL 300, BookL 100).
  '/reports/cash-book/accounts': BY_ENTITY.accounts!,
  '/reports/cash-book/books': BY_ENTITY.books!,
  // The Sales item row's boxes (saleItemPath, saleTagPath): the same columns whatever the book's item type.
  '/lookup/items': BY_ENTITY.items!,
  '/lookup/available-tags': BY_ENTITY['available-tags']!,
  // TR_SALE.cs:6529-6552: the open sales returns of the bill's party.
  '/sales/credit-notes': {
    title: 'Credit note',
    columns: [
      ['name', 'PartyNameL', 320],
      ['acCode', 'AcCodeL', 100],
      ['code', 'VchNoL', 95],
      ['vchDate', 'OrderDtL', 130],
      ['amount', 'CrntAmtR', 115],
      ['adjusted', 'AdjAmtR', 115],
    ],
  },
  // TR_SALE.cs:17695-17740 (B142).
  [SALE_PARTY_PATH]: SALE_PARTY,
  // The settlement account boxes limited to their account groups (TR_WH_SALE.cs:16211-16275): AcNameL 400, AcCodeL 100.
  '/lookup/accounts': {
    title: 'Account',
    columns: [
      ['name', 'AcNameL', 400],
      ['code', 'AcCodeL', 100],
    ],
  },
  // TR_SALE_RTN.cs:8338-8357: the voucher item help without the BULK_SALE 'N' items.
  '/lookup/items?form=return-given': BY_ENTITY.items!,
  // TR_SALE_RTN.cs:16011-16035: the Sales Return's cheque and card accounts.
  '/sales/settlement-accounts?form=hallmark&kind=bank': SETTLEMENT_ACCOUNT,
  '/sales/settlement-accounts?form=hallmark&kind=card': SETTLEMENT_ACCOUNT,
  // B246: the Sales totals grid's cheque (row 6) and card (row 7) account help, TR_SALE.cs:18624-18640: AcNameL 400,
  // AcCodeL 100, GrNameL 250 (the account group's AC_GR_NAME).
  '/sales/settlement-accounts?form=sale&kind=card': SETTLEMENT_ACCOUNT,
  '/sales/settlement-accounts?form=sale&kind=bank': SETTLEMENT_ACCOUNT,
  // TR_SALE_ORD.cs:10930-10966: the order's cheque (row 4) and card (row 5) account help, the same columns.
  '/sales-orders/settlement-accounts?kind=card': SETTLEMENT_ACCOUNT,
  '/sales-orders/settlement-accounts?kind=bank': SETTLEMENT_ACCOUNT,
};

export interface LookupHelp<T> {
  title: string;
  columns: HelpColumn[];
  rows: T[];
}

/**
 * The help of a LookupPicker over `entity`, asked of `searchPath` (a screen's own source) or of the generic lookup, from
 * the rows the source answered. The rows keep the source's order: it is the desktop query's ORDER BY.
 */
export function lookupHelp<T>(
  entity: string,
  searchPath: string | undefined,
  rows: readonly T[],
): LookupHelp<T> {
  const byDesignFirst = /^\/lookup\/available-tags\?.*\bfirst=design\b/.test(searchPath ?? '');
  const spec: Spec = (byDesignFirst
    ? TAGS_BY_DESIGN
    : searchPath
      ? (BY_PATH[searchPath] ?? BY_PATH[searchPath.split('?')[0] ?? ''])
      : BY_ENTITY[entity]) ?? {
    title: entity,
    columns: [
      ['code', 'CodeL', 100],
      ['name', 'NameL', 300],
    ],
  };
  return {
    title: spec.title,
    columns: spec.columns.map(([key, name, width]) => ({ key, name, width })),
    rows: spec === TAGS_BY_DESIGN ? [...rows].sort(byDesign) : [...rows],
  };
}
