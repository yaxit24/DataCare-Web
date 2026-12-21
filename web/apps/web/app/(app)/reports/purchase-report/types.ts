/** Client types for Report → Purchase Rpt (desktop RP_ALL, "Purchase Rpt" caption). Mirrors the API contract. */
export type PurchaseMode =
  'report' | 'register' | 'item' | 'bill' | 'party' | 'group' | 'party-summary';

/** The seven PanelPurc buttons in tab order, with their captions and access keys (RP_ALL.cs:5021-5130). */
export const PURCHASE_MODES: ReadonlyArray<{
  value: PurchaseMode;
  label: string;
  caption: string;
}> = [
  { value: 'report', label: 'Purc Report', caption: '&Purc Report' },
  { value: 'register', label: 'Purc Reg', caption: '&Purc Reg' },
  { value: 'item', label: 'Item Wise', caption: '&Item Wise' },
  { value: 'bill', label: 'Purchase Bill', caption: '&Purchase Bill' },
  { value: 'party', label: 'Party Purc', caption: '&Party Purc' },
  { value: 'group', label: 'Group Purc', caption: '&Group Purc' },
  { value: 'party-summary', label: 'Party Summ', caption: '&Party Summ' },
];

/** cboItemTyp items, a blank first (RP_ALL.cs:7097-7104, U157); the formula takes the first letter. */
export const ITEM_TYPES: ReadonlyArray<{ value: string; label: string }> = [
  { value: '', label: '' },
  { value: 'G', label: 'Gold' },
  { value: 'S', label: 'Silver' },
  { value: 'D', label: 'Diamond' },
  { value: 'R', label: 'Real Stone' },
  { value: 'E', label: 'Emitation' },
  { value: 'O', label: 'Other' },
  { value: 'P', label: 'Platinum' },
];

export interface PurchaseFilters {
  mode: PurchaseMode;
  fromDate: string;
  toDate: string;
  lcCode: string;
  coBook: string;
  prCode: string;
  grCode: string;
  acCode: string;
  city: string;
  area: string;
  itemType: string;
}

export type ColumnKind = 'text' | 'date' | 'money' | 'weight' | 'pcs' | 'rate';
export interface PurchaseColumn {
  key: string;
  caption: string;
  kind: ColumnKind;
  level: 'voucher' | 'line' | 'sub';
  slot?: string;
}
/** One printed line: `_band` is its label, `_kind` its sort (a row level, a group band, a total). */
export type PurchaseLine = Record<string, string> & { _band?: string; _kind?: string };

export interface PurchaseSelection {
  voucherCount: number;
  netAmt: number;
  taxAmt: number;
  totAmt: number;
  fine: number | null;
  nwt: number | null;
}

export interface PurchaseResult {
  mode: PurchaseMode;
  caption: string;
  template: string;
  title: string;
  columns: PurchaseColumn[];
  table: { lines: PurchaseLine[] };
  selection: PurchaseSelection;
  voucherCount: number;
  ignoredFilters: string[];
  cite: string;
}

export interface PurchaseOptions {
  cities: string[];
  areas: string[];
  /** The year's opening date (MOp_dt), the From box's default (RP_ALL.cs:7199-7201); null without a year row. */
  fromDate?: string | null;
}
