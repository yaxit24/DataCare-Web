import { round, vbVal } from '@datacare/core';
import { ApiError } from '../../../../lib/api';

/**
 * The Item master's texts, lists and field model (desktop MS_ITEM): the message texts of BtnSave_Click, BtnDelete_Click,
 * the validations and the tag panel, the combos, the number boxes with their MaxLength and places (:3559-3754), the form's
 * rows and the helpers that read a typed value the way the desktop's keys do. The screen is `page.tsx`.
 */
export const NO_RIGHTS = 'You Have No Rights.....';
export const NO_PRINT_RIGHTS = 'You Have No Print Rights.....';
export const SAVED = 'Data Are Saved.';
export const DELETED = 'Delete Success.';
export const DELETE_CONFIRM = 'Are You Sure To Delete This Record now?';
export const SELECT_FOR_DELETE = 'Please Select Item For Delete.';
export const IN_TRANSACTION = "You Can't Delete Record This Item Use in Transaction....";
export const DEFAULT_CODE = 'You Cant Delete Record This Item Code Is Default Code....';
export const PRODUCT_REQUIRED = 'Product Code Is Null Please Create Item Again..';
export const GROUP_REQUIRED = 'Group Code Is Null Please Create Item Again..';
export const CODE_REQUIRED = 'Item Code Is Null Please Create Item Again..';
export const NAME_REQUIRED = 'Please Insert Item Name';
export const TAG_CONFIRM = 'Are You Sure To Update This Item Tag With New Value... ?';
export const TAG_DONE = 'Item Tag Value Is Update.....';
export const SEARCH_TEXT = 'SEARCH RECORD';
export const codeTaken = (name: string) =>
  `This Item Code already Exist in  '${name}'  Item Name...Please Change It Code...`;
export const nameTaken = (code: string) =>
  `This Item Code already Exist in  '${code}'  Item Name...Please Change It Name...`;
export const existsQuestion = (name: string) =>
  `This Item already Exist in  '${name}' Item Name...You Want to Creat New Item...`;
export const DEFAULT_ITEMS = new Set([
  'SN',
  'RD',
  'OS',
  'OG',
  'OE',
  'HM',
  'FSL',
  'DM',
  '24CT',
  '999',
  'ORG',
  'ORS',
  'ORD',
  'OO',
]);

export const RATE_TYPES = [
  ['G', 'Gram Wise'],
  ['1', '10Gm Wise'],
  ['K', 'Kg Wise'],
  ['P', 'Pcs Wise'],
] as const;
export const OTHER_RATE_TYPES = [
  ['W', 'Weight'],
  ['P', 'Pcs'],
  ['F', 'Fix'],
] as const;
export type NumberKey =
  'lbrRate' | 'lbrPrc' | 'ghtPrc' | 'conPrc' | 'discPrc' | 'itemRate' | 'othRate' | 'bagWt';
/** The number boxes with their caption, MaxLength, width and Strings.Format places (:3559-3754). */
export const NUMBERS: Record<
  NumberKey,
  { label: string; max: number; width: number; places: number }
> = {
  lbrRate: { label: 'Labour Rate', max: 6, width: 90, places: 2 },
  lbrPrc: { label: 'Labour %', max: 6, width: 90, places: 2 },
  ghtPrc: { label: 'Ght %', max: 6, width: 75, places: 2 },
  conPrc: { label: 'Conversion %', max: 6, width: 90, places: 2 },
  discPrc: { label: 'Discount %', max: 6, width: 90, places: 2 },
  itemRate: { label: 'Item Rate', max: 10, width: 90, places: 2 },
  othRate: { label: 'Oth itm Rate', max: 10, width: 90, places: 2 },
  bagWt: { label: 'Bag Weight', max: 10, width: 90, places: 4 },
};

export interface Rights {
  canUpdate: boolean;
  canDelete: boolean;
  canPrint: boolean;
}
export interface ListRow {
  code: string;
  name: string;
  safe: string;
}
export interface Fields extends Record<NumberKey, string> {
  productCode: string;
  productName: string;
  groupCode: string;
  groupName: string;
  code: string;
  name: string;
  itType: string;
  tagType: string;
  tradeType: string;
  safe: string;
  hsn: string;
  unit: string;
  rateType: string;
  stockDisplay: string;
  othRateType: string;
  othItmWtRemove: boolean;
  lotStock: boolean;
}
export const blankFields = (): Fields => ({
  productCode: '',
  productName: '',
  groupCode: '',
  groupName: '',
  code: '',
  name: '',
  itType: '',
  tagType: '',
  tradeType: '',
  safe: 'MAIN',
  hsn: '',
  unit: '',
  rateType: 'G',
  stockDisplay: 'Y',
  othRateType: 'W',
  othItmWtRemove: false,
  lotStock: false,
  lbrRate: '',
  lbrPrc: '',
  ghtPrc: '',
  conPrc: '',
  discPrc: '',
  itemRate: '',
  othRate: '',
  bagWt: '',
});
/** MS_ITEM_KeyPress: every typed key upper-cased, the apostrophe refused. */
export const typed = (value: string) => value.toUpperCase().replace(/'/g, '');
/** The form's rows, top to bottom: a row's id names its line of the grid, which the boxes drawn beside a row sit on. */
export const FORM_ROWS = [
  'item-productCode',
  'item-groupCode',
  'item-code',
  'item-name',
  'item-safe',
  'item-hsn',
  'item-unit',
  'item-rateType',
  'item-lbrRate',
  'item-lbrPrc',
  'item-conPrc',
  'item-discPrc',
  'item-itemRate',
  'item-othRate',
  'item-bagWt',
];
export const lineOf = (htmlFor: string) => FORM_ROWS.indexOf(htmlFor) + 1;
export const fixed = (value: string | number, places: number) =>
  round(vbVal(value), places).toFixed(places);
export const messageOf = (error: unknown) =>
  error instanceof ApiError
    ? String(error.body?.message || error.body?.detail || error.body?.error || error.message)
    : String((error as Error)?.message ?? error);
