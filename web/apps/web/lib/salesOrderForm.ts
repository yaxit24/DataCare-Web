import {
  blank as blankTourRow,
  blankOrderHeader as blankTourHeader,
  extendedHeaderFields,
  extendedRowFields,
  hydrateTourOrder,
  tourOrderPayload,
  tourOrderQuery,
  type Row as OrderRow,
} from './tourOrderForm';
import { SUB_DETAIL_COLUMNS } from '../components/SubDetailGrid';
import {
  applySalesOrderDesignSelection,
  round,
  salesOrderLineCache,
  salesOrderLinePass,
  type SalesOrderLineCache,
  type SalesOrderLineCells,
  clearSalesOrderDesignSelection,
  type OrderLabourEdit,
  type OrderLabourPolicy,
  type SalesOrderDesignSourceRef,
  type SalesOrderDesignOption,
} from '@datacare/core';
import { hydrateOldMetal, oldMetalPayload, type OldMetalRow } from './salesOrderOldMetal';

export { extendedHeaderFields, extendedRowFields };
export const salesOrderQuery = tourOrderQuery;
export type SalesOrderJournalEvent =
  /** `draft`: a cell filled but not left yet; the server takes the value without working the row out. */
  | { kind: 'field'; field: string; value: string | number; draft?: true }
  | { kind: 'labour'; edit: OrderLabourEdit }
  | { kind: 'design'; source: SalesOrderDesignSourceRef }
  | { kind: 'clearDesign' };
export type Row = OrderRow & {
  clientKey: string;
  orderEdits: SalesOrderJournalEvent[];
  dirtyFields: string[];
  componentDirty: Record<string, string[]>;
  /** Tax% (grid column 28), the tax inside the line's total. */
  taxPct: string;
  /** What the last calculation of the row worked with (core salesOrderLine.ts). */
  lineCache: SalesOrderLineCache;
  draftFields: string[];
  calculationPending: boolean;
  fineWeight: string;
};
const numericJournalFields = new Set([
  'touch',
  'westPct',
  'labourPct',
  'labourRate',
  'labourAmount',
  'otherAmount',
  'pcs',
  'grossWt',
  'netWt',
  'ghtWt',
  'rate',
  'itemAmount',
  'lineTotalAmount',
  'mrp',
  'taxPct',
]);
/** The cells the row grid formats to two decimals on their leave (MSG_LeaveCell). */
const twoDecimalFields = new Set(['itemAmount', 'lineTotalAmount', 'mrp', 'taxPct']);
const journalFields = new Set([
  'itCode',
  'designNo',
  'itmSize',
  'karigarName',
  'designImageId',
  'labourType',
  ...numericJournalFields,
]);
export const readonlyRowFields = new Set([
  'designImageId',
  'vchSrno',
  'oldSrNo',
  'oldTblCode',
  'tagStockLess',
]);
/**
 * N197 (G206): the Sales Order's cheque and card tenders (TR_SALE_ORD MSG2_TOTAL rows 4 and 5). Their accounts and the
 * cheque number are edited in the order details; ADV_AMT is the sum of cash, cheque and card.
 */
export const salesOrderTenderFields: Array<[string, string]> = [
  ['chequeAmount', 'Cheque Amt'],
  ['cardAmount', 'Card Amt'],
];
export const readonlyHeaderFields = new Set([
  'netAmount',
  'cardAdj',
  'upiAmount',
  'oldGoldFine',
  'oldGoldAmount',
  'oldSilverFine',
  'oldSilverAmount',
  'rateCutAmount',
  'adjustGold',
  'adjustSilver',
  'orderAdjustAmount',
]);
let nextClientKey = 0;
/**
 * G206: one row of the order's UPI grid (TR_SALE_ORD MSG_UPI: AcCode, Upi Bank Name, UpiType, Upi Id, UpiAmt). The
 * bank name is the account's master name; the server stores it.
 */
export type UpiRow = {
  key: string;
  upiAc: string;
  upiName: string;
  upiType: string;
  upiId: string;
  amount: string;
};
export const blankUpiRow = (): UpiRow => ({
  key: `upi-${++nextClientKey}`,
  upiAc: '',
  upiName: '',
  upiType: '',
  upiId: '',
  amount: '',
});
/** UPI Amt (TotAmt, TR_SALE_ORD.cs:3698-3711): the rows with an account and a non-zero amount. */
export function upiTotal(rows: readonly UpiRow[]): number {
  const counted = rows.filter((row) => row.upiAc.trim() && Number(row.amount));
  return round(
    counted.reduce((sum, row) => sum + Number(row.amount), 0),
    2,
  );
}
const zeroCells: SalesOrderLineCells = {
  labourType: '',
  rateType: '',
  pcs: 0,
  grossWt: 0,
  netWt: 0,
  ghatWt: 0,
  touch: 0,
  westPct: 0,
  fineWt: 0,
  rate: 0,
  itemAmount: 0,
  labourPct: 0,
  labourRate: 0,
  labourAmount: 0,
  otherAmount: 0,
  mrp: 0,
  taxPct: 0,
  totalAmount: 0,
  netAmount: 0,
};
const BLANK_CACHE: SalesOrderLineCache = salesOrderLineCache(zeroCells);
export const blank = (srNo?: number): Row => ({
  ...blankTourRow(),
  // TR_SALE_ORD:5558 uses N for a new row with no selected master image.
  designImageId: 'N',
  labourAmount: '0',
  itemAmount: '0',
  lineNetAmount: '0',
  lineTotalAmount: '0',
  fineWeight: '0',
  taxPct: '',
  lineCache: BLANK_CACHE,
  draftFields: [],
  calculationPending: false,
  srNo: srNo == null ? undefined : String(srNo),
  clientKey: `sales-row-${++nextClientKey}`,
  dirtyFields: [],
  componentDirty: {},
  orderEdits: [...journalFields]
    .filter((field) => !twoDecimalFields.has(field))
    .map((field) => ({
      kind: 'field',
      field,
      value: field === 'designImageId' ? 'N' : numericJournalFields.has(field) ? 0 : '',
    })),
});

const triggerFields = new Set([
  'pcs',
  'grossWt',
  'netWt',
  'ghtWt',
  'rate',
  'touch',
  'westPct',
  'otherAmount',
  'rateType',
  ...twoDecimalFields,
]);
function numeric(value: unknown, label: string): number {
  const number = value == null || value === '' ? 0 : Number(value);
  if (!Number.isFinite(number)) throw new Error(`${label} must be a valid number`);
  return number;
}
function lineCells(row: Row): SalesOrderLineCells {
  return {
    labourType: String(row.labourType ?? '').trim(),
    rateType: String(row.rateType ?? '').trim(),
    pcs: numeric(row.pcs, 'pcs'),
    grossWt: numeric(row.grossWt, 'grossWt'),
    netWt: numeric(row.netWt, 'netWt'),
    ghatWt: numeric(row.ghtWt, 'ghtWt'),
    touch: numeric(row.touch, 'touch'),
    westPct: numeric(row.westPct, 'westPct'),
    fineWt: numeric(row.fineWeight, 'Fine weight'),
    rate: numeric(row.rate, 'rate'),
    itemAmount: numeric(row.itemAmount, 'Metal amount'),
    labourPct: numeric(row.labourPct, 'labourPct'),
    labourRate: numeric(row.labourRate, 'labourRate'),
    labourAmount: numeric(row.labourAmount, 'labourAmount'),
    otherAmount: numeric(row.otherAmount, 'otherAmount'),
    mrp: numeric(row.mrp, 'mrp'),
    taxPct: numeric(row.taxPct, 'taxPct'),
    totalAmount: numeric(row.lineTotalAmount, 'Total amount'),
    netAmount: numeric(row.lineNetAmount, 'Saved line amount'),
  };
}
/** The row field each worked-out cell goes back to. */
const calculatedFields = {
  fineWt: 'fineWeight',
  rate: 'rate',
  itemAmount: 'itemAmount',
  labourPct: 'labourPct',
  labourRate: 'labourRate',
  labourAmount: 'labourAmount',
  otherAmount: 'otherAmount',
  totalAmount: 'lineTotalAmount',
  netAmount: 'lineNetAmount',
} as const satisfies Partial<Record<keyof SalesOrderLineCells, keyof Row>>;

/**
 * A row the save keeps: an item code, or an amount in Mrp + GrWt + LbrAmt + OthAmt + NetAmt (TR_SALE_ORD.cs:9190). The
 * other rows are left out, as the desktop leaves them.
 */
export function salesOrderRowKept(row: Row): boolean {
  const amount = (value: unknown) => Number(value) || 0;
  return (
    !!row.itCode.trim() ||
    amount(row.mrp) +
      amount(row.grossWt) +
      amount(row.labourAmount) +
      amount(row.otherAmount) +
      amount(row.lineNetAmount) !==
      0
  );
}
export function salesOrderLineNet(row: Row, _policy?: OrderLabourPolicy): number {
  return numeric(row.lineNetAmount, 'Saved line amount');
}
export function setSalesOrderCell(row: Row, field: keyof Row, value: string): Row {
  if (field === 'designNo' && value === '' && row.designNo !== '')
    return {
      ...clearSalesOrderDesignSelection(row),
      dirtyFields: [...new Set([...row.dirtyFields, 'designNo', 'designImageId'])],
      orderEdits: [...row.orderEdits, { kind: 'clearDesign' }],
    };
  const next = {
    ...row,
    [field]: value,
    dirtyFields: [...new Set([...row.dirtyFields, field])],
    draftFields: [...new Set([...row.draftFields, field])],
  };
  // Numeric inputs are drafts until the actual leave-cell calculation event.
  if (!journalFields.has(field) || numericJournalFields.has(field)) return next;
  const previous = row.orderEdits.at(-1);
  const edits =
    previous?.kind === 'field' && previous.field === field
      ? row.orderEdits.slice(0, -1)
      : row.orderEdits;
  return { ...next, orderEdits: [...edits, { kind: 'field', field, value }] };
}
export function selectSalesOrderDesign(
  row: Row,
  option: SalesOrderDesignOption,
  existing: boolean,
): Row {
  // F1 copies visible defaults but never parses unrelated drafts or changes cached totals84/85/86.
  return {
    ...applySalesOrderDesignSelection(row, option, { existing }),
    calculationPending: true,
    orderEdits: [...row.orderEdits, { kind: 'design', source: option.source }],
  };
}
/**
 * The leave of one cell (CommPassTotal, core salesOrderLine.ts). The journal event carries the committed value; cells
 * that were filled but not left go before it as drafts, so the server works with the same row.
 */
export function commitSalesOrderLabour(
  previous: Row,
  row: Row,
  field: keyof Row,
  policy: OrderLabourPolicy & { itemAmountType?: string },
): Row {
  const actions: Partial<Record<keyof Row, 'rate' | 'percentage' | 'amount'>> = {
    labourRate: 'rate',
    labourPct: 'percentage',
    labourAmount: 'amount',
  };
  const action = actions[field];
  if (!action && !triggerFields.has(field)) return row;
  if (!row.calculationPending && !row.draftFields.includes(field) && previous[field] === row[field])
    return row;
  const normalized =
    action || (twoDecimalFields.has(field) && String(row[field] ?? '') !== '')
      ? { ...row, [field]: String(round(numeric(row[field], String(field)), 2)) }
      : row;
  const visible = lineCells(normalized);
  const result = salesOrderLinePass(visible, row.lineCache, policy);
  const calculated: Partial<
    Record<(typeof calculatedFields)[keyof typeof calculatedFields], string>
  > = {};
  for (const [cell, target] of Object.entries(calculatedFields) as Array<
    [keyof typeof calculatedFields, (typeof calculatedFields)[keyof typeof calculatedFields]]
  >)
    // An unchanged figure keeps the saved text, with its decimals.
    if (result.cells[cell] !== visible[cell]) calculated[target] = String(result.cells[cell]);
  const drafts = row.draftFields.filter(
    (key) => key !== field && (numericJournalFields.has(key) || key === 'rateType'),
  );
  const edit: OrderLabourEdit | undefined = action
    ? {
        action,
        value: numeric(normalized[field], String(field)),
        basis: {
          labourType: visible.labourType,
          pcs: visible.pcs,
          grossWt: visible.grossWt,
          netWt: visible.netWt,
          ghatWt: visible.ghatWt,
          itemRate: visible.rate,
        },
      }
    : undefined;
  return {
    ...normalized,
    ...calculated,
    lineCache: result.cache,
    calculationPending: false,
    draftFields: row.draftFields.filter((key) => key !== field && !drafts.includes(key)),
    labourEdits: edit ? [...row.labourEdits, edit] : row.labourEdits,
    orderEdits: [
      ...row.orderEdits,
      ...drafts.map((key): SalesOrderJournalEvent => ({
        kind: 'field',
        field: key,
        value: key === 'rateType' ? visible.rateType : numeric(row[key as keyof Row], key),
        draft: true,
      })),
      edit
        ? { kind: 'labour', edit }
        : {
            kind: 'field',
            field,
            value:
              field === 'rateType' ? visible.rateType : numeric(normalized[field], String(field)),
          },
    ],
  };
}
/** The operator's calendar day, not yesterday's UTC date before 05:30 in India. */
export function localOrderDate(now = new Date()) {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}
export const blankOrderHeader = () => ({ ...blankTourHeader(), vchDate: localOrderDate() });

export function validateSalesOrderDate(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) throw new Error('Enter a valid order date');
  const parsed = new Date(`${value}T00:00:00Z`);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value)
    throw new Error('Enter a valid order date');
  return value;
}

export function hydrateSalesOrder(document: Record<string, any>) {
  const hydrated = hydrateTourOrder(document);
  const rows: Row[] = hydrated.rows.map((row: OrderRow): Row => ({
    ...row,
    clientKey: `sales-row-${++nextClientKey}`,
    dirtyFields: [],
    componentDirty: {},
    orderEdits: [],
    draftFields: [],
    calculationPending: false,
    fineWeight: String(
      document.lines?.find((line: any) => String(line.srNo) === row.srNo)?.fineWeight ?? '',
    ),
    taxPct: '',
    lineCache: BLANK_CACHE,
  }));
  for (const row of rows) {
    const saved = document.lines?.find((line: any) => String(line.srNo) === row.srNo);
    row.taxPct = String(saved?.taxPct ?? '');
    row.lineCache = salesOrderLineCache(lineCells(row));
  }
  const header = { ...hydrated.header };
  for (const [field] of salesOrderTenderFields)
    header[field] = Number(document[field] ?? 0) ? String(document[field]) : '';
  const upiRows: UpiRow[] = (Array.isArray(document.upiRows) ? document.upiRows : []).map(
    (row: Record<string, unknown>) => ({
      key: `upi-${++nextClientKey}`,
      upiAc: String(row.upiAc ?? ''),
      upiName: String(row.upiName ?? ''),
      upiType: String(row.upiType ?? ''),
      upiId: String(row.upiId ?? ''),
      amount: Number(row.amount ?? 0) ? String(row.amount) : '',
    }),
  );
  return {
    ...hydrated,
    header,
    rows,
    upiRows,
    oldMetalRows: hydrateOldMetal(document.oldMetalRows),
  };
}

const readonlyHeader = new Set([
  'voucherNo',
  'hiddenVoucherNo',
  'mainUser',
  'version',
  'labourIncludesGhat',
  'labourRateDecimals',
  'editBlockedReason',
  'coCode',
  'lcCode',
  'coYear',
  'coBook',
  'total',
  'lines',
]);
const readonlyLine = new Set([
  'consumed',
  'clientKey',
  'fineWeight',
  'itemAmount',
  'lineNetAmount',
  'lineTotalAmount',
  'components',
]);
/** Keep unchanged input-shaped values exactly as returned; never accept client ledger/raw-table state. */
export function salesOrderPayload(
  f: ReturnType<typeof blankOrderHeader>,
  header: Record<string, string>,
  rows: Row[],
  expectedVersion?: string,
  original?: Record<string, any>,
  dirtyFields: readonly string[] = [],
  upiRows: readonly UpiRow[] = [],
  oldMetalRows: readonly OldMetalRow[] = [],
) {
  validateSalesOrderDate(f.vchDate);
  // A saved parent with a cleared item code is an invalid edit, not an implicit row deletion.
  for (const row of rows)
    if (
      !salesOrderRowKept(row) &&
      row.srNo &&
      original?.lines?.some((line: any) => String(line.srNo) === row.srNo)
    )
      throw new Error('Restore the saved item code or remove its row explicitly');
  const calculated = tourOrderPayload(f, header, rows, expectedVersion, undefined, {
    keepRow: (row) => salesOrderRowKept(row as Row),
  });
  for (const [field, label] of salesOrderTenderFields) {
    const raw = String(header[field] ?? '').trim();
    if (raw && !Number.isFinite(Number(raw))) throw new Error(`${label} must be a valid number`);
    calculated[field] = raw ? Number(raw) : undefined;
  }
  calculated.dirtyFields = [...dirtyFields];
  // The Bill No box is always sent, blank included, so clearing it clears the saved bill (TR_SALE_ORD.cs:9115).
  calculated.billNo = String(header.billNo ?? '').trim();
  // Every grid row is sent; the server keeps those with an account and an amount, as TotAmt does.
  calculated.upiRows = upiRows.map((row, index) => {
    const raw = row.amount.trim();
    if (raw && !Number.isFinite(Number(raw)))
      throw new Error(`UPI Amt line ${index + 1} must be a valid number`);
    return {
      upiAc: row.upiAc.trim(),
      upiType: row.upiType.trim(),
      upiId: row.upiId.trim(),
      amount: raw ? Number(raw) : 0,
    };
  });
  // G206: every grid row is sent so the Sr numbering holds; the totals (OLD_GL*) are the grid's, not the header's.
  calculated.oldMetalRows = oldMetalPayload(oldMetalRows);
  for (const field of ['oldGoldFine', 'oldGoldAmount', 'oldSilverFine', 'oldSilverAmount'])
    delete calculated[field];
  const keptRows = rows.filter(salesOrderRowKept);
  for (const [index, line] of (calculated.lines as Record<string, any>[]).entries()) {
    const row = keptRows[index]!;
    line.itCode = row.itCode.trim();
    // Sent blank too: an emptied RtFix is saved empty (TR_SALE_ORD.cs:9235-9237; B355), one that is not sent becomes N.
    line.rateFix = row.rateFix.trim();
    const taxPct = row.taxPct.trim();
    if (taxPct && !Number.isFinite(Number(taxPct)))
      throw new Error(`Item ${index + 1}: taxPct must be a valid number`);
    line.taxPct = taxPct ? Number(taxPct) : undefined;
    // The worked-out amounts are the server's own; the journal carries the typed ones.
    line.dirtyFields = row.dirtyFields.filter((field) => !readonlyLine.has(field));
    for (const child of line.components)
      child.dirtyFields = row.componentDirty[String(child.isrNo)] ?? [];
    if (row.orderEdits.length) {
      const textIntent = new Set<string>();
      for (const event of row.orderEdits) {
        if (event.kind === 'design')
          ['designNo', 'itmSize', 'karigarName', 'designImageId'].forEach((field) =>
            textIntent.add(field),
          );
        else if (event.kind === 'clearDesign')
          ['designNo', 'designImageId'].forEach((field) => textIntent.add(field));
        else if (
          event.kind === 'field' &&
          journalFields.has(event.field) &&
          !numericJournalFields.has(event.field)
        )
          textIntent.add(event.field);
      }
      // Empty source cells are actual selection results. Omission would let a writer
      // retain an old linked image or substitute new-row N instead of the selected blank.
      for (const field of textIntent) line[field] = String(row[field as keyof Row] ?? '');
      line.dirtyFields = [...new Set([...line.dirtyFields, ...textIntent])];
      line.orderEdits = row.orderEdits;
      delete line.labourEdits;
      delete line.labourAction;
    }
  }
  if (!original) return calculated;
  const result: Record<string, any> = Object.fromEntries(
    Object.entries(original).filter(([key]) => !readonlyHeader.has(key)),
  );
  Object.assign(result, calculated);
  for (const [key, current] of Object.entries({ ...f, ...header })) {
    if (
      !dirtyFields.includes(key) &&
      Object.hasOwn(original, key) &&
      current === String(original[key] ?? '')
    )
      result[key] = original[key];
  }
  const kept = rows.filter(salesOrderRowKept);
  result.lines = (calculated.lines as Record<string, any>[]).map((line, index) => {
    const row = kept[index]!;
    const prior = original.lines?.find((saved: any) => String(saved.srNo) === row.srNo);
    if (!prior) return line;
    const out: Record<string, any> = {
      ...Object.fromEntries(Object.entries(prior).filter(([key]) => !readonlyLine.has(key))),
      ...line,
    };
    for (const key of [...Object.keys(blankTourRow()), 'taxPct'])
      if (
        !readonlyLine.has(key) &&
        !['labourEdits', 'labourAction'].includes(key) &&
        Object.hasOwn(prior, key) &&
        !line.dirtyFields.includes(key) &&
        String((row as any)[key] ?? '') === String(prior[key] ?? '')
      )
        out[key] = prior[key];
    // B434: another item brings its own product, or none (TR_SALE_ORD.cs:7796), and the save takes it from the item. A tag
    // that was scanned over the row has brought its own (:7685).
    const text = (value: unknown) => String(value ?? '').trim();
    if (text(out.itCode) !== text(prior.itCode) && text(out.tagNo) === text(prior.tagNo))
      delete out.prCode;
    out.components = line.components.map((child: Record<string, any>) => {
      const priorChild = prior.components?.find(
        (saved: any) => String(saved.isrNo) === String(child.isrNo),
      );
      const draft = row.components.find((value) => String(value.isrNo) === String(child.isrNo));
      if (!priorChild || !draft) return child;
      const resultChild = { ...priorChild, ...child };
      for (const key of Object.keys(SUB_DETAIL_COLUMNS))
        if (
          Object.hasOwn(priorChild, key) &&
          !row.componentDirty[String(child.isrNo)]?.includes(key) &&
          String((draft as any)[key] ?? '') === String(priorChild[key] ?? '')
        )
          resultChild[key] = priorChild[key];
      return resultChild;
    });
    return out;
  });
  // The saved net is an old total: with no amount left on the rows it must not come back (TR_SALE_ORD.cs:9089-9104).
  if (!kept.some((row) => numeric(row.lineNetAmount, 'Saved line amount') !== 0))
    delete result.netAmount;
  return result;
}
