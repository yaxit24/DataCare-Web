import {
  applySalesOrderDesignSelection,
  clearSalesOrderDesignSelection,
  isOrderLabourEdit,
  round,
  salesOrderLineCache,
  salesOrderLinePass,
  type SalesOrderLineCells,
} from '@datacare/core';
import type { VoucherScope } from '../vouchers/numbering.js';
import { SaleValidationError } from './sales.js';
import type { SalesOrderLine } from './salesOrder.js';
import { resolveSalesOrderDesignTx } from './orderDesignSelection.js';
import type { OrderPricingPolicy } from './salesOrderPricing.js';
import {
  REPLAY_AMOUNTS,
  REPLAY_COLUMNS,
  REPLAY_NUMBERS,
  REPLAY_TEXT,
} from './salesOrderReplayColumns.js';

/**
 * The Sales Order row worked out again on the server: the screen sends its committed cells in the order they were left,
 * and each one runs the same CommPassTotal as the screen (core salesOrderLine.ts), starting from the saved row. The
 * request's own amounts are never trusted.
 */
type AmountField = keyof typeof REPLAY_AMOUNTS;
type NumberField = (typeof REPLAY_NUMBERS)[number] | AmountField;
type TextField = (typeof REPLAY_TEXT)[number];

const n = (value: unknown): number => Number(value ?? 0);
const text = (value: unknown): string => String(value ?? '').trim();
const listed = (list: readonly string[], field: string): boolean => list.includes(field);

/** Cells whose leave runs CommPassTotal. Labour cells come as their own events, with the weights they used. */
const PASS_FIELDS: readonly string[] = [
  'pcs',
  'grossWt',
  'netWt',
  'ghtWt',
  'rate',
  'touch',
  'westPct',
  'otherAmount',
  'rateType',
  ...Object.keys(REPLAY_AMOUNTS),
];

export interface OrderLineAmounts {
  in: SalesOrderLine;
  fine: number;
  metal: number;
  making: number;
  labourRate: number;
  labourPct: number;
  net: number;
  total: number;
  preservedAmounts: Record<string, any>;
}

/** The saved decimals of the amounts that did not change, so an edit elsewhere never rounds them. */
export function preservedOrderAmounts(
  prior: Record<string, any> | undefined,
  amounts: { fine: number; metal: number; net: number; total: number },
): Record<string, any> {
  if (!prior) return {};
  const kept: Array<[string, number]> = [
    ['ITM_FINE', amounts.fine],
    ['ITM_AMT', amounts.metal],
    ['NET_AMT', amounts.net],
    ['TOT_AMT', amounts.total],
  ];
  return Object.fromEntries(
    kept.flatMap(([column, value]) =>
      n(prior[column]) === value ? [[column, prior[column]]] : [],
    ),
  );
}

export async function replaySalesOrderLineTx(
  tx: any,
  scope: VoucherScope,
  line: SalesOrderLine,
  prior: Record<string, any> | undefined,
  policy: OrderPricingPolicy,
): Promise<OrderLineAmounts> {
  const edits = line.orderEdits;
  if (!Array.isArray(edits) || edits.length > 512 || line.labourEdits?.length || line.labourAction)
    throw new SaleValidationError(
      'Submit one ordered Sales Order journal with at most 512 committed events.',
    );
  const journaled = new Set(
    edits.flatMap((event) => (event?.kind === 'field' ? [event.field as string] : [])),
  );
  let current: SalesOrderLine = {
    itCode: '',
    designImageId: prior ? text(prior.DESIGN_IMG_ID) : 'N',
  };
  for (const field of REPLAY_NUMBERS) current[field] = n(prior?.[REPLAY_COLUMNS[field]]);
  for (const field of REPLAY_TEXT)
    if (field !== 'designImageId') current[field] = text(prior?.[REPLAY_COLUMNS[field]]);
  let rateType = text(journaled.has('rateType') ? prior?.RATE_TYPE : line.rateType);
  const amounts = {
    fine: n(prior?.ITM_FINE),
    net: n(prior?.NET_AMT),
    itemAmount: n(prior?.ITM_AMT),
    lineTotalAmount: n(prior?.TOT_AMT),
    mrp: n(prior?.ITM_MRP),
    taxPct: n(prior?.TAX_PRC),
  };
  const cells = (): SalesOrderLineCells => ({
    labourType: text(current.labourType),
    rateType,
    pcs: n(current.pcs),
    grossWt: n(current.grossWt),
    netWt: n(current.netWt),
    ghatWt: n(current.ghtWt),
    touch: n(current.touch),
    westPct: n(current.westPct),
    fineWt: amounts.fine,
    rate: n(current.rate),
    itemAmount: amounts.itemAmount,
    labourPct: n(current.labourPct),
    labourRate: n(current.labourRate),
    labourAmount: n(current.labourAmount),
    otherAmount: n(current.otherAmount),
    mrp: amounts.mrp,
    taxPct: amounts.taxPct,
    totalAmount: amounts.lineTotalAmount,
    netAmount: amounts.net,
  });
  let cache = { ...salesOrderLineCache(cells()), rateType: text(prior?.RATE_TYPE) };
  const pass = () => {
    try {
      const result = salesOrderLinePass(cells(), cache, policy);
      cache = result.cache;
      const c = result.cells;
      current = {
        ...current,
        rate: c.rate,
        labourRate: c.labourRate,
        labourPct: c.labourPct,
        labourAmount: c.labourAmount,
        otherAmount: c.otherAmount,
      };
      Object.assign(amounts, {
        fine: c.fineWt,
        net: c.netAmount,
        itemAmount: c.itemAmount,
        lineTotalAmount: c.totalAmount,
      });
    } catch (error) {
      throw new SaleValidationError(
        error instanceof Error ? error.message : 'Invalid order calculation trigger.',
      );
    }
  };
  const selectedTextFields = new Set<'designNo' | 'itmSize' | 'karigarName' | 'designImageId'>();
  for (const event of edits) {
    if (!event || typeof event !== 'object')
      throw new SaleValidationError('Invalid Sales Order edit event.');
    if (event.kind === 'design') {
      const selected = await resolveSalesOrderDesignTx(tx, scope, {
        itCode: current.itCode,
        source: event.source,
      });
      try {
        // TR_SALE_ORD:7341–7364 copies cells only; the next cell leave works them out.
        current = applySalesOrderDesignSelection(current, selected, { existing: !!prior });
      } catch (error) {
        throw new SaleValidationError(
          error instanceof Error ? error.message : 'Invalid selected design values.',
        );
      }
      for (const field of ['designNo', 'itmSize', 'karigarName', 'designImageId'] as const)
        selectedTextFields.add(field);
    } else if (event.kind === 'clearDesign') {
      current = clearSalesOrderDesignSelection(current);
      selectedTextFields.add('designNo');
      selectedTextFields.add('designImageId');
    } else if (event.kind === 'field') {
      const field: string = event.field;
      const amount = listed(Object.keys(REPLAY_AMOUNTS), field);
      const numeric = amount || listed(REPLAY_NUMBERS, field);
      if (!numeric && field !== 'rateType' && !listed(REPLAY_TEXT, field))
        throw new SaleValidationError(`Unsupported Sales Order committed field: ${field}`);
      if (
        (numeric && (typeof event.value !== 'number' || !Number.isFinite(event.value))) ||
        (!numeric && typeof event.value !== 'string')
      )
        throw new SaleValidationError('Invalid Sales Order committed field value.');
      if (field === 'designImageId' && event.value !== 'N' && event.value !== current.designImageId)
        throw new SaleValidationError('Choose a saved design to change its linked image identity.');
      if (amount) amounts[field as AmountField] = n(event.value);
      else if (field === 'rateType') rateType = text(event.value);
      else current = { ...current, [field as NumberField | TextField]: event.value };
      // A draft is a cell filled but not left yet: the leave that follows it works the row out.
      if (PASS_FIELDS.includes(field) && event.draft !== true) pass();
    } else if (event.kind === 'labour') {
      const edit = event.edit;
      if (!isOrderLabourEdit(edit))
        throw new SaleValidationError('Invalid committed order labour edit');
      const field = { rate: 'labourRate', percentage: 'labourPct', amount: 'labourAmount' }[
        edit.action
      ];
      current = {
        ...current,
        pcs: edit.basis.pcs,
        grossWt: edit.basis.grossWt,
        netWt: edit.basis.netWt,
        ghtWt: edit.basis.ghatWt,
        rate: edit.basis.itemRate,
        labourType: edit.basis.labourType,
        [field]: round(edit.value, 2),
      };
      pass();
    } else throw new SaleValidationError('Invalid Sales Order edit event kind.');
  }
  const mismatch = (field: string) =>
    new SaleValidationError(
      `Sales Order ${field} does not match its committed edits; reload and retry.`,
    );
  for (const field of REPLAY_NUMBERS)
    if (n(line[field]) !== n(current[field])) throw mismatch(field);
  for (const field of ['mrp', 'taxPct'] as const)
    if (journaled.has(field) && n(line[field]) !== amounts[field]) throw mismatch(field);
  for (const field of REPLAY_TEXT)
    if (text(line[field]) !== text(current[field])) throw mismatch(field);
  // Blank source cells are actual copied values, not omitted input. Final server replay is
  // authoritative even when an older serializer omitted an empty text cell. Later text commits
  // already changed current, so this does not reapply Design defaults after a manual edit.
  const selectedText = Object.fromEntries(
    [...selectedTextFields].map((field) => [field, current[field]]),
  );
  const result = {
    fine: amounts.fine,
    metal: amounts.itemAmount,
    net: amounts.net,
    total: amounts.lineTotalAmount,
  };
  return {
    ...result,
    making: n(current.labourAmount),
    labourRate: n(current.labourRate),
    labourPct: n(current.labourPct),
    preservedAmounts: preservedOrderAmounts(prior, result),
    in: { ...line, ...selectedText, taxPct: amounts.taxPct },
  };
}

/**
 * A line sent without a journal (an import or another module): its amounts are worked out as before, and a Tax% then
 * takes the total apart as the row does (TR_SALE_ORD.cs:6971-7117). A saved line that did not change stays.
 */
export function taxedOrderLine(
  line: OrderLineAmounts,
  prior: Record<string, any> | undefined,
  policy: OrderPricingPolicy,
): OrderLineAmounts {
  const row = line.in;
  const taxPct = n(row.taxPct ?? prior?.TAX_PRC);
  const mrp = n(row.mrp);
  if (!taxPct) return line;
  if (
    prior &&
    'TOT_AMT' in line.preservedAmounts &&
    taxPct === n(prior.TAX_PRC) &&
    mrp === n(prior.ITM_MRP)
  )
    return line;
  const cells: SalesOrderLineCells = {
    labourType: text(row.labourType),
    rateType: text(row.rateType),
    pcs: n(row.pcs),
    grossWt: n(row.grossWt),
    netWt: n(row.netWt),
    ghatWt: n(row.ghtWt),
    touch: n(row.touch),
    westPct: n(row.westPct),
    fineWt: line.fine,
    rate: n(row.rate),
    itemAmount: line.metal,
    labourPct: line.labourPct,
    labourRate: line.labourRate,
    labourAmount: line.making,
    otherAmount: n(row.otherAmount),
    mrp,
    taxPct,
    totalAmount: line.total,
    netAmount: line.net,
  };
  // The row differs from its cache in the tax only, so the pass applies just that.
  const { cells: c } = salesOrderLinePass(
    cells,
    { ...salesOrderLineCache(cells), taxPct: 0 },
    policy,
  );
  const result = { fine: c.fineWt, metal: c.itemAmount, net: c.netAmount, total: c.totalAmount };
  return {
    ...line,
    ...result,
    making: c.labourAmount,
    labourRate: c.labourRate,
    labourPct: c.labourPct,
    preservedAmounts: preservedOrderAmounts(prior, result),
    in: { ...row, taxPct, rate: c.rate, otherAmount: c.otherAmount },
  };
}
