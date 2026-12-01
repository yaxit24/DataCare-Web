import type { HelpColumn } from './msHelp';

/**
 * The F1 help of a code box (LookupPicker), U125: the desktop opens MS_HELP over its help query, whose column aliases end
 * in their type letter and whose ColWidth sizes them. A LookupPicker's rows come from its lookup (`/lookup/:entity`, or
 * the screen's own source), so its help shows, for the box's entity, the desktop help's columns that the rows carry, in
 * the desktop's order and ColWidth. The generic lookup returns its rows by code; the help orders them as the desktop
 * query does. A screen's own source already returns its desktop help's order and keeps it.
 */

/** The F1 help asks its source for every row up to this many (the desktop help lists the whole query). */
export const LOOKUP_HELP_ROWS = 5000;

/** [row field, desktop alias (type letter last), ColWidth]. */
type Column = readonly [field: string, alias: string, width: number];
interface Spec {
  /** The dialog's name, "<title> help", when the box has no label of its own. */
  title: string;
  columns: readonly Column[];
  /** The desktop query's ORDER BY. */
  order: 'name' | 'code' | 'source';
}

/** The party help of every voucher (TR_PURC.cs:14634-14655; TR_SALE.cs:17705-17730, TR_CASH.cs:2229-2247 alike). */
const PARTY: Spec = {
  title: 'Party',
  columns: [
    ['name', 'AcNameL', 270],
    ['code', 'AcCodeL', 80],
    // GroupL 170, AreaL 180 and AddressL 220 are not in the lookup's rows.
    ['AC_CITY', 'CityL', 160],
    ['AC_MOBILE', 'MobileL', 110],
  ],
  order: 'name',
};
/** The stock help of the sale grid (TR_SALE.cs:12381-12393): TagNoL, DesignNoL, ItNameL, ItCodeL, weights, Mrp. */
const TAG_COLUMNS: readonly Column[] = [
  ['code', 'TagNoL', 120],
  ['DESIGN_NO', 'DesignNoL', 120],
  ['IT_NAME', 'ItNameL', 300],
  ['IT_CODE', 'ItCodeL', 100],
  ['ITM_GWT', 'GrWtW', 100],
  ['ITM_NWT', 'NetWtW', 100],
  ['ITM_MRP', 'MrpR', 110],
];

const SPECS: Record<string, Spec> = {
  accounts: PARTY,
  customers: PARTY,
  // The item help of the voucher grids (TR_PURC.cs:10463-10471); GroupL 250 is not in the lookup's rows.
  items: {
    title: 'Item',
    columns: [
      ['name', 'ItemNameL', 300],
      ['code', 'ItCodeL', 100],
    ],
    order: 'name',
  },
  // MS_ITEM.cs:3410-3416 (GrNameL 300, GrCodeL 100, TypeL 100, TradTypeL 100, ORDER BY GR_NAME).
  groups: {
    title: 'Group',
    columns: [
      ['name', 'GrNameL', 300],
      ['code', 'GrCodeL', 100],
      ['type', 'TypeL', 100],
      ['trade', 'TradTypeL', 100],
    ],
    order: 'name',
  },
  // MS_ITEM.cs:3094-3098 (PrNameL 300, PrCodeL 100, ORDER BY PR_NAME).
  products: {
    title: 'Product',
    columns: [
      ['name', 'PrNameL', 300],
      ['code', 'PrCodeL', 100],
    ],
    order: 'name',
  },
  // TR_CASH.cs:3612-3616 (EmpNameL 300, EmpL 100, ORDER BY EMP_NAME).
  employees: {
    title: 'Employee',
    columns: [
      ['name', 'EmpNameL', 300],
      ['code', 'EmpL', 100],
    ],
    order: 'name',
  },
  // /lookup/tags: code TAG_NO and name IT_CODE with the weights (ORDER BY A.TAG_NO, TR_SALE.cs:12381).
  tags: {
    title: 'Tag',
    columns: [
      ['code', 'TagNoL', 120],
      ['name', 'ItCodeL', 100],
      ['ITM_GWT', 'GrWtW', 100],
      ['ITM_NWT', 'NetWtW', 100],
      ['ITM_MRP', 'MrpR', 110],
    ],
    order: 'code',
  },
  // The in-stock tags, already in the stock's order (TAG_NO, then the instance).
  'available-tags': { title: 'Tag', columns: TAG_COLUMNS, order: 'source' },
  // UT_TAG_PRINT.cs:5454-5458 (BookNameL 300, BookL 100).
  books: {
    title: 'Book',
    columns: [
      ['name', 'BookNameL', 300],
      ['code', 'BookL', 100],
    ],
    order: 'name',
  },
  // TR_PURC.cs:5742-5747 (DM_NAME As ItemNameL 300, DM_CODE As ItCodeL 100).
  diamonds: {
    title: 'Diamond',
    columns: [
      ['name', 'ItemNameL', 300],
      ['code', 'ItCodeL', 100],
    ],
    order: 'name',
  },
};

export interface LookupHelp<T> {
  title: string;
  columns: HelpColumn[];
  rows: T[];
}

const text = (value: unknown) => (value === null || value === undefined ? '' : String(value));

/**
 * The help of a LookupPicker over `entity` from the rows its source returned. `generic` says the rows came from
 * `/lookup/:entity` (by code), which the help orders as the desktop query does; a screen's own source keeps its order.
 */
export function lookupHelp<T extends Record<string, unknown>>(
  entity: string,
  rows: readonly T[],
  { generic }: { generic: boolean },
): LookupHelp<T> {
  const spec: Spec = SPECS[entity] ?? {
    title: entity,
    columns: [
      ['code', 'CodeL', 100],
      ['name', 'NameL', 300],
    ],
    order: 'source',
  };
  const first: Record<string, unknown> = rows[0] ?? {};
  const columns = spec.columns
    .filter(
      ([field]) =>
        field === 'code' || field === 'name' || Object.prototype.hasOwnProperty.call(first, field),
    )
    .map(([key, name, width]) => ({ key, name, width }));
  const order = generic ? spec.order : 'source';
  const sorted =
    order === 'source'
      ? [...rows]
      : [...rows].sort((a, b) => text(a[order]).localeCompare(text(b[order])));
  return { title: spec.title, columns, rows: sorted };
}
