import type { WholesaleLineResult } from '@datacare/core';
import type { GridColumnSetup } from './gridColumnSetup';
import { money, type LineField, type VoucherLine } from './wholesaleVoucher';

/**
 * The columns of the Wh Sales grids and the company's setup of them (COL_MAST `WH_ISU`, TR_WH_SALE.cs:8228-8245, and
 * `WH_REC`, :6260-6275): a column with YES_NO 'N' is not shown, any other takes its COL_NEW_NAME as the header, and
 * COL_RPT 'Y' starts a new row with the value of the row above (:8375-8390, :6330-6342).
 */
export type Side = 'issue' | 'receive';

export type Column =
  | { kind: 'index' }
  | { kind: 'tag' }
  | { kind: 'item' }
  | { kind: 'input'; field: LineField; label: string; width?: number; text?: boolean }
  | {
      kind: 'computed';
      label: string;
      testId: string;
      value: (result: WholesaleLineResult) => string;
    }
  /** A worked-out figure that may be typed over; the typed one is taken on leaving the cell. */
  | { kind: 'fine' | 'itemAmount' }
  | { kind: 'rate'; label: string }
  | { kind: 'rateType' }
  | { kind: 'lbrType'; label: string }
  | { kind: 'labour'; label: string }
  | { kind: 'otherFine' }
  | { kind: 'ghat' }
  | { kind: 'detail' }
  | { kind: 'remove' };

const num = (field: LineField, label: string, width = 78): Column => ({
  kind: 'input',
  field,
  label,
  width,
});
const txt = (field: LineField, label: string, width = 96): Column => ({
  kind: 'input',
  field,
  label,
  width,
  text: true,
});
const fineCell: Column = { kind: 'fine' };
const itemAmountCell: Column = { kind: 'itemAmount' };
const netAmountCell: Column = {
  kind: 'computed',
  label: 'NetAmt',
  testId: 'net-amount',
  value: (r) => money(r.netAmount),
};

/** Issue grid `MSG`, in the desktop's column order (TR_WH_SALE.cs:7987-8182). */
export const ISSUE_BASE: Column[] = [
  { kind: 'index' },
  { kind: 'tag' },
  { kind: 'item' },
  num('pcs', 'Pcs', 56),
  num('pieceWt', 'PsWt', 64),
  num('grossWt', 'GrWt'),
  num('othWt', 'OthWt'),
  num('netWt', 'NetWt'),
  num('touch', 'Touch', 64),
  num('westPct', 'West%', 64),
  num('fixWestPct', 'FixWst%', 64),
  fineCell,
  { kind: 'rate', label: 'ItRate' },
  { kind: 'rateType' },
  itemAmountCell,
  { kind: 'lbrType', label: 'LType' },
  num('lbrRate', 'LbrRate'),
  { kind: 'labour', label: 'LbrAmt' },
  num('othAmt', 'OthAmt'),
  netAmountCell,
  { kind: 'detail' },
];
export const ISSUE_EXTENDED: Column[] = [
  txt('itemName', 'ItName', 140),
  txt('itemLot', 'ItmLot'),
  txt('lotNo', 'LotNo'),
  txt('tblCode', 'Counter', 64),
  txt('designNo', 'Design'),
  txt('itemSize', 'Size', 56),
  txt('hallmarkId', 'HuId'),
  txt('karigarName', 'KrName', 64),
  txt('prCode', 'PrCode', 64),
  txt('itemStyle', 'Style', 72),
  txt('itemColor', 'Color', 72),
  num('bagWt', 'BagWt', 64),
  num('bagTot', 'BagTot', 64),
  num('ghtPct', 'Ght%', 64),
  { kind: 'ghat' },
  num('lessTouch', 'LTouch', 64),
  num('lessWt', 'LessWt'),
  num('hallmarkFine', 'HmFine'),
  num('lbrPrc', 'Lbr%', 64),
  num('convRate', 'ConRate'),
  num('convPct', 'Con%', 64),
  num('otherRate', 'ORate'),
  { kind: 'otherFine' },
  num('mrp', 'Mrp'),
  num('tagCost', 'TagCost'),
  num('taxPct', 'Tax%', 56),
  num('silverFine', 'SlvrFine'),
  num('tagGrossWt', 'TagGwt'),
  num('tagNetWt', 'TagNwt'),
  num('mcxRate', 'McxRate'),
  num('adjustWt', 'AdjWt'),
  txt('issueLcCode', 'IsuLc', 48),
  txt('issueYear', 'IsuYear'),
  txt('issueBook', 'IsuBook', 64),
  txt('issueNo', 'OrdNo', 72),
  num('issueSrno', 'IsuSr', 56),
];

/** Receive grid `MSG_PR` (TR_WH_SALE.cs:6154-6253): no tags, and the ghat is a typed weight. */
export const RECEIVE_BASE: Column[] = [
  { kind: 'index' },
  { kind: 'item' },
  num('pcs', 'Pcs', 56),
  num('grossWt', 'GrWt'),
  num('othWt', 'OthWt'),
  num('netWt', 'NetWt'),
  num('ghtWt', 'GhtWt'),
  num('touch', 'Touch', 64),
  num('westPct', 'West%', 64),
  num('lessTouch', 'LTouch', 64),
  fineCell,
  { kind: 'rate', label: 'Rate' },
  { kind: 'rateType' },
  itemAmountCell,
  { kind: 'lbrType', label: 'Ltype' },
  num('lbrRate', 'LRate'),
  { kind: 'labour', label: 'LAmt' },
  num('othAmt', 'OthAmt'),
  netAmountCell,
];
export const RECEIVE_EXTENDED: Column[] = [
  txt('itemName', 'ItName', 140),
  txt('itemLot', 'ItmLot'),
  txt('lotNo', 'LotNo'),
  txt('tblCode', 'Counter', 64),
  txt('designNo', 'Design'),
  num('bagWt', 'BagWt', 64),
  num('pieceWt', 'PsWt', 64),
  num('lbrPrc', 'Lbr%', 64),
  txt('prCode', 'PrCode', 64),
  num('convRate', 'ConRate'),
  num('convPct', 'Con%', 64),
  num('otherRate', 'ORate'),
  { kind: 'otherFine' },
  num('mrp', 'Mrp'),
  num('taxPct', 'TaxPrc', 56),
  num('silverFine', 'SlvFine'),
  num('tagCost', 'TagCost'),
  num('tagNetWt', 'TagNwt'),
  num('mcxRate', 'McxRate'),
  num('adjustWt', 'AdjWt'),
  txt('issueLcCode', 'IsuLc', 48),
  txt('issueYear', 'IsuYear'),
  txt('issueBook', 'IsuBook', 64),
  txt('issueNo', 'IsuNo', 72),
  num('issueSrno', 'IsuSr', 56),
];

/** The lengths of the typed cells (MSG_EnterCell, TR_WH_SALE.cs:8455-8608; receive, :6698-6745); a number takes 10. */
const CELL_LENGTH: Partial<Record<LineField, number>> = {
  itemName: 150,
  itemLot: 10,
  designNo: 20,
  itemSize: 20,
  itemStyle: 50,
  itemColor: 15,
  hallmarkId: 10,
  issueNo: 10,
  pcs: 8,
};
const RECEIVE_LENGTH: Partial<Record<LineField, number>> = { itemName: 50, designNo: 15 };
export const cellLength = (side: Side, field: LineField, text: boolean) =>
  (side === 'receive' ? RECEIVE_LENGTH[field] : undefined) ??
  CELL_LENGTH[field] ??
  (text ? undefined : 10);

export const LABOUR_OPTIONS: Array<[string, string]> = [
  ['', '—'],
  ['G', 'Gross'],
  ['N', 'Net'],
  ['K', 'Kg'],
  ['P', 'Pcs'],
];
export const RATE_OPTIONS: Array<[string, string]> = [
  ['', 'Item'],
  ['G', '1 g'],
  ['1', '10 g'],
  ['K', 'Kg'],
  ['P', 'Pc'],
];

/** The desktop's name of a column, by which COL_MAST knows it. */
export function columnName(column: Column): string {
  switch (column.kind) {
    case 'index':
      return 'Sr';
    case 'tag':
      return 'TagNo';
    case 'item':
      return 'ItCode';
    case 'fine':
      return 'Fine';
    case 'itemAmount':
      return 'ItAmt';
    case 'rateType':
      return 'Per';
    case 'otherFine':
      return 'OFine';
    case 'ghat':
      return 'GhtWt';
    case 'detail':
      return 'Detail';
    case 'remove':
      return '';
    default:
      return column.label;
  }
}

export interface GridSetupRow extends GridColumnSetup {
  repeat: boolean;
}

/** The web's own cells, which COL_MAST does not know. */
const ALWAYS = new Set(['SR', 'PER', 'DETAIL', '']);

export function shownColumns(columns: Column[], setup: readonly GridSetupRow[]): Column[] {
  return columns.filter((column) => {
    const name = columnName(column).toUpperCase();
    return ALWAYS.has(name) || !setup.find((row) => row.name === name)?.hidden;
  });
}

/**
 * Issue cells without a width on TR_WH_SALE, so its forms leave them out: Tax% (:8160-8162; WHS-125), the tag's cost and
 * details, and the row's source voucher, which a pick or an import fills (:7966-8226; WHS-124, WHS-126).
 */
export const TOUR_SALE_ONLY = new Set([
  ...['Tax%', 'TagCost', 'LotNo', 'KrName', 'PrCode', 'TagGwt', 'TagNwt', 'McxRate', 'AdjWt'],
  ...['IsuLc', 'IsuYear', 'IsuBook', 'OrdNo', 'IsuSr'],
]);
const LOT_CELL = txt('itemLot', 'ItmLot');
/**
 * The columns TR_WH_SALE shows are on the grid at once: ItName and HuId have a width and the installer's COL_MAST does not
 * hide them (:8000-8002, :8025-8027; receive ItName, :6133-6160). The item's rate unit has no column there (:11099), so
 * it stands with the hidden ones.
 */
function asOnTheForm(base: Column[], extended: Column[]): [Column[], Column[]] {
  const early = extended.filter((column) => ['ItName', 'HuId'].includes(columnName(column)));
  const unit: Column[] = base.filter((column) => column.kind === 'rateType');
  const at = base.findIndex((column) => column.kind === 'item') + 1;
  return [
    base.toSpliced(at, 0, ...early).filter((column) => !unit.includes(column)),
    [...extended.filter((column) => !early.includes(column)), ...unit],
  ];
}
/**
 * The issue columns of a TR_WH_SALE form: ItmLot stands beside TagNo on a company with ITM_WITH_LOT_STK = Y and has no
 * width on any other (:7988-7998; WHS-074).
 */
export function issueColumnSet(lotStock: boolean): [Column[], Column[]] {
  const [base, extended] = asOnTheForm(ISSUE_BASE, ISSUE_EXTENDED);
  return [
    lotStock ? base.toSpliced(2, 0, LOT_CELL) : base,
    extended.filter((column) => columnName(column) !== 'ItmLot'),
  ];
}
/** The columns a grid shows and those behind "more columns"; Tour Sales (TR_TOUR_SALE) has its own order. */
export function columnSet(side: Side, whForm: boolean, lotStock: boolean): [Column[], Column[]] {
  if (side === 'issue') return whForm ? issueColumnSet(lotStock) : [ISSUE_BASE, ISSUE_EXTENDED];
  return whForm ? asOnTheForm(RECEIVE_BASE, RECEIVE_EXTENDED) : [RECEIVE_BASE, RECEIVE_EXTENDED];
}
/** The columns with a width on TR_WH_SALE, in its order: the issue grid (:7987-8182) and the receive grid (:6138-6253). */
const WH_SALE_ORDER: Record<Side, readonly string[]> = {
  issue: [
    ...['Sr', 'TagNo', 'ItmLot', 'ItCode', 'ItName', 'Counter', 'Design', 'Color', 'Size', 'HuId'],
    ...['BagWt', 'Pcs', 'BagTot', 'PsWt', 'GrWt', 'OthWt', 'NetWt', 'Ght%', 'GhtWt', 'Touch'],
    ...['West%', 'FixWst%', 'LTouch', 'LessWt', 'HmFine', 'Fine', 'SlvrFine', 'ConRate', 'Con%'],
    ...['ItRate', 'ItAmt', 'Lbr%', 'LType', 'LbrRate', 'LbrAmt', 'OthAmt', 'ORate', 'OFine', 'Mrp'],
    ...['NetAmt', 'Detail'],
  ],
  receive: [
    ...['Sr', 'ItCode', 'ItName', 'Counter', 'Design', 'BagWt', 'Pcs', 'PsWt', 'GrWt', 'OthWt'],
    ...['NetWt', 'GhtWt', 'Touch', 'West%', 'LTouch', 'Fine', 'SlvFine', 'ConRate', 'Con%', 'Rate'],
    ...['ItAmt', 'Lbr%', 'Ltype', 'LRate', 'LAmt', 'OthAmt', 'ORate', 'OFine', 'Mrp', 'NetAmt'],
  ],
};
/**
 * The columns of Wh Sales as the company's setup shows them; there is no other way to the rest, which keep their values
 * (C10). ItmLot has a width only with ITM_WITH_LOT_STK = Y (:7988-7998; WHS-074).
 */
export function whSaleColumns(
  side: Side,
  lotStock: boolean,
  setup: readonly GridSetupRow[],
): Column[] {
  const known =
    side === 'issue' ? [...ISSUE_BASE, ...ISSUE_EXTENDED] : [...RECEIVE_BASE, ...RECEIVE_EXTENDED];
  const ordered = WH_SALE_ORDER[side]
    .filter((name) => name !== 'ItmLot' || lotStock)
    .map((name) => known.find((column) => columnName(column) === name)!);
  return shownColumns(ordered, setup);
}
/** The columns the installer hides (COL_MAST YES_NO 'N'), until the company's own setup is read. */
const LITE_HIDDEN: Record<Side, readonly string[]> = {
  issue: [
    ...['BagTot', 'BagWt', 'Color', 'Con%', 'ConRate', 'Counter', 'Design', 'Ght%', 'GhtWt'],
    ...['HmFine', 'Lbr%', 'LbrAmt', 'LbrRate', 'LessWt', 'LTouch', 'LType', 'Mrp', 'OFine'],
    ...['ORate', 'Size', 'SlvrFine'],
  ],
  receive: [
    ...['BagWt', 'Con%', 'ConRate', 'Counter', 'Design', 'GhtWt', 'LAmt', 'Lbr%', 'LRate'],
    ...['LTouch', 'Ltype', 'Mrp', 'OFine', 'ORate', 'PsWt', 'SlvFine'],
  ],
};
export const liteSetup = (side: Side): GridSetupRow[] =>
  LITE_HIDDEN[side].map((name) => ({
    name: name.toUpperCase(),
    caption: name,
    hidden: true,
    repeat: false,
  }));

/** Tour Sales is its own form without these two (TR_TOUR_SALE). */
export const WH_SALE_ONLY = new Set([
  'PsWt',
  'FixWst%',
  'Style',
  'Color',
  'BagWt',
  'BagTot',
  'LTouch',
  'Lbr%',
]);

export function columnTitle(column: Column, setup: readonly GridSetupRow[]): string {
  const name = columnName(column);
  return setup.find((row) => row.name === name.toUpperCase())?.caption || name;
}

const FIELD_OF_KIND: Partial<Record<Column['kind'], LineField>> = {
  tag: 'tagNo',
  item: 'itCode',
  rate: 'rate',
  lbrType: 'lbrType',
  labour: 'lbrAmt',
  otherFine: 'otherFine',
  ghat: 'ghtWt',
};

/** The cells a new row takes from the row above. */
export function repeatedFields(
  columns: Column[],
  setup: readonly GridSetupRow[],
): Array<keyof VoucherLine> {
  const names = new Set(setup.filter((row) => row.repeat && !row.hidden).map((row) => row.name));
  return columns.flatMap((column) => {
    if (!names.has(columnName(column).toUpperCase())) return [];
    const field = column.kind === 'input' ? column.field : FIELD_OF_KIND[column.kind];
    return field ? [field] : [];
  });
}
