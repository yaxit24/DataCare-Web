import { Decimal } from 'decimal.js';
import { fineFor } from './finePolicy.js';
import { round, roundHalfEven } from './money.js';
import {
  orderLabourAmount,
  orderLabourBase,
  orderLabourRateCell,
  type OrderLabourPolicy,
  type OrderLabourState,
} from './orderLabour.js';
import { salesOrderItemAmount, salesOrderItemWeight } from './salesOrderAmount.js';

/**
 * One item row of the Sales Order as TR_SALE_ORD's CommPassTotal works it out on every cell leave (NextDm Lite build,
 * TR_SALE_ORD.cs:6305-7156). The numbers in the comments are the row's grid columns.
 *
 * The desktop runs one pass per leave and compares each cell with the value it last worked with, kept in hidden columns
 * (81 total, 82 item amount, 83 rate, 84 labour rate, 85 labour amount, 86 labour %, and 57 / 60 / 61 for the weights and
 * purity). A pass can leave a cell that the next leave works out again: a typed ItAmt gives the rate (:6694-6724), and the
 * next leave prices the row at that rounded rate. The operator walks on through the row before saving, so the row is
 * settled here by repeating the pass until nothing moves.
 *
 * What differs, on purpose:
 * - An unchanged row is not worked out: imported amounts stay as saved until a cell of the row changes.
 * - A typed OthAmt also moves the total of a row that has a Tax%. On the desktop it does not (:7135-7164 runs only with a
 *   blank Tax%), so the charge would be missing from NetAmt.
 * - LType K: the rate stays per 1000 g. The desktop divides by 1000 where it should multiply (:6783, :6950-6967) and
 *   saves LBR_RATE 0 with the same LBR_AMT (measured live, SOR-121); here a typed rate stays, and a typed LbrAmt or
 *   TotAmt gives labour / weight x 1000.
 * - Lbr% is not shown again from the labour rate without a Tax% (:7120-7156; SOR-125).
 */
export interface SalesOrderLineCells {
  labourType: string;
  rateType: string;
  pcs: number;
  grossWt: number;
  netWt: number;
  ghatWt: number;
  touch: number;
  westPct: number;
  fineWt: number;
  rate: number;
  itemAmount: number;
  labourPct: number;
  labourRate: number;
  labourAmount: number;
  otherAmount: number;
  mrp: number;
  taxPct: number;
  /** TotAmt (27) and NetAmt (29), the total without the line's tax. */
  totalAmount: number;
  netAmount: number;
}

/** What the last pass worked with. */
export type SalesOrderLineCache = Omit<SalesOrderLineCells, 'labourType' | 'fineWt' | 'netAmount'>;

export type SalesOrderLinePolicy = OrderLabourPolicy & { itemAmountType?: string };

const CACHED = [
  'rateType',
  'pcs',
  'grossWt',
  'netWt',
  'ghatWt',
  'touch',
  'westPct',
  'rate',
  'itemAmount',
  'labourPct',
  'labourRate',
  'labourAmount',
  'otherAmount',
  'mrp',
  'taxPct',
  'totalAmount',
] as const satisfies ReadonlyArray<keyof SalesOrderLineCache>;

const code = (value: string): string => value.trim().toUpperCase();

/** The cache of a row nothing has changed on: a new row, or one just reopened. */
export function salesOrderLineCache(cells: SalesOrderLineCells): SalesOrderLineCache {
  return Object.fromEntries(CACHED.map((key) => [key, cells[key]])) as SalesOrderLineCache;
}

function labourState(c: SalesOrderLineCells): OrderLabourState {
  return {
    labourType: c.labourType,
    pcs: c.pcs,
    grossWt: c.grossWt,
    netWt: c.netWt,
    ghatWt: c.ghatWt,
    itemRate: c.rate,
    labourPct: c.labourPct,
    labourRate: c.labourRate,
    labourAmount: c.labourAmount,
  };
}

const sum = (...values: number[]): number =>
  Decimal.sum(...values.map((value) => new Decimal(value))).toNumber();

/** LbrRate of the row's LbrAmt, per 1000 g for K. The desktop divides by a zero weight into a cell Val() reads as 0. */
function labourRateOf(c: SalesOrderLineCells, policy: SalesOrderLinePolicy): number {
  const divisor = orderLabourBase(labourState(c), policy);
  if (divisor.isZero()) return 0;
  const rate = new Decimal(c.labourAmount).div(divisor).times(c.labourType === 'K' ? 1000 : 1);
  return orderLabourRateCell(rate, policy);
}

/** The metal's inputs: pieces count only for rate type P, the gross weight only for SL_AMT_TYPE G. */
function metalChanged(
  c: SalesOrderLineCells,
  k: SalesOrderLineCache,
  policy: SalesOrderLinePolicy,
): boolean {
  return (
    c.netWt !== k.netWt ||
    c.ghatWt !== k.ghatWt ||
    c.touch !== k.touch ||
    c.westPct !== k.westPct ||
    code(c.rateType) !== code(k.rateType) ||
    (code(policy.itemAmountType ?? '') === 'G' && c.grossWt !== k.grossWt) ||
    (code(c.rateType) === 'P' && c.pcs !== k.pcs)
  );
}

/** ItRate from a typed ItAmt, to 2 decimals half to even (:6694-6724). */
function rateFromAmount(c: SalesOrderLineCells, policy: SalesOrderLinePolicy): number {
  const type = code(c.rateType);
  const basis = new Decimal(
    type === 'P'
      ? c.pcs
      : salesOrderItemWeight({ ...c, ghtWt: c.ghatWt }, policy.itemAmountType ?? ''),
  );
  if (basis.isZero()) return 0;
  const scale = type === '1' ? 10 : type === 'K' ? 1000 : 1;
  return roundHalfEven(new Decimal(c.itemAmount).div(basis).times(scale), 2);
}

/** LbrRate after the tax was taken out of the labour (:7033-7090); a blank LType keeps its rate. */
function taxedLabourRate(c: SalesOrderLineCells, policy: SalesOrderLinePolicy): number {
  const per = (divisor: Decimal.Value, times = 1) =>
    new Decimal(divisor).isZero()
      ? 0
      : round(new Decimal(c.labourAmount).div(divisor).times(times), 2);
  if (c.labourType === 'P' && c.pcs !== 0) return per(c.pcs);
  if (c.labourType === 'G' && c.netWt !== 0) return per(c.grossWt);
  if (c.labourType === 'K' && c.grossWt !== 0) return per(c.grossWt, 1000);
  if (c.labourType === 'N' && c.grossWt !== 0)
    return per(new Decimal(c.netWt).plus(policy.includesGhat ? c.ghatWt : 0));
  return c.labourRate;
}

function onePass(
  cells: SalesOrderLineCells,
  cache: SalesOrderLineCache,
  policy: SalesOrderLinePolicy,
): { cells: SalesOrderLineCells; cache: SalesOrderLineCache } {
  const c = { ...cells };
  const k = { ...cache };
  let changed = false; // column 80 = 'N'
  const total = () => {
    c.totalAmount = sum(c.labourAmount, c.otherAmount, c.itemAmount); // 27 = 23 + 24 + 19
  };

  // Fine, and the rate is taken as new (:6366-6486).
  if (metalChanged(c, k, policy)) {
    c.fineWt = fineFor('salesOrder', {
      netWt: c.netWt,
      ghtWt: c.ghatWt,
      touch: c.touch,
      westPct: c.westPct,
    });
    k.rate = 0;
    changed = true;
  }
  for (const key of ['rateType', 'netWt', 'ghatWt', 'touch', 'westPct', 'grossWt', 'pcs'] as const)
    (k[key] as string | number) = c[key];

  // A changed rate prices the metal in whole rupees (:6631-6673).
  if (c.rate !== k.rate) {
    k.rate = c.rate;
    changed = true;
    c.itemAmount = salesOrderItemAmount(
      { ...c, ghtWt: c.ghatWt },
      policy.itemAmountType ?? '',
      c.rate,
      c.rateType,
    );
    total();
  }
  // A typed ItAmt gives the rate only while the rate is blank (:6680-6728).
  if (c.itemAmount !== k.itemAmount) {
    k.itemAmount = c.itemAmount;
    changed = true;
    if (c.rate === 0 && c.itemAmount !== 0 && c.grossWt + c.pcs !== 0)
      c.rate = rateFromAmount(c, policy);
  }
  // A typed LbrAmt gives the rate when there is one (:6732-6799).
  if (c.labourAmount !== k.labourAmount) {
    k.labourAmount = c.labourAmount;
    changed = true;
    if (c.labourAmount !== 0 && c.labourRate !== 0) {
      c.labourRate = labourRateOf(c, policy);
      k.labourRate = c.labourRate;
    }
    total();
  }
  // Lbr% of the item rate (:6803-6814).
  if (c.labourPct !== k.labourPct && c.rate !== 0) {
    k.labourPct = c.labourPct;
    c.labourRate = orderLabourRateCell(new Decimal(c.rate).times(c.labourPct).div(100), policy);
    changed = true;
  }
  // LbrRate gives the amount in whole rupees (:6822-6878).
  if (c.labourRate !== k.labourRate) {
    k.labourRate = c.labourRate;
    changed = true;
    c.labourAmount = orderLabourAmount(labourState(c), policy);
    if (c.labourType === 'K') k.labourAmount = c.labourAmount;
    total();
  }
  if (c.otherAmount !== k.otherAmount) {
    k.otherAmount = c.otherAmount;
    changed = true;
    total();
  }
  // A changed total is taken up by the labour, never below nothing, and its rate follows (:6886-6967).
  if (c.totalAmount !== k.totalAmount) {
    k.totalAmount = c.totalAmount;
    changed = true;
    const before = c.labourAmount;
    c.labourAmount = Math.max(0, sum(c.totalAmount, -c.otherAmount, -c.itemAmount));
    const kilo = c.labourType === 'K';
    if (c.labourAmount !== 0 && c.labourRate !== 0 && !(kilo && c.labourAmount === before))
      c.labourRate = labourRateOf(c, policy);
    if (kilo) Object.assign(k, { labourAmount: c.labourAmount, labourRate: c.labourRate });
  }
  if (c.mrp !== k.mrp || c.taxPct !== k.taxPct) changed = true;
  k.mrp = c.mrp;
  k.taxPct = c.taxPct;
  if (!changed) return { cells: c, cache: k };

  // The MRP is the total; the item and other amounts go blank (:6971-6986).
  if (c.mrp !== 0) {
    c.totalAmount = c.mrp;
    c.otherAmount = 0;
    c.itemAmount = 0;
  }
  if (c.taxPct !== 0) {
    // Tax% is inside the total: NetAmt is the total without it, and the labour gives way (:7012-7117).
    c.netAmount = roundHalfEven(
      new Decimal(c.totalAmount).div(new Decimal(c.taxPct).plus(100)).times(100),
      0,
    );
    c.labourAmount = roundHalfEven(sum(c.netAmount, -c.itemAmount, -c.otherAmount), 0);
    if (c.labourAmount !== 0) c.labourRate = taxedLabourRate(c, policy);
    if (c.labourPct !== 0 && c.rate !== 0)
      c.labourPct = round(new Decimal(c.labourRate).times(100).div(c.rate), 2);
    return { cells: c, cache: salesOrderLineCache(c) };
  }
  if (c.mrp === 0) total();
  c.netAmount = c.totalAmount;
  return { cells: c, cache: k };
}

/** The settled row after a cell leave. */
export function salesOrderLinePass(
  cells: SalesOrderLineCells,
  cache: SalesOrderLineCache,
  policy: SalesOrderLinePolicy,
): { cells: SalesOrderLineCells; cache: SalesOrderLineCache } {
  for (const [key, value] of [...Object.entries(cells), ...Object.entries(cache)])
    if (typeof value === 'number' && !Number.isFinite(value))
      throw new Error(`Sales Order ${key} must be a finite number.`);
  let state = { cells, cache };
  for (let pass = 0; pass < 8; pass++) {
    const next = onePass(state.cells, state.cache, policy);
    const settled =
      Object.entries(next.cells).every(
        ([key, value]) => state.cells[key as keyof SalesOrderLineCells] === value,
      ) && Object.entries(next.cache).every(([key, value]) => (state.cache as any)[key] === value);
    state = next;
    if (settled) break;
  }
  return state;
}
