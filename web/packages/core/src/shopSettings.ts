/**
 * What the Settings page of a Lite shop may change (O1, owner decision, 31 Dec). The desktop has these in UT_SETTING, a
 * Basic menu; Lite reads them from the installer's rows and cannot change one. Settings that alter an amount (rounding,
 * labour, tax) are left out on purpose: a saved bill would be worked out differently when it is opened and saved again.
 */
export const SHOP_SETTINGS = [
  { id: 'CO_SET_NEW.PRINT_FORM_BTN', group: 'Print', label: 'Print Menu starts on' },
  { id: 'CO_SET.DUP_PRINT', group: 'Print', label: 'Duplicate is ticked in the Print Menu' },
  { id: 'CO_SET.EMP_CODE_MANDATORY', group: 'Entry', label: 'Employee must be entered' },
  { id: 'CO_SET_NEW.NEGATIVE_STK_SALE', group: 'Entry', label: 'Sale below the stock is allowed' },
  { id: 'CO_SET_NEW.SL_NWT_LOCK', group: 'Entry', label: 'Net weight on Sales is locked' },
  { id: 'CO_SET.RATE_MAST_OPEN', group: 'Entry', label: 'Daily Rate opens after login' },
  { id: 'CO_SET.CASH_LIMIT', group: 'Limits', label: 'Cash limit for a party (blank: none)' },
  { id: 'CO_SET.PAN_CARD_VAL', group: 'Limits', label: 'PAN is needed above' },
  { id: 'CO_SET_NEW.SILVER_THREE_DIGIT', group: 'Reports', label: 'Silver with three decimals' },
  { id: 'CO_SET.LEDR_BILL_COL', group: 'Reports', label: 'Bill column in the ledger' },
] as const;

export interface ShopGrid {
  /** COL_MAST.BOOK_NAME. */
  book: string;
  /** The screens that draw their grid from it. */
  title: string;
  /** COL_MAST.COL_NAME of every column that may be hidden, in the grid's order. */
  columns: readonly string[];
  /** The columns the grid leaves out when the company has no row for them. */
  hiddenWithoutRow?: readonly string[];
}

/**
 * The columns each voucher grid of Lite can draw and do without. Item, tag, weights, rate and amounts stay: a bill cannot
 * be checked without them. Three more are left out because hiding them changes a saved voucher when it is saved again: Mrp of
 * SALES (`walkIssuedMrpTx`) and Fine of SALES RETURNE (`returnFineShownTx`) on Sales Return, and RtFix of SALE_ORDER, which
 * a hidden column sets to Y (TR_SALE_ORD.cs:9235-9245). `shopColumns.test.ts` in the web app holds the names against the grids.
 */
export const SHOP_GRIDS: readonly ShopGrid[] = [
  {
    book: 'SALES',
    title: 'Sales, and the items given on Sales Return',
    columns: [
      ...['Counter', 'Design', 'Size', 'HuId', 'BagWt', 'Ght%', 'GhtWt', 'Touch', 'West%', 'Fine'],
      ...['RtWith', 'Lbr%', 'LType', 'LbrRate', 'LbrAmt', 'GhtAmt', 'OthAmt', 'LDisc%'],
      ...['LDiscAmt', 'PrCost'],
    ],
  },
  {
    book: 'SALES RETURNE',
    title: 'Sales Return, items received',
    columns: [
      ...['Counter', 'Design', 'Size', 'HmId', 'Ght%', 'GhtWt', 'Touch', 'West%', 'Lbr%'],
      ...['Ltype', 'LRate', 'LAmt', 'LDisc%', 'LDiscAmt', 'OthAmt', 'RtnMrp', 'Tag%', 'TagLRate'],
      ...['TagLAmt', 'TagOtAmt', 'TagCost', 'TagMrp', 'KrCode'],
    ],
  },
  {
    book: 'PURC_AC',
    title: 'Purchase',
    columns: [
      ...['Counter', 'Design', 'LotNo', 'ItmLot', 'BagWt', 'PsWt', 'Ght%', 'GhtWt', 'Touch'],
      ...['West%', 'Fine', 'ConRate', 'Con%', 'Lbr%', 'LRate', 'LAmt', 'OthAmt', 'ORate', 'OFine'],
      ...['Mrp', 'Com%', 'ComAmt'],
    ],
  },
  {
    book: 'PURC RETURN',
    title: 'Purchase Rtn',
    columns: [
      ...['Counter', 'Design', 'GhtWt', 'Touch', 'West%', 'Fine', 'Ltype', 'LRate', 'LAmt'],
      ...['OthAmt', 'BagWt'],
    ],
  },
  {
    book: 'SALE_ORDER',
    title: 'Sales Order',
    columns: ['Design', 'Size', 'LType', 'LbrRate', 'LbrAmt', 'OthAmt', 'DelDate'],
  },
  {
    book: 'WH_ISU',
    title: 'Wh Sales, items given',
    columns: [
      ...['Counter', 'Design', 'Color', 'Size', 'HuId', 'BagWt', 'BagTot', 'PsWt', 'Ght%', 'GhtWt'],
      ...['Touch', 'West%', 'FixWst%', 'LTouch', 'LessWt', 'HmFine', 'Fine', 'SlvrFine', 'ConRate'],
      ...['Con%', 'Lbr%', 'LType', 'LbrRate', 'LbrAmt', 'OthAmt', 'ORate', 'OFine', 'Mrp'],
    ],
  },
  {
    book: 'WH_REC',
    title: 'Wh Sales, items received',
    columns: [
      ...['Counter', 'Design', 'BagWt', 'PsWt', 'GhtWt', 'Touch', 'West%', 'LTouch', 'Fine'],
      ...['SlvFine', 'ConRate', 'Con%', 'Lbr%', 'Ltype', 'LRate', 'LAmt', 'OthAmt', 'ORate'],
      ...['OFine', 'Mrp'],
    ],
  },
  {
    book: 'APR_DETL',
    title: 'Approval Isu and Approval Rtn',
    columns: [
      ...['Counter', 'Design', 'Size', 'HmId', 'BagWt', 'Ght%', 'GhtWt', 'Touch', 'West%', 'Fine'],
      ...['Lbr%', 'LType', 'LbrRate', 'LbrAmt', 'OthAmt', 'Mrp', 'LDisc%', 'LDiscAmt', 'KrCode'],
    ],
  },
  {
    book: 'TAG_CAN_DETL',
    title: 'Tag Cancel and Stock Adjust',
    columns: [
      ...['Counter', 'Design', 'Size', 'BagWt', 'Ght%', 'GhtWt', 'Touch', 'West%', 'Fine'],
      ...['LbrRate', 'LbrAmt', 'OthAmt', 'Mrp', 'KrCode'],
    ],
  },
  {
    book: 'TAG_DETL',
    title: 'Tag Opening and Only Tag Entry',
    columns: [
      ...['OrdNo', 'Counter', 'Design', 'Style', 'Color', 'Size', 'HuId', 'BagWt', 'KrOthWt'],
      ...['KrNwt', 'KrGht%', 'KrGht', 'KrTouch', 'KrWst%', 'KrFine', 'LCode', 'Ght%', 'GhtWt'],
      ...['Touch', 'West%', 'Fine', 'Lbr%', 'LType', 'LbrRate', 'LbrAmt', 'OthAmt', 'KrLRate'],
      ...['KrLAmt', 'KrOthAmt', 'ItRate', 'ItAmt', 'PrCost', 'TagCost', 'MMargin', 'MainMrp'],
      ...['Margin', 'Mrp', 'Image', 'Remark', 'KrCod'],
    ],
    hiddenWithoutRow: [
      ...['OrdNo', 'Style', 'Color', 'BagWt', 'KrOthWt', 'KrNwt', 'KrGht%', 'KrGht', 'KrTouch'],
      ...['KrWst%', 'KrFine', 'Ght%', 'GhtWt', 'West%', 'KrLRate', 'KrLAmt', 'KrOthAmt'],
      ...['ItRate', 'ItAmt', 'TagCost', 'MMargin', 'MainMrp', 'Margin', 'Remark'],
    ],
  },
  {
    book: 'AC_OPBL',
    title: 'Party Opening, bills',
    columns: [
      ...['Days', 'Item Name', 'GrWt', 'NetWt', 'GhtWt', 'Touch', 'West%', 'Gold Fine'],
      ...['Silver Fine', 'DmPcs', 'DmWt', 'DmAmt'],
    ],
  },
];
